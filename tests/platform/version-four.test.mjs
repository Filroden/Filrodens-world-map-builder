// Version 4's maps copied into v5's own database (src/platform/web/versionFour.js; WS), on records
// in memory: the copy, cut short after each write and resumed; records already there; v4's left as
// they were; the maps v4 saves afterwards; and the page that opens it all (openWorlds.js) and makes
// way for a newer version, or reloads for one on the server (letGo.js). The browsers' own part (a tab holding the database, the
// upgrade abandoned) is checked with the real v4.3 in design/checks/ws/a-check.mjs.
import assert from "node:assert/strict";
import { test } from "node:test";
import { createLetGo, reloadForNewer } from "../../src/platform/web/letGo.js";
import { openWorlds } from "../../src/platform/web/openWorlds.js";
import { MemoryRecords } from "../../src/platform/web/store.js";
import { copyVersionFour, createLaterMaps, fingerprint, isCopied } from "../../src/platform/web/versionFour.js";

const map = (id, extra = {}) => ({ id, name: `Map ${id}`, mapData: { seed: id, parentId: null }, owners: { r: "abc" }, modelRun: { raster: new Float32Array([1.5, 2.5]) }, ...extra });

/** v4's records in memory: its maps, and none of v5's stores. */
async function versionFour(...maps) {
    const records = new MemoryRecords();
    for (const record of maps) await records.put(record);
    return records;
}

/** v5's records, whose writes fail from the nth on, as a closed page's or a full disk's would. */
function failingAfter(records, writes) {
    let left = writes;
    const wrap = (target) =>
        new Proxy(target, {
            get(object, key) {
                if (key === "put") {
                    return async (record) => {
                        if (left-- <= 0) throw Object.assign(new Error("full"), { name: "QuotaExceededError" });
                        return object.put(record);
                    };
                }
                if (["keep", "worlds", "settlements"].includes(key)) return wrap(object[key]);
                const value = object[key];
                return typeof value === "function" ? value.bind(object) : value;
            },
        });
    return wrap(records);
}

test("every record is copied unchanged, and v4's are left as they were", async () => {
    const source = await versionFour(map("a"), map("b"), map("c"));
    const before = await source.all();
    const records = new MemoryRecords();
    const steps = [];
    assert.equal(await copyVersionFour({ stores: { maps: source }, records, onProgress: (...step) => steps.push(step) }), 3);
    assert.deepEqual(await records.all(), before);
    assert.deepEqual(await source.all(), before);
    assert.deepEqual(steps, [[1, 3], [2, 3], [3, 3]]);
    assert.equal(await isCopied(records), true);
});

test("cut short after any write, it is not finished, and the next try completes it", async () => {
    const source = await versionFour(map("a"), map("b"), map("c"));
    // Two writes a map (it, then the state), and one to finish
    for (let writes = 0; writes < 7; writes++) {
        const records = new MemoryRecords();
        await assert.rejects(copyVersionFour({ stores: { maps: source }, records: failingAfter(records, writes) }), { name: "QuotaExceededError" });
        assert.equal(await isCopied(records), false, `after ${writes} writes`);
        await copyVersionFour({ stores: { maps: source }, records });
        assert.deepEqual(await records.all(), await source.all(), `resumed after ${writes} writes`);
        assert.equal(await isCopied(records), true);
    }
});

test("resumed, it copies again only what is missing or was changed in v4 meanwhile", async () => {
    const source = await versionFour(map("a"), map("b"), map("c"));
    const records = new MemoryRecords();
    await assert.rejects(copyVersionFour({ stores: { maps: source }, records: failingAfter(records, 4) }));
    await source.put(map("a", { name: "Changed in v4" }));
    const written = [];
    const put = records.put.bind(records);
    records.put = async (record) => {
        written.push(record.id);
        return put(record);
    };
    await copyVersionFour({ stores: { maps: source }, records });
    assert.deepEqual(written, ["a", "c"]);
    assert.equal((await records.get("a")).name, "Changed in v4");
});

test("the worlds and settlement maps of v5's development versions come too, and with no v4 there is nothing to do", async () => {
    const source = await versionFour(map("a"));
    await source.worlds.put({ id: "a", name: "World" });
    await source.settlements.put({ id: "s", name: "Town" });
    const records = new MemoryRecords();
    await copyVersionFour({ stores: { maps: source, worlds: source.worlds, settlements: source.settlements }, records });
    assert.deepEqual([await records.worlds.ids(), await records.settlements.ids()], [["a"], ["s"]]);

    const fresh = new MemoryRecords();
    assert.equal(await copyVersionFour({ stores: {}, records: fresh }), 0);
    assert.equal(await isCopied(fresh), true);
});

test("a fingerprint is the same for the same content, and tells a changed raster", () => {
    assert.equal(fingerprint(map("a")), fingerprint(map("a")));
    assert.notEqual(fingerprint(map("a")), fingerprint(map("a", { modelRun: { raster: new Float32Array([1.5, 2.75]) } })));
});

// --- Maps saved in v4 later

const FINISHED = new Date("2026-12-22T10:00:00Z");
const LATER = Date.parse("2026-12-25T10:00:00Z");

async function copied(...maps) {
    const source = await versionFour(...maps);
    const records = new MemoryRecords();
    await copyVersionFour({ stores: { maps: source }, records, now: () => FINISHED });
    let opened = 0;
    const later = (savedAt = LATER) => createLaterMaps({ records, savedAt: () => savedAt, now: () => new Date(LATER + 1000), open: async () => (opened++, { stores: { maps: source }, close() {} }) });
    return { source, records, later, opened: () => opened };
}

test("maps saved in v4 later are found by its note of when it saved, and only then read", async () => {
    const { source, later, opened } = await copied(map("a"), map("b"));
    await source.put(map("b", { name: "Changed" }));
    await source.put(map("c"));
    assert.deepEqual(await later(null).ids(), [], "no note: v4 has not saved");
    assert.deepEqual(await later(FINISHED.getTime() - 1).ids(), [], "saved before the copy");
    assert.equal(opened(), 0);
    assert.deepEqual(await later().ids(), ["b", "c"], "the unchanged one is not offered");
});

test("each is handed over once, a parent before its regional map, and one that fails is offered again", async () => {
    const { source, later } = await copied(map("a"));
    await source.put(map("child", { mapData: { parentId: "parent" } }));
    await source.put(map("parent"));
    await source.put(map("bad"));
    const brought = [];
    const maps = later();
    const result = await maps.each(async (record) => {
        if (record.id === "bad") throw new Error("no");
        brought.push(record.id);
    });
    assert.deepEqual(brought, ["parent", "child"]);
    assert.deepEqual(result, { done: 2, failed: 1 });
    assert.deepEqual(await maps.ids(), ["bad"]);
    assert.deepEqual(await maps.each(async () => {}), { done: 1, failed: 0 });
    assert.deepEqual(await later().ids(), [], "and none once all are in");
});

// --- Opening the worlds, and letting go of them

/** A page that notes what it shows and answers its questions in turn. */
function fakePage(answers = []) {
    const shown = [];
    return {
        shown,
        show: (kind) => shown.push(kind),
        ask: async (kind) => {
            shown.push(kind);
            return answers.shift() ?? new Promise(() => {});
        },
        clear: () => shown.push("cleared"),
    };
}

test("a browser that refuses storage opens the studio on memory", async () => {
    const page = fakePage();
    const warn = console.warn;
    console.warn = () => {};
    try {
        const { records, persistent } = await openWorlds({ factory: null, locks: { exclusive: (_name, fn) => fn() }, page, backUp: async () => {} });
        assert.equal(persistent, false);
        assert.ok(records instanceof MemoryRecords);
        assert.equal(await isCopied(records), false);
    } finally {
        console.warn = warn;
    }
    assert.deepEqual(page.shown, ["cleared"]);
});

/** A tab asked to let go: its shell, what it was asked, and what it did in order. */
function tab({ dirty = false, busy = 0, choice = "cancel", saves = true } = {}) {
    const done = [];
    const state = { dirty, busy };
    const shell = {
        get isDirty() {
            return state.dirty;
        },
        get isBusy() {
            return state.busy > 0;
        },
        save: async () => {
            done.push("save");
            if (saves) state.dirty = false;
            return saves;
        },
        destroy: () => done.push("destroy"),
    };
    const platform = {
        i18n: { localize: (key) => key },
        notify: { info: () => done.push("notice") },
        dialogs: { choose: async () => (done.push("asked"), choice) },
    };
    const page = { ask: async (kind) => done.push(kind) };
    const wait = async () => (state.busy ? state.busy-- : (state.dirty = false));
    const reload = () => done.push("reload");
    const letGo = createLetGo({ shell: () => shell, close: () => done.push("close"), page, platform: () => platform, reload, wait });
    return { letGo, reloadNow: () => reloadForNewer({ shell, writing: () => state.busy > 0, platform, reload, wait }), done };
}

test("a tab with nothing unsaved lets go at once and says so", async () => {
    const { letGo, done } = tab();
    await letGo();
    assert.deepEqual(done, ["destroy", "close", "newer"]);
});

test("a tab with unsaved changes asks first: saved, discarded, or put off until they are saved", async () => {
    const save = tab({ dirty: true, choice: "save" });
    await save.letGo();
    assert.deepEqual(save.done, ["asked", "save", "close", "reload"]);
    const discard = tab({ dirty: true, choice: "reload" });
    await discard.letGo();
    assert.deepEqual(discard.done, ["asked", "close", "reload"]);
    const later = tab({ dirty: true, choice: "cancel" });
    await later.letGo();
    assert.deepEqual(later.done, ["asked", "notice", "destroy", "close", "newer"]);
    const failed = tab({ dirty: true, choice: "save", saves: false });
    await failed.letGo();
    assert.deepEqual(failed.done, ["asked", "save", "notice", "destroy", "close", "newer"], "a save that fails loses nothing");
});

test("a tab at work finishes it before anything is asked", async () => {
    const { letGo, done } = tab({ dirty: true, busy: 2, choice: "save" });
    await letGo();
    assert.deepEqual(done, ["asked", "save", "close", "reload"]);
});

test("Reload on the newer version's message asks only about unsaved changes, once work under way is done", async () => {
    const outcomes = [
        [{}, true, ["reload"]],
        [{ dirty: true, busy: 2, choice: "save" }, true, ["asked", "save", "reload"]],
        [{ dirty: true, choice: "reload" }, true, ["asked", "reload"]],
        [{ dirty: true, choice: "cancel" }, false, ["asked"]],
        [{ dirty: true, choice: "save", saves: false }, false, ["asked", "save"]],
    ];
    for (const [options, reloading, expected] of outcomes) {
        const { reloadNow, done } = tab(options);
        assert.equal(await reloadNow(), reloading, JSON.stringify(options));
        assert.deepEqual(done, expected, JSON.stringify(options));
    }
});
