# Changelog

## 2.0.0

- Converted the whole extension from JavaScript to TypeScript (source now in `src/extension.ts`, compiled to `out/extension.js`)
- Tags/labels — mark projects (Uni, FYP, Freelance, Personal, Client, or custom), searchable alongside project name
- Uncommitted-changes indicator — a filled dot on the branch badge if `git status --porcelain` reports changes
- Settings Sync support — pinned projects, manually-added folders, tags, and sort preference sync between installs (e.g. Windows and WSL) via VS Code's built-in Settings Sync; usage stats stay local
- Sort dropdown — choose between "Pinned + Recent" (default), "Name (A-Z)", or "Last Modified"
- Pinned projects now render in their own section, separate from the rest
- .code-workspace files are now scanned and shown alongside regular folders
- "Opened Nx" counter per project
- Declared as safe in untrusted workspaces, so the sidebar icon no longer disappears under Restricted Mode

## 1.1.0

- Live search/filter box
- Pin projects to keep them at the top of the list
- Project-type icons (Node, Python, Rust, Go, Java, PHP, web, generic)
- Git branch badge per project
- Relative "last modified" timestamp per project
- "+ Add Folder" button for folders outside the configured root(s)
- Remove button for manually-added folders
- Auto-refresh when the sidebar regains visibility

## 1.0.0

- Initial sidebar dashboard with project list
- Home-directory-relative, WSL/Windows-safe path resolution
- Configurable `sahilDashboard.projectFolders` setting

### Personal-use enhancements

- Added project health summaries based on Git state, documentation, manifests, and dependency lockfiles.
- Added configurable custom terminal action buttons through `sahilDashboard.customActions`.
- Added README guidance and examples for both features.
