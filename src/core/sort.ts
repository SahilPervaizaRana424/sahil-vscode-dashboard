export const SORT_MODES = ["smart", "name", "modified"] as const;
export type SortMode = (typeof SORT_MODES)[number];

export interface Sortable {
    name: string;
    pinned: boolean;
    lastOpened: number;
    activity: number;
}

export const isSortMode = (value: unknown): value is SortMode =>
    SORT_MODES.includes(value as SortMode);

/** Pinned projects always come first. */
export function sortProjects<T extends Sortable>(projects: readonly T[], mode: SortMode): T[] {
    return [...projects].sort(
        (a, b) =>
            Number(b.pinned) - Number(a.pinned) ||
            (mode === "smart" ? b.lastOpened - a.lastOpened : 0) ||
            (mode === "modified" ? b.activity - a.activity : 0) ||
            a.name.localeCompare(b.name, undefined, { sensitivity: "base", numeric: true }),
    );
}
