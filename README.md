# Sahil Developer Dashboard

A personal VS Code sidebar that lists your project folders and opens them in the current window — like a custom "Open Recent," scoped to wherever you keep your repos. Written in TypeScript.

## Features

- Scans one or more configured folders for project subfolders and `.code-workspace` files
- Works on plain Windows and Remote - WSL windows without any changes (uses `os.homedir()` under the hood)
- Project-type icons (Node, Python, Rust, Go, Java, PHP, web, or generic)
- Current git branch per project, with a dot indicating uncommitted changes
- Relative "last modified" time and an "opened Nx" counter
- Pin projects to keep them at the top, in their own section
- Tags/labels (Uni, FYP, Freelance, Personal, Client, or custom) — click the tag badge on any project to set one
- Live search/filter box (matches name and tag)
- Sort dropdown: Pinned + Recent / Name / Last Modified
- "+ Add Folder" for anything outside your configured root(s), with a remove button for those entries
- Auto-refreshes when you switch back to the sidebar
- Safe under Workspace Trust — the icon won't disappear in untrusted/restricted-mode folders
- Pins, manual folders, tags, and sort preference sync across installs via VS Code Settings Sync

## Settings

`sahilDashboard.projectFolders` — array of folder paths to scan. Supports `~` for home directory. Leave empty to default to `~/Projects_folder`.

```json
"sahilDashboard.projectFolders": ["~/Projects_folder", "~/repos"]
```

## Building

```
npm install
npm run compile     # one-off build to out/
npm run watch        # rebuild on save, for development
npx vsce package     # produces the .vsix
```

## Usage

Click the extension's icon in the Activity Bar, or run **"Open Sahil Home"** from the Command Palette.

## Personal installation and sharing

This extension is intended for personal use and sharing with trusted friends. It does not require Marketplace publishing.

To run it during development, open the repository in VS Code and press `F5`. To create a local installable package, run:

```bash
npm install
npm run compile
npx vsce package
```

Then install the generated `.vsix` from VS Code using **Extensions: Install from VSIX...**. When sharing the repository on GitHub, do not commit `node_modules`, `out`, or generated `.vsix` files. A friend can clone the repository, run `npm install`, and create their own VSIX using the same commands.

The dashboard scans configured folders from `sahilDashboard.projectFolders`. If the setting is empty, it uses `~/Projects_folder`. Locations added through the dashboard are stored separately in VS Code global state.

## Privacy

The extension reads local folder names, file metadata, and local Git status to build the dashboard. It does not send project information to an external service.

## Project health summaries

Each project card now shows a lightweight health score. The score checks Git status, README presence, dependency lockfiles for Node projects, and common project manifests. Hover over the score to see the reasons behind it. This is a quick dashboard signal, not a replacement for running the project’s full test or CI pipeline.

## Custom action buttons

Add your own terminal shortcuts through the `sahilDashboard.customActions` setting. Every configured action appears on each project card and runs in that project’s folder.

```json
"sahilDashboard.customActions": [
  { "label": "Dev", "command": "npm run dev" },
  { "label": "Test", "command": "npm test" },
  { "label": "Status", "command": "git status" }
]
```

Use commands that are appropriate for your projects. The buttons open a VS Code terminal and execute the configured command in the selected project directory.

## Architecture

The source is intentionally split by responsibility. `src/extension.ts` is the small VS Code activation entrypoint and only registers the sidebar provider and command. `src/dashboardProvider.ts` owns the webview lifecycle, incoming message handling, state mutations, and project actions. `src/projectService.ts` contains project discovery, path resolution, project-type detection, Git checks, health scoring, sorting, and state-backed project enrichment. `src/webviewRenderer.ts` generates the HTML, styles, and browser-side event logic for the dashboard.

This separation keeps VS Code lifecycle code independent from project analysis and from the webview presentation layer. New health checks should normally be added to `projectService.ts`; new card layout or browser interactions should be added to `webviewRenderer.ts`; and new commands or state changes belong in `dashboardProvider.ts`.
