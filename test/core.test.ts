import * as assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { after, before, test } from "node:test";
import { parseActions } from "../src/core/actions";
import { forEachLimit } from "../src/core/async";
import { detectKind, looksLikeProject, suggestTips } from "../src/core/detect";
import { filterOverrides, findGitDir, readBranch, readGitState } from "../src/core/git";
import { displayPath, expandHome, normalizePath, toKey, validateFolderName } from "../src/core/paths";
import { lastActivity, scanLocation } from "../src/core/scan";
import { sortProjects } from "../src/core/sort";

let root: string;
const at = (...parts: string[]): string => path.join(root, ...parts);

function write(file: string, text = ""): void {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, text);
}

function git(cwd: string, ...args: string[]): string {
    return execFileSync(
        "git",
        ["-c", "user.name=Test", "-c", "user.email=test@example.invalid", "-c", "core.autocrlf=false", ...args],
        { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] },
    );
}

function newRepo(name: string): string {
    const folder = at(name);
    write(path.join(folder, "a.txt"), "one\n");
    git(folder, "init", "-q", "-b", "main");
    git(folder, "add", ".");
    git(folder, "commit", "-q", "-m", "first");
    return folder;
}

before(() => {
    root = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), "devdock-")));
});
after(() => fs.rmSync(root, { recursive: true, force: true }));

test("home paths expand, shorten and share one key", () => {
    const project = path.join(os.homedir(), "code", "App");
    assert.equal(expandHome("~/code"), path.join(os.homedir(), "code"));
    assert.equal(expandHome("~backup"), "~backup");
    assert.equal(displayPath(project), "~/code/App");
    assert.equal(toKey("~/code/App"), toKey(project + path.sep));
    assert.equal(displayPath(path.join(path.dirname(os.homedir()), "other")).startsWith("~"), false);
});

test("drive letters match in upper and lower case", { skip: process.platform !== "win32" }, () => {
    assert.equal(normalizePath("d:\\work"), "D:\\work");
    assert.equal(toKey("d:\\Work\\App"), toKey("D:\\work\\app"));
});

test("unsafe folder names are rejected", () => {
    for (const name of ["", "  ", "../up", "a/b", "a\\b", ".hidden", "end.", "con", "NUL.txt", "a:b"]) {
        assert.ok(validateFolderName(name), name);
    }
    assert.equal(validateFolderName("my first project"), undefined);
});

test("project types are detected", () => {
    assert.equal(detectKind(["requirements.txt"]).id, "python");
    assert.equal(detectKind(["pom.xml"]).id, "java");
    assert.equal(detectKind(["App.sln"]).id, "dotnet");
    assert.equal(detectKind(["composer.json", "package.json"]).id, "php");
    assert.equal(detectKind(["notes.txt"]).id, "folder");
    assert.equal(looksLikeProject([".git"]), true);
    assert.equal(looksLikeProject(["app-one", "app-two"]), false);
});

test("tips only mention what is missing", () => {
    assert.deepEqual(suggestTips(["pom.xml", "readme.MD"], true), []);
    assert.deepEqual(suggestTips(["package.json", "bun.lock", "README"], true), []);
    assert.deepEqual(suggestTips(["package.json"], false), [
        "Not tracked with Git", "No README", "No dependency lockfile",
    ]);
});

test("scanning skips tool folders and reports missing locations", async () => {
    for (const name of ["app", "node_modules", ".cache", "__pycache__"]) {
        fs.mkdirSync(at("scan", name), { recursive: true });
    }
    write(at("scan", "team.code-workspace"), "{}");
    write(at("scan", "notes.txt"));
    const found = await scanLocation(at("scan"));
    assert.deepEqual(found?.map((item) => [item.name, item.isWorkspaceFile]), [["app", false], ["team", true]]);
    assert.equal(await scanLocation(at("missing")), undefined);
});

test("activity follows edited files, not the folder date", async () => {
    const file = at("activity", "src", "main.py");
    write(file);
    const old = new Date("2020-01-01");
    const edited = new Date("2024-05-05");
    fs.utimesSync(file, edited, edited);
    fs.utimesSync(at("activity", "src"), old, old);
    fs.utimesSync(at("activity"), old, old);
    assert.equal(await lastActivity(at("activity")), edited.getTime());
});

test("git state is clean, dirty or unknown", async () => {
    const repo = newRepo("states");
    assert.equal(await readBranch((await findGitDir(repo))!), "main");
    assert.equal(await readGitState(repo), "clean");
    write(path.join(repo, "new.txt"));
    assert.equal(await readGitState(repo), "dirty");
    fs.mkdirSync(at("broken", ".git"), { recursive: true });
    assert.equal(await readGitState(at("broken")), "unknown");
});

test("git worktrees are recognised", async () => {
    const repo = newRepo("main-copy");
    git(repo, "worktree", "add", "-q", "-b", "feature/x", at("worktree"));
    const gitDir = await findGitDir(at("worktree"));
    assert.ok(gitDir);
    assert.equal(await readBranch(gitDir), "feature/x");
    assert.equal(await readGitState(at("worktree")), "clean");
});

test("a .git file cannot point to a network path", async () => {
    write(at("network", ".git"), "gitdir: \\\\server\\share\\repo\n");
    assert.equal(await findGitDir(at("network")), undefined);
});

test("a repository cannot run its own programs during the check", async () => {
    const repo = newRepo("hostile");
    const marker = at("MARKER").replace(/\\/g, "/");
    const payload = `echo ran >> "${marker}"; cat`;
    git(repo, "config", "core.fsmonitor", payload);
    git(repo, "config", "filter.evil.v1.clean", payload);
    git(repo, "config", "filter.evil.v1.required", "true");
    write(path.join(repo, ".git", "info", "attributes"), "*.txt filter=evil.v1\n");
    const touch = (): void => {
        write(path.join(repo, "a.txt"), "two\n");
        const later = new Date(Date.now() + 5000);
        fs.utimesSync(path.join(repo, "a.txt"), later, later);
    };

    touch();
    execFileSync("git", ["status", "--porcelain"], { cwd: repo, stdio: "ignore" });
    assert.ok(fs.existsSync(marker), "the test payload should work with a plain git status");
    fs.rmSync(marker);

    touch();
    assert.equal(await readGitState(repo), "dirty");
    assert.equal(fs.existsSync(marker), false);
});

test("filters from the user's own git settings are kept", () => {
    const config = ["global", "filter.lfs.clean", "local", "filter.x.clean", "local", "core.bare", ""].join("\0");
    assert.deepEqual(filterOverrides(config)?.filter((item) => item !== "-c"), [
        "filter.x.clean=", "filter.x.smudge=", "filter.x.process=", "filter.x.required=false",
    ]);
    assert.equal(filterOverrides(["local", "filter.a=b.clean", ""].join("\0")), undefined);
});

test("sorting keeps pinned projects first", () => {
    const item = (name: string, pinned: boolean, lastOpened: number, activity: number) =>
        ({ name, pinned, lastOpened, activity });
    const list = [item("b10", false, 1, 9), item("b2", false, 5, 1), item("z", true, 0, 0)];
    const names = (mode: "smart" | "name" | "modified") => sortProjects(list, mode).map((entry) => entry.name);
    assert.deepEqual(names("name"), ["z", "b2", "b10"]);
    assert.deepEqual(names("smart"), ["z", "b2", "b10"]);
    assert.deepEqual(names("modified"), ["z", "b10", "b2"]);
});

test("invalid custom actions are ignored", () => {
    assert.deepEqual(parseActions([{ label: " Dev ", command: "npm run dev" }, { label: "x" }, null, "y"]), [
        { label: "Dev", command: "npm run dev" },
    ]);
    assert.deepEqual(parseActions("nope"), []);
});

test("parallel work respects the limit", async () => {
    let active = 0;
    let most = 0;
    const done: number[] = [];
    await forEachLimit([1, 2, 3, 4, 5], 2, async (item) => {
        most = Math.max(most, ++active);
        await new Promise((resolve) => setTimeout(resolve, 5));
        active--;
        done.push(item);
    });
    assert.equal(most, 2);
    assert.equal(done.length, 5);
});
