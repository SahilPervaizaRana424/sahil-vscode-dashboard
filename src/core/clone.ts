import { execFile } from "child_process";
import { repoUrl, type GitHubRepo } from "./github";

const CLONE_TIMEOUT_MS = 15 * 60_000;

/**
 * Downloads a repository into a new folder. Nothing in it is run.
 * Git stops by itself if the folder already has files in it.
 */
export function cloneRepository(repo: GitHubRepo, parent: string, target: string): Promise<void> {
    return new Promise((resolve, reject) => {
        execFile(
            "git",
            ["-C", parent, "clone", "--quiet", "--", `${repoUrl(repo)}.git`, target],
            {
                env: { ...process.env, GIT_TERMINAL_PROMPT: "0", LC_ALL: "C" },
                timeout: CLONE_TIMEOUT_MS,
                windowsHide: true,
            },
            (error, _stdout, stderr) => {
                if (error) {
                    reject(new Error(explainClone(error.code === "ENOENT" ? "ENOENT" : stderr || error.message)));
                } else {
                    resolve();
                }
            },
        );
    });
}

/** Turns common download errors into something a beginner can act on. */
export function explainClone(message: string): string {
    if (message === "ENOENT") {
        return "Git is not installed. Install it from git-scm.com, restart VS Code and try again.";
    }
    if (/not found|authentication failed|could not read (username|password)|access denied|403/i.test(message)) {
        return "GitHub could not find this project, or your account cannot open it. Check the link, and check that Git is signed in if the project is private.";
    }
    if (/could not resolve host|failed to connect|timed out|unable to access/i.test(message)) {
        return "GitHub could not be reached. Check your internet connection and try again.";
    }
    if (/already exists and is not an empty directory/i.test(message)) {
        return "A folder with this name already exists. Choose another name.";
    }
    return message.trim().split("\n").slice(-2).join(" ").slice(0, 400) || "The download stopped without giving a reason.";
}
