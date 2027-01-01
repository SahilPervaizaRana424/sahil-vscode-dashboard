import * as vscode from "vscode";

/** Asks VS Code for the user's GitHub sign-in. DevDock never sees a password and never saves the token. */
export const signIn = (): Thenable<vscode.AuthenticationSession> =>
    vscode.authentication.getSession("github", ["repo"], { createIfNone: true });

/** Sends one request to GitHub. The caller checks the response status. */
export async function callGitHub(token: string, address: string, body?: object): Promise<Response> {
    try {
        return await fetch(`https://api.github.com${address}`, {
            method: body ? "POST" : "GET",
            headers: {
                Accept: "application/vnd.github+json",
                Authorization: `Bearer ${token}`,
                "User-Agent": "DevDock",
                "X-GitHub-Api-Version": "2022-11-28",
                ...(body && { "Content-Type": "application/json" }),
            },
            body: body && JSON.stringify(body),
            signal: AbortSignal.timeout(30_000),
        });
    } catch {
        throw new Error("GitHub could not be reached. Check your internet connection and try again.");
    }
}

export const progress = <T>(title: string, work: () => Promise<T>): Thenable<T> =>
    vscode.window.withProgress({ location: vscode.ProgressLocation.Notification, title }, work);
