import { execFile } from "child_process";
import * as fs from "fs/promises";
import * as os from "os";
import * as path from "path";
import { parseGitHubUrl, repoUrl, type GitHubRepo, type RemoteCheck } from "./github";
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

function gitEnvironment(extra: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
    const inherited = Object.entries(process.env).filter(([name]) => !/^GIT_/i.test(name));
    return { ...Object.fromEntries(inherited), ...extra };
}

function execGit(args: string[], env: NodeJS.ProcessEnv, timeout: number): Promise<string> {
    return new Promise((resolve, reject) => {
        execFile(
            "git",
            args,
            {
                // Not the project folder: Windows would look there for git.exe first.
                cwd: os.homedir(),
                env: gitEnvironment(env),
                timeout,
                maxBuffer: MAX_OUTPUT,
                windowsHide: true,
            },
            (error, stdout) => (error ? reject(error) : resolve(stdout)),
        );
    });
}

/** Runs a read-only command in a project that may not be trusted. It cannot use the internet. */
const runGit = (projectPath: string, args: string[]): Promise<string> =>
    execGit(
        ["-C", projectPath, "-c", "core.fsmonitor=false", ...args],
        {
            GIT_OPTIONAL_LOCKS: "0",
            GIT_TERMINAL_PROMPT: "0",
            GIT_NO_LAZY_FETCH: "1",
            GIT_ALLOW_PROTOCOL: "none",
        },
        TIMEOUT_MS,
    );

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
        const match = /^filter\.([\s\S]+)\.[^.]+$/i.exec(fields[i + 1].split("\n")[0]);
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

export interface GitStatus {
    state: GitState;
    /** "local" means the project has no online copy. */
    hosting: "local" | "github" | "other" | "unknown";
    repo?: GitHubRepo;
    remote?: string;
    branch?: string;
    head?: string;
    hasCommits: boolean;
    upstream?: string;
    ahead: number;
    behind: number;
}

/** A plain folder: nothing is tracked, so it only exists on this computer. */
export const NOT_A_REPO: GitStatus = { state: "clean", hosting: "local", hasCommits: false, ahead: 0, behind: 0 };

const UNKNOWN: GitStatus = { ...NOT_A_REPO, state: "unknown", hosting: "unknown" };

/** Chooses the remote a branch uses: its own first, then "origin", then any on GitHub. */
export function chooseRemote(config: string, upstream?: string): { name: string; url: string } | undefined {
    const fields = config.split("\0");
    const remotes = new Map<string, string>();
    for (let i = 0; i + 1 < fields.length; i += 2) {
        const match = /^remote\.(.+)\.url\n([\s\S]*)$/i.exec(fields[i + 1]);
        if (match && !remotes.has(match[1])) {
            remotes.set(match[1], match[2]);
        }
    }
    const all = [...remotes].map(([name, url]) => ({ name, url }));
    return (
        all.find(({ name }) => upstream?.startsWith(`${name}/`)) ??
        all.find(({ name }) => name === "origin") ??
        all.find(({ url }) => parseGitHubUrl(url)) ??
        all[0]
    );
}

export function parseStatus(output: string, config: string): GitStatus {
    const header = (name: string): string | undefined =>
        new RegExp(`^# branch\\.${name} (.+)$`, "m").exec(output)?.[1];
    const head = header("oid");
    const branch = header("head");
    const upstream = header("upstream");
    const counts = /^\+(\d+) -(\d+)$/.exec(header("ab") ?? "");
    const remote = chooseRemote(config, upstream);
    const repo = remote && parseGitHubUrl(remote.url);
    const hasCommits = Boolean(head) && head !== "(initial)";
    return {
        state: output.split("\n").some((line) => line && !line.startsWith("#")) ? "dirty" : "clean",
        hosting: repo ? "github" : remote ? "other" : "local",
        repo,
        remote: remote?.name,
        branch: branch === "(detached)" ? undefined : branch,
        head: hasCommits ? head : undefined,
        hasCommits,
        // Without counts, the branch was never uploaded or was deleted online.
        upstream: counts ? upstream : undefined,
        ahead: Number(counts?.[1] ?? 0),
        behind: Number(counts?.[2] ?? 0),
    };
}

export async function readGitStatus(projectPath: string): Promise<GitStatus> {
    try {
        const config = await runGit(projectPath, ["config", "--list", "--includes", "--show-scope", "-z"]);
        const overrides = filterOverrides(config);
        if (!overrides) {
            return UNKNOWN;
        }
        const output = await runGit(projectPath, [
            ...overrides, "status", "--porcelain=v2", "--branch", "--ahead-behind", "--ignore-submodules=all",
        ]);
        return parseStatus(output, config);
    } catch {
        return UNKNOWN;
    }
}

/**
 * Compares a project with GitHub. Git runs outside the project, so none of the
 * project's own settings are used, and nothing in the project changes.
 */
export async function checkRemote(projectPath: string, status: GitStatus): Promise<RemoteCheck | undefined> {
    if (!status.repo || !status.branch || !status.head) {
        return undefined;
    }
    let online: string;
    try {
        const ref = `refs/heads/${status.branch}`;
        const output = await execGit(
            ["-c", "credential.interactive=false", "ls-remote", "--", `${repoUrl(status.repo)}.git`, ref],
            { GIT_TERMINAL_PROMPT: "0", GCM_INTERACTIVE: "never", GIT_ASKPASS: "", SSH_ASKPASS: "" },
            20_000,
        );
        const line = output.split("\n").find((item) => item.endsWith(`\t${ref}`));
        if (!line) {
            return "missing";
        }
        online = line.split("\t")[0];
    } catch {
        return "unreachable";
    }
    if (online === status.head) {
        return "same";
    }
    return runGit(projectPath, ["merge-base", "--is-ancestor", online, status.head])
        .then((): RemoteCheck => "behind", (): RemoteCheck => "newer");
}
