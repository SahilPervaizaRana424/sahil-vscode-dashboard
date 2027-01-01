import { randomBytes } from "crypto";
import * as os from "os";
import * as vscode from "vscode";
import { customActions } from "./config";
import { syncAction } from "./core/github";
import { displayPath } from "./core/paths";
import { isSortMode } from "./core/sort";
import { suggestFolders, type ProjectList } from "./projects";
import type { Store } from "./store";

const STALE_AFTER_MS = 30_000;
const SEND_DELAY_MS = 60;

/** Commands the page may ask for. Anything else is ignored. */
const PAGE_COMMANDS = new Set([
    "addProject", "addLocation", "newProject", "addCurrentFolder", "showHidden", "settings", "checkGitHub", "download",
]);
const PROJECT_COMMANDS = new Set(["click", "openNew", "tag", "pin", "unpin", "upload", "note"]);

export class Sidebar implements vscode.WebviewViewProvider {
    private view: vscode.WebviewView | undefined;
    private loaded = false;
    private lastRefresh = 0;
    private sendTimer: NodeJS.Timeout | undefined;
    private suggestions: Array<{ path: string; count: number }> = [];

    constructor(
        private readonly extensionUri: vscode.Uri,
        private readonly projects: ProjectList,
        private readonly store: Store,
        private readonly log: vscode.LogOutputChannel,
    ) {}

    resolveWebviewView(view: vscode.WebviewView): void {
        this.view = view;
        const media = vscode.Uri.joinPath(this.extensionUri, "media");
        view.webview.options = { enableScripts: true, localResourceRoots: [media] };
        view.webview.onDidReceiveMessage((message: unknown) => this.receive(message));
        view.onDidChangeVisibility(() => {
            if (view.visible && Date.now() - this.lastRefresh > STALE_AFTER_MS) {
                void this.refresh();
            }
        });
        view.onDidDispose(() => {
            this.view = undefined;
        });
        view.webview.html = pageHtml(view.webview, media);
    }

    async refresh(): Promise<void> {
        this.lastRefresh = Date.now();
        try {
            await this.projects.refresh(() => {
                this.loaded = true;
                this.update();
            });
            const isNew = this.projects.locations.length === 0 && this.projects.all().length === 0;
            this.suggestions = isNew ? await suggestFolders(os.homedir()) : [];
        } catch (error) {
            this.log.error("Could not refresh projects", error as Error);
            this.loaded = true;
        }
        this.update();
    }

    /** Sends the current list. Quick changes are grouped into one message. */
    update(): void {
        this.sendTimer ??= setTimeout(() => {
            this.sendTimer = undefined;
            void this.view?.webview.postMessage(this.state());
        }, SEND_DELAY_MS);
    }

    private state(): object {
        return {
            type: "state",
            loaded: this.loaded,
            sort: this.store.sort,
            hidden: this.projects.hidden().length,
            canAddCurrent: Boolean(vscode.workspace.workspaceFolders?.length),
            actions: vscode.workspace.isTrusted ? customActions() : [],
            suggestions: this.suggestions.map((item) => ({ ...item, label: displayPath(item.path) })),
            locations: this.projects.locations.map((item) => ({ ...item, label: displayPath(item.path) })),
            projects: this.projects.all().map((project) => ({
                id: project.id,
                name: project.name,
                path: displayPath(project.path),
                manual: project.manual,
                pinned: project.pinned,
                tag: project.tag,
                note: project.note,
                activity: project.activity,
                ready: Boolean(project.details),
                kind: project.details?.kind,
                branch: project.details?.branch,
                git: project.details?.git && {
                    state: project.details.git.state,
                    hosting: project.details.git.hosting,
                    ahead: project.details.git.ahead,
                    behind: project.details.git.behind,
                    uploaded: Boolean(project.details.git.upstream),
                    online: project.details.online,
                },
                sync: vscode.workspace.isTrusted && !project.isWorkspaceFile && project.details?.online !== "newer"
                    ? syncAction(project.details?.git)
                    : undefined,
                tips: project.details?.tips ?? [],
            })),
        };
    }

    private async receive(message: unknown): Promise<void> {
        if (!message || typeof message !== "object") {
            return;
        }
        const { type, id, value } = message as Record<string, unknown>;
        if (type === "ready") {
            await this.refresh();
        } else if (type === "sort" && isSortMode(value)) {
            await this.store.setSort(value);
            this.update();
        } else if (type === "command" && typeof value === "string" && PAGE_COMMANDS.has(value)) {
            await vscode.commands.executeCommand(`devdock.${value}`);
        } else if (type === "project" && typeof value === "string" && PROJECT_COMMANDS.has(value)) {
            await vscode.commands.executeCommand(`devdock.item.${value}`, { id });
        } else if (type === "action" && Number.isInteger(value)) {
            await vscode.commands.executeCommand("devdock.item.runAction", { id, index: value });
        } else if (type === "useSuggestion" && this.suggestions.some((item) => item.path === value)) {
            await this.store.addLocation(value as string);
            await this.refresh();
        } else if (type === "removeLocation" && typeof value === "string") {
            await this.store.removeLocation(value);
            await this.refresh();
        }
    }
}

function pageHtml(webview: vscode.Webview, media: vscode.Uri): string {
    const file = (name: string): vscode.Uri => webview.asWebviewUri(vscode.Uri.joinPath(media, name));
    const nonce = randomBytes(16).toString("base64");
    const policy = [
        "default-src 'none'",
        `style-src ${webview.cspSource}`,
        `font-src ${webview.cspSource}`,
        `script-src 'nonce-${nonce}'`,
    ].join("; ");
    return `<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta http-equiv="Content-Security-Policy" content="${policy}">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <link rel="stylesheet" href="${file("codicon.css")}">
    <link rel="stylesheet" href="${file("main.css")}">
    <title>DevDock</title>
</head>
<body>
    <div id="app"></div>
    <div id="status" class="visually-hidden" role="status"></div>
    <script nonce="${nonce}" src="${file("main.js")}"></script>
</body>
</html>`;
}
