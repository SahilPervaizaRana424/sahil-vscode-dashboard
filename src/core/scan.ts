import * as fs from "fs/promises";
import * as path from "path";

export interface FoundProject {
    name: string;
    path: string;
    isWorkspaceFile: boolean;
}

const IGNORED = new Set([
    "node_modules", "bower_components", "vendor", "venv", "env", "__pycache__",
    "dist", "build", "out", "target", "bin", "obj", "coverage",
    "$recycle.bin", "system volume information",
]);

export const isIgnoredFolder = (name: string): boolean =>
    name.startsWith(".") || IGNORED.has(name.toLowerCase());

const WORKSPACE_FILE = /\.code-workspace$/i;

export function describePath(fullPath: string): FoundProject {
    const base = path.basename(fullPath) || fullPath;
    return {
        name: base.replace(WORKSPACE_FILE, ""),
        path: fullPath,
        isWorkspaceFile: WORKSPACE_FILE.test(base),
    };
}

/** Lists the projects directly inside a folder. Returns undefined if it cannot be read. */
export async function scanLocation(root: string): Promise<FoundProject[] | undefined> {
    let entries;
    try {
        entries = await fs.readdir(root, { withFileTypes: true });
    } catch {
        return undefined;
    }
    const found: FoundProject[] = [];
    for (const entry of entries) {
        const fullPath = path.join(root, entry.name);
        let isFolder = entry.isDirectory();
        if (entry.isSymbolicLink()) {
            isFolder = await fs.stat(fullPath).then((stats) => stats.isDirectory(), () => false);
        }
        if (isFolder ? !isIgnoredFolder(entry.name) : entry.isFile() && WORKSPACE_FILE.test(entry.name)) {
            found.push({ ...describePath(fullPath), isWorkspaceFile: !isFolder });
        }
    }
    return found;
}

const MAX_DEPTH = 3;
const MAX_ENTRIES = 400;

/**
 * Finds the newest file change in a project. A folder's own date does not
 * change when a file inside it is edited. The search is limited to stay fast.
 */
export async function lastActivity(projectPath: string, gitDir?: string): Promise<number> {
    let newest = 0;
    let remaining = MAX_ENTRIES;
    const consider = async (file: string): Promise<void> => {
        try {
            newest = Math.max(newest, (await fs.stat(file)).mtimeMs);
        } catch {
            // The file may have been removed while scanning.
        }
    };
    if (gitDir) {
        await consider(path.join(gitDir, "logs", "HEAD"));
    }
    let level = [projectPath];
    for (let depth = 0; depth < MAX_DEPTH && level.length > 0; depth++) {
        const nextLevel: string[] = [];
        for (const folder of level) {
            if (remaining <= 0) {
                return newest;
            }
            const entries = await fs.readdir(folder, { withFileTypes: true }).catch(() => []);
            for (const entry of entries) {
                if (remaining <= 0) {
                    break;
                }
                const fullPath = path.join(folder, entry.name);
                if (entry.isFile()) {
                    remaining--;
                    await consider(fullPath);
                } else if (entry.isDirectory() && !isIgnoredFolder(entry.name)) {
                    remaining--;
                    nextLevel.push(fullPath);
                }
            }
        }
        level = nextLevel;
    }
    if (newest === 0) {
        await consider(projectPath);
    }
    return newest;
}
