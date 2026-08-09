import * as vscode from "vscode";
import * as fs from "fs";
import * as path from "path";
import * as os from "os";
import { execSync } from "child_process";

// ============================================================
// TYPES
// ============================================================

export interface RawProject {
    name: string;
    path: string;
    isManual: boolean;
    isWorkspaceFile: boolean;
}

export interface CustomAction {
    label: string;
    command: string;
}

export interface HealthSummary {
    score: number;
    label: "Healthy" | "Needs attention" | "At risk";
    details: string[];
}

export interface Project extends RawProject {
    icon: string;
    branch: string | null;
    health: HealthSummary;
    dirty: boolean;
    modifiedLabel: string | null;
    modifiedMs: number;
    lastOpened: number;
    pinned: boolean;
    openCount: number;
    tag: string | null;
}

export type SortMode =
    | "smart"
    | "name"
    | "modified";

export const SORT_LABELS: Record<SortMode, string> = {
    smart: "Pinned + Recent",
    name: "Name (A–Z)",
    modified: "Last Modified",
};

export const TAG_PRESETS = [
    "Uni",
    "FYP",
    "Freelance",
    "Personal",
    "Client",
];

export const REMOVE_TAG = "$remove$";
export const CUSTOM_TAG = "$custom$";

export const PROJECT_LOCATIONS_KEY =
    "projectLocations";

export const LEGACY_MANUAL_FOLDERS_KEY =
    "manualFolders";

// ============================================================
// PATH RESOLUTION
// ============================================================

export function expandHome(p: string): string {
    if (p.startsWith("~")) {
        return path.join(
            os.homedir(),
            p.slice(1),
        );
    }

    return p;
}

export function normalizePath(p: string): string {
    return path.normalize(
        expandHome(p),
    );
}

export function getProjectRoots(
    context: vscode.ExtensionContext,
): string[] {
    const configured =
        vscode.workspace
            .getConfiguration(
                "sahilDashboard",
            )
            .get<string[]>(
                "projectFolders",
            ) || [];

    const stored =
        context.globalState.get<string[]>(
            PROJECT_LOCATIONS_KEY,
            [],
        );

    const legacy =
        context.globalState.get<string[]>(
            LEGACY_MANUAL_FOLDERS_KEY,
            [],
        );

    const fallback = path.join(
        os.homedir(),
        "Projects_folder",
    );

    // Use the default only when no configured roots exist. Stored locations
    // remain additive because they were explicitly added through the UI.
    const configuredOrFallback = configured.length > 0
        ? configured
        : [fallback];

    const allRoots = [
        ...configuredOrFallback,
        ...stored,
        ...legacy,
    ];

    return [
        ...new Set(
            allRoots
                .filter(Boolean)
                .map(normalizePath),
        ),
    ];
}

// ============================================================
// PROJECT DETECTION
// ============================================================

const TYPE_ICON_CHECKS:
    Array<[string, string]> = [
        ["package.json", "📦"],
        ["requirements.txt", "🐍"],
        ["pyproject.toml", "🐍"],
        ["Pipfile", "🐍"],
        ["Cargo.toml", "🦀"],
        ["go.mod", "🐹"],
        ["pom.xml", "☕"],
        ["build.gradle", "☕"],
        ["composer.json", "🐘"],
    ];

export function detectProjectType(
    projectPath: string,
): string {
    for (const [
        file,
        icon,
    ] of TYPE_ICON_CHECKS) {
        if (
            fs.existsSync(
                path.join(
                    projectPath,
                    file,
                ),
            )
        ) {
            return icon;
        }
    }

    try {
        const files =
            fs.readdirSync(
                projectPath,
            );

        if (
            files.some(
                (f) =>
                    f.endsWith(
                        ".csproj",
                    ) ||
                    f.endsWith(
                        ".sln",
                    ),
            )
        ) {
            return "🔷";
        }

        if (
            files.includes(
                "index.html",
            )
        ) {
            return "🌐";
        }
    } catch {
        // Ignore unreadable directory.
    }

    return "📁";
}

// ============================================================
// PROJECT HEALTH
// ============================================================

export function calculateHealth(
    projectPath: string,
    isWorkspaceFile: boolean,
    branch: string | null,
    dirty: boolean,
): HealthSummary {
    if (isWorkspaceFile) {
        return {
            score: 100,
            label: "Healthy",
            details: ["Workspace file"],
        };
    }

    let score = 100;
    const details: string[] = [];
    const hasPackageManifest = fs.existsSync(path.join(projectPath, "package.json"));
    const hasLockfile = [
        "package-lock.json",
        "pnpm-lock.yaml",
        "yarn.lock",
        "bun.lockb",
    ].some((file) => fs.existsSync(path.join(projectPath, file)));

    if (!branch) {
        score -= 20;
        details.push("Not a Git repository");
    } else if (dirty) {
        score -= 10;
        details.push("Uncommitted changes");
    } else {
        details.push("Git working tree clean");
    }

    if (!fs.existsSync(path.join(projectPath, "README.md")) &&
        !fs.existsSync(path.join(projectPath, "README"))) {
        score -= 15;
        details.push("README missing");
    }

    if (hasPackageManifest && !hasLockfile) {
        score -= 15;
        details.push("Dependency lockfile missing");
    }

    if (!hasPackageManifest && !fs.existsSync(path.join(projectPath, "pyproject.toml")) &&
        !fs.existsSync(path.join(projectPath, "Cargo.toml")) &&
        !fs.existsSync(path.join(projectPath, "go.mod"))) {
        score -= 10;
        details.push("Project manifest not detected");
    }

    if (details.length === 1) {
        details.push("Project structure looks good");
    }

    const normalizedScore = Math.max(0, score);
    const label = normalizedScore >= 80
        ? "Healthy"
        : normalizedScore >= 55
            ? "Needs attention"
            : "At risk";

    return {
        score: normalizedScore,
        label,
        details,
    };
}

export function getCustomActions(): CustomAction[] {
    const configured = vscode.workspace
        .getConfiguration("sahilDashboard")
        .get<CustomAction[]>("customActions", []);

    return configured.filter(
        (action) =>
            typeof action?.label === "string" &&
            action.label.trim().length > 0 &&
            typeof action?.command === "string" &&
            action.command.trim().length > 0,
    ).slice(0, 8);
}

// ============================================================
// GIT
// ============================================================

export function getGitBranch(
    projectPath: string,
): string | null {
    try {
        const headPath =
            path.join(
                projectPath,
                ".git",
                "HEAD",
            );

        if (
            !fs.existsSync(
                headPath,
            )
        ) {
            return null;
        }

        const content =
            fs.readFileSync(
                headPath,
                "utf8",
            ).trim();

        const match =
            content.match(
                /ref:\s*refs\/heads\/(.+)/,
            );

        if (match) {
            return match[1];
        }

        return content.substring(
            0,
            7,
        );
    } catch {
        return null;
    }
}

export function hasUncommittedChanges(
    projectPath: string,
): boolean {
    try {
        const result =
            execSync(
                "git status --porcelain",
                {
                    cwd: projectPath,
                    timeout: 3000,
                    stdio: [
                        "ignore",
                        "pipe",
                        "ignore",
                    ],
                },
            );

        return (
            result
                .toString()
                .trim()
                .length > 0
        );
    } catch {
        return false;
    }
}

// ============================================================
// TIME / TAG HELPERS
// ============================================================

export function formatRelativeTime(
    ms: number,
): string | null {
    if (!ms) {
        return null;
    }

    const diff = Math.max(
        0,
        Date.now() - ms,
    );

    const min = Math.floor(
        diff / 60000,
    );

    if (min < 1) {
        return "just now";
    }

    if (min < 60) {
        return `${min}m ago`;
    }

    const hr = Math.floor(
        min / 60,
    );

    if (hr < 24) {
        return `${hr}h ago`;
    }

    const day = Math.floor(
        hr / 24,
    );

    if (day < 30) {
        return `${day}d ago`;
    }

    return new Date(
        ms,
    ).toLocaleDateString();
}

export function tagColor(
    tag: string,
): string {
    let hash = 0;

    for (
        let i = 0;
        i < tag.length;
        i++
    ) {
        hash =
            tag.charCodeAt(i) +
            ((hash << 5) - hash);
    }

    const hue =
        Math.abs(hash) % 360;

    return `hsl(${hue}, 55%, 62%)`;
}

// ============================================================
// SCANNING
// ============================================================

export function scanProjects(
    context: vscode.ExtensionContext,
): RawProject[] {
    const roots =
        getProjectRoots(
            context,
        );

    const seen =
        new Set<string>();

    const projects:
        RawProject[] = [];

    for (const root of roots) {
        try {
            if (
                !fs.existsSync(
                    root,
                )
            ) {
                continue;
            }

            const rootStats =
                fs.statSync(root);

            if (
                !rootStats.isDirectory()
            ) {
                continue;
            }

            const entries =
                fs.readdirSync(
                    root,
                    {
                        withFileTypes:
                            true,
                    },
                );

            for (
                const entry of entries
            ) {
                const fullPath =
                    path.join(
                        root,
                        entry.name,
                    );

                if (
                    seen.has(
                        fullPath,
                    )
                ) {
                    continue;
                }

                if (
                    entry.isDirectory()
                ) {
                    seen.add(
                        fullPath,
                    );

                    projects.push({
                        name:
                            entry.name,
                        path:
                            fullPath,
                        isManual:
                            false,
                        isWorkspaceFile:
                            false,
                    });
                } else if (
                    entry.isFile() &&
                    entry.name.endsWith(
                        ".code-workspace",
                    )
                ) {
                    seen.add(
                        fullPath,
                    );

                    projects.push({
                        name:
                            entry.name.replace(
                                /\.code-workspace$/,
                                "",
                            ),
                        path:
                            fullPath,
                        isManual:
                            false,
                        isWorkspaceFile:
                            true,
                    });
                }
            }
        } catch (error) {
            console.error(
                "Failed scanning",
                root,
                error,
            );
        }
    }

    return projects;
}

// ============================================================
// SORTING
// ============================================================

export function sortProjects(
    projects: Project[],
    mode: SortMode,
): Project[] {
    const list = [
        ...projects,
    ];

    list.sort(
        (a, b) => {
            if (
                a.pinned !==
                b.pinned
            ) {
                return a.pinned
                    ? -1
                    : 1;
            }

            if (
                mode ===
                "name"
            ) {
                return a.name.localeCompare(
                    b.name,
                    undefined,
                    {
                        sensitivity:
                            "base",
                        numeric:
                            true,
                    },
                );
            }

            if (
                mode ===
                "modified"
            ) {
                if (
                    a.modifiedMs !==
                    b.modifiedMs
                ) {
                    return (
                        b.modifiedMs -
                        a.modifiedMs
                    );
                }

                return a.name.localeCompare(
                    b.name,
                    undefined,
                    {
                        sensitivity:
                            "base",
                        numeric:
                            true,
                    },
                );
            }

            if (
                a.lastOpened !==
                b.lastOpened
            ) {
                return (
                    b.lastOpened -
                    a.lastOpened
                );
            }

            return a.name.localeCompare(
                b.name,
                undefined,
                {
                    sensitivity:
                        "base",
                    numeric:
                        true,
                },
            );
        },
    );

    return list;
}

// ============================================================
// ENRICHMENT
// ============================================================

export function buildProjectList(
    context: vscode.ExtensionContext,
    sortMode: SortMode,
): Project[] {
    const raw =
        scanProjects(
            context,
        );

    const pinned =
        new Set(
            context.globalState.get<
                string[]
            >(
                "pinnedProjects",
                [],
            ),
        );

    const recent =
        context.globalState.get<
            Record<string, number>
        >(
            "recentProjects",
            {},
        );

    const openCounts =
        context.globalState.get<
            Record<string, number>
        >(
            "openCounts",
            {},
        );

    const tags =
        context.globalState.get<
            Record<string, string>
        >(
            "projectTags",
            {},
        );

    const enriched:
        Project[] =
        raw.map(
            (p) => {
                let mtime =
                    0;

                try {
                    mtime =
                        fs.statSync(
                            p.path,
                        ).mtimeMs;
                } catch {
                    // Ignore.
                }

                const branch =
                    p.isWorkspaceFile
                        ? null
                        : getGitBranch(
                              p.path,
                          );

                const dirty =
                    branch
                        ? hasUncommittedChanges(
                              p.path,
                          )
                        : false;

                return {
                    ...p,

                    icon:
                        p.isWorkspaceFile
                            ? "🧩"
                            : detectProjectType(
                                  p.path,
                              ),

                    branch,

                    dirty,

                    health:
                        calculateHealth(
                            p.path,
                            p.isWorkspaceFile,
                            branch,
                            dirty,
                        ),

                    modifiedLabel:
                        formatRelativeTime(
                            mtime,
                        ),

                    modifiedMs:
                        mtime,

                    lastOpened:
                        recent[
                            p.path
                        ] || 0,

                    pinned:
                        pinned.has(
                            p.path,
                        ),

                    openCount:
                        openCounts[
                            p.path
                        ] || 0,

                    tag:
                        tags[
                            p.path
                        ] || null,
                };
            },
        );

    return sortProjects(
        enriched,
        sortMode,
    );
}

// ============================================================
