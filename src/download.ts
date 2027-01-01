import * as vscode from "vscode";
import { parseGitHubUrl, type GitHubRepo } from "./core/github";
import { callGitHub, progress, signIn } from "./githubApi";

const PAGE_SIZE = 100;
const MAX_PAGES = 5;

interface ListedRepo {
    name: string;
    owner: { login: string };
    private: boolean;
    description: string | null;
}

const sameRepo = (a: GitHubRepo, b: GitHubRepo): boolean =>
    a.owner.toLowerCase() === b.owner.toLowerCase() && a.name.toLowerCase() === b.name.toLowerCase();

/** Lets the user pick one of their own repositories or paste a link. */
export async function chooseRepository(alreadyHere: GitHubRepo[]): Promise<GitHubRepo | undefined> {
    const title = "Download from GitHub";
    const source = await vscode.window.showQuickPick(
        [
            { label: "$(link) Paste a link", description: "Any public project, or one you can open", mine: false },
            { label: "$(github) Choose from my projects", description: "Signs in with VS Code", mine: true },
        ],
        { title, placeHolder: "Which project do you want?" },
    );
    if (!source) {
        return undefined;
    }
    if (!source.mine) {
        const link = await vscode.window.showInputBox({
            title,
            prompt: "Paste the project's GitHub link",
            placeHolder: "https://github.com/owner/project",
            ignoreFocusOut: true,
            validateInput: (value) => (parseGitHubUrl(value) ? undefined : "Use a link such as https://github.com/owner/project"),
        });
        return link === undefined ? undefined : parseGitHubUrl(link);
    }
    const session = await signIn();
    const repos = await progress("Loading your GitHub projects...", () => listRepositories(session.accessToken));
    const items = repos
        .map((item) => ({ item, repo: { owner: item.owner.login, name: item.name } }))
        .filter(({ repo }) => !alreadyHere.some((other) => sameRepo(other, repo)))
        .map(({ item, repo }) => ({
            label: `$(${item.private ? "lock" : "repo"}) ${repo.name}`,
            description: repo.owner,
            detail: item.description ?? undefined,
            repo,
        }));
    if (items.length === 0) {
        void vscode.window.showInformationMessage("All your GitHub projects are already in DevDock.");
        return undefined;
    }
    const picked = await vscode.window.showQuickPick(items, {
        title,
        placeHolder: "Projects on your GitHub that are not in DevDock",
        matchOnDescription: true,
        matchOnDetail: true,
    });
    return picked?.repo;
}

/** Newest first. Stops after 500, which is plenty to choose from. */
async function listRepositories(token: string): Promise<ListedRepo[]> {
    const repos: ListedRepo[] = [];
    for (let page = 1; page <= MAX_PAGES; page++) {
        const response = await callGitHub(token, `/user/repos?sort=pushed&per_page=${PAGE_SIZE}&page=${page}`);
        if (!response.ok) {
            throw new Error(`GitHub could not list your projects (error ${response.status}).`);
        }
        const found = (await response.json()) as ListedRepo[];
        repos.push(...found);
        if (found.length < PAGE_SIZE) {
            break;
        }
    }
    return repos;
}
