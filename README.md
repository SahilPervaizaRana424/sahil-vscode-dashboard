# DevDock

Find, open and organize all your projects from the VS Code sidebar.

![DevDock sidebar with pinned and recent projects](https://raw.githubusercontent.com/SahilPervaizaRana424/sahil-vscode-dashboard/main/docs/sidebar.png)

## Install

You need VS Code 1.90 or newer. Download `devdock-3.0.0.vsix` from the [latest release](https://github.com/SahilPervaizaRana424/sahil-vscode-dashboard/releases/latest).

1. In VS Code, open the **Extensions** view (`Ctrl+Shift+X`).
2. Click **⋯** at the top, then choose **Install from VSIX...**
3. Select `devdock-3.0.0.vsix`, and reload VS Code if it asks.

Or run this in the folder that contains the file:

```
code --install-extension devdock-3.0.0.vsix
```

### Update from version 2

Install version 3 the same way. It replaces version 2, so you do not need to uninstall anything first. Your pins, tags and folders are kept.

To remove DevDock completely, find it in the **Extensions** view and click **Uninstall**. Your projects are not touched.

## Getting started

1. Click the DevDock icon in the Activity Bar. If you do not see it, run **DevDock: Open Sidebar** from the Command Palette (`Ctrl+Shift+P`).
2. Choose how to begin:
   - **Add a folder of projects** lists every folder inside it.
   - **Add one project** adds a single folder from anywhere.
   - **Create my first project** makes a new, empty project folder for you.
3. Click a project to open it. Right-click it for more actions, such as tags and the terminal.

You do not need a special projects folder. If DevDock finds a common one, such as `Projects` or `Documents/GitHub`, it offers to add it.

## Features

- **Search** by name, path, tag, branch or language
- **Pin** your main projects to the top
- **Tag** projects, for example University, Work or Freelance
- **Git status**: see the branch and whether there are uncommitted changes
- **Sort** by recently opened, name or recently changed
- **Quick open**: run **DevDock: Open Project...** from the Command Palette
- **More actions**: right-click a project to open a terminal, show the folder, copy the path or hide it
- **Your own buttons** for commands such as `npm run dev`
- Works with the keyboard, screen readers and every VS Code theme

Removing or hiding a project only changes the list. DevDock never deletes or moves your files.

## Settings

| Setting | Default | What it does |
|---|---|---|
| `devdock.projectFolders` | `[]` | Folders that hold your projects. You can also add them from the sidebar. |
| `devdock.openIn` | `currentWindow` | Where a project opens when you click it. |
| `devdock.checkGitChanges` | `true` | Shows uncommitted changes. Needs Git. |
| `devdock.showTips` | `true` | Shows small suggestions, such as a missing README. |
| `devdock.customActions` | `[]` | Your own terminal buttons. |

```json
"devdock.customActions": [
  { "label": "Dev", "command": "npm run dev" },
  { "label": "Test", "command": "npm test" }
]
```

With Settings Sync on, your pins, tags and sort order are shared between computers. They match when a project is in the same place inside your home folder. Project folders stay on each computer.

## Privacy and security

DevDock sends nothing over the internet and collects no usage data.

Downloaded projects can contain harmful settings, so DevDock:

- turns off the change monitors and content filters that a project's own Git settings can use to run programs
- reads custom buttons only from your user settings, never from a project
- does not check Git changes or run buttons in a window you have not trusted

No check like this can cover every case. If you keep projects you do not trust in your project folders, turn off `devdock.checkGitChanges`.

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
| `src/extension.ts` | Commands |

## License

[MIT](LICENSE). Icons: [Codicons](https://github.com/microsoft/vscode-codicons) by Microsoft, CC BY 4.0.
