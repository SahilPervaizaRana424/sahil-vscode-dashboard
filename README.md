# DevDock

Find, open and organize all your projects from the VS Code sidebar, and see which ones are on GitHub.

![DevDock sidebar with pinned and recent projects](https://raw.githubusercontent.com/SahilPervaizaRana424/sahil-vscode-dashboard/main/docs/sidebar.png)

## Install

You need VS Code 1.90 or newer. Download the `.vsix` file from the [latest release](https://github.com/SahilPervaizaRana424/sahil-vscode-dashboard/releases/latest).

1. In VS Code, open the **Extensions** view (`Ctrl+Shift+X`).
2. Click **⋯** at the top, then choose **Install from VSIX...**
3. Select the file you downloaded, and reload VS Code if it asks.

### Update from an older version

Install the new version the same way. It replaces the old one, so you do not need to uninstall anything first. Your pins, tags and folders are kept.

To remove DevDock completely, find it in the **Extensions** view and click **Uninstall**. Your projects are not touched.

## Getting started

1. Click the DevDock icon in the Activity Bar. If you do not see it, run **DevDock: Open Sidebar** from the Command Palette (`Ctrl+Shift+P`).
2. Choose how to begin:
   - **Add a folder of projects** lists every folder inside it.
   - **Add one project** adds a single folder from anywhere.
   - **Create my first project** makes a new, empty project folder for you.
   - **Download a project from GitHub** copies one to this computer.
3. Click a project to open it. Right-click it for more actions, such as tags and the terminal.

You do not need a special projects folder. If DevDock finds a common one, such as `Projects` or `Documents/GitHub`, it offers to add it.

## Features

- **Search** by name, path, tag, branch or language
- **Pin** your main projects to the top
- **Tag** projects, for example University, Work or Freelance
- **Next step**: right-click a project and choose **Set Next Step...** to remember what to do next
- **Filter** by tag, or by projects that are on GitHub, only on this computer, or need uploading
- **Git status**: see the branch and whether there are uncommitted changes
- **Sort** by recently opened, name or recently changed
- **Quick open**: run **DevDock: Open Project...** from the Command Palette
- **More actions**: right-click a project to open a terminal, show the folder or copy the path
- **Remove from List**: takes a project off the list and keeps its folder. Bring it back from the **⋯** menu at the top
- **Your own buttons** for commands such as `npm run dev`
- Works with the keyboard, screen readers and every VS Code theme

Removing a project only changes the list. DevDock never deletes or moves your files.

## GitHub

Each project shows where it is saved:

| You see | Meaning | Button |
|---|---|---|
| Only here | It has no copy on GitHub | **Publish to GitHub** |
| On GitHub | Your commits are on GitHub | |
| 3 to push | You have commits that are not on GitHub yet | **Push to GitHub** |
| GitHub is newer | GitHub has changes this computer does not have | |

If you have changed files in a project that is on GitHub, the button is **Commit and push**.

- "On GitHub" is based on the last time your computer connected. Click the refresh arrows next to the sort menu to compare with GitHub now.
- **Publish** asks whether the project should be private or public, which files to include, and to confirm before anything is uploaded.
- Files that often hold passwords, such as `.env`, and installed packages start unselected. DevDock checks file names only, so it cannot find a password written inside another file.
- DevDock never force-pushes, so it does not overwrite work on GitHub.
- To download a project, open the **⋯** menu at the top of the sidebar and choose **Download from GitHub...** Private projects need Git to be signed in to GitHub on your computer.

## Settings

| Setting | Default | What it does |
|---|---|---|
| `devdock.projectFolders` | `[]` | Folders that hold your projects. You can also add them from the sidebar. |
| `devdock.openIn` | `currentWindow` | Where a project opens when you click it. |
| `devdock.checkGitChanges` | `true` | Shows uncommitted changes and which projects are on GitHub. Needs Git. |
| `devdock.showTips` | `true` | Shows small suggestions, such as a missing README. |
| `devdock.customActions` | `[]` | Your own terminal buttons. |

```json
"devdock.customActions": [
  { "label": "Dev", "command": "npm run dev" },
  { "label": "Test", "command": "npm test" }
]
```

With Settings Sync on, your pins, tags and sort order are shared between computers. They match when a project is in the same place inside your home folder. Project folders and next steps stay on each computer.

## Privacy and security

DevDock collects no usage data. It only connects to GitHub, and only when you publish, push, download or compare.

VS Code handles the GitHub sign-in. DevDock never sees your password and does not save your sign-in. VS Code asks for access to your repositories, because GitHub needs that to create private ones.

Downloaded projects can contain harmful settings, so DevDock:

- turns off the change monitors and content filters that a project's own Git settings can use to run programs
- reads custom buttons only from your user settings, never from a project
- does not check Git changes, upload or run buttons in a window you have not trusted

When you commit or push, Git runs normally, including any hooks in that project. No check like this can cover every case. If you keep projects you do not trust in your project folders, turn off `devdock.checkGitChanges`.

## Good to know

- "Recently changed" looks at up to 400 files and folders, three levels deep, so it stays fast. It can miss a change deep inside a large project.
- DevDock looks directly inside each folder you add, not in deeper folders.

## Development

Needs Node.js 22 or newer, and Git.

```
npm install
npm test
npm run package
```

Press `F5` in VS Code to try the extension in a new window.

| Path | Purpose |
|---|---|
| `src/core/` | Scanning, Git and sorting. No VS Code code, so it is easy to test. |
| `src/projects.ts` | Builds the project list |
| `src/store.ts` | Remembers pins, tags and folders |
| `src/sidebar.ts`, `media/` | The sidebar |
| `src/upload.ts`, `src/download.ts` | Publishing, pushing and downloading |
| `src/extension.ts` | Commands |

## License

[MIT](LICENSE). Icons: [Codicons](https://github.com/microsoft/vscode-codicons) by Microsoft, CC BY 4.0.
