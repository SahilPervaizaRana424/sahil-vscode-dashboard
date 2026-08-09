import * as vscode from "vscode";
import * as fs from "fs";
import * as path from "path";
import * as os from "os";

import {
    Project,
    SortMode,
    SORT_LABELS,
    PROJECT_LOCATIONS_KEY,
    buildProjectList,
    getCustomActions,
    normalizePath,
    tagColor,
} from "./projectService";

export function renderDashboardHtml(context: vscode.ExtensionContext): string {
        const sortMode =
            context.globalState.get<SortMode>(
                "sortMode",
                "smart",
            );

        const projects =
            buildProjectList(
                context,
                sortMode,
            );

        const pinnedProjects =
            projects.filter(
                (p) => p.pinned,
            );

        const otherProjects =
            projects.filter(
                (p) => !p.pinned,
            );

        const storedLocations =
            context.globalState.get<
                string[]
            >(
                PROJECT_LOCATIONS_KEY,
                [],
            );

        const configuredLocations =
            vscode.workspace
                .getConfiguration(
                    "sahilDashboard",
                )
                .get<string[]>(
                    "projectFolders",
                ) || [];

        const fallbackLocation =
            path.join(
                os.homedir(),
                "Projects_folder",
            );

        const locations = [
            ...new Set(
                [
                    ...(configuredLocations.length > 0
                        ? configuredLocations
                        : [fallbackLocation]),
                    ...storedLocations,
                ]
                    .filter(Boolean)
                    .map(normalizePath),
            ),
        ];

        const customActions = getCustomActions();
        const nonce =
            createNonce();

        const renderProject =
            (
                project: Project,
            ): string => {
                const branch =
                    project.branch
                        ? `
                            <span class="git-state ${
                                project.dirty
                                    ? "dirty"
                                    : ""
                            }">
                                ${
                                    project.dirty
                                        ? "●"
                                        : "⌁"
                                }
                                ${escapeHTML(
                                    project.branch,
                                )}
                            </span>
                        `
                        : "";

                const modified =
                    project.modifiedLabel
                        ? `
                            <span class="meta-item">
                                ${escapeHTML(
                                    project.modifiedLabel,
                                )}
                            </span>
                        `
                        : "";

                const count =
                    project.openCount >
                    0
                        ? `
                            <span class="meta-item">
                                opened ${
                                    project.openCount
                                }×
                            </span>
                        `
                        : "";

                const health = `
                    <span
                        class="health-badge health-${project.health.label.toLowerCase().replace(/\s+/g, "-")}"
                        title="${escapeAttribute(project.health.details.join(" • "))}"
                    >
                        ${project.health.score} · ${escapeHTML(project.health.label)}
                    </span>
                `;

                const actions = customActions.length > 0
                    ? `
                        <div class="custom-actions">
                            ${customActions.map((action, index) => `
                                <button
                                    class="custom-action"
                                    data-action="custom"
                                    data-path="${escapeAttribute(project.path)}"
                                    data-action-id="${index}"
                                    title="${escapeAttribute(action.command)}"
                                >
                                    ${escapeHTML(action.label)}
                                </button>
                            `).join("")}
                        </div>
                    `
                    : "";

                const tag =
                    project.tag
                        ? `
                            <button
                                class="tag"
                                data-action="tag"
                                data-path="${escapeAttribute(
                                    project.path,
                                )}"
                                style="
                                    color:${tagColor(
                                        project.tag,
                                    )};
                                    border-color:${tagColor(
                                        project.tag,
                                    )};
                                "
                            >
                                ${escapeHTML(
                                    project.tag,
                                )}
                            </button>
                        `
                        : `
                            <button
                                class="tag empty-tag"
                                data-action="tag"
                                data-path="${escapeAttribute(
                                    project.path,
                                )}"
                            >
                                + tag
                            </button>
                        `;

                return `
                    <article
                        class="project"
                        data-path="${escapeAttribute(
                            project.path,
                        )}"
                        data-search="${escapeAttribute(
                            (
                                project.name +
                                " " +
                                project.path +
                                " " +
                                (project.tag ||
                                    "") +
                                " " +
                                (project.branch ||
                                    "")
                            ).toLowerCase(),
                        )}"
                    >

                        <div class="project-icon">
                            ${project.icon}
                        </div>

                        <div class="project-content">

                            <div class="project-top">

                                <div
                                    class="project-name"
                                    title="${escapeAttribute(
                                        project.name,
                                    )}"
                                >
                                    ${escapeHTML(
                                        project.name,
                                    )}
                                </div>

                                <div class="project-actions">

                                    <button
                                        class="card-icon more-button"
                                        data-action="menu"
                                        data-path="${escapeAttribute(
                                            project.path,
                                        )}"
                                        title="Project actions"
                                        aria-label="Project actions"
                                    >
                                        ⋯
                                    </button>

                                    <button
                                        class="card-icon pin ${
                                            project.pinned
                                                ? "active"
                                                : ""
                                        }"
                                        data-action="pin"
                                        data-path="${escapeAttribute(
                                            project.path,
                                        )}"
                                        title="${
                                            project.pinned
                                                ? "Unpin project"
                                                : "Pin project"
                                        }"
                                    >
                                        ${
                                            project.pinned
                                                ? "★"
                                                : "☆"
                                        }
                                    </button>

                                </div>

                                <div class="project-menu">

                                    <button
                                        data-menu-action="open"
                                        data-path="${escapeAttribute(
                                            project.path,
                                        )}"
                                    >
                                        <span>↗</span>
                                        <span>Open Project</span>
                                    </button>

                                    <button
                                        data-menu-action="newWindow"
                                        data-path="${escapeAttribute(
                                            project.path,
                                        )}"
                                    >
                                        <span>↗</span>
                                        <span>Open in New Window</span>
                                    </button>

                                    <div class="menu-divider"></div>

                                    <button
                                        data-menu-action="terminal"
                                        data-path="${escapeAttribute(
                                            project.path,
                                        )}"
                                    >
                                        <span>⌁</span>
                                        <span>Open Terminal</span>
                                    </button>

                                    <button
                                        data-menu-action="reveal"
                                        data-path="${escapeAttribute(
                                            project.path,
                                        )}"
                                    >
                                        <span>⌂</span>
                                        <span>Reveal in Explorer</span>
                                    </button>

                                    <button
                                        data-menu-action="copy"
                                        data-path="${escapeAttribute(
                                            project.path,
                                        )}"
                                    >
                                        <span>⧉</span>
                                        <span>Copy Path</span>
                                    </button>

                                    <div class="menu-divider"></div>

                                    <button
                                        data-menu-action="pin"
                                        data-path="${escapeAttribute(
                                            project.path,
                                        )}"
                                    >
                                        <span>${
                                            project.pinned
                                                ? "★"
                                                : "☆"
                                        }</span>

                                        <span>${
                                            project.pinned
                                                ? "Unpin Project"
                                                : "Pin Project"
                                        }</span>
                                    </button>

                                    <button
                                        data-menu-action="tag"
                                        data-path="${escapeAttribute(
                                            project.path,
                                        )}"
                                    >
                                        <span>⌑</span>
                                        <span>Set Tag</span>
                                    </button>

                                </div>

                            </div>

                            <div
                                class="project-path"
                                title="${escapeAttribute(
                                    project.path,
                                )}"
                            >
                                ${escapeHTML(
                                    project.path,
                                )}
                            </div>

                            <div class="project-meta">
                                ${health}
                                ${tag}
                                ${branch}
                                ${modified}
                                ${count}
                            </div>

                            ${actions}

                        </div>

                    </article>
                `;
            };

        const pinnedSection =
            pinnedProjects.length
                ? `
                    <section class="project-section">

                        <div class="section-heading">
                            <span>Pinned</span>

                            <span class="section-count">
                                ${pinnedProjects.length}
                            </span>
                        </div>

                        <div class="project-grid">
                            ${pinnedProjects
                                .map(
                                    renderProject,
                                )
                                .join("")}
                        </div>

                    </section>
                `
                : "";

        const projectsSection =
            otherProjects.length
                ? `
                    <section class="project-section">

                        <div class="section-heading">
                            <span>
                                ${
                                    pinnedProjects.length
                                        ? "Projects"
                                        : "All Projects"
                                }
                            </span>

                            <span class="section-count">
                                ${otherProjects.length}
                            </span>
                        </div>

                        <div class="project-grid">
                            ${otherProjects
                                .map(
                                    renderProject,
                                )
                                .join("")}
                        </div>

                    </section>
                `
                : "";

        const locationSection = `
            <section class="locations-section">

                <div class="locations-header">

                    <div>
                        <div class="section-title">
                            Locations
                        </div>

                        <div class="section-subtitle">
                            Folders Sahil Dashboard scans for projects
                        </div>
                    </div>

                    <button
                        class="location-add"
                        id="addLocationTop"
                        type="button"
                    >
                        + Add
                    </button>

                </div>

                <div class="location-list">

                    ${locations
                        .map(
                            (
                                location,
                            ) => {
                                const removable =
                                    storedLocations.some(
                                        (
                                            stored,
                                        ) =>
                                            normalizePath(
                                                stored,
                                            ) ===
                                            normalizePath(
                                                location,
                                            ),
                                    );

                                return `
                                    <div
                                        class="location-item"
                                        title="${escapeAttribute(
                                            location,
                                        )}"
                                    >

                                        <div class="location-icon">
                                            ⌂
                                        </div>

                                        <div class="location-info">

                                            <div class="location-name">
                                                ${escapeHTML(
                                                    path.basename(
                                                        location,
                                                    ) ||
                                                        location,
                                                )}
                                            </div>

                                            <div class="location-path">
                                                ${escapeHTML(
                                                    location,
                                                )}
                                            </div>

                                        </div>

                                        ${
                                            removable
                                                ? `
                                                    <button
                                                        class="location-remove"
                                                        data-action="remove-location"
                                                        data-path="${escapeAttribute(
                                                            location,
                                                        )}"
                                                        title="Remove location"
                                                    >
                                                        ×
                                                    </button>
                                                `
                                                : `
                                                    <span
                                                        class="location-default"
                                                        title="Default location"
                                                    >
                                                        Default
                                                    </span>
                                                `
                                        }

                                    </div>
                                `;
                            },
                        )
                        .join("")}

                </div>

            </section>
        `;

        const empty =
            !projects.length
                ? `
                    <div class="empty-state">

                        <div class="empty-icon">
                            ◇
                        </div>

                        <div class="empty-title">
                            No projects found
                        </div>

                        <div class="empty-text">
                            Add a location containing your projects.
                        </div>

                        <button
                            class="empty-button"
                            id="emptyAddLocation"
                            type="button"
                        >
                            + Add Location
                        </button>

                    </div>
                `
                : "";

        const sortOptions =
            (
                Object.keys(
                    SORT_LABELS,
                ) as SortMode[]
            )
                .map(
                    (
                        mode,
                    ) => `
                        <option
                            value="${mode}"
                            ${
                                mode ===
                                sortMode
                                    ? "selected"
                                    : ""
                            }
                        >
                            ${SORT_LABELS[
                                mode
                            ]}
                        </option>
                    `,
                )
                .join("");

        return `<!DOCTYPE html>

<html>

<head>

<meta
    http-equiv="Content-Security-Policy"
    content="
        default-src 'none';
        style-src 'unsafe-inline';
        script-src 'nonce-${nonce}';
    "
>

<meta
    name="viewport"
    content="width=device-width, initial-scale=1.0"
/>

<style>

/* ============================================================
   BASE
   ============================================================ */

:root {
    color-scheme: light dark;
}

* {
    box-sizing: border-box;
}

html,
body {
    margin: 0;
    padding: 0;
    min-height: 100%;
}

body {
    font-family:
        -apple-system,
        BlinkMacSystemFont,
        "Segoe UI",
        sans-serif;

    font-size: 13px;

    color:
        var(--vscode-foreground);

    background:
        var(--vscode-sideBar-background);

    overflow-x: hidden;
}

button,
input,
select {
    font: inherit;
}

/* ============================================================
   MAIN
   ============================================================ */

body {
    padding: 16px;
}

.header {
    display: flex;
    align-items: center;
    gap: 11px;
    margin-bottom: 18px;
}

.brand-mark {
    width: 34px;
    height: 34px;

    display: flex;
    align-items: center;
    justify-content: center;

    border-radius: 9px;

    background:
        var(--vscode-button-background);

    color:
        var(--vscode-button-foreground);

    font-size: 14px;
    font-weight: 700;
}

.brand-name {
    font-size: 16px;
    font-weight: 650;
    letter-spacing: -0.2px;
}

.header-info {
    margin-top: 2px;

    color:
        var(--vscode-descriptionForeground);

    font-size: 11px;
}

/* ============================================================
   CONTROLS
   ============================================================ */

.controls {
    display: flex;
    gap: 7px;
    margin-bottom: 18px;
}

.search-wrapper {
    position: relative;
    flex: 1;
}

.search-icon {
    position: absolute;
    left: 9px;
    top: 50%;

    transform:
        translateY(-50%);

    color:
        var(--vscode-descriptionForeground);

    pointer-events: none;
}

.search {
    width: 100%;
    height: 31px;

    padding:
        0 10px 0 29px;

    border:
        1px solid
        var(--vscode-input-border);

    border-radius: 6px;

    outline: none;

    background:
        var(--vscode-input-background);

    color:
        var(--vscode-input-foreground);
}

.search:focus {
    border-color:
        var(--vscode-focusBorder);
}

.sort-select {
    height: 31px;

    max-width: 125px;

    padding:
        0 7px;

    border:
        1px solid
        var(--vscode-input-border);

    border-radius: 6px;

    outline: none;

    background:
        var(--vscode-input-background);

    color:
        var(--vscode-input-foreground);
}

/* ============================================================
   LOCATIONS
   ============================================================ */

.locations-section {
    margin-bottom: 22px;
}

.locations-header {
    display: flex;
    align-items: center;
    justify-content: space-between;

    margin-bottom: 9px;
}

.section-title {
    font-size: 12px;
    font-weight: 650;
}

.section-subtitle {
    margin-top: 2px;

    color:
        var(--vscode-descriptionForeground);

    font-size: 10px;
}

.location-add {
    height: 26px;

    padding:
        0 9px;

    border:
        1px solid
        var(--vscode-button-border, transparent);

    border-radius: 5px;

    background:
        transparent;

    color:
        var(--vscode-textLink-foreground);

    cursor: pointer;
}

.location-add:hover {
    background:
        var(--vscode-toolbar-hoverBackground);
}

.location-list {
    display: flex;
    flex-direction: column;
    gap: 5px;
}

.location-item {
    display: flex;
    align-items: center;
    gap: 9px;

    min-width: 0;

    padding:
        7px 8px;

    border:
        1px solid
        var(--vscode-widget-border);

    border-radius: 7px;

    background:
        var(--vscode-editor-background);
}

.location-icon {
    width: 23px;
    height: 23px;

    display: flex;
    align-items: center;
    justify-content: center;

    flex-shrink: 0;

    border-radius: 5px;

    background:
        var(--vscode-toolbar-hoverBackground);

    font-size: 12px;
}

.location-info {
    flex: 1;
    min-width: 0;
}

.location-name {
    overflow: hidden;

    white-space: nowrap;
    text-overflow: ellipsis;

    font-size: 11px;
    font-weight: 600;
}

.location-path {
    margin-top: 2px;

    overflow: hidden;

    white-space: nowrap;
    text-overflow: ellipsis;

    color:
        var(--vscode-descriptionForeground);

    font-size: 9px;
}

.location-remove {
    width: 22px;
    height: 22px;

    flex-shrink: 0;

    border: 0;
    border-radius: 5px;

    background: transparent;

    color:
        var(--vscode-descriptionForeground);

    cursor: pointer;
}

.location-remove:hover {
    background:
        var(--vscode-toolbar-hoverBackground);

    color:
        var(--vscode-errorForeground);
}

.location-default {
    padding:
        2px 6px;

    border-radius: 4px;

    color:
        var(--vscode-descriptionForeground);

    font-size: 9px;
}

/* ============================================================
   PROJECT SECTIONS
   ============================================================ */

.project-section {
    margin-bottom: 20px;
}

.section-heading {
    display: flex;
    align-items: center;
    gap: 6px;

    margin-bottom: 8px;

    color:
        var(--vscode-descriptionForeground);

    font-size: 10px;
    font-weight: 650;

    text-transform: uppercase;
    letter-spacing: 0.5px;
}

.section-count {
    min-width: 17px;
    height: 17px;

    display: inline-flex;
    align-items: center;
    justify-content: center;

    border-radius: 9px;

    background:
        var(--vscode-toolbar-hoverBackground);

    font-size: 9px;
}

/* ============================================================
   PROJECT GRID
   ============================================================ */

.project-grid {
    display: flex;
    flex-direction: column;
    gap: 6px;
}

.project {
    position: relative;

    display: flex;
    gap: 10px;

    padding: 10px;

    min-width: 0;

    border:
        1px solid
        var(--vscode-widget-border);

    border-radius: 8px;

    background:
        var(--vscode-editor-background);

    cursor: pointer;

    transition:
        border-color 0.12s ease,
        background 0.12s ease;
}

.project:hover {
    border-color:
        var(--vscode-focusBorder);

    background:
        var(--vscode-list-hoverBackground);
}

.project-icon {
    width: 29px;
    height: 29px;

    display: flex;
    align-items: center;
    justify-content: center;

    flex-shrink: 0;

    border-radius: 7px;

    background:
        var(--vscode-toolbar-hoverBackground);

    font-size: 15px;
}

.project-content {
    min-width: 0;
    flex: 1;
}

.project-top {
    position: relative;

    display: flex;
    align-items: center;

    min-width: 0;
}

.project-name {
    min-width: 0;
    flex: 1;

    overflow: hidden;

    white-space: nowrap;
    text-overflow: ellipsis;

    font-weight: 600;
}

.project-actions {
    display: flex;
    gap: 2px;

    margin-left: 5px;
}

.card-icon {
    width: 23px;
    height: 23px;

    display: flex;
    align-items: center;
    justify-content: center;

    padding: 0;

    border: 0;
    border-radius: 5px;

    background: transparent;

    color:
        var(--vscode-descriptionForeground);

    cursor: pointer;

    opacity: 0.75;
}

.card-icon:hover,
.card-icon.active {
    opacity: 1;

    background:
        var(--vscode-toolbar-hoverBackground);

    color:
        var(--vscode-foreground);
}

.pin.active {
    color:
        var(--vscode-charts-yellow);
}

/* ============================================================
   PROJECT MENU
   ============================================================ */

.project-menu {
    position: absolute;

    top: 39px;
    right: 8px;

    z-index: 1000;

    display: none;

    width: 205px;

    padding: 5px;

    border:
        1px solid
        var(--vscode-widget-border);

    border-radius: 7px;

    background:
        var(--vscode-menu-background);

    box-shadow:
        0 8px 24px
        rgba(0, 0, 0, 0.28);
}

.project-menu.open {
    display: block;
}

.project-menu button {
    width: 100%;

    display: flex;
    align-items: center;
    gap: 9px;

    padding:
        7px 8px;

    border: 0;
    border-radius: 4px;

    background: transparent;

    color:
        var(--vscode-menu-foreground);

    text-align: left;

    cursor: pointer;
}

.project-menu button:hover {
    background:
        var(--vscode-menu-selectionBackground);

    color:
        var(--vscode-menu-selectionForeground);
}

.project-menu button span:first-child {
    width: 15px;

    text-align: center;

    opacity: 0.8;
}

.menu-divider {
    height: 1px;

    margin:
        4px 2px;

    background:
        var(--vscode-menu-separatorBackground);
}

/* ============================================================
   PROJECT META
   ============================================================ */

.project-path {
    margin-top: 3px;

    overflow: hidden;

    white-space: nowrap;
    text-overflow: ellipsis;

    color:
        var(--vscode-descriptionForeground);

    font-size: 9px;
}

.project-meta {
    display: flex;
    align-items: center;
    flex-wrap: wrap;

    gap: 5px;

    margin-top: 7px;
}

.meta-item,
.git-state {
    color:
        var(--vscode-descriptionForeground);

    font-size: 9px;
}

.git-state.dirty {
    color:
        var(--vscode-errorForeground);
}

.health-badge {
    padding: 2px 6px;
    border-radius: 8px;
    font-size: 9px;
    font-weight: 600;
}

.health-healthy {
    color: var(--vscode-testing-iconPassed);
    background: color-mix(in srgb, var(--vscode-testing-iconPassed) 14%, transparent);
}

.health-needs-attention {
    color: var(--vscode-charts-yellow);
    background: color-mix(in srgb, var(--vscode-charts-yellow) 14%, transparent);
}

.health-at-risk {
    color: var(--vscode-errorForeground);
    background: color-mix(in srgb, var(--vscode-errorForeground) 14%, transparent);
}

.custom-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
    margin-top: 6px;
}

.custom-action {
    padding: 2px 7px;
    border: 1px solid var(--vscode-button-border, var(--vscode-widget-border));
    border-radius: 4px;
    background: var(--vscode-button-secondaryBackground);
    color: var(--vscode-button-secondaryForeground);
    font-size: 9px;
    cursor: pointer;
}

.custom-action:hover {
    background: var(--vscode-button-secondaryHoverBackground);
}

.tag {
    padding:
        2px 6px;

    border:
        1px solid;

    border-radius: 8px;

    background: transparent;

    font-size: 9px;

    cursor: pointer;
}

.empty-tag {
    border-color:
        var(--vscode-widget-border);

    color:
        var(--vscode-descriptionForeground);
}

/* ============================================================
   EMPTY STATE
   ============================================================ */

.empty-state {
    padding:
        35px 15px;

    text-align: center;
}

.empty-icon {
    margin-bottom: 10px;

    color:
        var(--vscode-descriptionForeground);

    font-size: 24px;
}

.empty-title {
    font-weight: 600;
}

.empty-text {
    max-width: 260px;

    margin:
        6px auto 14px;

    color:
        var(--vscode-descriptionForeground);

    font-size: 11px;
    line-height: 1.5;
}

.empty-button {
    padding:
        7px 12px;

    border: 0;
    border-radius: 6px;

    background:
        var(--vscode-button-background);

    color:
        var(--vscode-button-foreground);

    cursor: pointer;
}

.empty-button:hover {
    background:
        var(--vscode-button-hoverBackground);
}

.no-results {
    padding: 30px 10px;

    text-align: center;

    color:
        var(--vscode-descriptionForeground);
}

/* ============================================================
   BOTTOM ACTIONS
   ============================================================ */

.bottom-actions {
    display: flex;
    gap: 6px;

    margin-top: 10px;
}

.bottom-button {
    height: 31px;

    border:
        1px solid
        var(--vscode-widget-border);

    border-radius: 6px;

    background:
        var(--vscode-editor-background);

    color:
        var(--vscode-foreground);

    cursor: pointer;
}

.bottom-button:hover {
    background:
        var(--vscode-list-hoverBackground);
}

.add-folder,
.add-location {
    flex: 1;
}

.refresh-button {
    width: 34px;
}

/* ============================================================
   RESPONSIVE
   ============================================================ */

@media (
    max-width: 280px
) {
    body {
        padding: 11px;
    }

    .controls {
        flex-direction: column;
    }

    .sort-select {
        max-width: none;
        width: 100%;
    }
}

</style>

</head>

<body>

<header class="header">

    <div class="brand-mark">
        &lt;/&gt;
    </div>

    <div>

        <div class="brand-name">
            DevDock
        </div>

        <div class="header-info">
            ${projects.length}
            ${
                projects.length ===
                1
                    ? "project"
                    : "projects"
            }

            ${
                pinnedProjects.length
                    ? ` · ${pinnedProjects.length} pinned`
                    : ""
            }
        </div>

    </div>

</header>

<div class="controls">

    <div class="search-wrapper">

        <span class="search-icon">
            ⌕
        </span>

        <input
            class="search"
            id="search"
            type="text"
            placeholder="Search projects..."
            autocomplete="off"
            spellcheck="false"
        />

    </div>

    <select
        class="sort-select"
        id="sort"
        title="Sort projects"
    >
        ${sortOptions}
    </select>

</div>

${locationSection}

${pinnedSection}

${projectsSection}

${empty}

<div
    id="noResults"
    class="no-results"
    style="display:none;"
>
    No projects match your search.
</div>

<div class="bottom-actions">

    <button
        class="bottom-button add-location"
        id="addLocation"
        type="button"
    >
        + Add Location
    </button>

    <button
        class="bottom-button refresh-button"
        id="refresh"
        type="button"
        title="Refresh projects"
    >
        ↻
    </button>

</div>

<script nonce="${nonce}">

const vscode =
    acquireVsCodeApi();


// ============================================================
// MESSAGE HELPERS
// ============================================================

function send(
    command,
    data = {}
) {
    vscode.postMessage({
        command,
        ...data
    });
}


// ============================================================
// ADD LOCATION
// ============================================================

function addLocation() {
    send(
        "addLocation"
    );
}

const addLocationButton =
    document.getElementById(
        "addLocation"
    );

if (addLocationButton) {
    addLocationButton.addEventListener(
        "click",
        (event) => {
            event.stopPropagation();
            addLocation();
        }
    );
}

const addLocationTop =
    document.getElementById(
        "addLocationTop"
    );

if (addLocationTop) {
    addLocationTop.addEventListener(
        "click",
        (event) => {
            event.stopPropagation();
            addLocation();
        }
    );
}

const emptyAddLocation =
    document.getElementById(
        "emptyAddLocation"
    );

if (emptyAddLocation) {
    emptyAddLocation.addEventListener(
        "click",
        (event) => {
            event.stopPropagation();
            addLocation();
        }
    );
}


// ============================================================
// REFRESH
// ============================================================

const refreshButton =
    document.getElementById(
        "refresh"
    );

if (refreshButton) {
    refreshButton.addEventListener(
        "click",
        (event) => {
            event.stopPropagation();

            send(
                "refresh"
            );
        }
    );
}


// ============================================================
// SORT
// ============================================================

const sort =
    document.getElementById(
        "sort"
    );

if (sort) {
    sort.addEventListener(
        "change",
        () => {
            send(
                "setSortMode",
                {
                    mode:
                        sort.value
                }
            );
        }
    );
}


// ============================================================
// SEARCH
// ============================================================

const search =
    document.getElementById(
        "search"
    );

const noResults =
    document.getElementById(
        "noResults"
    );

function filterProjects() {

    const query =
        search
            ? search.value
                .trim()
                .toLowerCase()
            : "";

    const cards =
        document.querySelectorAll(
            ".project"
        );

    let visible = 0;

    cards.forEach(
        (card) => {

            const text =
                (
                    card.getAttribute(
                        "data-search"
                    ) || ""
                ).toLowerCase();

            const match =
                !query ||
                text.includes(
                    query
                );

            card.style.display =
                match
                    ? ""
                    : "none";

            if (match) {
                visible++;
            }
        }
    );

    if (noResults) {
        noResults.style.display =
            query &&
            visible === 0
                ? "block"
                : "none";
    }
}

if (search) {
    search.addEventListener(
        "input",
        filterProjects
    );
}


// ============================================================
// PROJECT ACTIONS
// ============================================================

document.addEventListener(
    "click",
    (event) => {

        const target =
            event.target;

        if (
            !(target instanceof
                Element)
        ) {
            return;
        }

        const actionElement =
            target.closest(
                "[data-action]"
            );

        if (
            actionElement
        ) {

            event.preventDefault();
            event.stopPropagation();

            const action =
                actionElement.getAttribute(
                    "data-action"
                );

            const projectPath =
                actionElement.getAttribute(
                    "data-path"
                );

            if (
                !action ||
                !projectPath
            ) {
                return;
            }

            if (
                action ===
                "menu"
            ) {
                closeMenus();

                const card =
                    actionElement.closest(
                        ".project"
                    );

                if (card) {
                    const menu =
                        card.querySelector(
                            ".project-menu"
                        );

                    if (menu) {
                        menu.classList.add(
                            "open"
                        );
                    }
                }

                return;
            }

            if (
                action ===
                "pin"
            ) {
                send(
                    "togglePin",
                    {
                        path:
                            projectPath
                    }
                );

                return;
            }

            if (
                action ===
                "tag"
            ) {
                send(
                    "setTag",
                    {
                        path:
                            projectPath
                    }
                );

                return;
            }

            if (
                action ===
                "custom"
            ) {
                const actionId = actionElement.getAttribute("data-action-id");
                if (actionId) {
                    send(
                        "runCustomAction",
                        {
                            path: projectPath,
                            actionId,
                        },
                    );
                }

                return;
            }

            if (
                action ===
                "remove-location"
            ) {
                send(
                    "removeLocation",
                    {
                        path:
                            projectPath
                    }
                );

                return;
            }
        }

        const menuAction =
            target.closest(
                "[data-menu-action]"
            );

        if (
            menuAction
        ) {

            event.preventDefault();
            event.stopPropagation();

            const action =
                menuAction.getAttribute(
                    "data-menu-action"
                );

            const projectPath =
                menuAction.getAttribute(
                    "data-path"
                );

            if (
                !action ||
                !projectPath
            ) {
                return;
            }

            closeMenus();

            switch (
                action
            ) {

                case "open":
                    send(
                        "openProject",
                        {
                            path:
                                projectPath
                        }
                    );
                    break;

                case "newWindow":
                    send(
                        "openProjectNewWindow",
                        {
                            path:
                                projectPath
                        }
                    );
                    break;

                case "terminal":
                    send(
                        "openTerminal",
                        {
                            path:
                                projectPath
                        }
                    );
                    break;

                case "reveal":
                    send(
                        "revealProject",
                        {
                            path:
                                projectPath
                        }
                    );
                    break;

                case "copy":
                    send(
                        "copyProjectPath",
                        {
                            path:
                                projectPath
                        }
                    );
                    break;

                case "pin":
                    send(
                        "togglePin",
                        {
                            path:
                                projectPath
                        }
                    );
                    break;

                case "tag":
                    send(
                        "setTag",
                        {
                            path:
                                projectPath
                        }
                    );
                    break;
            }

            return;
        }

        const project =
            target.closest(
                ".project"
            );

        if (
            project
        ) {

            const projectPath =
                project.getAttribute(
                    "data-path"
                );

            if (
                projectPath
            ) {
                closeMenus();

                send(
                    "openProject",
                    {
                        path:
                            projectPath
                    }
                );
            }

            return;
        }

        if (
            !target.closest(
                ".project-menu"
            )
        ) {
            closeMenus();
        }
    }
);


// ============================================================
// CLOSE MENUS
// ============================================================

function closeMenus() {

    document
        .querySelectorAll(
            ".project-menu.open"
        )
        .forEach(
            (menu) => {
                menu.classList.remove(
                    "open"
                );
            }
        );
}

</script>

</body>

</html>`;
    }

// HTML ESCAPING
// ============================================================

function escapeHTML(
    value: string,
): string {
    return value
        .replace(
            /&/g,
            "&amp;",
        )
        .replace(
            /</g,
            "&lt;",
        )
        .replace(
            />/g,
            "&gt;",
        )
        .replace(
            /"/g,
            "&quot;",
        )
        .replace(
            /'/g,
            "&#39;",
        );
}

function escapeAttribute(
    value: string,
): string {
    return escapeHTML(
        value,
    );
}

// ============================================================
// WEBVIEW MESSAGE VALIDATION
// ============================================================

type WebviewMessage = {
    command: string;
    path: string;
    mode: string;
    actionId: string;
};

function isWebviewMessage(
    value: unknown,
): value is WebviewMessage {
    if (!value || typeof value !== "object") {
        return false;
    }

    const message = value as Record<string, unknown>;
    if (typeof message.command !== "string") {
        return false;
    }

    if (message.path !== undefined && typeof message.path !== "string") {
        return false;
    }

    if (message.mode !== undefined && typeof message.mode !== "string") {
        return false;
    }

    if (message.actionId !== undefined && typeof message.actionId !== "string") {
        return false;
    }

    return true;
}

function isExistingPath(
    projectPath: string | undefined,
): projectPath is string {
    return Boolean(
        projectPath &&
        fs.existsSync(normalizePath(projectPath)),
    );
}

// ============================================================
// WEBVIEW NONCE
// ============================================================

function createNonce(): string {
    const chars =
        "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";

    let result = "";

    for (
        let i = 0;
        i < 32;
        i++
    ) {
        result +=
            chars.charAt(
                Math.floor(
                    Math.random() *
                        chars.length,
                ),
            );
    }

    return result;
}

