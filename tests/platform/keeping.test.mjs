// The web host's care of the worlds saved in a browser (src/platform/web/keeping.js; WSb), on
// records and a folder in memory: the copy kept in a folder (folderCopy.js), when a backup is
// suggested (reminder.js) and when the browser is asked to keep the worlds (persistence.js).
import assert from "node:assert/strict";
import { test } from "node:test";
import { createFolderCopy, CURRENT, PREVIOUS } from "../../src/platform/web/folderCopy.js";
import { createPersistence } from "../../src/platform/web/persistence.js";
import { createReminder, DAYS, isDue, SAVES } from "../../src/platform/web/reminder.js";
import { MemoryRecords } from "../../src/platform/web/store.js";

const named = (name) => Object.assign(new Error(name), { name });

/** A folder in memory: its files as text, its permission, and an error for a file's writes. */
class FakeFolder {
    name = "Maps";
    files = new Map();
    permission = "granted";
    answer = "granted";
    asked = 0;
    fails = null;
    gone = false;
    writes = [];

    async queryPermission() {
        return this.permission;
    }

    async requestPermission() {
        this.asked += 1;
        this.permission = this.answer;
        return this.answer;
    }

    async getFileHandle(name, { create = false } = {}) {
        if (this.gone || (!create && !this.files.has(name))) throw named("NotFoundError");
        return {
            getFile: async () => ({ size: this.files.get(name).length, text: this.files.get(name) }),
            createWritable: async () => {
                let held = null;
                return {
                    write: async (content) => {
                        if (this.fails) throw named(this.fails);
                        held = content.text ?? content;
                    },
                    // Swapped in only now, as the browser does
                    close: async () => {
                        this.files.set(name, held);
                        this.writes.push(name);
                    },
                    abort: async () => {},
                };
            },
        };
    }
}

/** A copy over a folder, its backup being `state.worlds`, its waits ended by `settle()`. */
function setUp({ folder = new FakeFolder(), records = new MemoryRecords(), worlds = "one" } = {}) {
    const state = { worlds, packs: 0, copied: [] };
    const make = () => {
        const copy = createFolderCopy({
            records,
            locks: { exclusive: (_name, fn) => fn() },
            pick: async () => folder,
            onCopied: async (at) => state.copied.push(at),
            now: () => new Date("2026-12-23T10:00:00Z"),
            wait: () => new Promise((done) => setImmediate(done)),
        });
        copy.pack = async () => {
            state.packs += 1;
            await state.during?.();
            return typeof state.worlds === "string" ? { bytes: state.worlds } : state.worlds;
        };
        return copy;
    };
    return { folder, records, state, make, copy: make() };
}
const settle = async () => {
    for (let i = 0; i < 40; i++) await new Promise((done) => setImmediate(done));
};
const quietly = async (fn) => {
    const { warn } = console;
    console.warn = () => {};
    try {
        await fn();
    } finally {
        console.warn = warn;
    }
};

test("choosing a folder copies every world, and each change after it, the one before kept beside it", async () => {
    const { folder, copy, state } = setUp();
    assert.equal((await copy.describe()).state, "none");
    await copy.changed();
    assert.equal(state.packs, 0, "no folder, nothing done");
    await copy.choose();
    await settle();
    assert.deepEqual([...folder.files], [[CURRENT, "one"]]);
    state.worlds = "two";
    await copy.changed();
    state.worlds = "three";
    await copy.changed();
    assert.deepEqual(Object.fromEntries(folder.files), { [CURRENT]: "three", [PREVIOUS]: "two" });
    const about = await copy.describe();
    assert.deepEqual([about.state, about.name, about.copiedAt], ["working", "Maps", "2026-12-23T10:00:00.000Z"]);
    assert.equal(state.copied.length, 3);
});

test("changes told together are one copy, and one made while it is written is copied next", async () => {
    const { copy, state, folder } = setUp();
    await copy.choose();
    await settle();
    state.packs = 0;
    await Promise.all([copy.changed(), copy.changed(), copy.changed()]);
    assert.equal(state.packs, 1);
    state.packs = 0;
    state.during = async () => {
        state.during = null;
        assert.equal(copy.writing, true, "closing the page would cut it short");
        copy.changed();
        await new Promise((done) => setImmediate(done));
    };
    await copy.changed();
    await settle();
    assert.equal(state.packs, 2);
    assert.equal(copy.writing, false);
    assert.equal(folder.files.get(CURRENT), "one");
});

test("a copy cut short by the page closing is written at the next opening", async () => {
    const { copy, make, state, folder } = setUp();
    await copy.choose();
    await settle();
    state.during = () => new Promise(() => {});
    copy.changed();
    await settle();
    assert.equal(folder.files.get(CURRENT), "one", "the last whole copy is still there");
    Object.assign(state, { during: null, worlds: "two" });
    const next = make();
    await next.resume();
    assert.equal(folder.files.get(CURRENT), "two");
    state.packs = 0;
    await make().resume();
    assert.equal(state.packs, 0, "nothing owed, nothing written");
});

test("a write that fails leaves the last copy, says why, and is tried again", async () => {
    await quietly(async () => {
        const { copy, state, folder } = setUp();
        await copy.choose();
        await settle();
        Object.assign(state, { worlds: "two" });
        folder.fails = "QuotaExceededError";
        await copy.changed();
        assert.equal(folder.files.get(CURRENT), "one");
        assert.deepEqual([(await copy.describe()).state, (await copy.describe()).reason], ["failed", "full"]);
        folder.fails = null;
        await copy.resume();
        assert.deepEqual([folder.files.get(CURRENT), (await copy.describe()).state], ["two", "working"]);
        folder.gone = true;
        await copy.changed();
        assert.equal((await copy.describe()).state, "gone");
        folder.gone = false;
        state.worlds = { refused: "tooLong", detail: "Harbour" };
        await copy.changed();
        const about = await copy.describe();
        assert.deepEqual([about.state, about.reason, about.detail], ["failed", "tooLong", "Harbour"]);
        assert.equal(folder.files.get(CURRENT), "two");
    });
});

test("with no worlds left nothing is written, so the last copy stays", async () => {
    const { copy, state, folder } = setUp();
    await copy.choose();
    await settle();
    state.worlds = null;
    await copy.changed();
    assert.equal(folder.files.get(CURRENT), "one");
    assert.equal(state.copied.length, 1);
});

test("a backup already in the folder chosen is kept under its own name", async () => {
    const folder = new FakeFolder();
    folder.files.set(CURRENT, "worlds this browser lost");
    const { copy, state } = setUp({ folder, worlds: "new" });
    await copy.choose();
    await settle();
    state.worlds = "newer";
    await copy.changed();
    await copy.changed();
    assert.equal(folder.files.get("World Map Builder backup (kept 2026-12-23).zip"), "worlds this browser lost");
    await copy.choose();
    await settle();
    assert.equal(folder.files.get("World Map Builder backup (kept 2026-12-23, 2).zip"), "newer");
    assert.equal(folder.files.get("World Map Builder backup (kept 2026-12-23).zip"), "worlds this browser lost");
});

test("the permission lapsed: paused, asked for once a visit at a save, and copied once allowed", async () => {
    const { copy, state, folder } = setUp();
    await copy.choose();
    await settle();
    Object.assign(folder, { permission: "prompt", answer: "denied" });
    state.worlds = "two";
    await copy.changed();
    assert.equal((await copy.describe()).state, "paused");
    await copy.ask();
    await copy.ask();
    assert.equal(folder.asked, 1, "a no is kept for the visit");
    folder.answer = "granted";
    await copy.ask({ again: true });
    assert.deepEqual([folder.files.get(CURRENT), (await copy.describe()).state], ["two", "working"]);
});

test("Stop copying forgets the folder and leaves its files", async () => {
    const { copy, folder, state } = setUp();
    await copy.choose();
    await settle();
    await copy.stop();
    state.packs = 0;
    await copy.changed();
    assert.deepEqual([(await copy.describe()).state, state.packs, folder.files.get(CURRENT)], ["none", 0, "one"]);
});

// --- The reminder

const NOW = new Date("2026-12-23T10:00:00Z");
const daysBefore = (days) => new Date(NOW.getTime() - days * 86400000).toISOString();

test("a backup is suggested at the first save, then after five saves, or five days with one", () => {
    assert.equal(isDue({ saves: 0 }, NOW), false);
    assert.equal(isDue({ saves: 1 }, NOW), true);
    assert.equal(isDue({ backedUpAt: daysBefore(1), saves: SAVES - 1 }, NOW), false);
    assert.equal(isDue({ backedUpAt: daysBefore(1), saves: SAVES }, NOW), true);
    assert.equal(isDue({ backedUpAt: daysBefore(DAYS), saves: 1 }, NOW), true);
    assert.equal(isDue({ backedUpAt: daysBefore(DAYS), saves: 0 }, NOW), false, "nothing saved since");
});

test("Not now starts the count again without forgetting the last backup, and a backup clears it", async () => {
    const reminder = createReminder({ records: new MemoryRecords(), now: () => NOW });
    await reminder.saved();
    assert.equal((await reminder.describe()).due, true);
    await reminder.notNow();
    for (let i = 1; i < SAVES; i++) await reminder.saved();
    assert.equal((await reminder.describe()).due, false);
    await reminder.saved();
    assert.deepEqual(await reminder.describe(), { due: true, say: true, backedUpAt: null, saves: SAVES + 1 });
    await reminder.backedUp();
    assert.deepEqual(await reminder.describe(), { due: false, say: false, backedUpAt: NOW.toISOString(), saves: 0 });
});

test("a save's message says it again after five more saves, answered or not, and not before", async () => {
    const reminder = createReminder({ records: new MemoryRecords(), now: () => NOW });
    const said = [];
    for (let save = 1; save <= 12; save++) {
        await reminder.saved();
        if (!(await reminder.describe()).say) continue;
        reminder.said();
        said.push(save);
        // The first is put off, the next left to fade
        if (save === 1) await reminder.notNow();
    }
    assert.deepEqual(said, [1, 6, 11]);
});

// --- Asking the browser to keep them

test("the browser is asked at most once a week, never once it has agreed or said no", async () => {
    const records = new MemoryRecords();
    const state = { granted: false, permission: "prompt", asks: 0, now: NOW };
    const persistence = createPersistence({
        records,
        storage: { persisted: async () => state.granted, persist: async () => (state.asks++, state.granted) },
        permissions: { query: async () => ({ state: state.permission }) },
        now: () => state.now,
    });
    await persistence.ask();
    await persistence.ask();
    assert.equal(state.asks, 1);
    state.now = new Date(NOW.getTime() + 8 * 86400000);
    await persistence.ask();
    assert.equal(state.asks, 2);
    state.now = new Date(NOW.getTime() + 16 * 86400000);
    state.permission = "denied";
    await persistence.ask();
    Object.assign(state, { permission: "prompt", granted: true });
    await persistence.ask();
    assert.equal(state.asks, 2);
    assert.equal(await persistence.granted(), true);
    await createPersistence({ records, storage: null, permissions: null }).ask();
});
