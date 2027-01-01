// @ts-check
// Runs inside the sidebar. It builds elements with textContent only, so names
// from disk are never treated as HTML.
(() => {
    // @ts-ignore: provided by VS Code
    const vscode = acquireVsCodeApi();
    const app = /** @type {HTMLElement} */ (document.getElementById("app"));
    const status = /** @type {HTMLElement} */ (document.getElementById("status"));
    const saved = vscode.getState() ?? {};
    const view = { query: saved.query ?? "", foldersOpen: saved.foldersOpen ?? false, filter: saved.filter ?? "all" };
    /** @type {any} */
    let state;

    const send = (type, data = {}) => vscode.postMessage({ type, ...data });
    const command = (value) => () => send("command", { value });
    const save = () => vscode.setState(view);

    function el(tag, props = {}, ...children) {
        const node = document.createElement(tag);
        for (const [name, value] of Object.entries(props)) {
            if (value === undefined || value === false) {
                continue;
            }
            if (name.startsWith("on")) {
                node.addEventListener(name.slice(2), value);
            } else if (name === "class") {
                node.className = value;
            } else {
                node.setAttribute(name, value === true ? "" : String(value));
            }
        }
        node.append(...children.filter((child) => child !== undefined && child !== false));
        return node;
    }

    const icon = (name) => el("span", { class: `codicon codicon-${name}`, "aria-hidden": "true" });

    const iconButton = (name, label, onclick, extra = {}) =>
        el("button", { type: "button", class: "icon-button", title: label, "aria-label": label, onclick, ...extra }, icon(name));

    const button = (name, label, onclick, secondary = false) =>
        el("button", { type: "button", class: secondary ? "button secondary" : "button", onclick }, icon(name), el("span", {}, label));

    function timeAgo(ms) {
        const minutes = Math.max(0, Math.floor((Date.now() - ms) / 60000));
        if (minutes < 1) return "just now";
        if (minutes < 60) return `${minutes}m ago`;
        if (minutes < 1440) return `${Math.floor(minutes / 60)}h ago`;
        if (minutes < 43200) return `${Math.floor(minutes / 1440)}d ago`;
        return new Date(ms).toLocaleDateString(undefined, { month: "short", year: "numeric" });
    }

    const GIT = {
        clean: { icon: "git-branch", text: "no uncommitted changes" },
        dirty: { icon: "circle-filled", text: "has uncommitted changes" },
        unknown: { icon: "question", text: "changes could not be checked" },
    };

    /** Where the project is saved. Returns an icon, short text and an explanation. */
    function place(git) {
        if (git?.hosting === "local") {
            return ["device-desktop", "Only here", "Only on this computer. It has no copy on GitHub."];
        }
        if (git?.hosting === "other") {
            return ["cloud", "Other site", "Has an online copy on a site other than GitHub."];
        }
        if (git?.hosting !== "github") {
            return undefined;
        }
        if (git.online === "newer" || git.behind > 0) {
            return ["cloud-download", "GitHub is newer", "GitHub has changes that are not on this computer. Open the project and pull them."];
        }
        if (git.online === "missing" || !git.uploaded) {
            return ["github", "Branch not uploaded", "The project is linked to GitHub, but this branch is not there."];
        }
        if (git.ahead > 0) {
            return ["cloud-upload", `${git.ahead} to push`, `${git.ahead} saved ${git.ahead === 1 ? "commit is" : "commits are"} not on GitHub yet.`];
        }
        if (git.online === "unreachable") {
            return ["github", "Could not check", "This project could not be checked on GitHub."];
        }
        return git.online === "same"
            ? ["pass", "On GitHub", "All commits are on GitHub. Checked just now or earlier in this window."]
            : ["github", "On GitHub", "All commits were on GitHub the last time this computer connected to it."];
    }

    const UPLOAD = { publish: "Publish to GitHub", commitPush: "Commit and push", push: "Push to GitHub" };

    const FILTERS = {
        all: ["All projects", () => true],
        github: ["On GitHub", (project) => project.git?.hosting === "github"],
        local: ["Only on this computer", (project) => project.git?.hosting === "local"],
        upload: ["Needs uploading", (project) => project.sync !== undefined],
    };

    function card(project) {
        const act = (value) => () => send("project", { id: project.id, value });
        const git = GIT[project.git?.state] ?? { icon: "git-branch", text: "changes not checked" };
        const where = place(project.git);
        const upload = UPLOAD[project.sync];
        const kind = project.kind;
        const context = {
            webviewSection: "project",
            id: project.id,
            pinned: project.pinned,
            manual: project.manual,
            github: project.git?.hosting === "github",
            preventDefaultContextMenuItems: true,
        };
        const openMenu = (event) => {
            const box = event.currentTarget.getBoundingClientRect();
            event.currentTarget.dispatchEvent(
                new MouseEvent("contextmenu", { bubbles: true, clientX: box.left, clientY: box.bottom }),
            );
        };
        const details = [
            project.branch &&
                el("span", { class: `meta git-${project.git?.state}`, title: `Branch ${project.branch}: ${git.text}` },
                    icon(git.icon), el("span", { class: "clip" }, project.branch),
                    el("span", { class: "visually-hidden" }, `, ${git.text}`)),
            where && el("span", { class: "meta", title: where[2] }, icon(where[0]), where[1]),
            project.activity > 0 &&
                el("span", { class: "meta", title: `Last change found: ${new Date(project.activity).toLocaleString()}` },
                    icon("history"), timeAgo(project.activity)),
            project.tips.length > 0 &&
                el("span", { class: "meta", title: `Suggestions: ${project.tips.join(", ")}` },
                    icon("lightbulb"), String(project.tips.length),
                    el("span", { class: "visually-hidden" }, ` suggestions: ${project.tips.join(", ")}`)),
            !project.ready && el("span", { class: "meta" }, "Checking…"),
        ];
        return el("li", { class: "card", "data-vscode-context": JSON.stringify(context) },
            el("div", { class: `badge kind-${kind?.id ?? "folder"}`, title: kind?.label ?? "Folder" },
                kind?.badge ? kind.badge : icon(kind?.id === "workspace" ? "multiple-windows" : "folder")),
            el("div", { class: "body" },
                el("button", { type: "button", class: "name", title: `Open ${project.path}`, "data-focus": `name:${project.id}`, onclick: act("click") }, project.name),
                el("div", { class: "path", title: project.path }, project.path),
                el("div", { class: "details" },
                    project.tag && el("button", { type: "button", class: "tag", title: "Change tag", "data-focus": `tag:${project.id}`, onclick: act("tag") }, project.tag),
                    ...details),
                project.note && el("button", {
                    type: "button", class: "note", title: `Next step: ${project.note}\nClick to change it`,
                    "aria-label": `Change next step of ${project.name}: ${project.note}`,
                    "data-focus": `note:${project.id}`, onclick: act("note"),
                }, icon("arrow-right"), el("span", {}, project.note)),
                (upload || state.actions.length > 0) &&
                    el("div", { class: "actions" },
                        upload && el("button", {
                            type: "button", class: "action upload", "aria-label": `${upload}: ${project.name}`,
                            "data-focus": `upload:${project.id}`, onclick: act("upload"),
                        }, icon("cloud-upload"), upload),
                        ...state.actions.map((action, index) =>
                        el("button", {
                            type: "button", class: "action", title: action.command,
                            "aria-label": `${action.label}: ${project.name}`,
                            onclick: () => send("action", { id: project.id, value: index }),
                        }, action.label)))),
            el("div", { class: "tools" },
                iconButton("empty-window", `Open ${project.name} in a new window`, act("openNew"), { class: "icon-button on-hover", "data-focus": `new:${project.id}` }),
                iconButton(project.pinned ? "pinned" : "pin", project.pinned ? `Unpin ${project.name}` : `Pin ${project.name}`,
                    act(project.pinned ? "unpin" : "pin"),
                    { class: project.pinned ? "icon-button" : "icon-button on-hover", "data-focus": `pin:${project.id}` }),
                iconButton("ellipsis", `More actions for ${project.name}`, openMenu, { "aria-haspopup": "menu", "data-focus": `menu:${project.id}` })));
    }

    function section(title, projects) {
        return projects.length > 0 &&
            el("section", { "aria-label": title },
                el("h2", {}, title, el("span", { class: "count" }, String(projects.length))),
                el("ul", { class: "cards" }, ...projects.map(card)));
    }

    function inFilter(project) {
        return view.filter.startsWith("tag:")
            ? project.tag === view.filter.slice(4)
            : (FILTERS[view.filter] ?? FILTERS.all)[1](project);
    }

    function matches(project) {
        if (!inFilter(project)) {
            return false;
        }
        const text = [project.name, project.path, project.tag, project.note, project.branch, project.kind?.label].join(" ").toLowerCase();
        return view.query.toLowerCase().split(/\s+/).every((word) => text.includes(word));
    }

    const results = el("div", { id: "results" });

    function showResults() {
        const found = state.projects.filter(matches);
        const pinned = found.filter((project) => project.pinned);
        const others = found.filter((project) => !project.pinned);
        results.replaceChildren(
            ...[section("Pinned", pinned), section("Projects", others)].filter(Boolean),
            ...(found.length ? [] : [el("p", { class: "empty" }, view.query ? `No projects match "${view.query}".` : "No projects match this filter.")]),
        );
        return found.length;
    }

    function controls() {
        const search = el("input", {
            type: "search", class: "search", placeholder: "Search projects", "aria-label": "Search projects",
            spellcheck: "false", value: view.query, "data-focus": "search",
            oninput: (event) => {
                view.query = event.target.value.trim();
                save();
                status.textContent = `${showResults()} projects found`;
            },
        });
        const options = { smart: "Recently opened", name: "Name", modified: "Recently changed" };
        const sort = el("select", {
            class: "sort", "aria-label": "Sort projects", title: "Sort projects", "data-focus": "sort",
            onchange: (event) => send("sort", { value: event.target.value }),
        }, ...Object.entries(options).map(([value, label]) =>
            el("option", { value, selected: value === state.sort }, label)));
        const tags = [...new Set(state.projects.map((project) => project.tag).filter(Boolean))].sort();
        if (view.filter.startsWith("tag:") && !tags.includes(view.filter.slice(4))) {
            view.filter = "all";
        }
        const option = (value, label) => el("option", { value, selected: value === view.filter }, label);
        const filter = el("select", {
            class: "sort", "aria-label": "Filter projects", title: "Filter projects", "data-focus": "filter",
            onchange: (event) => {
                view.filter = event.target.value;
                save();
                status.textContent = `${showResults()} projects found`;
            },
        },
            ...Object.entries(FILTERS).map(([value, [label]]) => option(value, label)),
            tags.length > 0 && el("optgroup", { label: "Tags" }, ...tags.map((tag) => option(`tag:${tag}`, tag))));
        return el("div", { class: "controls" }, search, filter, sort,
            state.projects.some((project) => project.git?.hosting === "github") &&
                iconButton("sync", "Compare with GitHub", command("checkGitHub"), { class: "icon-button tall", "data-focus": "check" }));
    }

    function folders() {
        return el("details", {
            class: "folders", open: view.foldersOpen,
            ontoggle: (event) => {
                view.foldersOpen = event.target.open;
                save();
            },
        },
            el("summary", { "data-focus": "folders" }, "Project folders", el("span", { class: "count" }, String(state.locations.length))),
            el("ul", {}, ...state.locations.map((location) =>
                el("li", { class: location.missing ? "folder missing" : "folder" },
                    icon(location.missing ? "warning" : "folder"),
                    el("span", { class: "clip", title: location.path }, location.label),
                    location.missing && el("span", { class: "note" }, "not found"),
                    location.source === "settings"
                        ? iconButton("settings-gear", "Added in Settings", command("settings"))
                        : iconButton("close", `Stop listing ${location.label}. Files are not deleted.`,
                            () => send("removeLocation", { value: location.path }))))),
            el("div", { class: "folder-buttons" },
                button("add", "Add folder", command("addLocation"), true),
                button("add", "Add one project", command("addProject"), true)));
    }

    function welcome() {
        return el("div", { class: "welcome" },
            el("h1", {}, "Welcome to DevDock"),
            el("p", {}, "Keep all your projects in one place and open them with one click. Your files are never moved or changed."),
            state.suggestions.length > 0 &&
                el("div", { class: "group" },
                    el("h2", {}, "Found on this computer"),
                    ...state.suggestions.map((item) =>
                        el("button", { type: "button", class: "choice", onclick: () => send("useSuggestion", { value: item.path }) },
                            icon("folder"),
                            el("span", { class: "clip" }, item.label),
                            el("span", { class: "note" }, `${item.count} ${item.count === 1 ? "item" : "items"}`)))),
            el("div", { class: "group" },
                el("h2", {}, "I have projects"),
                button("folder-library", "Add a folder of projects", command("addLocation")),
                button("folder", "Add one project", command("addProject"), true),
                state.canAddCurrent && button("window", "Add the folder open now", command("addCurrentFolder"), true)),
            el("div", { class: "group" },
                el("h2", {}, "I am just starting"),
                button("new-folder", "Create my first project", command("newProject"), true),
                button("cloud-download", "Download a project from GitHub", command("download"), true)));
    }

    function nothingFound() {
        return el("div", { class: "welcome" },
            el("p", {}, state.hidden ? "You removed all your projects from this list. Their folders are still on your computer." : "Your project folders are empty or could not be found."),
            state.hidden > 0 && button("eye", "Bring back projects", command("showHidden")),
            button("new-folder", "Create a project", command("newProject"), state.hidden > 0));
    }

    function render() {
        const active = document.activeElement;
        const focus = active?.getAttribute("data-focus");
        const cursor = active instanceof HTMLInputElement ? active.selectionStart : null;
        const scroll = window.scrollY;
        if (!state.loaded) {
            app.replaceChildren(el("p", { class: "empty" }, "Looking for projects…"));
            return;
        }
        if (state.projects.length > 0) {
            const top = controls();
            showResults();
            app.replaceChildren(...[
                top, results,
                state.hidden > 0 && el("button", { type: "button", class: "link", onclick: command("showHidden") }, `Bring back removed projects (${state.hidden})`),
                folders(),
            ].filter(Boolean));
        } else if (state.locations.length > 0 || state.hidden > 0) {
            app.replaceChildren(nothingFound(), folders());
        } else {
            app.replaceChildren(welcome());
        }
        if (focus) {
            const target = document.querySelector(`[data-focus="${CSS.escape(focus)}"]`);
            if (target instanceof HTMLElement) {
                target.focus({ preventScroll: true });
                if (target instanceof HTMLInputElement && cursor !== null) {
                    target.setSelectionRange(cursor, cursor);
                }
            }
        }
        window.scrollTo(0, scroll);
    }

    window.addEventListener("message", (event) => {
        if (event.data?.type === "state") {
            state = event.data;
            render();
        }
    });
    send("ready");
})();
