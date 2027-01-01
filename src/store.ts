import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import type { Memento } from "vscode";
import { normalizePath, toKey } from "./core/paths";
import { isSortMode, type SortMode } from "./core/sort";

/** These names match version 2, so an update keeps existing pins and tags. */
const KEYS = {
    pinned: "pinnedProjects",
    tags: "projectTags",
    notes: "projectNotes",
    sort: "sortMode",
    recent: "recentProjects",
    locations: "projectLocations",
    legacyLocations: "manualFolders",
    singles: "singleProjects",
    hidden: "hiddenProjects",
    version: "storageVersion",
} as const;

export const SYNCED_KEYS: string[] = [KEYS.pinned, KEYS.tags, KEYS.sort];

/** Everything DevDock remembers. Nothing here leaves VS Code's own storage. */
export class Store {
    constructor(private readonly memento: Memento) {}

    /** Carries version 2 folders over, including its built-in default folder. */
    async migrate(hasConfiguredFolders: boolean): Promise<void> {
        if (this.memento.get(KEYS.version) === 3) {
            return;
        }
        const legacy = this.memento.get<string[]>(KEYS.legacyLocations, []);
        const usedBefore = this.memento.keys().length > 0;
        const oldDefault = path.join(os.homedir(), "Projects_folder");
        for (const folder of legacy) {
            await this.addLocation(folder);
        }
        if (usedBefore && !hasConfiguredFolders && fs.existsSync(oldDefault)) {
            await this.addLocation(oldDefault);
        }
        await this.memento.update(KEYS.legacyLocations, undefined);
        await this.memento.update(KEYS.version, 3);
    }

    get sort(): SortMode {
        const mode = this.memento.get(KEYS.sort);
        return isSortMode(mode) ? mode : "smart";
    }

    setSort(mode: SortMode): Thenable<void> {
        return this.memento.update(KEYS.sort, mode);
    }

    get pinned(): Set<string> {
        return this.keySet(KEYS.pinned);
    }

    setPinned(projectPath: string, pinned: boolean): Thenable<void> {
        return this.setMember(KEYS.pinned, projectPath, pinned);
    }

    get hidden(): Set<string> {
        return this.keySet(KEYS.hidden);
    }

    setHidden(projectPath: string, hidden: boolean): Thenable<void> {
        return this.setMember(KEYS.hidden, projectPath, hidden);
    }

    clearHidden(): Thenable<void> {
        return this.memento.update(KEYS.hidden, undefined);
    }

    get tags(): Map<string, string> {
        return this.keyMap<string>(KEYS.tags);
    }

    setTag(projectPath: string, tag: string | undefined): Thenable<void> {
        return this.setText(KEYS.tags, projectPath, tag);
    }

    /** Next steps. Kept on this computer only, as they may be private. */
    get notes(): Map<string, string> {
        return this.keyMap<string>(KEYS.notes);
    }

    setNote(projectPath: string, note: string | undefined): Thenable<void> {
        return this.setText(KEYS.notes, projectPath, note);
    }

    get recent(): Map<string, number> {
        return this.keyMap<number>(KEYS.recent);
    }

    async recordOpen(projectPath: string): Promise<void> {
        const recent = this.recent.set(toKey(projectPath), Date.now());
        await this.memento.update(KEYS.recent, Object.fromEntries(recent));
    }

    get locations(): string[] {
        return this.paths(KEYS.locations);
    }

    addLocation(folder: string): Promise<boolean> {
        return this.addPath(KEYS.locations, folder);
    }

    removeLocation(folder: string): Thenable<void> {
        return this.removePath(KEYS.locations, folder);
    }

    get singles(): string[] {
        return this.paths(KEYS.singles);
    }

    addSingle(projectPath: string): Promise<boolean> {
        return this.addPath(KEYS.singles, projectPath);
    }

    removeSingle(projectPath: string): Thenable<void> {
        return this.removePath(KEYS.singles, projectPath);
    }

    private paths(name: string): string[] {
        return this.memento.get<string[]>(name, []).map(normalizePath);
    }

    private async addPath(name: string, value: string): Promise<boolean> {
        const current = this.paths(name);
        if (current.some((item) => toKey(item) === toKey(value))) {
            return false;
        }
        await this.memento.update(name, [...current, normalizePath(value)]);
        return true;
    }

    private removePath(name: string, value: string): Thenable<void> {
        return this.memento.update(
            name,
            this.paths(name).filter((item) => toKey(item) !== toKey(value)),
        );
    }

    private keySet(name: string): Set<string> {
        return new Set(this.memento.get<string[]>(name, []).map(toKey));
    }

    private setMember(name: string, projectPath: string, present: boolean): Thenable<void> {
        const members = this.keySet(name);
        if (present) {
            members.add(toKey(projectPath));
        } else {
            members.delete(toKey(projectPath));
        }
        return this.memento.update(name, [...members]);
    }

    private setText(name: string, projectPath: string, text: string | undefined): Thenable<void> {
        const texts = this.keyMap<string>(name);
        if (text) {
            texts.set(toKey(projectPath), text);
        } else {
            texts.delete(toKey(projectPath));
        }
        return this.memento.update(name, Object.fromEntries(texts));
    }

    private keyMap<T>(name: string): Map<string, T> {
        const saved = this.memento.get<Record<string, T>>(name, {});
        return new Map(Object.entries(saved).map(([key, value]) => [toKey(key), value]));
    }
}
