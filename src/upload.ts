import * as path from "path";
import * as vscode from "vscode";
import { NOT_A_REPO, findGitDir, readGitStatus, type GitStatus } from "./core/git";
import { repoUrl, syncAction, toRepoName, type GitHubRepo } from "./core/github";
import { toKey } from "./core/paths";
import {
    addRemote, commitFiles, explain, initRepository, listChanges, riskyInHistory, type Change,
} from "./core/upload";
import type { Project } from "./projects";

/** The parts of VS Code's built-in Git extension that DevDock uses. */
interface GitRepository {
    rootUri: vscode.Uri;
    push(remote: string, branch: string, setUpstream: boolean): Promise<void>;
}
interface GitExtension {
    enabled: boolean;
    getAPI(version: 1): { openRepository(root: vscode.Uri): Promise<GitRepository | null> };
}

const MAX_LISTED_FILES = 3000;

/** Uploads a project. Returns a message when something was uploaded, or undefined if cancelled. */
export async function uploadProject(project: Project): Promise<string | undefined> {
    const status = (await findGitDir(project.path)) ? await readGitStatus(project.path) : NOT_A_REPO;
    switch (syncAction(status)) {
        case "publish":
            return publish(project, status);
        case "commitPush":
            return (await commit(project, "Commit and Push")) ? pushWithCheck(project, false) : undefined;
        case "push":
            return pushWithCheck(project, true);
        default:
            throw new Error(
                status.state === "unknown"
                    ? `Git could not read "${project.name}". Open it in VS Code to see why.`
                    : `"${project.name}" has nothing to upload right now.`,
            );
    }
}

/** Lets the user choose files and write a message. Returns false when cancelled. */
async function commit(project: Project, title: string): Promise<boolean> {
    const changes = await listChanges(project.path);
    if (changes.length === 0) {
        throw new Error(`"${project.name}" has no files to upload yet.`);
    }
    if (changes.length > MAX_LISTED_FILES) {
        throw new Error(
            `"${project.name}" has ${changes.length} changed files. Add a .gitignore file for the ones that do not belong on GitHub, then try again.`,
        );
    }
    const icons = { new: "add", changed: "edit", deleted: "trash" } as const;
    const items = changes
        .sort((a, b) => Number(Boolean(b.warning)) - Number(Boolean(a.warning)) || a.path.localeCompare(b.path))
        .map((change) => ({
            label: `$(${change.warning ? "warning" : icons[change.kind]}) ${change.path}`,
            description: change.warning ? `Not selected: ${change.warning}` : change.kind,
            picked: !change.warning,
            change,
        }));
    const picked = await vscode.window.showQuickPick(items, {
        title: `${title}: ${project.name}`,
        placeHolder: "Choose the files to include",
        canPickMany: true,
        ignoreFocusOut: true,
    });
    if (!picked?.length || !(await confirmRisky(picked.map((item) => item.change)))) {
        return false;
    }
    const message = await vscode.window.showInputBox({
        title: `${title}: ${project.name}`,
        prompt: "Describe what you changed",
        placeHolder: "For example: Fix the login page",
        ignoreFocusOut: true,
        validateInput: (value) => (value.trim() ? undefined : "Write a short description."),
    });
    if (!message?.trim()) {
        return false;
    }
    await commitFiles(project.path, picked.map((item) => item.change.path), message.trim());
    return true;
}

async function confirmRisky(changes: Change[]): Promise<boolean> {
    const risky = changes.filter((change) => change.warning && change.kind !== "deleted");
    return risky.length === 0 || confirm(
        "Some files you selected usually should not be uploaded.",
        risky.slice(0, 8).map((change) => `${change.path}: ${change.warning}`).join("\n"),
        "Include Them Anyway",
    );
}

async function confirm(message: string, detail: string, action: string): Promise<boolean> {
    return (await vscode.window.showWarningMessage(message, { modal: true, detail }, action)) === action;
}

/** Pushes what is committed, after checking it for files that may hold secrets. */
async function pushWithCheck(project: Project, ask: boolean): Promise<string | undefined> {
    const status = await readGitStatus(project.path);
    if (!status.repo || !status.branch || !status.remote) {
        throw new Error(`"${project.name}" is not ready to push. Open it in VS Code to check its branch.`);
    }
    const target = `${status.repo.owner}/${status.repo.name}`;
    if (!(await confirmHistory(project, status.upstream))) {
        return undefined;
    }
    const what = status.upstream ? `${status.ahead} ${status.ahead === 1 ? "commit" : "commits"}` : `the branch "${status.branch}"`;
    if (ask && !(await confirm(`Push ${what} to ${target}?`, "Anyone who can see this repository will see them.", "Push"))) {
        return undefined;
    }
    await push(project, status);
    return `"${project.name}" was pushed to ${target}.`;
}

async function confirmHistory(project: Project, upstream?: string): Promise<boolean> {
    const risky = await riskyInHistory(project.path, upstream);
    return risky.length === 0 || confirm(
        "Commits you are about to upload contain files that may hold passwords or keys.",
        `${risky.slice(0, 8).join("\n")}\n\nDeleting a file does not remove it from earlier commits.`,
        "Upload Anyway",
    );
}

/** Uses VS Code's own Git support, so signing in is handled by VS Code. Never forces. */
async function push(project: Project, status: GitStatus): Promise<void> {
    const extension = vscode.extensions.getExtension<GitExtension>("vscode.git");
    const git = extension && (await extension.activate());
    if (!git?.enabled) {
        throw new Error("VS Code's Git support is turned off. Turn on the git.enabled setting and try again.");
    }
    const repository = await git.getAPI(1).openRepository(vscode.Uri.file(project.path));
    if (!repository || toKey(repository.rootUri.fsPath) !== project.id) {
        throw new Error(`VS Code could not open "${project.name}" as a Git repository. Open the project and push from there.`);
    }
    const { remote = "origin", branch = "", upstream } = status;
    const target = upstream ? `${branch}:${upstream.slice(remote.length + 1)}` : branch;
    try {
        await progress(`Uploading "${project.name}"...`, () => repository.push(remote, target, !upstream));
    } catch (error) {
        const { stderr, message } = error as { stderr?: string; message?: string };
        throw new Error(explain(stderr || message || ""));
    }
}

async function publish(project: Project, status: GitStatus): Promise<string | undefined> {
    const title = `Publish to GitHub: ${project.name}`;
    const visibility = await vscode.window.showQuickPick(
        [
            { label: "$(lock) Private", description: "Only you, and people you invite", isPrivate: true },
            { label: "$(globe) Public", description: "Anyone on the internet can see it", isPrivate: false },
        ],
        { title, placeHolder: "Who can see this project?", ignoreFocusOut: true },
    );
    if (!visibility) {
        return undefined;
    }
    const name = await vscode.window.showInputBox({
        title,
        prompt: "Repository name on GitHub",
        value: toRepoName(path.basename(project.path)),
        ignoreFocusOut: true,
        validateInput: (value) =>
            value && toRepoName(value) === value ? undefined : "Use letters, numbers, dots, dashes and underscores.",
    });
    if (!name) {
        return undefined;
    }
    if (!(await findGitDir(project.path))) {
        const start = "Start Tracking";
        if (!(await confirm(
            `"${project.name}" is not tracked with Git yet.`,
            "DevDock will add a hidden .git folder to the project. Your files are not changed.",
            start,
        ))) {
            return undefined;
        }
        await initRepository(project.path);
    }
    if ((!status.hasCommits || status.state === "dirty") && !(await commit(project, "Publish to GitHub"))) {
        return undefined;
    }
    const current = await readGitStatus(project.path);
    if (!current.branch || !current.hasCommits) {
        throw new Error(`"${project.name}" has no branch to upload. Open it in VS Code to check.`);
    }
    if (!(await confirmHistory(project))) {
        return undefined;
    }

    const session = await vscode.authentication.getSession("github", ["repo"], { createIfNone: true });
    const kind = visibility.isPrivate ? "private" : "PUBLIC";
    if (!(await confirm(
        `Create the ${kind} repository ${session.account.label}/${name} and upload "${project.name}"?`,
        visibility.isPrivate ? "Only you and people you invite can see it." : "Anyone on the internet will be able to see and copy it.",
        "Publish",
    ))) {
        return undefined;
    }
    const repo = await createRepository(session.accessToken, name, visibility.isPrivate);
    await addRemote(project.path, `${repoUrl(repo)}.git`);
    await push(project, { ...current, remote: "origin", upstream: undefined });
    return `"${project.name}" is now on GitHub at ${repo.owner}/${repo.name}.`;
}

async function createRepository(token: string, name: string, isPrivate: boolean): Promise<GitHubRepo> {
    const response = await progress("Creating the repository on GitHub...", () =>
        fetch("https://api.github.com/user/repos", {
            method: "POST",
            headers: {
                Accept: "application/vnd.github+json",
                Authorization: `Bearer ${token}`,
                "Content-Type": "application/json",
                "User-Agent": "DevDock",
                "X-GitHub-Api-Version": "2022-11-28",
            },
            body: JSON.stringify({ name, private: isPrivate }),
            signal: AbortSignal.timeout(30_000),
        }).catch(() => {
            throw new Error("GitHub could not be reached. Check your internet connection and try again.");
        }));
    if (response.status === 422) {
        throw new Error(`GitHub did not accept the name "${name}". You may already have a repository with that name.`);
    }
    if (!response.ok) {
        throw new Error(`GitHub could not create the repository (error ${response.status}).`);
    }
    const created = (await response.json()) as { name: string; owner: { login: string } };
    return { owner: created.owner.login, name: created.name };
}

const progress = <T>(title: string, work: () => Promise<T>): Thenable<T> =>
    vscode.window.withProgress({ location: vscode.ProgressLocation.Notification, title }, work);
