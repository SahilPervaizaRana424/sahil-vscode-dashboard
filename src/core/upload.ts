import { execFile } from "child_process";
import * as fs from "fs/promises";
import * as path from "path";

/** A file, or a whole dependency folder, that could be included in a commit. */
export interface Change {
    path: string;
    kind: "new" | "changed" | "deleted";
    /** Why this should probably stay off GitHub. */
    warning?: string;
}

const MAX_FILE_SIZE = 100 * 1024 * 1024;
const COMMIT_TIMEOUT_MS = 120_000;
const DEPENDENCY_FOLDERS = new Set(["node_modules", "venv", ".venv", "__pycache__", "bower_components", ".gradle"]);

const SAFE_ENV = /^\.env\.(example|sample|template|dist)$/i;
const SECRET_FILES = [
    /^\.env(\..+)?$/i,
    /^id_(rsa|dsa|ecdsa|ed25519)$/i,
    /\.(pem|key|p12|pfx|jks|keystore|kdbx)$/i,
    /^(\.npmrc|\.pypirc|\.netrc|\.htpasswd)$/i,
    /^(client_secret|credentials|service[-_]?account|secrets?).*\.(json|ya?ml|toml|ini|txt)$/i,
];

/** Checks the file name only. It cannot find a password written inside another file. */
export function mayHoldSecrets(file: string): boolean {
    const name = path.posix.basename(file);
    return !SAFE_ENV.test(name) && SECRET_FILES.some((pattern) => pattern.test(name));
}

/** Reads `git status --porcelain=v1 -z` and groups dependency folders into one line. */
export function parseChanges(output: string): Change[] {
    const changes = new Map<string, Change>();
    const fields = output.split("\0");
    const add = (file: string, kind: Change["kind"]): void => {
        const parts = file.split("/");
        const index = parts.findIndex((part) => DEPENDENCY_FOLDERS.has(part));
        if (index >= 0 && kind === "new") {
            const folder = `${parts.slice(0, index + 1).join("/")}/`;
            changes.set(folder, { path: folder, kind, warning: "installed packages, usually not uploaded" });
        } else {
            changes.set(file, { path: file, kind, warning: mayHoldSecrets(file) ? "may hold passwords or keys" : undefined });
        }
    };
    for (let i = 0; i < fields.length; i++) {
        const code = fields[i].slice(0, 2);
        const file = fields[i].slice(3);
        if (!file) {
            continue;
        }
        if (/[RC]/.test(code)) {
            const from = fields[++i];
            if (code.includes("R")) {
                add(from, "deleted");
            }
            add(file, "new");
        } else {
            add(file, code === "??" || code[0] === "A" ? "new" : code.includes("D") ? "deleted" : "changed");
        }
    }
    return [...changes.values()];
}

/** Runs Git the normal way, including hooks. Only used after the user chooses to upload. */
function git(projectPath: string, args: string[], input = ""): Promise<string> {
    return new Promise((resolve, reject) => {
        const child = execFile(
            "git",
            ["-C", projectPath, ...args],
            {
                cwd: path.parse(projectPath).root,
                env: { ...process.env, GIT_TERMINAL_PROMPT: "0", GIT_EDITOR: "true", LC_ALL: "C" },
                timeout: COMMIT_TIMEOUT_MS,
                maxBuffer: 64 * 1024 * 1024,
                windowsHide: true,
            },
            (error, stdout, stderr) => (error ? reject(new Error(explain(stderr || error.message))) : resolve(stdout)),
        );
        child.stdin?.on("error", () => undefined);
        child.stdin?.end(input);
    });
}

/** Turns common Git errors into something a beginner can act on. */
export function explain(message: string): string {
    if (/tell me who you are|unable to auto-detect email|empty ident/i.test(message)) {
        return 'Git does not know your name yet. In a terminal, run: git config --global user.name "Your Name" and git config --global user.email "you@example.com", then try again.';
    }
    if (/GH001|exceeds GitHub's file size limit/i.test(message)) {
        return "GitHub does not accept files larger than 100 MB. A file in your commits is too large.";
    }
    if (/GH013|push protection/i.test(message)) {
        return "GitHub stopped the upload because it found a password or key in your commits. Remove it from the commits, then try again.";
    }
    if (/rejected|non-fast-forward|fetch first/i.test(message)) {
        return "GitHub has changes that are not on this computer. Open the project, pull them, then push again.";
    }
    return message.trim().split("\n").slice(-3).join(" ").slice(0, 400) || "Git stopped without giving a reason.";
}

export async function listChanges(projectPath: string): Promise<Change[]> {
    const output = await git(projectPath, ["status", "--porcelain=v1", "-z", "--untracked-files=all"]);
    if (output.split("\0").some((line) => /^(DD|AU|UD|UA|DU|AA|UU) /.test(line))) {
        throw new Error("This project has merge conflicts. Open it and fix them first.");
    }
    const changes = parseChanges(output);
    for (const change of changes) {
        if (!change.warning && change.kind !== "deleted") {
            const size = await fs.lstat(path.join(projectPath, change.path)).then((stats) => stats.size, () => 0);
            if (size > MAX_FILE_SIZE) {
                change.warning = "larger than GitHub's 100 MB limit";
            }
        }
    }
    return changes;
}

/** Commits exactly the chosen files. Anything else, even if already staged, is left alone. */
export async function commitFiles(projectPath: string, files: readonly string[], message: string): Promise<void> {
    const list = files.join("\0");
    const chosen = ["--pathspec-from-file=-", "--pathspec-file-nul"];
    await git(projectPath, ["--literal-pathspecs", "add", "--all", ...chosen], list);
    await git(projectPath, ["--literal-pathspecs", "commit", "--only", "-m", message, ...chosen], list);
}

/** Finds risky file names in commits that are about to be uploaded, even if deleted since. */
export async function riskyInHistory(projectPath: string, upstream?: string): Promise<string[]> {
    const range = upstream ? [`${upstream}..HEAD`] : ["HEAD"];
    const output = await git(projectPath, ["log", "--format=", "--name-only", "--diff-filter=AMR", "-z", ...range, "--"]);
    return [...new Set(output.split("\0").map((file) => file.trim()))].filter((file) => file && mayHoldSecrets(file));
}

export const initRepository = async (projectPath: string): Promise<void> => {
    await git(projectPath, ["init", "--initial-branch=main"]);
};

export const addRemote = async (projectPath: string, url: string): Promise<void> => {
    await git(projectPath, ["remote", "add", "origin", url]);
};
