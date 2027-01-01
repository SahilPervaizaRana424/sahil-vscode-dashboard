import * as assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { after, before, test } from "node:test";
import { parseActions } from "../src/core/actions";
import { forEachLimit } from "../src/core/async";
import { detectKind, looksLikeProject, suggestTips } from "../src/core/detect";
import { filterOverrides, findGitDir, parseStatus, readBranch, readGitStatus } from "../src/core/git";
import { explainClone } from "../src/core/clone";
import { parseGitHubUrl, syncAction, toRepoName } from "../src/core/github";
import { displayPath, expandHome, normalizePath, toKey, validateFolderName } from "../src/core/paths";
import { lastActivity, scanLocation } from "../src/core/scan";
import { sortProjects } from "../src/core/sort";
import { commitFiles, explain, initRepository, listChanges, mayHoldSecrets, riskyInHistory } from "../src/core/upload";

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
    assert.equal((await readGitStatus(repo)).state, "clean");
    write(path.join(repo, "new.txt"));
    assert.equal((await readGitStatus(repo)).state, "dirty");
    fs.mkdirSync(at("broken", ".git"), { recursive: true });
    assert.equal((await readGitStatus(at("broken"))).state, "unknown");
});

test("git worktrees are recognised", async () => {
    const repo = newRepo("main-copy");
    git(repo, "worktree", "add", "-q", "-b", "feature/x", at("worktree"));
    const gitDir = await findGitDir(at("worktree"));
    assert.ok(gitDir);
    assert.equal(await readBranch(gitDir), "feature/x");
    assert.equal((await readGitStatus(at("worktree"))).state, "clean");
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
    assert.equal((await readGitStatus(repo)).state, "dirty");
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

test("GitHub addresses are recognised, and look-alikes are not", () => {
    for (const url of [
        "https://github.com/me/my.app.git", "https://token@github.com/me/my.app", "git@github.com:me/my.app.git",
        "ssh://git@github.com/me/my.app.git", "https://github.com/me/my.app/tree/main",
    ]) {
        assert.deepEqual(parseGitHubUrl(url), { owner: "me", name: "my.app" }, url);
    }
    for (const url of [
        "https://gitlab.com/me/app", "https://github.com.evil.example/me/app", "https://evil.example/github.com/me/app",
        "ext::sh -c x", "https://github.com/me", "https://github.com/me/..", "https://github.com/--upload-pack/x",
    ]) {
        assert.equal(parseGitHubUrl(url), undefined, url);
    }
    assert.equal(toRepoName(" My App (new)! "), "My-App-new");
});

test("each project gets the upload button it needs", async () => {
    const plain = newRepo("upload");
    const local = await readGitStatus(plain);
    assert.equal(local.hosting, "local");
    assert.equal(syncAction(local), "publish");

    git(plain, "remote", "add", "origin", "https://github.com/me/upload.git");
    const linked = await readGitStatus(plain);
    assert.deepEqual([linked.hosting, linked.repo?.name, linked.upstream], ["github", "upload", undefined]);
    assert.equal(syncAction(linked), "push");

    git(plain, "update-ref", "refs/remotes/origin/main", "HEAD");
    git(plain, "branch", "--set-upstream-to=origin/main");
    assert.equal(syncAction(await readGitStatus(plain)), undefined);

    git(plain, "commit", "-q", "--allow-empty", "-m", "second");
    const ahead = await readGitStatus(plain);
    assert.equal(ahead.ahead, 1);
    assert.equal(syncAction(ahead), "push");

    write(path.join(plain, "b.txt"));
    assert.equal(syncAction(await readGitStatus(plain)), "commitPush");
});

test("a repository without commits and a detached branch are understood", () => {
    const first = parseStatus("# branch.oid (initial)\n# branch.head main\n? a.txt\n", "");
    assert.deepEqual([first.hasCommits, first.state, first.branch], [false, "dirty", "main"]);
    assert.equal(parseStatus("# branch.oid abc\n# branch.head (detached)\n", "").branch, undefined);
});

test("files that may hold secrets are flagged", () => {
    for (const file of [".env", "api/.env.local", "id_rsa", "certs/site.PEM", "credentials.json", "service-account-1.json", ".npmrc"]) {
        assert.equal(mayHoldSecrets(file), true, file);
    }
    for (const file of [".env.example", "src/env.ts", "keyboard.py", "secretary.md", "id_rsa.pub"]) {
        assert.equal(mayHoldSecrets(file), false, file);
    }
});

test("only chosen files are committed, and staged files are left alone", async () => {
    const folder = at("commit me");
    write(path.join(folder, "app [1].py"), "x");
    write(path.join(folder, "app 1.py"), "x");
    write(path.join(folder, "naïve", "é.txt"), "x");
    write(path.join(folder, ".env"), "KEY=1");
    write(path.join(folder, "node_modules", "lib", "index.js"), "x");
    await initRepository(folder);
    git(folder, "config", "user.name", "Test");
    git(folder, "config", "user.email", "test@example.invalid");
    git(folder, "add", ".env");

    const changes = await listChanges(folder);
    assert.deepEqual(changes.filter((item) => item.warning).map((item) => item.path).sort(), [".env", "node_modules/"]);
    await commitFiles(folder, ["app [1].py", "naïve/é.txt"], "first");
    assert.deepEqual(git(folder, "-c", "core.quotepath=false", "ls-tree", "-r", "--name-only", "HEAD").trim().split("\n"), ["app [1].py", "naïve/é.txt"]);
    assert.ok((await listChanges(folder)).some((item) => item.path === ".env"));

    fs.rmSync(path.join(folder, "app [1].py"));
    assert.ok((await listChanges(folder)).some((item) => item.path === "app [1].py" && item.kind === "deleted"));
    await commitFiles(folder, ["app [1].py"], "remove");
    assert.deepEqual(await riskyInHistory(folder), []);
    await commitFiles(folder, [".env"], "oops");
    fs.rmSync(path.join(folder, ".env"));
    await commitFiles(folder, [".env"], "removed too late");
    assert.deepEqual(await riskyInHistory(folder), [".env"]);
    assert.deepEqual(await riskyInHistory(folder, "HEAD"), []);
});

test("Git errors are explained", () => {
    assert.match(explain("*** Please tell me who you are."), /user\.name/);
    assert.match(explain(" ! [rejected] main -> main (fetch first)"), /pull/);
    assert.match(explain("remote: error: GH001: Large files detected. ! [remote rejected]"), /100 MB/);
});

test("download errors are explained", () => {
    assert.match(explainClone("ENOENT"), /git-scm/);
    assert.match(explainClone("remote: Repository not found.\nfatal: repository 'x' not found"), /Check the link/);
    assert.match(explainClone("fatal: unable to access 'x': Could not resolve host: github.com"), /internet/);
});
