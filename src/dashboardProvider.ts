import * as vscode from "vscode";
import * as fs from "fs";
import * as path from "path";
import * as os from "os";

import {
    RawProject,
    CustomAction,
    Project,
    SortMode,
    SORT_LABELS,
    TAG_PRESETS,
    REMOVE_TAG,
    CUSTOM_TAG,
    PROJECT_LOCATIONS_KEY,
    buildProjectList,
    getCustomActions,
    normalizePath,
    tagColor,
} from "./projectService";
import { renderDashboardHtml } from "./webviewRenderer";

// PROVIDER
// ============================================================

export class SahilHomeProvider
    implements vscode.WebviewViewProvider
{
    constructor(
        private readonly context:
            vscode.ExtensionContext,
    ) {}

    resolveWebviewView(
        webviewView:
            vscode.WebviewView,
    ): void {
        webviewView.webview.options =
            {
                enableScripts:
                    true,
            };

        const refreshHTML =
            () => {
                webviewView.webview.html =
                    this.getHTML();
            };

        webviewView.webview.onDidReceiveMessage(
            async (
                message: unknown,
            ) => {
                if (!isWebviewMessage(message)) {
                    return;
                }

                switch (
                    message.command
                ) {
                    case "openProject": {
                        if (!isExistingPath(message.path)) {
                            vscode.window.showErrorMessage(
                                "This project path no longer exists.",
                            );
                            break;
                        }

                        await recordProjectOpen(
                            this.context,
                            message.path,
                        );

                        await openProject(
                            message.path,
                        );

                        break;
                    }

                    case "openProjectNewWindow": {
                        if (!isExistingPath(message.path)) {
                            vscode.window.showErrorMessage(
                                "This project path no longer exists.",
                            );
                            break;
                        }

                        await recordProjectOpen(
                            this.context,
                            message.path,
                        );

                        await openProject(
                            message.path,
                            true,
                        );

                        break;
                    }

                    case "openTerminal": {
                        if (!isExistingPath(message.path)) {
                            break;
                        }

                        await openTerminal(
                            message.path,
                        );

                        break;
                    }

                    case "runCustomAction": {
                        if (!isExistingPath(message.path)) {
                            break;
                        }

                        await runCustomAction(
                            message.path,
                            message.actionId,
                        );

                        break;
                    }

                    case "revealProject": {
                        revealProject(
                            message.path,
                        );

                        break;
                    }

                    case "copyProjectPath": {
                        await vscode.env.clipboard.writeText(
                            message.path,
                        );

                        vscode.window.showInformationMessage(
                            "Project path copied.",
                        );

                        break;
                    }

                    case "refresh": {
                        refreshHTML();

                        break;
                    }

                    // ------------------------------------------------
                    // ADD LOCATION
                    // ------------------------------------------------

                    case "addLocation": {
                        const picked =
                            await vscode.window.showOpenDialog(
                                {
                                    canSelectFolders:
                                        true,

                                    canSelectFiles:
                                        false,

                                    canSelectMany:
                                        false,

                                    openLabel:
                                        "Add Location",

                                    title:
                                        "Select a folder containing your projects",
                                },
                            );

                        if (
                            picked &&
                            picked.length >
                                0
                        ) {
                            const selectedPath =
                                normalizePath(
                                    picked[0]
                                        .fsPath,
                                );

                            const locations =
                                this.context.globalState.get<
                                    string[]
                                >(
                                    PROJECT_LOCATIONS_KEY,
                                    [],
                                );

                            const exists =
                                locations.some(
                                    (
                                        p,
                                    ) =>
                                        normalizePath(
                                            p,
                                        ) ===
                                        selectedPath,
                                );

                            if (
                                !exists
                            ) {
                                locations.push(
                                    selectedPath,
                                );

                                await this.context.globalState.update(
                                    PROJECT_LOCATIONS_KEY,
                                    locations,
                                );

                                vscode.window.showInformationMessage(
                                    `Added location: ${path.basename(
                                        selectedPath,
                                    )}`,
                                );
                            } else {
                                vscode.window.showInformationMessage(
                                    "This location is already added.",
                                );
                            }

                            refreshHTML();
                        }

                        break;
                    }

                    // ------------------------------------------------
                    // REMOVE LOCATION
                    // ------------------------------------------------

                    case "removeLocation": {
                        const locations =
                            this.context.globalState
                                .get<
                                    string[]
                                >(
                                    PROJECT_LOCATIONS_KEY,
                                    [],
                                )
                                .filter(
                                    (
                                        p,
                                    ) =>
                                        normalizePath(
                                            p,
                                        ) !==
                                        normalizePath(
                                            message.path,
                                        ),
                                );

                        await this.context.globalState.update(
                            PROJECT_LOCATIONS_KEY,
                            locations,
                        );

                        refreshHTML();

                        break;
                    }

                    // ------------------------------------------------
                    // PIN
                    // ------------------------------------------------

                    case "togglePin": {
                        let pinned =
                            this.context.globalState.get<
                                string[]
                            >(
                                "pinnedProjects",
                                [],
                            );

                        pinned =
                            pinned.includes(
                                message.path,
                            )
                                ? pinned.filter(
                                      (
                                          p,
                                      ) =>
                                          p !==
                                          message.path,
                                  )
                                : [
                                      ...pinned,
                                      message.path,
                                  ];

                        await this.context.globalState.update(
                            "pinnedProjects",
                            pinned,
                        );

                        refreshHTML();

                        break;
                    }

                    // ------------------------------------------------
                    // SORT
                    // ------------------------------------------------

                    case "setSortMode": {
                        const allowed:
                            SortMode[] =
                            [
                                "smart",
                                "name",
                                "modified",
                            ];

                        const mode =
                            allowed.includes(
                                message.mode as SortMode,
                            )
                                ? message.mode as SortMode
                                : "smart";

                        await this.context.globalState.update(
                            "sortMode",
                            mode,
                        );

                        refreshHTML();

                        break;
                    }

                    // ------------------------------------------------
                    // TAG
                    // ------------------------------------------------

                    case "setTag": {
                        const picked =
                            await vscode.window.showQuickPick(
                                [
                                    ...TAG_PRESETS.map(
                                        (
                                            t,
                                        ) => ({
                                            label:
                                                t,
                                            value:
                                                t,
                                        }),
                                    ),

                                    {
                                        label:
                                            "$(edit) Custom tag…",
                                        value:
                                            CUSTOM_TAG,
                                    },

                                    {
                                        label:
                                            "$(circle-slash) Remove tag",
                                        value:
                                            REMOVE_TAG,
                                    },
                                ],
                                {
                                    placeHolder:
                                        "Tag this project",
                                },
                            );

                        if (!picked) {
                            break;
                        }

                        const tags =
                            this.context.globalState.get<
                                Record<
                                    string,
                                    string
                                >
                            >(
                                "projectTags",
                                {},
                            );

                        if (
                            picked.value ===
                            REMOVE_TAG
                        ) {
                            delete tags[
                                message.path
                            ];
                        } else if (
                            picked.value ===
                            CUSTOM_TAG
                        ) {
                            const custom =
                                await vscode.window.showInputBox(
                                    {
                                        prompt:
                                            "Custom tag name",

                                        placeHolder:
                                            "e.g. University",
                                    },
                                );

                            if (
                                !custom?.trim()
                            ) {
                                break;
                            }

                            tags[
                                message.path
                            ] =
                                custom.trim();
                        } else {
                            tags[
                                message.path
                            ] =
                                picked.value;
                        }

                        await this.context.globalState.update(
                            "projectTags",
                            tags,
                        );

                        refreshHTML();

                        break;
                    }
                }
            },
        );

        webviewView.onDidChangeVisibility(
            () => {
                if (
                    webviewView.visible
                ) {
                    refreshHTML();
                }
            },
        );

        refreshHTML();
    }

    // ============================================================
    // HTML
    // ============================================================

    private getHTML(): string {
        return renderDashboardHtml(this.context);
    }
}

// ============================================================
// RECORD PROJECT OPEN
// ============================================================

async function recordProjectOpen(
    context:
        vscode.ExtensionContext,
    projectPath: string,
): Promise<void> {
    const recent =
        context.globalState.get<
            Record<string, number>
        >(
            "recentProjects",
            {},
        );

    recent[
        projectPath
    ] = Date.now();

    await context.globalState.update(
        "recentProjects",
        recent,
    );

    const counts =
        context.globalState.get<
            Record<string, number>
        >(
            "openCounts",
            {},
        );

    counts[
        projectPath
    ] =
        (
            counts[
                projectPath
            ] || 0
        ) + 1;

    await context.globalState.update(
        "openCounts",
        counts,
    );
}

// ============================================================
// OPEN PROJECT
// ============================================================

async function openProject(
    projectPath: string,
    newWindow = false,
): Promise<void> {
    try {
        if (
            !fs.existsSync(
                projectPath,
            )
        ) {
            vscode.window.showErrorMessage(
                "Project does not exist: " +
                    projectPath,
            );

            return;
        }

        const stats =
            fs.statSync(
                projectPath,
            );

        const isWorkspaceFile =
            stats.isFile() &&
            projectPath.toLowerCase().endsWith(".code-workspace");

        if (!stats.isDirectory() && !isWorkspaceFile) {
            vscode.window.showErrorMessage(
                "This project path is not a folder or workspace file.",
            );

            return;
        }

        await vscode.commands.executeCommand(
            "vscode.openFolder",
            vscode.Uri.file(projectPath),
            {
                forceNewWindow:
                    newWindow,

                forceReuseWindow:
                    !newWindow,
            },
        );
    } catch (error) {
        const msg =
            error instanceof Error
                ? error.message
                : String(error);

        vscode.window.showErrorMessage(
            "Could not open project: " +
                msg,
        );
    }
}

// ============================================================
// OPEN TERMINAL
// ============================================================

async function openTerminal(
    projectPath: string,
): Promise<void> {
    try {
        if (
            !fs.existsSync(
                projectPath,
            )
        ) {
            vscode.window.showErrorMessage(
                "Project does not exist: " +
                    projectPath,
            );

            return;
        }

        const stats =
            fs.statSync(
                projectPath,
            );

        const terminalPath =
            stats.isDirectory()
                ? projectPath
                : path.dirname(
                      projectPath,
                  );

        const terminal =
            vscode.window.createTerminal(
                {
                    name: `Sahil Dashboard: ${path.basename(
                        terminalPath,
                    )}`,

                    cwd: terminalPath,
                },
            );

        terminal.show();
    } catch (error) {
        const msg =
            error instanceof Error
                ? error.message
                : String(error);

        vscode.window.showErrorMessage(
            "Could not open terminal: " +
                msg,
        );
    }
}

// ============================================================
// CUSTOM ACTIONS
// ============================================================

async function runCustomAction(
    projectPath: string,
    actionId: string,
): Promise<void> {
    const index = Number.parseInt(actionId, 10);
    const action = getCustomActions()[index];

    if (!action) {
        vscode.window.showErrorMessage("Custom action was not found.");
        return;
    }

    const stats = fs.statSync(projectPath);
    const cwd = stats.isDirectory() ? projectPath : path.dirname(projectPath);
    const terminal = vscode.window.createTerminal({
        name: `Sahil Dashboard: ${action.label}`,
        cwd,
    });

    terminal.show();
    terminal.sendText(action.command, true);
}

// ============================================================
// REVEAL PROJECT
// ============================================================

function revealProject(
    projectPath: string,
): void {
    try {
        if (
            !fs.existsSync(
                projectPath,
            )
        ) {
            vscode.window.showErrorMessage(
                "Project does not exist: " +
                    projectPath,
            );

            return;
        }

        vscode.commands.executeCommand(
            "revealFileInOS",
            vscode.Uri.file(
                projectPath,
            ),
        );
    } catch (error) {
        const msg =
            error instanceof Error
                ? error.message
                : String(error);

        vscode.window.showErrorMessage(
            "Could not reveal project: " +
                msg,
        );
    }
}

// ============================================================
// WEBVIEW MESSAGE VALIDATION
// ============================================================

type WebviewMessage = {
    command: string;
    path: string;
    mode: string;
    actionId: string;
};

function isWebviewMessage(
    value: unknown,
): value is WebviewMessage {
    if (!value || typeof value !== "object") {
        return false;
    }

    const message = value as Record<string, unknown>;
    if (typeof message.command !== "string") {
        return false;
    }

    if (message.path !== undefined && typeof message.path !== "string") {
        return false;
    }

    if (message.mode !== undefined && typeof message.mode !== "string") {
        return false;
    }

    if (message.actionId !== undefined && typeof message.actionId !== "string") {
        return false;
    }

    return true;
}

function isExistingPath(
    projectPath: string | undefined,
): projectPath is string {
    return Boolean(
        projectPath &&
        fs.existsSync(normalizePath(projectPath)),
    );
}

