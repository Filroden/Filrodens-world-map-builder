// What the user is told when something they asked for fails with an error (Failures; RFc, W1 and
// W3): a full browser offers Back up now, anything else says what failed, and a stop is no failure.
// Also what an opening reads before anything of the studio is changed (WorldMaps.read).
import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { installPlatform } from "../../src/platform/index.js";

const told = [];
const note = (kind) => (text, options) => told.push({ kind, text, options });
installPlatform({
    i18n: { localize: (key) => key.split(".").at(-1), format: (key, data) => `${key.split(".").at(-1)}:${data.name}`, lang: "en" },
    notify: { info: note("info"), warn: note("warn"), error: note("error") },
});
const { Failures } = await import("../../src/studios/world/app/Failures.js");
const { WorldMaps } = await import("../../src/studios/world/data/WorldMaps.js");

const logged = [];
globalThis.reportError = (error) => logged.push(error);
const full = () => Object.assign(new Error("full"), { name: "QuotaExceededError" });

beforeEach(() => {
    told.length = 0;
    logged.length = 0;
});

test("a save the full browser refuses names the world, stays until closed and offers Back up now", async () => {
    let backedUp = 0;
    const app = { _onBackUpMaps: async () => void backedUp++ };
    Failures.save(app, full(), "Northlands");
    assert.equal(told.length, 1);
    const [{ kind, text, options }] = told;
    assert.equal(kind, "error");
    assert.equal(text, "SaveErrorFull:Northlands");
    assert.equal(options.permanent, true);
    assert.deepEqual(options.actions.map((action) => action.label), ["KeepingBackUpNow"]);
    await options.actions[0].run();
    assert.equal(backedUp, 1);
    assert.equal(logged.length, 1, "and in the error log");
});

test("a backup that fails from that button is told too", async () => {
    Failures.save({ _onBackUpMaps: async () => Promise.reject(new Error("no")) }, full(), "Northlands");
    await told[0].options.actions[0].run();
    assert.equal(told.at(-1).text, "ActionError");
});

test("any other save that fails, or a store that answers nothing was saved, says the save failed", () => {
    Failures.save({}, new Error("no"), "Northlands");
    Failures.save({}, null, "Northlands");
    assert.deepEqual(told.map((entry) => entry.text), ["SaveError", "SaveError"]);
});

test("an opening that fails names the world; any other press says it wasn't finished; one the user stopped says nothing", () => {
    Failures.opening(new Error("no"), "Northlands");
    Failures.opening(new Error("no"), "");
    Failures.action({}, new Error("no"));
    Failures.action({}, Object.assign(new Error("stopped"), { name: "AbortError" }));
    assert.deepEqual(told.map((entry) => entry.text), ["OpenError:Northlands", "OpenError:UnnamedWorld", "ActionError"]);
    assert.equal(logged.length, 3);
});

test("a map is read whole or not at all: a read that fails, or a map not there, is an error before anything is opened", async () => {
    const store = {
        loadMapData: async () => ({ mapWidth: 10 }),
        loadMapOwners: async () => ({ owner: "a" }),
        loadMapModelRun: async () => ({ run: 1 }),
        listWorlds: async () => [],
        listMaps: async () => [],
    };
    const { load } = WorldMaps;
    WorldMaps.load = async (id) => (id === "gone" ? null : { payload: { mapWidth: 10 }, world: { id: "w" }, settings: {} });
    try {
        installPlatform({ store });
        assert.deepEqual(await WorldMaps.read("m"), { payload: { mapWidth: 10 }, world: { id: "w" }, settings: {}, owners: { owner: "a" }, modelRun: { run: 1 } });
        await assert.rejects(WorldMaps.read("gone"), /not in the store/);
        for (const step of ["loadMapOwners", "loadMapModelRun"]) {
            installPlatform({ store: { ...store, [step]: async () => Promise.reject(new Error(step)) } });
            await assert.rejects(WorldMaps.read("m"), new RegExp(step));
        }
    } finally {
        WorldMaps.load = load;
    }
});
