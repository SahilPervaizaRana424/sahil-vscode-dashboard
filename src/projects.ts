import * as fs from "fs/promises";
import * as path from "path";
import { checkGitChanges, configuredFolders, showTips } from "./config";
import { forEachLimit } from "./core/async";
import { detectKind, FOLDER_KIND, suggestTips, WORKSPACE_KIND, type ProjectKind } from "./core/detect";
import { findGitDir, readBranch, checkRemote, NOT_A_REPO, readGitStatus, type GitStatus } from "./core/git";
import type { RemoteCheck } from "./core/github";
import { toKey } from "./core/paths";
import { describePath, lastActivity, scanLocation, type FoundProject } from "./core/scan";
import { sortProjects } from "./core/sort";
import type { Store } from "./store";

/** Facts read from disk. They are kept in memory, so pinning or sorting is instant. */
interface Details {
    kind: ProjectKind;
    branch?: string;
    git?: GitStatus;
    online?: RemoteCheck;
    tips: string[];
    activity: number;
}

export interface Project extends FoundProject {
    id: string;
    manual: boolean;
    pinned: boolean;
    tag?: string;
    note?: string;
    lastOpened: number;
    activity: number;
    details?: Details;
}

export interface Location {
    path: string;
    source: "sidebar" | "settings";
    missing: boolean;
}

interface Entry extends FoundProject {
    manual: boolean;
}

const PARALLEL_CHECKS = 4;

export class ProjectList {
    private entries = new Map<string, Entry>();
    private readonly details = new Map<string, Details>();
    private scanNumber = 0;
    locations: Location[] = [];

    constructor(private readonly store: Store) {}

    /** Projects the user took off the list whose folders are still there. */
    hidden(): { name: string; path: string }[] {
        const hidden = this.store.hidden;
        return [...this.entries].filter(([id]) => hidden.has(id)).map(([, { name, path }]) => ({ name, path }));
    }

    get(id: unknown): Project | undefined {
        return typeof id === "string" ? this.all().find((project) => project.id === id) : undefined;
    }

    all(): Project[] {
        const { pinned, hidden, tags, notes, recent } = this.store;
        const projects = [...this.entries]
            .filter(([id]) => !hidden.has(id))
            .map(([id, entry]): Project => {
                const details = this.details.get(id);
                return {
                    ...entry,
                    id,
                    pinned: pinned.has(id),
                    tag: tags.get(id),
                    note: notes.get(id),
                    lastOpened: recent.get(id) ?? 0,
                    activity: details?.activity ?? 0,
                    details,
                };
            });
        return sortProjects(projects, this.store.sort);
    }

    /** Asks GitHub about every project that is there. Returns how many could not be checked. */
    async checkOnline(changed: () => void): Promise<number> {
        let failed = 0;
        await forEachLimit([...this.details], PARALLEL_CHECKS, async ([id, details]) => {
            const project = this.entries.get(id);
            if (project && details.git?.hosting === "github") {
                details.online = await checkRemote(project.path, details.git);
                failed += details.online === "unreachable" ? 1 : 0;
                changed();
            }
        });
        return failed;
    }

    /** Lists projects first, then fills in details. Calls `changed` as they arrive. */
    async refresh(changed: () => void): Promise<void> {
        const scan = ++this.scanNumber;
        const sources = new Map<string, Location>();
        for (const folder of configuredFolders()) {
            sources.set(toKey(folder), { path: folder, source: "settings", missing: false });
        }
        for (const folder of this.store.locations) {
            if (!sources.has(toKey(folder))) {
                sources.set(toKey(folder), { path: folder, source: "sidebar", missing: false });
            }
        }

        const entries = new Map<string, Entry>();
        for (const single of this.store.singles) {
            if (await fs.access(single).then(() => true, () => false)) {
                entries.set(toKey(single), { ...describePath(single), manual: true });
            }
        }
        for (const location of sources.values()) {
            const found = await scanLocation(location.path);
            location.missing = found === undefined;
            for (const project of found ?? []) {
                const id = toKey(project.path);
                if (!entries.has(id)) {
                    entries.set(id, { ...project, manual: false });
                }
            }
        }
        if (scan !== this.scanNumber) {
            return;
        }
        this.locations = [...sources.values()];
        this.entries = entries;
        for (const id of this.details.keys()) {
            if (!entries.has(id)) {
                this.details.delete(id);
            }
        }
        changed();

        await forEachLimit([...entries], PARALLEL_CHECKS, async ([id, entry]) => {
            if (scan !== this.scanNumber) {
                return;
            }
            const details = await readDetails(entry);
            if (scan === this.scanNumber) {
                // A new commit or push makes an earlier online check out of date.
                const before = this.details.get(id);
                if (before?.git?.head === details.git?.head && before?.git?.ahead === details.git?.ahead) {
                    details.online = before?.online;
                }
                this.details.set(id, details);
                changed();
            }
        });
    }
}

async function readDetails(project: FoundProject): Promise<Details> {
    if (project.isWorkspaceFile) {
        const activity = await fs.stat(project.path).then((stats) => stats.mtimeMs, () => 0);
        return { kind: WORKSPACE_KIND, tips: [], activity };
    }
    const names = await fs.readdir(project.path).catch((): string[] => []);
    const gitDir = names.includes(".git") ? await findGitDir(project.path) : undefined;
    return {
        kind: names.length ? detectKind(names) : FOLDER_KIND,
        branch: gitDir && (await readBranch(gitDir)),
        git: !checkGitChanges()
            ? undefined
            : names.includes(".git") ? await readGitStatus(project.path) : NOT_A_REPO,
        tips: showTips() ? suggestTips(names, names.includes(".git")) : [],
        activity: await lastActivity(project.path, gitDir),
    };
}

const COMMON_FOLDERS = [
    "Projects", "projects", "Projects_folder", "source/repos", "Documents/GitHub", "GitHub",
    "Developer", "dev", "code", "repos", "workspace", "PycharmProjects", "IdeaProjects", "AndroidStudioProjects",
];

/** Finds folders a new user is likely to keep projects in. They are only suggested. */
export async function suggestFolders(home: string): Promise<Array<{ path: string; count: number }>> {
    const suggestions = new Map<string, { path: string; count: number }>();
    for (const name of COMMON_FOLDERS) {
        const folder = path.join(home, name);
        const count = (await scanLocation(folder))?.length ?? 0;
        if (count > 0 && !suggestions.has(toKey(folder))) {
            suggestions.set(toKey(folder), { path: folder, count });
        }
    }
    return [...suggestions.values()].slice(0, 3);
}
