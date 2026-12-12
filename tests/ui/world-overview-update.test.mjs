// Bringing a world up to date from its overview (L-surface step 4b; board L4b; FA4a, decision 69):
// the notice block at the head of the In group, every map's items, Needs doing (counted, with
// Update all… in its heading and its count) and Could be done (quiet, never counted), settlement
// maps last in their own list under their count, each item with its act; nothing on a held regional
// world's own runs or a world with no Surface map. Generate again is the block's (FA4a, §10, 4), no
// longer the table's: it makes that map again from its pin without opening it, and waits while that
// map's export draws (step 5). The table's marks say what changed in their tooltips.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import Handlebars from "handlebars";
import { Window } from "happy-dom";

const ROOT = fileURLToPath(new URL("../..", import.meta.url));
const window = new Window({ url: "http://localhost/" });
Object.assign(globalThis, { window, document: window.document });
const document = window.document;

const { installPlatform, platform } = await import("../../src/platform/index.js");
const { createWebTemplates, registerHelpers } = await import("../../src/platform/web/templates.js");
const i18n = { localize: (key) => key.replace("FILRODENSWMB.UI.", ""), format: (key, data) => `${key.replace("FILRODENSWMB.UI.", "")} ${Object.values(data).join(",")}`, lang: "en" };
const handlebars = Handlebars.create();
registerHelpers(handlebars, i18n);
const templates = createWebTemplates({ handlebars, prefix: "modules/filrodens-world-map-builder/templates/", fetchText: async (path) => readFileSync(join(ROOT, "templates", path), "utf8") });
await templates.load(["shell/parts/notice-block.hbs", "shell/parts/notice-item.hbs", "world/tools-worldOverview.hbs"]);
installPlatform({ i18n, templates, notify: { info: () => {}, warn: () => {}, error: () => {} }, utils: { ...platform.utils } });

const { MapNotices } = await import("../../src/studios/world/app/MapNotices.js");
const { WorldOverview } = await import("../../src/studios/world/app/WorldOverview.js");
const { SettlementMaps } = await import("../../src/studios/world/app/SettlementMaps.js");

/** A world with three settlement maps of its own and a stand-in for the Local studio's controller. */
function world({ held = false, modelRun = null } = {}) {
    const states = new Map([
        ["castford", { changed: [], pinGone: false }],
        ["holloway", { changed: ["people", "supply"], pinGone: false, people: { was: 420, now: 600 } }],
        ["oldweir", { changed: [], pinGone: true }],
    ]);
    const made = [];
    const rendered = [];
    const controller = {
        cards: () => [
            { id: "castford", pinId: "p1", name: "Castford", tier: "town", people: 2900 },
            { id: "holloway", pinId: "p2", name: "Holloway", tier: "village", people: 420 },
            { id: "oldweir", pinId: "p3", name: "Old Weir", tier: "village", people: 600 },
        ],
        states: () => states,
        stateOf: (id) => states.get(id) ?? null,
        describe: (state) => state.changed.join(" and "),
        // The map whose export is drawing (L-surface step 5), set by a test
        exportingId: null,
        exportWait(id) {
            return id === this.exportingId ? `ExportWaiting ${id}` : null;
        },
        regenerate: async (ids) => {
            made.push(...ids);
            for (const id of ids) states.set(id, { changed: [], pinGone: false });
            return ids.length;
        },
        destroy() {},
    };
    const app = {
        world: { id: "w1", name: "Tutorial world", held, maps: [] },
        mapPins: [
            { id: "p1", name: "Castford" },
            { id: "p2", name: "Holloway" },
        ],
        modelRun,
        shell: { registry: { get: (id) => (id === "local" ? { create: () => controller } : null) } },
        view: { render: (regions) => rendered.push(regions) },
    };
    SettlementMaps.controller(app);
    return { app, made, rendered, states, controller };
}

const render = async (overview) => {
    const box = document.createElement("div");
    box.innerHTML = await platform.templates.render("modules/filrodens-world-map-builder/templates/world/tools-worldOverview.hbs", { overview: { maps: [], regional: [], settlementsHere: true, ...overview } });
    return box;
};

/** A group's items: each one's id, chips and act. */
const itemsOf = (list) => list.map((item) => [item.id, item.chips.map((chip) => chip.label), item.act?.action ?? null]);

test("the notice block lists every map's items: Needs doing counted, with Update all… and its count; Could be done quiet, never counted (Layers 1; FA4a)", async () => {
    const { app } = world();
    const block = WorldOverview.notices(app);
    assert.equal(block.flush, true, "the world's block, with its groups' headings");
    // Holloway Out of date and Old Weir's pin gone, both counted (decision 69); a map with no run is not
    assert.equal(block.needs.count, "2");
    assert.deepEqual(block.needs.maps, []);
    assert.equal(block.needs.settlements.count, "2");
    assert.deepEqual(itemsOf(block.needs.settlements.items), [["holloway", ["MarkOutOfDate"], "regenerateSettlementMap"], ["oldweir", ["MarkPinGone"], "deleteSettlementMap"]]);
    assert.equal(block.needs.settlements.items[0].short, "Holloway", "a settlement map by its plain name in its list");
    // Update all counts only what it would update: Out of date and Older rules (FA3)
    assert.deepEqual(block.update, { label: "UpdateAllCount 1", hint: "UpdateAllHint", action: "updateAll", icon: "run" });
    assert.deepEqual(itemsOf(block.could.maps), [["surface", ["MarkNoRun"], "goToMapTool"]], "No run yet: a quiet item, Go: Peoples and realms");
    // The Geology map out of date comes first
    app.geology = { exists: true, stale: true };
    const both = WorldOverview.notices(app);
    assert.equal(both.needs.count, "3");
    assert.deepEqual(itemsOf(both.needs.maps), [["geology", ["MarkOutOfDate"], "refreshFromSurface"]]);
    assert.equal(both.update.label, "UpdateAllCount 2");
    const box = await render({ notices: both });
    const head = box.querySelector(".fwmb-notice-block");
    assert.ok(head, "at the head of the In group");
    assert.equal(head.closest("section").getAttribute("aria-labelledby"), "fwmb-overview-in");
    const update = head.querySelector('.fwmb-notice-group--needs .fwmb-notice-head [data-action="updateAll"]');
    assert.ok(update?.classList.contains("fwmb-btn--primary"), "Update all… in Needs doing's heading");
    assert.equal(update.textContent.trim(), "UpdateAllCount 2");
    assert.match(head.querySelector(".fwmb-notice-group--needs .fwmb-notice-head").textContent, /NoticeNeedsDoing\s*3/);
    assert.deepEqual([...head.querySelectorAll(".fwmb-notice-group--needs .fwmb-notice-item")].map((item) => item.dataset.noticeItem), ["geology", "holloway", "oldweir"], "the world's maps first, then settlement maps");
    assert.match(head.querySelector(".fwmb-notice-sub").textContent, /NoticeSettlementMaps\s*2/);
    // Could be done: quiet, never counted, a Go
    const could = head.querySelector(".fwmb-notice-group--could");
    assert.equal(could.querySelector(".fwmb-notice-count"), null, "never counted");
    assert.ok(could.querySelector(".fwmb-state-mark--quiet"));
    const go = could.querySelector('[data-action="goToMapTool"][data-tool="generate"]');
    assert.ok(go?.classList.contains("fwmb-btn--go") && !go.classList.contains("fwmb-btn--primary"));
});

test("no block's needs when nothing needs doing, nothing on a held regional world's own runs, and none on a world with no Surface map", async () => {
    const held = world({ held: true });
    held.app.regionalStale = () => null;
    assert.equal(MapNotices.updateAll(held.app), null, "a held world's runs are its parent's");
    assert.equal(WorldOverview.notices(held.app), null, "nothing of its own to do: no block");
    const none = world();
    none.states.set("holloway", { changed: [], pinGone: false });
    none.states.set("oldweir", { changed: [], pinGone: false });
    const quiet = WorldOverview.notices(none.app);
    assert.equal(quiet.needs, null, "a map with no run alone is not something that needs doing");
    assert.equal(quiet.update, null, "nor anything for Update all");
    assert.equal((await render({ notices: null })).querySelector(".fwmb-notice-block"), null);
});

test("a held regional world out of date: one item, Out of date, with Cut again… in the destructive style, never primary (Ken, FA4a §10, 9)", () => {
    const held = world({ held: true });
    held.app.regionalStale = () => ({ lines: ["StaleCrop"], parent: "Aethoria", off: null });
    const block = WorldOverview.notices(held.app);
    const [item] = block.needs.maps;
    assert.deepEqual([item.id, item.state, item.chips.map((chip) => [chip.label, chip.icon])], ["surface", "regionalStale", [["MarkOutOfDate", "sync"]]]);
    assert.match(item.reason, /NoticeRegionalStale Aethoria,StaleCrop/);
    assert.deepEqual([item.act.action, item.act.style, item.act.data], ["cutAgain", "danger-quiet", [{ name: "world-id", value: "w1" }]]);
    assert.equal(block.update, null, "Update all leaves it: its runs are its parent's");
});

test("the table's rows: no Generate again of their own (the block's); the marks say what changed; the rows without the settlement icon", async () => {
    const { app } = world();
    const rows = SettlementMaps.overview(app);
    assert.deepEqual(rows.map((row) => [row.name, "again" in row]), [
        ["Castford", false],
        ["Holloway", false],
        ["Old Weir", false],
    ]);
    assert.match(rows[1].marks[0].tooltip, /NoticeSettlementStale/);
    assert.equal(rows[2].marks[0].tooltip, "NoticePinGone");
    const box = await render({ settlements: rows });
    assert.equal(box.querySelector('[data-action="regenerateSettlementMap"]'), null);
    const row = box.querySelectorAll("tbody tr")[1];
    assert.deepEqual([...row.querySelectorAll(".fwmb-settlement-actions .fwmb-btn")].map((button) => button.dataset.action), ["openSettlementMap", "deleteSettlementMap"]);
    assert.equal(row.querySelector('th[scope="row"] .fwmb-icon'), null, "no settlement icon before the name");
    assert.equal(row.querySelector(".fwmb-state-mark .fwmb-compact-label").textContent, "MarkOutOfDate");
});

test("the block's Generate again makes that map again from its pin, then draws the lists again; nothing for a map up to date or whose pin has gone", async () => {
    const { app, made, rendered } = world();
    assert.equal(await SettlementMaps.regenerate(app, "castford"), false, "up to date");
    assert.equal(await SettlementMaps.regenerate(app, "oldweir"), false, "its pin gone: nothing to make it from");
    assert.equal(await SettlementMaps.regenerate(app, "elsewhere"), false, "not this world's");
    assert.deepEqual(made, []);
    assert.equal(await SettlementMaps.regenerate(app, "holloway"), true);
    assert.deepEqual(made, ["holloway"]);
    assert.deepEqual(rendered.at(-1), ["worldbar", "context"]);
    assert.equal(WorldOverview.notices(app).needs.settlements.items.some((item) => item.id === "holloway"), false, "up to date once made again");
});

test("its pin gone: Delete settlement map…, in the destructive style, never primary (FA4a §10, 9)", () => {
    const { app } = world();
    const block = WorldOverview.notices(app);
    const gone = block.needs.settlements.items.find((item) => item.id === "oldweir");
    // A pin gone is counted in Needs doing (decision 69) but never updated
    assert.ok(gone, "counted");
    assert.deepEqual([gone.chips.map((chip) => chip.label), gone.act.action, gone.act.style], [["MarkPinGone"], "deleteSettlementMap", "danger-quiet"]);
    assert.deepEqual(gone.act.data, [{ name: "settlement-id", value: "oldweir" }]);
});

test("while a map's export draws, its Generate again waits, saying why (L-surface step 5)", async () => {
    const { app, made, controller } = world();
    controller.exportingId = "holloway";
    const item = WorldOverview.notices(app).needs.settlements.items.find((each) => each.id === "holloway");
    assert.equal(item.act.off, "ExportWaiting holloway");
    const box = await render({ notices: WorldOverview.notices(app) });
    const button = box.querySelector('[data-notice-item="holloway"] button');
    assert.equal(button.getAttribute("aria-disabled"), "true");
    assert.equal(button.dataset.action, undefined, "nothing to press");
    assert.equal(button.getAttribute("data-tooltip"), "ExportWaiting holloway");
    assert.equal(await SettlementMaps.regenerate(app, "holloway"), false);
    assert.deepEqual(made, []);
    controller.exportingId = null;
    assert.equal(await SettlementMaps.regenerate(app, "holloway"), true, "once it ends");
});
