import type { GitStatus } from "./git";

export interface GitHubRepo {
    owner: string;
    name: string;
}

/** Reads owner and name from a GitHub address. Anything else, such as another site, gives undefined. */
export function parseGitHubUrl(value: string): GitHubRepo | undefined {
    const match =
        /^(?:https?:\/\/(?:[^@/\s]+@)?(?:www\.)?github\.com\/|ssh:\/\/git@github\.com(?::\d+)?\/|git@github\.com:)([\w-]+)\/([\w.-]+?)(?:\.git)?(?:\/.*)?$/i
            .exec(value.trim());
    if (!match || match[1].startsWith("-") || /^\.+$/.test(match[2])) {
        return undefined;
    }
    return { owner: match[1], name: match[2] };
}

export const repoUrl = (repo: GitHubRepo): string => `https://github.com/${repo.owner}/${repo.name}`;

/** Turns a folder name into a name GitHub accepts. */
export const toRepoName = (folder: string): string =>
    folder.trim().replace(/[^\w.-]+/g, "-").replace(/^[-.]+|[-.]+$/g, "").slice(0, 100) || "my-project";

/** What comparing with GitHub over the internet found. Only known after the user asks for a check. */
export type RemoteCheck = "same" | "behind" | "newer" | "missing" | "unreachable";

export type SyncAction = "publish" | "commitPush" | "push";

/** The one upload button a project needs, if any. */
export function syncAction(status: GitStatus | undefined): SyncAction | undefined {
    if (!status || status.state === "unknown") {
        return undefined;
    }
    if (status.hosting === "local") {
        return "publish";
    }
    if (status.hosting !== "github" || !status.branch || status.behind > 0) {
        return undefined;
    }
    if (status.state === "dirty") {
        return "commitPush";
    }
    return status.hasCommits && (status.ahead > 0 || !status.upstream) ? "push" : undefined;
}
