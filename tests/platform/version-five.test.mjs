// What 4.3.1 adds for version 5: a web page making way for it (letGo.js, startPage.js), the time of
// each save (store.js), the check for a newer version (newerVersion.js), and the notice in both
// hosts (VersionFiveNotice). The browsers' own part, a tab asked for its database, is checked with
// the real version 5 in design/checks/br/br-check.mjs.
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join, sep } from "node:path";
import { after, beforeEach, test } from "node:test";
import { fileURLToPath } from "node:url";
import { Window } from "happy-dom";

const window = new Window({ url: "http://localhost/site/" });
after(() => window.happyDOM.close());

const { installPlatform } = await import("../../src/platform/index.js");
const { askToReload, createLetGo } = await import("../../src/platform/web/letGo.js");
const { isNewer, watchForNewerVersion } = await import("../../src/platform/web/newerVersion.js");
const { createNotifications } = await import("../../src/platform/web/notifications.js");
const { showVersionFivePage } = await import("../../src/platform/web/startPage.js");
const { IndexedDbRecords } = await import("../../src/platform/web/store.js");
const { VersionFiveNotice } = await import("../../src/applications/VersionFiveNotice.js");

const ROOT = fileURLToPath(new URL("../..", import.meta.url));
const i18n = { localize: (key) => key, format: (key) => key };

// --- a tab making way

/** A tab as letGo sees it: `done` says what happened, in order. */
function tab({ dirty = false, busy = 0, choice = null, saves = true } = {}) {
    const done = [];
    const studio = {
        isDirty: dirty,
        processingTasks: busy,
        saveCurrentMap: async () => {
            done.push("save");
            if (saves) studio.isDirty = false;
            return saves;
        },
        destroy: () => done.push("destroy"),
    };
    const platform = {
        i18n,
        notify: { info: () => done.push("notice") },
        dialogs: { choose: async () => (done.push("asked"), choice) },
    };
    // Each wait finishes a task under way, then saves the map, as the user would
    const wait = async () => (studio.processingTasks ? studio.processingTasks-- : (studio.isDirty = false));
    const reload = () => done.push("reload");
    return { done, studio, platform, reload, letGo: createLetGo({ studio, close: () => done.push("close"), showPage: () => done.push("page"), platform, reload, wait }) };
}

test("a tab with nothing unsaved lets go within the event itself, then says so", async () => {
    const { letGo, done } = tab();
    const going = letGo();
    assert.deepEqual(done, ["close", "destroy", "page"], "nothing is awaited first, so version 5 is never kept waiting");
    await going;
    await letGo();
    assert.equal(done.length, 3, "asked again, it does nothing more");
});

test("a tab with unsaved changes asks: saved, reloaded without, or put off until they are saved", async () => {
    const outcomes = [
        [{ choice: "save" }, ["asked", "save", "reload"]],
        [{ choice: "reload" }, ["asked", "reload"]],
        [{ choice: "cancel" }, ["asked", "notice", "close", "destroy", "page"]],
        // A save that fails, or whose name is cancelled, loses nothing: the tab is kept
        [{ choice: "save", saves: false }, ["asked", "save", "notice", "close", "destroy", "page"]],
    ];
    for (const [options, expected] of outcomes) {
        const { letGo, done } = tab({ dirty: true, ...options });
        await letGo();
        assert.deepEqual(done, expected, JSON.stringify(options));
    }
});

test("work under way is finished before anything is asked or closed", async () => {
    const changed = tab({ dirty: true, busy: 2, choice: "save" });
    await changed.letGo();
    assert.deepEqual(changed.done, ["asked", "save", "reload"]);
    const saved = tab({ busy: 1 });
    const going = saved.letGo();
    assert.deepEqual(saved.done, []);
    await going;
    assert.deepEqual(saved.done, ["close", "destroy", "page"]);
});

test("Reload on the newer version's message asks only about unsaved changes", async () => {
    const clean = tab();
    assert.equal(await askToReload({ ...clean, title: "", text: "" }), true);
    assert.deepEqual(clean.done, ["reload"]);
    const kept = tab({ dirty: true, choice: "cancel" });
    assert.equal(await askToReload({ ...kept, title: "", text: "" }), false);
    assert.deepEqual(kept.done, ["asked"]);
});

test("the page that made way shows its message and Reload in the studio's place", () => {
    const frame = window.document.createElement("div");
    frame.innerHTML = '<div class="fwmb-studio"></div>';
    let reloads = 0;
    showVersionFivePage(frame, { i18n, reload: () => reloads++ });
    assert.equal(frame.querySelector(".fwmb-studio"), null);
    assert.equal(frame.querySelector("h1").textContent, "FILRODENSWMB.Web.VersionFiveOpenTitle");
    frame.querySelector("button").click();
    assert.equal(reloads, 1);
});

// --- the database, and the time of each save

/** A stand-in for the browser's IndexedDB holding one store, as far as IndexedDbRecords uses it. */
function fakeFactory({ failing = false } = {}) {
    const db = {
        closed: 0,
        close: () => db.closed++,
        transaction: () => {
            const transaction = { objectStore: () => ({ put: () => ({ result: "id" }), delete: () => ({}) }) };
            queueMicrotask(() => (failing ? transaction.onerror() : transaction.oncomplete()));
            return transaction;
        },
    };
    const opened = [];
    const open = (name, version) => {
        opened.push([name, version]);
        const request = { result: db };
        queueMicrotask(() => request.onsuccess());
        return request;
    };
    return { factory: { open }, db, opened };
}

/** Runs `work` with a local storage of its own, and puts back the one there was. */
async function withStorage(storage, work) {
    const own = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
    Object.defineProperty(globalThis, "localStorage", { value: storage, configurable: true, writable: true });
    try {
        return await work();
    } finally {
        if (own) Object.defineProperty(globalThis, "localStorage", own);
        else delete globalThis.localStorage;
    }
}

test("the saved maps stay in version 4's database, at version 1", async () => {
    const { factory, opened } = fakeFactory();
    await IndexedDbRecords.open(factory);
    assert.deepEqual(opened, [["fwmb-maps", 1]], "version 5 finds version 4's maps there, and a raised version would lock 4.3.0 out");
});

test("a newer version asking reaches the page; with no one to ask, or the data being cleared, it closes", async () => {
    const { factory, db } = fakeFactory();
    const records = await IndexedDbRecords.open(factory);
    let asked = 0;
    records.onNewer = () => asked++;
    db.onversionchange({ newVersion: 2 });
    assert.deepEqual([asked, db.closed], [1, 0]);
    db.onversionchange({ newVersion: null });
    assert.deepEqual([asked, db.closed], [1, 1]);
    records.onNewer = null;
    db.onversionchange({ newVersion: 2 });
    assert.equal(db.closed, 2);
});

test("each save notes its time for version 5, once it is in, and never fails for it", async () => {
    const values = new Map();
    const storage = { setItem: (key, value) => values.set(key, value) };
    await withStorage(storage, async () => {
        const failing = await IndexedDbRecords.open(fakeFactory({ failing: true }).factory);
        await assert.rejects(failing.put({ id: "a" }).catch((error) => Promise.reject(error ?? new Error("failed"))));
        assert.equal(values.size, 0, "a save that failed is not one");
        const records = await IndexedDbRecords.open(fakeFactory().factory);
        const before = Date.now();
        await records.put({ id: "a" });
        assert.ok(Date.parse(values.get("fwmb.v4SavedAt")) >= before);
        assert.match(values.get("fwmb.v4SavedAt"), /^\d{4}-\d\d-\d\dT/);
    });
    const refusing = {
        setItem: () => {
            throw new Error("refused");
        },
    };
    await withStorage(refusing, async () => {
        const records = await IndexedDbRecords.open(fakeFactory().factory);
        assert.equal(await records.put({ id: "a" }), "id");
    });
});

// --- the newer-version check

test("versions compare number by number, and anything else is never newer", () => {
    assert.ok(isNewer("5.0.0", "4.3.1"));
    assert.ok(isNewer("4.10.0", "4.9.9"));
    assert.ok(isNewer("4.3.2", "4.3.1"));
    for (const other of ["4.3.1", "4.3.0", "3.9.9", "", null, undefined, "next"]) assert.equal(isNewer(other, "4.3.1"), false, String(other));
});

test("the server is looked at as the page is returned to, at most every ten minutes, and a newer version said once", async () => {
    const doc = window.document;
    const MINUTE = 60000;
    let time = 0;
    let served = async () => ({ version: "4.3.1" });
    let reads = 0;
    const shown = [];
    const watch = watchForNewerVersion({ version: "4.3.1", read: () => (reads++, served()), show: (version) => shown.push(version), doc, now: () => time });
    const lookAfter = async (minutes) => {
        time += minutes * MINUTE;
        await watch.look();
    };
    await lookAfter(1);
    assert.equal(reads, 0, "the page has only just been loaded");
    await lookAfter(10);
    await lookAfter(9);
    assert.equal(reads, 1);
    served = async () => {
        throw new TypeError("offline");
    };
    await lookAfter(10);
    served = async () => ({ version: "4.3.0" });
    await lookAfter(10);
    assert.deepEqual(shown, [], "nothing offline, for the same version, or for one gone back to");
    served = async () => ({ version: "5.0.0" });
    await lookAfter(10);
    await lookAfter(10);
    assert.deepEqual(shown, ["5.0.0"]);
    served = async () => ({ version: "5.0.1" });
    time += 10 * MINUTE;
    window.dispatchEvent(new window.Event("focus"));
    await new Promise((done) => setTimeout(done, 0));
    assert.deepEqual(shown, ["5.0.0", "5.0.1"], "a later one still is said, and returning to the page is enough");
    watch.stop();
    const before = reads;
    await lookAfter(60);
    assert.equal(reads, before, "stopped, it looks no more");
});

test("nothing outside the web version's own files reaches the check or the page making way", () => {
    const WEB = `src${sep}platform${sep}web${sep}`;
    const scripts = readdirSync(join(ROOT, "src"), { recursive: true }).filter((name) => name.endsWith(".js")).map((name) => join("src", name));
    for (const path of [...scripts, "main.js"]) {
        if (path.startsWith(WEB)) continue;
        assert.doesNotMatch(readFileSync(join(ROOT, path), "utf8"), /web\/(newerVersion|letGo|startPage)\.js/, path);
    }
});

test("a message's button closes it and does its work", () => {
    const frame = window.document.createElement("div");
    window.document.body.append(frame);
    let runs = 0;
    createNotifications(frame).info("Ready", { permanent: true, actions: [{ label: "Reload", run: () => runs++ }] });
    const button = frame.querySelector(".fwmb-notification .fwmb-btn");
    assert.equal(button.textContent, "Reload");
    button.click();
    assert.equal(runs, 1);
    assert.equal(frame.querySelector(".fwmb-notification"), null);
});

// --- the notice that version 5 is coming

let shownNotice;
let seen;
/** A host with these saved maps, whose user answers the notice with `choice`. */
function host({ name = "web", maps = [{ id: "a" }], choice = "gotIt" } = {}) {
    shownNotice = [];
    installPlatform({
        i18n,
        utils: { escapeHtml: (text) => text },
        module: { host: name, version: "4.3.1" },
        store: { getSavedMaps: async () => maps },
        settings: { get: () => seen, set: async (_key, value) => (seen = value), register: () => {} },
        dialogs: { choose: async (options) => (shownNotice.push(options), choice) },
    });
    const studio = { root: {}, backups: 0, _onBackUpMaps: async () => studio.backups++ };
    return studio;
}
beforeEach(() => (seen = false));

test("the notice waits for a saved map, and stays away once put away", async () => {
    await VersionFiveNotice.offer(host({ maps: [] }));
    assert.equal(shownNotice.length, 0);
    assert.equal(seen, false, "it is still due once a map is saved");
    await VersionFiveNotice.offer(host());
    assert.equal(shownNotice.length, 1);
    assert.equal(seen, true);
    await VersionFiveNotice.offer(host());
    assert.equal(shownNotice.length, 0);
});

test("Remind me later, and closing it, bring it back; Back up all maps backs up", async () => {
    await VersionFiveNotice.offer(host({ choice: "later" }));
    assert.equal(seen, false);
    assert.equal(shownNotice[0].dismissed, "later");
    const studio = host({ choice: "backUp" });
    await VersionFiveNotice.offer(studio);
    assert.equal(shownNotice.length, 1);
    assert.deepEqual([seen, studio.backups], [true, 1]);
});

test("each host is told what version 5 does to its own maps, with the link to read more", async () => {
    for (const [name, own, other] of [["web", "Web", "Foundry"], ["foundry", "Foundry", "Web"]]) {
        await VersionFiveNotice.offer(host({ name, choice: "later" }));
        const { content } = shownNotice[0];
        assert.ok(content.includes(`VersionFiveChange${own}`) && content.includes(`VersionFiveBackUp${own}`), name);
        assert.ok(!content.includes(`VersionFiveChange${other}`), name);
        assert.match(content, /href="https:\/\/filroden\.com\/[^"]*\/updating-to-5-0-0\/" target="_blank" rel="noopener"/);
    }
});

test("a studio closed meanwhile, or a host that fails, shows nothing and stops nothing", async () => {
    const studio = host();
    studio.root = null;
    await VersionFiveNotice.offer(studio);
    assert.equal(shownNotice.length, 0);
    const failing = host();
    installPlatform({ store: { getSavedMaps: async () => Promise.reject(new Error("closed")) } });
    await VersionFiveNotice.offer(failing);
    assert.equal(shownNotice.length, 0);
});

test("Foundry keeps the answer for each user in each world", () => {
    const registered = [];
    installPlatform({ settings: { register: (key, config) => registered.push([key, config.scope, config.default]) } });
    VersionFiveNotice.registerSettings();
    assert.deepEqual(registered, [["versionFiveNotice", "user", false]]);
});
