import * as fs from "fs/promises";
import * as os from "os";
import * as path from "path";
import * as vscode from "vscode";
import { configuredFolders, customActions, opensInNewWindow } from "./config";
import { looksLikeProject } from "./core/detect";
import { cloneRepository } from "./core/clone";
import { repoUrl } from "./core/github";
import { displayPath, toKey, validateFolderName } from "./core/paths";
import { chooseRepository } from "./download";
import { progress } from "./githubApi";
import { ProjectList, type Project } from "./projects";
import { Sidebar } from "./sidebar";
import { Store, SYNCED_KEYS } from "./store";
import { uploadProject } from "./upload";

const TAGS = ["University", "Work", "Freelance", "Personal", "Learning"];
const MAX_TAG_LENGTH = 24;
const MAX_NOTE_LENGTH = 200;

export async function activate(context: vscode.ExtensionContext): Promise<void> {
    const log = vscode.window.createOutputChannel("DevDock", { log: true });
    const store = new Store(context.globalState);
    context.globalState.setKeysForSync(SYNCED_KEYS);
    await store.migrate(configuredFolders().length > 0);

    const projects = new ProjectList(store);
    const sidebar = new Sidebar(context.extensionUri, projects, store, log);
    const terminals = new Map<string, vscode.Terminal>();

    const command = (name: string, run: (argument?: unknown) => unknown): void => {
        context.subscriptions.push(
            vscode.commands.registerCommand(`devdock.${name}`, async (argument?: unknown) => {
                try {
                    await run(argument);
                } catch (error) {
                    log.error(`Command ${name} failed`, error as Error);
                    const reason = error instanceof Error ? error.message : String(error);
                    void vscode.window.showErrorMessage(`DevDock: ${reason}`);
                }
            }),
        );
    };

    /** Registers a command that only runs for a project DevDock currently lists. */
    const itemCommand = (
        name: string,
        run: (project: Project, argument: { index?: unknown }) => unknown,
    ): void =>
        command(`item.${name}`, (argument) => {
            const target = (argument ?? {}) as { id?: unknown; index?: unknown };
            const project = projects.get(target.id);
            return project && run(project, target);
        });

    const open = async (project: Project, newWindow: boolean): Promise<void> => {
        if (!(await exists(project.path))) {
            await sidebar.refresh();
            throw new Error(`"${project.name}" was moved or deleted.`);
        }
        if (isOpenHere(project)) {
            void vscode.window.showInformationMessage(`"${project.name}" is already open in this window.`);
            return;
        }
        await store.recordOpen(project.path);
        await vscode.commands.executeCommand("vscode.openFolder", vscode.Uri.file(project.path), {
            forceNewWindow: newWindow,
            forceReuseWindow: !newWindow,
        });
        sidebar.update();
    };

    const folderOf = (project: Project): string =>
        project.isWorkspaceFile ? path.dirname(project.path) : project.path;

    context.subscriptions.push(
        log,
        vscode.window.registerWebviewViewProvider("devdock.projects", sidebar),
        vscode.workspace.onDidGrantWorkspaceTrust(() => sidebar.refresh()),
        vscode.workspace.onDidChangeConfiguration((event) => {
            if (event.affectsConfiguration("devdock") || event.affectsConfiguration("sahilDashboard")) {
                void sidebar.refresh();
            }
        }),
        vscode.window.onDidCloseTerminal((closed) => {
            for (const [id, terminal] of terminals) {
                if (terminal === closed) {
                    terminals.delete(id);
                }
            }
        }),
    );

    command("open", () => vscode.commands.executeCommand("devdock.projects.focus"));
    command("refresh", () => sidebar.refresh());
    command("settings", () =>
        vscode.commands.executeCommand("workbench.action.openSettings", `@ext:${context.extension.id}`));

    command("quickOpen", async () => {
        if (projects.all().length === 0) {
            await sidebar.refresh();
        }
        const list = projects.all();
        if (list.length === 0) {
            await vscode.commands.executeCommand("devdock.open");
            return;
        }
        const picked = await vscode.window.showQuickPick(
            list.map((project) => ({
                label: `$(${project.isWorkspaceFile ? "multiple-windows" : "folder"}) ${project.name}`,
                description: [project.tag, project.details?.branch].filter(Boolean).join(" · "),
                detail: [displayPath(project.path), project.note && `Next: ${project.note}`].filter(Boolean).join(" · "),
                project,
            })),
            { placeHolder: "Search your projects", matchOnDescription: true, matchOnDetail: true },
        );
        if (picked) {
            await open(picked.project, opensInNewWindow());
        }
    });

    command("addProject", async () => {
        const folder = await pickFolder("Choose one project", "Add Project");
        if (folder) {
            await addSingle(folder);
        }
    });

    command("addCurrentFolder", async () => {
        const folders = vscode.workspace.workspaceFolders ?? [];
        for (const folder of folders.filter((item) => item.uri.scheme === "file")) {
            await addSingle(folder.uri.fsPath);
        }
    });

    const addSingle = async (folder: string): Promise<void> => {
        await store.setHidden(folder, false);
        const added = await store.addSingle(folder);
        await sidebar.refresh();
        if (!added) {
            void vscode.window.showInformationMessage(`"${path.basename(folder)}" is already in DevDock.`);
        }
    };

    command("addLocation", async () => {
        const folder = await pickFolder("Choose a folder that holds your projects", "Add Folder");
        if (!folder) {
            return;
        }
        if (looksLikeProject(await fs.readdir(folder))) {
            const asProject = "Add as One Project";
            const asFolder = "List Folders Inside";
            const choice = await vscode.window.showInformationMessage(
                `"${path.basename(folder)}" looks like a project. How should DevDock add it?`,
                { modal: true },
                asProject,
                asFolder,
            );
            if (!choice) {
                return;
            }
            if (choice === asProject) {
                await addSingle(folder);
                return;
            }
        }
        const configured = configuredFolders().some((item) => toKey(item) === toKey(folder));
        const added = !configured && (await store.addLocation(folder));
        await sidebar.refresh();
        if (!added) {
            void vscode.window.showInformationMessage(`"${path.basename(folder)}" is already in DevDock.`);
        }
    });

    command("newProject", async () => {
        const parent = await pickParent(projects, "Create New Project");
        if (!parent) {
            return;
        }
        const name = await vscode.window.showInputBox({
            title: "Create New Project",
            prompt: `A new folder will be created in ${displayPath(parent)}`,
            placeHolder: "my-first-project",
            validateInput: async (value) =>
                validateFolderName(value) ??
                ((await exists(path.join(parent, value.trim()))) ? "This folder already exists." : undefined),
        });
        if (!name) {
            return;
        }
        const folder = path.join(parent, name.trim());
        await fs.mkdir(parent, { recursive: true });
        await fs.mkdir(folder);
        await listAndOffer(folder, `Created "${name.trim()}".`);
    });

    /** Makes sure a new folder is listed, then offers to open it. */
    const listAndOffer = async (folder: string, message: string): Promise<void> => {
        const parent = toKey(path.dirname(folder));
        await store.setHidden(folder, false);
        if (![...configuredFolders(), ...store.locations].some((item) => toKey(item) === parent)) {
            await store.addSingle(folder);
        }
        await sidebar.refresh();
        const choice = await vscode.window.showInformationMessage(message, "Open", "Open in New Window");
        const project = projects.get(toKey(folder));
        if (choice && project) {
            await open(project, choice === "Open in New Window");
        }
    };

    command("download", async () => {
        const alreadyHere = projects.all().flatMap((project) => project.details?.git?.repo ?? []);
        const repo = await chooseRepository(alreadyHere);
        const parent = repo && (await pickParent(projects, "Download from GitHub"));
        if (!repo || !parent) {
            return;
        }
        const name = await vscode.window.showInputBox({
            title: "Download from GitHub",
            prompt: `Folder name in ${displayPath(parent)}`,
            value: repo.name,
            ignoreFocusOut: true,
            validateInput: async (value) =>
                validateFolderName(value) ??
                ((await exists(path.join(parent, value.trim()))) ? "This folder already exists. Choose another name." : undefined),
        });
        if (!name) {
            return;
        }
        const folder = path.join(parent, name.trim());
        await fs.mkdir(parent, { recursive: true });
        await progress(`Downloading "${repo.name}"...`, () => cloneRepository(repo, parent, folder));
        await listAndOffer(folder, `Downloaded "${repo.name}". Only open and run projects from people you trust.`);
    });

    command("showHidden", async () => {
        const removed = projects.hidden();
        if (removed.length === 0) {
            void vscode.window.showInformationMessage(
                "There are no removed projects to bring back. To add a folder yourself, choose Add Project.",
            );
            return;
        }
        const picked = await vscode.window.showQuickPick(
            removed.map(({ name, path: folder }) => ({ label: name, description: displayPath(folder), folder })),
            { title: "Bring Back Removed Projects", placeHolder: "Choose projects to show again", canPickMany: true },
        );
        for (const { folder } of picked ?? []) {
            await store.setHidden(folder, false);
        }
        sidebar.update();
    });

    command("checkGitHub", () =>
        vscode.window.withProgress(
            { location: { viewId: "devdock.projects" } },
            async () => {
                await sidebar.refresh();
                const failed = await projects.checkOnline(() => sidebar.update());
                sidebar.update();
                if (failed) {
                    void vscode.window.showWarningMessage(
                        `DevDock could not check ${failed} ${failed === 1 ? "project" : "projects"} on GitHub. ` +
                        "Check your internet connection, or whether you still have access.",
                    );
                } else {
                    vscode.window.setStatusBarMessage("$(check) Compared with GitHub", 3000);
                }
            },
        ));
    const uploading = new Set<string>();
    itemCommand("upload", async (project) => {
        if (uploading.has(project.id) || project.isWorkspaceFile) {
            return;
        }
        if (!vscode.workspace.isTrusted) {
            throw new Error("Trust this window before uploading projects.");
        }
        uploading.add(project.id);
        try {
            const message = await uploadProject(project);
            if (message) {
                void vscode.window.showInformationMessage(message, "Open on GitHub").then((choice) =>
                    choice && vscode.commands.executeCommand("devdock.item.openGitHub", { id: project.id }));
            }
        } finally {
            uploading.delete(project.id);
            await sidebar.refresh();
        }
    });
    itemCommand("openGitHub", (project) => {
        const repo = project.details?.git?.repo;
        return repo && vscode.env.openExternal(vscode.Uri.parse(repoUrl(repo)));
    });

    itemCommand("click", (project) => open(project, opensInNewWindow()));
    itemCommand("open", (project) => open(project, false));
    itemCommand("openNew", (project) => open(project, true));
    itemCommand("reveal", (project) =>
        vscode.commands.executeCommand("revealFileInOS", vscode.Uri.file(project.path)));
    itemCommand("copyPath", async (project) => {
        await vscode.env.clipboard.writeText(project.path);
        vscode.window.setStatusBarMessage("$(check) Path copied", 2500);
    });
    itemCommand("terminal", (project) => {
        let terminal = terminals.get(project.id);
        if (!terminal || terminal.exitStatus) {
            terminal = vscode.window.createTerminal({ name: project.name, cwd: folderOf(project) });
            terminals.set(project.id, terminal);
        }
        terminal.show();
    });
    itemCommand("runAction", (project, { index }) => {
        const action = vscode.workspace.isTrusted ? customActions()[Number(index)] : undefined;
        if (action) {
            const terminal = vscode.window.createTerminal({
                name: `${action.label}: ${project.name}`,
                cwd: folderOf(project),
            });
            terminal.show();
            terminal.sendText(action.command);
        }
    });

    const setPinned = async (project: Project, pinned: boolean): Promise<void> => {
        await store.setPinned(project.path, pinned);
        sidebar.update();
    };
    itemCommand("pin", (project) => setPinned(project, true));
    itemCommand("unpin", (project) => setPinned(project, false));

    itemCommand("tag", async (project) => {
        const tag = await pickTag(project, [...new Set([...TAGS, ...store.tags.values()])]);
        if (tag !== undefined) {
            await store.setTag(project.path, tag || undefined);
            sidebar.update();
        }
    });

    itemCommand("note", async (project) => {
        const note = await vscode.window.showInputBox({
            title: `Next Step: ${project.name}`,
            prompt: "What should you do next? Leave it empty to remove the note.",
            placeHolder: "For example: Fix the login page",
            value: project.note,
            ignoreFocusOut: true,
            validateInput: (value) =>
                value.trim().length > MAX_NOTE_LENGTH ? `Use up to ${MAX_NOTE_LENGTH} characters.` : undefined,
        });
        if (note !== undefined) {
            await store.setNote(project.path, note.trim() || undefined);
            sidebar.update();
        }
    });

    /** Takes a project off the list. Its folder and files are never touched. */
    itemCommand("remove", async (project) => {
        if (project.manual) {
            await store.removeSingle(project.path);
            await sidebar.refresh();
        }
        // Projects inside a listed folder would come back, so DevDock remembers to leave them out.
        const hide = Boolean(projects.get(project.id));
        if (hide) {
            await store.setHidden(project.path, true);
            sidebar.update();
        }
        const choice = await vscode.window.showInformationMessage(
            `"${project.name}" was removed from the DevDock list. The folder is still on your computer.`, "Undo",
        );
        if (choice === "Undo") {
            if (hide) {
                await store.setHidden(project.path, false);
            }
            if (project.manual) {
                await store.addSingle(project.path);
            }
            await sidebar.refresh();
        }
    });
}

/** True when this window already shows the project, so there is nothing to open. */
function isOpenHere(project: Project): boolean {
    const { workspaceFile, workspaceFolders } = vscode.workspace;
    const current = workspaceFile ?? (workspaceFolders?.length === 1 ? workspaceFolders[0].uri : undefined);
    return current?.scheme === "file" && toKey(current.fsPath) === project.id;
}

const exists = (target: string): Promise<boolean> => fs.access(target).then(() => true, () => false);

async function pickFolder(title: string, openLabel: string): Promise<string | undefined> {
    const picked = await vscode.window.showOpenDialog({
        canSelectFolders: true,
        canSelectFiles: false,
        canSelectMany: false,
        title,
        openLabel,
    });
    return picked?.[0].fsPath;
}

/** Chooses where a new project goes. Offers ~/Projects, which may not exist yet. */
async function pickParent(projects: ProjectList, title: string): Promise<string | undefined> {
    const folders = projects.locations.filter((item) => !item.missing).map((item) => item.path);
    const suggested = path.join(os.homedir(), "Projects");
    const isNew = !(await exists(suggested));
    if (!folders.some((folder) => toKey(folder) === toKey(suggested))) {
        folders.push(suggested);
    }
    const picked = await vscode.window.showQuickPick(
        [
            ...folders.map((folder) => ({
                label: `$(folder) ${displayPath(folder)}`,
                description: folder === suggested && isNew ? "will be created" : "",
                folder: folder as string | undefined,
            })),
            { label: "$(folder-opened) Choose another folder...", description: "", folder: undefined },
        ],
        { title, placeHolder: "Where should the project go?" },
    );
    return picked && (picked.folder ?? pickFolder("Choose where the project should go", "Choose"));
}

/** Returns a tag, an empty string to remove it, or undefined when cancelled. */
async function pickTag(project: Project, known: string[]): Promise<string | undefined> {
    const picked = await vscode.window.showQuickPick(
        [
            ...known.map((tag) => ({ label: tag, description: tag === project.tag ? "current" : "", value: tag })),
            { label: "$(add) New tag...", description: "", value: undefined },
            ...(project.tag ? [{ label: "$(close) Remove tag", description: "", value: "" }] : []),
        ],
        { title: `Tag "${project.name}"`, placeHolder: "Choose a tag" },
    );
    if (!picked || picked.value !== undefined) {
        return picked?.value;
    }
    const custom = await vscode.window.showInputBox({
        title: "New Tag",
        placeHolder: "For example: Final year project",
        validateInput: (value) =>
            value.trim().length === 0 || value.trim().length > MAX_TAG_LENGTH
                ? `Use 1 to ${MAX_TAG_LENGTH} characters.`
                : undefined,
    });
    return custom?.trim();
}
