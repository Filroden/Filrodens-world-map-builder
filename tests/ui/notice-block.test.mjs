// The notice block (FA4a, decision 69; the design system's NoticeBlock card; MapNotices): one item
// a map, its chips (needs doing first) and its one act; Needs doing counted, Could be done never;
// settlement maps last, in their own list; the act drawn by where it shows (a panel's one act
// primary, never an act that discards work, which takes the destructive style); a tool's panel head
// showing the items it reads, then how many other maps need doing; Worlds' card and side panel from
// the record as saved; and each map's states written on its card at the save.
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
await templates.load(["shell/parts/notice-block.hbs", "shell/parts/notice-item.hbs"]);
installPlatform({ i18n, templates, notify: { info: () => {}, warn: () => {}, error: () => {} }, utils: { ...platform.utils } });

const { MapNotices } = await import("../../src/studios/world/app/MapNotices.js");
const { WorldRecord } = await import("../../src/kernel/worlds/WorldRecord.js");
const { WorldsPanel } = await import("../../src/studios/world/app/WorldsPanel.js");

const render = async (block, extra = {}) => {
    const box = document.createElement("div");
    box.innerHTML = await platform.templates.render("modules/filrodens-world-map-builder/templates/shell/parts/notice-block.hbs", { block, ...extra });
    return box;
};

/** A world's maps as the runs list them (MapNotices.entries), without an open world. */
const entries = () => [
    { id: "g1", type: "geology", name: "LayerGeologyFull", short: "LayerGeologyFull", state: "stale", also: ["older"], offers: [] },
    { id: "s1", type: "surface", name: "LayerSurfaceFull", short: "LayerSurfaceFull", state: "older", also: [], offers: ["terrain", "pins"], pins: 3, cultures: 0, saved: true },
    { id: "u1", type: "underground", name: "Deeps", short: "Deeps", state: "leftOut", leftOut: { reason: "newer", version: 9 }, also: [], offers: [] },
    { id: "t1", type: "settlement", name: "SettlementMapNamed Castford", short: "Castford", state: "older", also: [], offers: [], saved: true },
    { id: "t2", type: "settlement", name: "SettlementMapNamed Holloway", short: "Holloway", state: "pinGone", also: [], offers: [], saved: true },
];
const app = { world: { id: "w1" } };

test("one item a map, its chips needs doing first; Needs doing counted, Could be done never; settlement maps last in their own list", () => {
    const block = MapNotices.items(app, { scope: "world", entries: entries(), update: true });
    assert.equal(block.flush, true);
    assert.equal(block.needs.count, "5", "every needs item counted: Can't be opened and Pin gone included");
    assert.deepEqual(block.needs.maps.map((item) => [item.id, item.chips.map((chip) => chip.label)]), [
        ["g1", ["MarkOutOfDate", "MarkOlderRules"]],
        ["s1", ["MarkOlderRules"]],
        ["u1", ["MarkLeftOut"]],
    ]);
    assert.deepEqual(block.needs.settlements.items.map((item) => [item.short, item.chips[0].label]), [["Castford", "MarkOlderRules"], ["Holloway", "MarkPinGone"]]);
    assert.equal(block.needs.settlements.count, "2");
    // Each item's reasons, one a state, joined
    assert.equal(block.needs.maps[0].reason, "NoticeGeologyStale NoticeOlderGeology");
    assert.match(block.needs.maps[2].reason, /LeftOutNewerLine 9/);
    // Could be done: an offer on the same map is its own item; pins are the settlement maps'
    assert.deepEqual(block.could.maps.map((item) => [item.id, item.key, item.name, item.chips.map((chip) => [chip.label, chip.icon])]), [
        ["s1", "terrain", "LayerSurfaceFull", [["MarkOlderTerrain", null]]],
        ["s1", "pins", "SettlementMaps", []],
    ]);
    assert.equal(block.could.maps[1].reason, "NoticePins 3");
    // Update all counts Out of date and Older rules only (FA3)
    assert.equal(block.update.label, "UpdateAllCount 3");
    assert.equal(MapNotices.updateCount(app, [...block.needs.maps, ...block.needs.settlements.items]), 3);
});

test("each act drawn by where it shows: a Go plain, the overview's plain, a panel's one act primary, an act that discards work never primary (Ken, FA4a §10, 9)", () => {
    const at = (place) => Object.fromEntries(MapNotices.items(app, { scope: "world", at: place, entries: entries() }).needs.maps.map((item) => [item.id, [item.act.action, item.act.style]]));
    assert.deepEqual(at("overview"), { g1: ["refreshFromSurface", null], s1: ["goToMapTool", "go"], u1: ["remakeUnderground", "danger-quiet"] });
    assert.deepEqual(at("panel"), { g1: ["refreshFromSurface", "primary"], s1: ["goToMapTool", "go"], u1: ["remakeUnderground", "danger-quiet"] });
    const settlements = MapNotices.items(app, { scope: "world", entries: entries() }).needs.settlements.items;
    assert.deepEqual(settlements.map((item) => [item.act.action, item.act.style]), [["regenerateSettlementMap", null], ["deleteSettlementMap", "danger-quiet"]]);
    // On the settlement map itself, its own actions (the Local studio's), Generate again primary there
    const own = MapNotices.items(app, { scope: "map", mapId: "t1", at: "settlement", entries: entries() }).needs.settlements.items[0].act;
    assert.deepEqual([own.action, own.data, own.style], ["local", [{ name: "local", value: "generateAgain" }], "primary"]);
    // Upgrade terrain… changes the land: never primary
    const terrain = MapNotices.items(app, { scope: "map", mapId: "s1", tool: "scene", at: "panel", entries: entries() }).could.maps[0].act;
    assert.deepEqual([terrain.action, terrain.style], ["upgradeTerrain", "danger-quiet"]);
});

test("a tool's panel head: only the items that tool shows, then how many other maps need doing, with Go: World overview", async () => {
    // The Surface map's Older rules shows at Peoples and realms and the tools that read the run; its older terrain at Map setup
    const generate = MapNotices.items(app, { scope: "map", mapId: "s1", tool: "influences", at: "panel", entries: entries() });
    assert.deepEqual(generate.needs.maps.map((item) => item.key), ["needs"]);
    assert.equal(generate.could, null, "Map setup's offer is not this tool's");
    assert.equal(generate.flush, false, "a map's block: no headings");
    assert.equal(generate.others.count, 4);
    assert.deepEqual([generate.others.label, generate.others.go.action, generate.others.go.data], ["NoticeOtherMaps 4", "openWorldTool", [{ name: "tool", value: "worldOverview" }]]);
    const scene = MapNotices.items(app, { scope: "map", mapId: "s1", tool: "scene", at: "panel", entries: entries() });
    assert.deepEqual([scene.needs, scene.could.maps.map((item) => item.key)], [null, ["terrain"]]);
    // The Geology map's states show at every one of its tools
    assert.equal(MapNotices.items(app, { scope: "map", mapId: "g1", tool: "geologyExport", at: "panel", entries: entries() }).needs.maps.length, 1);
    // An unsaved map named by its type still finds its items (WorldRecord.names)
    assert.equal(MapNotices.items(app, { scope: "map", mapId: "geology", tool: "geologySetup", entries: [{ ...entries()[0], id: "geology" }] }).needs.maps.length, 1);
    const box = await render(generate, { place: "fwmb-panel-notice" });
    assert.equal(box.querySelector(".fwmb-notice-head"), null);
    const item = box.querySelector(".fwmb-notice-item");
    assert.equal(item.dataset.noticeKey, "needs");
    assert.ok(item.querySelector(".fwmb-btn--go"));
    assert.equal(item.querySelector(".fwmb-state-mark").dataset.tooltip, "NoticeOlderSurfaceHint", "the chip's tooltip says what today's rules bring");
    const more = box.querySelector(".fwmb-notice-more");
    assert.match(more.textContent, /NoticeOtherMaps 4/);
    assert.equal(more.querySelector("button").dataset.tool, "worldOverview");
});

test("the world's block drawn: Needs doing's heading with its count and Update all…, settlement maps under their own heading, Could be done quiet", async () => {
    const box = await render(MapNotices.items(app, { scope: "world", entries: entries(), update: true }));
    const needs = box.querySelector(".fwmb-notice-group--needs");
    assert.equal(needs.getAttribute("role"), "status");
    assert.match(needs.querySelector(".fwmb-notice-head").textContent, /NoticeNeedsDoing\s*5/);
    assert.equal(needs.querySelector('.fwmb-notice-head [data-action="updateAll"]').dataset.tooltip, "UpdateAllHint");
    assert.deepEqual([...needs.querySelectorAll(".fwmb-notice-list--settlements .fwmb-notice-name")].map((name) => name.textContent.trim()), ["Castford", "Holloway"], "by their short names");
    const could = box.querySelector(".fwmb-notice-group--could");
    assert.equal(could.getAttribute("role"), "note");
    assert.equal(could.querySelector(".fwmb-notice-count"), null);
    assert.equal(could.querySelector('[data-action="upgradeTerrain"]').className, "fwmb-btn fwmb-btn--danger-quiet");
    // Drawn without acts (Worlds' side panel, Update all's rows)
    const bare = await render(MapNotices.items(app, { scope: "world", entries: entries() }), { noAct: true });
    assert.equal(bare.querySelector(".fwmb-notice-act"), null);
    // An empty block is not drawn
    assert.equal((await render(MapNotices.items(app, { scope: "world", entries: [] }))).innerHTML.trim(), "");
});

test("an act off says why and does nothing; a busy one waits", async () => {
    const viewing = { world: { id: "w1" }, viewOnly: true, viewOnlyHint: () => "ViewOnlyHint" };
    const block = MapNotices.items(viewing, { scope: "world", entries: entries() });
    assert.equal(block.needs.maps[0].act.off, "ViewOnlyHint");
    assert.equal(MapNotices.updateAll(viewing), null, "Update all… not offered view only");
    const box = await render(block);
    const off = box.querySelector('[data-notice-item="g1"] button');
    assert.deepEqual([off.getAttribute("aria-disabled"), off.dataset.tooltip, off.dataset.action], ["true", "ViewOnlyHint", undefined]);
    const busy = MapNotices.items({ world: { id: "w1" }, geology: { busy: true } }, { scope: "world", entries: entries() });
    assert.equal(busy.needs.maps[0].act.busy, true);
});

test("each map's states and offers written on its card at the save, and read back from it (FA4a §10, 3)", () => {
    const said = MapNotices.saved(app, entries());
    assert.deepEqual(said.get("g1"), { states: ["stale", "older"], offers: [], settlement: false });
    assert.deepEqual(said.get("s1"), { states: ["older"], offers: [{ kind: "terrain" }, { kind: "pins", count: 3 }], settlement: false });
    assert.deepEqual(said.get("t2").states, ["pinGone"]);
    const card = WorldRecord.mapCard({ ...said.get("s1"), states: [...said.get("s1").states, "nonsense"] });
    assert.deepEqual([card.states, card.offers], [["older"], [{ kind: "terrain" }, { kind: "pins", count: 3 }]], "only the known states and offers kept");
    assert.deepEqual(WorldRecord.cardStates({ maps: [] }, { type: "surface", ...said.get("s1") }), { states: ["older"], offers: [{ kind: "terrain" }, { kind: "pins", count: 3 }] });
    // A card saved before FA4a: read from FA3's fields
    assert.deepEqual(WorldRecord.cardStates({ maps: [] }, { type: "surface", run: true, edited: true, older: true, terrain: true }).states, ["stale", "older"]);
    assert.deepEqual(WorldRecord.cardStates({ maps: [] }, { type: "surface", run: false }).states, ["noRun"]);
});

test("Worlds: a saved world's block from its record, its card counting what needs doing; a held regional world's Out of date worked out now", async () => {
    const node = {
        id: "w1",
        name: "Aethoria",
        maps: [
            { id: "s1", type: "surface", states: ["stale"], offers: [{ kind: "pins", count: 2 }] },
            { id: "g1", type: "geology", states: ["older"], offers: [] },
        ],
        settlementCards: [{ id: "t1", pinId: "p1", name: "Castford", states: ["pinGone"] }],
        marks: [],
    };
    const block = MapNotices.ofRecord(node);
    assert.deepEqual(block.needs.maps.map((item) => [item.id, item.chips.map((chip) => chip.label)]), [["g1", ["MarkOlderRules"]], ["s1", ["MarkOutOfDate"]]], "in the order maps are updated");
    assert.equal(block.needs.maps[1].reason, "NoticeSurfaceStaleAny", "as saved: what changed isn't known");
    assert.deepEqual(block.needs.settlements.items.map((item) => item.short), ["Castford"]);
    assert.deepEqual(block.could.maps.map((item) => [item.key, item.reason]), [["pins", "NoticePins 2"]]);
    assert.ok(block.needs.maps.every((item) => item.act === null), "no acts: Open is the side panel's");
    const [count] = WorldsPanel.marks(node);
    assert.deepEqual([count.kind, count.label, count.tooltip], ["stale", "WorldsNeedDoing 3", "LayerGeologyFull, LayerSurfaceFull, SettlementMapNamed Castford"]);
    // A held regional world: its Surface map's states are its parent's; its own Out of date leads
    const held = { id: "w2", held: true, parentName: "Aethoria", stale: [{ rule: "crop", parentName: "Aethoria" }], maps: [{ id: "s2", type: "surface", run: true }], marks: ["held"] };
    const heldBlock = WorldsPanel.notices(held);
    assert.deepEqual(heldBlock.needs.maps.map((item) => [item.state, item.chips[0].icon]), [["regionalStale", "sync"]]);
    assert.match(heldBlock.needs.maps[0].reason, /NoticeRegionalStale Aethoria,StaleLine StaleCrop Aethoria/);
    assert.deepEqual(WorldsPanel.marks(held).map((mark) => mark.label), ["WorldsNeedDoingOne", "MarkRegionalWorld"]);
    // Nothing to do: no count chip
    assert.deepEqual(WorldsPanel.marks({ maps: [{ type: "surface", states: [], offers: [] }], marks: [] }), []);
    const box = await render(heldBlock, { noAct: true });
    assert.ok(box.querySelector(".fwmb-notice-head"), "a world's block: its headings");
});

test("a panel whose own act is its reason keeps its primary: the block's acts drawn as secondary there (call 21)", () => {
    const item = (style) => ({ id: "m", act: { label: "Generate again", action: "go", style } });
    const block = { needs: { count: 1, maps: [item("primary")], settlements: { count: 1, items: [item("primary")] } }, could: { maps: [item("primary"), item("go")], settlements: null } };
    const plain = MapNotices.secondary(block);
    assert.deepEqual([plain.needs.maps[0].act.style, plain.needs.settlements.items[0].act.style, plain.could.maps[0].act.style, plain.could.maps[1].act.style], [null, null, null, "go"], "a Go keeps its look");
    assert.equal(block.needs.maps[0].act.style, "primary", "the block given is left as it was");
    assert.equal(MapNotices.secondary(null), null);
});
