import { execFile } from "child_process";
import * as fs from "fs/promises";
import * as os from "os";
import * as path from "path";
import { isNetworkPath } from "./paths";

/** "unknown" means the check failed. It must never be shown as "clean". */
export type GitState = "clean" | "dirty" | "unknown";

const TIMEOUT_MS = 5000;
const MAX_OUTPUT = 1024 * 1024;

/** Finds the Git folder, including worktrees and submodules, where .git is a file. */
export async function findGitDir(projectPath: string): Promise<string | undefined> {
    const dotGit = path.join(projectPath, ".git");
    try {
        const stats = await fs.stat(dotGit);
        if (stats.isDirectory()) {
            return dotGit;
        }
        if (!stats.isFile() || stats.size > 4096) {
            return undefined;
        }
        const target = /^gitdir:\s*(.+)$/m.exec(await fs.readFile(dotGit, "utf8"))?.[1].trim();
        return target && !isNetworkPath(target) ? path.resolve(projectPath, target) : undefined;
    } catch {
        return undefined;
    }
}

export async function readBranch(gitDir: string): Promise<string | undefined> {
    try {
        const head = (await fs.readFile(path.join(gitDir, "HEAD"), "utf8")).trim();
        return /^ref:\s*refs\/heads\/(.+)$/.exec(head)?.[1] ?? (head.slice(0, 7) || undefined);
    } catch {
        return undefined;
    }
}

function gitEnvironment(): NodeJS.ProcessEnv {
    const env: NodeJS.ProcessEnv = {};
    for (const [name, value] of Object.entries(process.env)) {
        if (!/^GIT_/i.test(name)) {
            env[name] = value;
        }
    }
    return {
        ...env,
        GIT_OPTIONAL_LOCKS: "0",
        GIT_TERMINAL_PROMPT: "0",
        GIT_NO_LAZY_FETCH: "1",
        GIT_ALLOW_PROTOCOL: "none",
    };
}

function runGit(projectPath: string, args: string[]): Promise<string> {
    return new Promise((resolve, reject) => {
        execFile(
            "git",
            ["-C", projectPath, "-c", "core.fsmonitor=false", ...args],
            {
                // Not the project folder: Windows would look there for git.exe first.
                cwd: os.homedir(),
                env: gitEnvironment(),
                timeout: TIMEOUT_MS,
                maxBuffer: MAX_OUTPUT,
                windowsHide: true,
            },
            (error, stdout) => (error ? reject(error) : resolve(stdout)),
        );
    });
}

/**
 * A repository's own settings can name programs for Git to run, and these
 * projects may be untrusted. This returns arguments that switch off the
 * content filters a repository defines, or undefined if that is not possible.
 */
export function filterOverrides(config: string): string[] | undefined {
    const fields = config.split("\0");
    const names = new Set<string>();
    for (let i = 0; i + 1 < fields.length; i += 2) {
        const scope = fields[i];
        const match = /^filter\.([\s\S]+)\.[^.]+$/i.exec(fields[i + 1]);
        if (match && scope !== "system" && scope !== "global") {
            names.add(match[1]);
        }
    }
    const args: string[] = [];
    for (const name of names) {
        if (/[=\r\n]/.test(name)) {
            return undefined;
        }
        for (const setting of ["clean=", "smudge=", "process=", "required=false"]) {
            args.push("-c", `filter.${name}.${setting}`);
        }
    }
    return args;
}

export async function readGitState(projectPath: string): Promise<GitState> {
    try {
        const config = await runGit(projectPath, [
            "config", "--list", "--includes", "--name-only", "--show-scope", "-z",
        ]);
        const overrides = filterOverrides(config);
        if (!overrides) {
            return "unknown";
        }
        const output = await runGit(projectPath, [
            ...overrides, "status", "--porcelain", "--ignore-submodules=all",
        ]);
        return output.trim() ? "dirty" : "clean";
    } catch (error) {
        const code = (error as NodeJS.ErrnoException).code;
        return code === "ERR_CHILD_PROCESS_STDIO_MAXBUFFER" ? "dirty" : "unknown";
    }
}
