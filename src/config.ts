import * as vscode from "vscode";
import { parseActions, type CustomAction } from "./core/actions";
import { normalizePath, toKey } from "./core/paths";

/**
 * Reads only the user's own value, never one from an opened project.
 * Falls back to the setting name used in version 2.
 */
function userSetting(name: string): unknown {
    for (const section of ["devdock", "sahilDashboard"]) {
        const value = vscode.workspace.getConfiguration(section).inspect(name)?.globalValue;
        if (value !== undefined) {
            return value;
        }
    }
    return undefined;
}

export function configuredFolders(): string[] {
    const value = userSetting("projectFolders");
    const folders = Array.isArray(value)
        ? value.filter((item): item is string => typeof item === "string" && item.trim() !== "")
        : [];
    return [...new Map(folders.map((item) => [toKey(item), normalizePath(item)])).values()];
}

export const customActions = (): CustomAction[] => parseActions(userSetting("customActions"));

const flag = (name: string, fallback: boolean): boolean => {
    const value = userSetting(name);
    return typeof value === "boolean" ? value : fallback;
};

export const showTips = (): boolean => flag("showTips", true);
export const checkGitChanges = (): boolean =>
    vscode.workspace.isTrusted && flag("checkGitChanges", true);
export const opensInNewWindow = (): boolean => userSetting("openIn") === "newWindow";
