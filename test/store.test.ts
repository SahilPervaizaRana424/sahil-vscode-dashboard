import * as assert from "node:assert/strict";
import * as os from "node:os";
import * as path from "node:path";
import { test } from "node:test";
import { toKey } from "../src/core/paths";
import { Store } from "../src/store";

function memory(initial: Record<string, unknown> = {}) {
    const data = new Map(Object.entries(initial));
    return {
        data,
        keys: () => [...data.keys()],
        get: (key: string, fallback?: unknown) => (data.has(key) ? data.get(key) : fallback),
        update: async (key: string, value: unknown) => {
            if (value === undefined) {
                data.delete(key);
            } else {
                data.set(key, value);
            }
        },
    };
}

const project = path.join(os.homedir(), "code", "App");

test("a new user starts with nothing added", async () => {
    const store = new Store(memory() as never);
    await store.migrate(false);
    assert.deepEqual(store.locations, []);
    assert.deepEqual(store.singles, []);
});

test("version 2 pins, tags and folders are kept", async () => {
    const extra = path.join(os.homedir(), "old-folder");
    const store = new Store(memory({
        pinnedProjects: [project],
        projectTags: { [project]: "FYP" },
        manualFolders: [extra],
    }) as never);
    await store.migrate(true);
    assert.ok(store.pinned.has(toKey(project)));
    assert.equal(store.tags.get(toKey(project)), "FYP");
    assert.deepEqual(store.locations.map(toKey), [toKey(extra)]);

    await store.removeLocation(extra);
    await store.migrate(true);
    assert.deepEqual(store.locations, [], "a removed folder must not come back");
});

test("pins, tags and folders can be added and removed", async () => {
    const store = new Store(memory() as never);
    await store.setPinned(project, true);
    await store.setPinned(project, false);
    assert.equal(store.pinned.size, 0);
    await store.setTag(project, "Work");
    await store.setTag(project, undefined);
    assert.equal(store.tags.size, 0);

    await store.setNote(project, "Fix login");
    assert.equal(store.notes.get(toKey(project)), "Fix login");
    await store.setNote(project, undefined);
    assert.equal(store.notes.size, 0);
    assert.equal(await store.addSingle(project), true);
    assert.equal(await store.addSingle(project + path.sep), false);
    await store.recordOpen(project);
    assert.ok(Date.now() - (store.recent.get(toKey(project)) ?? 0) < 5000);
});
