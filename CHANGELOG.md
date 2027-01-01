# Changelog

## 3.1.0

### Added

- See which projects are on GitHub, only on this computer, or waiting to be pushed
- Publish a project to GitHub, as private or public
- Commit and push from the sidebar, with a warning for files that may hold passwords
- Compare projects with GitHub
- Download a project from GitHub by link or from your own list
- Write a next step on each project
- Filter by tag or by where projects are saved

### Changed

- One clear "Remove from List (Keeps Files)" option, with Undo, replaces Hide and Remove
- Choose which removed projects to bring back

## 3.0.1

- Clicking an information icon, such as the branch or date, no longer opens the project
- Clicking the project that is already open shows a message
- Removed the confusing "times opened" number

## 3.0.0

### Added

- First-time setup that works with or without a projects folder
- Create a new project from the sidebar
- Add one project from anywhere, or a whole folder of projects
- **DevDock: Open Project...** in the Command Palette
- Hide projects, and choose to open them in a new window
- Full keyboard and screen reader support

### Security

- A project's own Git settings can no longer run programs while DevDock checks for changes
- Projects can no longer add their own action buttons

### Fixed

- Projects load in the background and no longer block other extensions
- Pins, tags and sort order now really use Settings Sync
- "Recently changed" follows edited files, not the folder date
- A failed Git check is shown as unknown, not as clean
- Git worktrees and submodules are recognised
- Searching, pinning and sorting no longer clear your search
- Closing a menu no longer opens another project by accident

### Changed

- One name everywhere: DevDock
- Settings now start with `devdock.`. The old `sahilDashboard.` names for folders and buttons still work in your user settings.
- The health score is replaced by short suggestions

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
