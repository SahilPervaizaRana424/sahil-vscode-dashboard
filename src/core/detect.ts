export interface ProjectKind {
    id: string;
    label: string;
    badge: string;
}

interface KindRule extends ProjectKind {
    matches: (file: string) => boolean;
}

const named = (...names: string[]) => (file: string): boolean => names.includes(file);
const ending = (...ends: string[]) => (file: string): boolean =>
    ends.some((end) => file.endsWith(end));

const RULES: KindRule[] = [
    { id: "rust", label: "Rust", badge: "RS", matches: named("cargo.toml") },
    { id: "go", label: "Go", badge: "GO", matches: named("go.mod") },
    { id: "flutter", label: "Flutter", badge: "FL", matches: named("pubspec.yaml") },
    { id: "php", label: "PHP", badge: "PHP", matches: named("composer.json") },
    { id: "ruby", label: "Ruby", badge: "RB", matches: named("gemfile") },
    { id: "java", label: "Java", badge: "JV", matches: named("pom.xml", "build.gradle", "build.gradle.kts") },
    { id: "dotnet", label: ".NET", badge: "NET", matches: ending(".sln", ".slnx", ".csproj", ".fsproj") },
    { id: "python", label: "Python", badge: "PY", matches: named("pyproject.toml", "requirements.txt", "pipfile", "setup.py", "environment.yml", "manage.py") },
    { id: "node", label: "Node.js", badge: "JS", matches: named("package.json") },
    { id: "cpp", label: "C/C++", badge: "C++", matches: named("cmakelists.txt") },
    { id: "notebook", label: "Notebooks", badge: "NB", matches: ending(".ipynb") },
    { id: "web", label: "Website", badge: "WEB", matches: named("index.html") },
];

export const FOLDER_KIND: ProjectKind = { id: "folder", label: "Folder", badge: "" };
export const WORKSPACE_KIND: ProjectKind = { id: "workspace", label: "Workspace", badge: "" };

export function detectKind(files: readonly string[]): ProjectKind {
    const lower = files.map((file) => file.toLowerCase());
    const rule = RULES.find((candidate) => lower.some(candidate.matches));
    return rule ? { id: rule.id, label: rule.label, badge: rule.badge } : FOLDER_KIND;
}

/** True when a folder is itself a project, not a folder that holds projects. */
export function looksLikeProject(names: readonly string[]): boolean {
    return names.includes(".git") || detectKind(names).id !== "folder";
}

const LOCKFILES = [
    "package-lock.json", "npm-shrinkwrap.json", "pnpm-lock.yaml", "yarn.lock", "bun.lock", "bun.lockb",
];

/** Simple, checkable suggestions. This is not a measure of code quality. */
export function suggestTips(names: readonly string[], isGitRepo: boolean): string[] {
    const lower = names.map((name) => name.toLowerCase());
    const tips: string[] = [];
    if (!isGitRepo) {
        tips.push("Not tracked with Git");
    }
    if (!lower.some((name) => /^readme(\.|$)/.test(name))) {
        tips.push("No README");
    }
    if (lower.includes("package.json") && !LOCKFILES.some((file) => lower.includes(file))) {
        tips.push("No dependency lockfile");
    }
    return tips;
}
