import * as os from "os";
import * as path from "path";

/** Expands a leading "~" ("~", "~/x" or "~\x"), but not names such as "~backup". */
export function expandHome(value: string): string {
    return /^~(?=$|[\\/])/.test(value)
        ? path.join(os.homedir(), value.slice(1))
        : value;
}

export function normalizePath(value: string): string {
    const resolved = path.resolve(expandHome(value.trim()));
    return resolved.replace(/^[a-z]:/, (drive) => drive.toUpperCase());
}

/** Shows paths inside the home folder as "~/…". */
export function displayPath(value: string): string {
    const relative = path.relative(os.homedir(), value);
    if (relative === "") {
        return "~";
    }
    const inside = !path.isAbsolute(relative) && relative.split(path.sep)[0] !== "..";
    return inside ? `~/${relative.split(path.sep).join("/")}` : value;
}

/**
 * Stable identifier for a project. It is relative to the home folder where
 * possible, so pins and tags can sync between computers with the same layout.
 */
export function toKey(value: string): string {
    const key = displayPath(normalizePath(value)).replace(/\\/g, "/");
    return process.platform === "win32" ? key.toLowerCase() : key;
}

/** Network paths are never followed from files found inside a project. */
export function isNetworkPath(value: string): boolean {
    return /^[\\/]{2}/.test(value);
}

/** Returns an error message, or undefined when the name is safe on every OS. */
export function validateFolderName(value: string): string | undefined {
    const name = value.trim();
    if (!name) {
        return "Enter a project name.";
    }
    if (/[<>:"/\\|?*\u0000-\u001f]/.test(name)) {
        return 'A name cannot contain < > : " / \\ | ? *';
    }
    if (name.startsWith(".") || name.endsWith(".")) {
        return "A name cannot start or end with a dot.";
    }
    if (/^(con|prn|aux|nul|com\d|lpt\d)(\..*)?$/i.test(name)) {
        return "Windows reserves this name. Choose another one.";
    }
    return name.length > 100 ? "Use 100 characters or fewer." : undefined;
}
