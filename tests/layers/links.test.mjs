// The world's links between its maps (Sub B2b3; plan §2.3, §5.3), on a stand-in studio over P0JBVA:
// the record's rules (what a cave mouth and a shaft may join, a point inside the world, ids once);
// cave mouths generated on dry steep ground clear of the surface's settlements, each reading the
// surface above it (the digest at its point, stamped with its hash, out of date once the hash moves
// on, read again by Refresh); shafts inside a cavern of both bands; generated ids that stay through
// a remake, the reader's links kept and their deletions not placed again; a map removed taking its
// links, a band moved past another losing its shafts; a link's change one undo step of the map it
// is made on; and the world record's round trip through Worlds.save, each end renamed to its map's
// saved id. No worker here, so the jobs run on the main thread, as GenerationWorkers falls back to.
import "../mesh/foundry-stubs.mjs";
import assert from "node:assert/strict";
import { test } from "node:test";
import { installPlatform, platform } from "../../src/platform/index.js";
import { createWebStore, MemoryRecords } from "../../src/platform/web/store.js";
import { ICONS_SHEET, stylesheet } from "../support/stylesheets.mjs";
import { SURFACE_SKIP, loadP0Digest, p0Studio } from "./helpers.mjs";

let ids = 0;
installPlatform({
    ...platform,
    worldLocks: undefined,
    store: createWebStore(new MemoryRecords()),
    utils: { ...platform.utils, randomID: () => `id${++ids}` },
    i18n: { localize: (key) => key, format: (key) => key, lang: "en" },
    templates: { render: async () => "<p></p>" },
    notify: { info: () => {}, warn: () => {} },
});

const { FILRODENSWMB } = await import("../../src/config.js");
const { LINK_KINDS, MAP_TYPES, WorldRecord } = await import("../../src/kernel/worlds/WorldRecord.js");
const { Worlds } = await import("../../src/kernel/worlds/Worlds.js");
const { Links, insetPoint, insidePolygon, bearingOf } = await import("../../src/studios/world/layers/Links.js");
const { WorldLinks } = await import("../../src/studios/world/app/WorldLinks.js");
const { Digest } = await import("../../src/studios/world/layers/Digest.js");

/**
 * A stand-in studio over P0JBVA with its Surface map made (the links' upper end), a document whose
 * ledgers record the link steps, settlement pins where asked, and its Underground maps' bands.
 */
async function studio({ bands = [{ top: 0.5, bottom: 2 }, { top: 2, bottom: 4 }], pins = [] } = {}) {
    const app = await p0Studio();
    const surfaceDocument = { id: "surface", globalHistoryLedger: [], globalRedoLedger: [] };
    Object.assign(app, {
        surfaceMade: true,
        surfaceDocument,
        document: surfaceDocument,
        mapType: MAP_TYPES.SURFACE,
        mapPins: pins,
        mapRoutes: [],
        meshSession: null,
        onSurface: (read) => read(),
        changes: [],
        linksChanged(touched) {
            this.changes.push(touched);
        },
    });
    app.uiState.customPinStyles = [{ id: "city", tier: "city" }];
    for (const band of bands) await app.underground.add({ band });
    WorldLinks.load(app, null);
    return app;
}

const frameOf = (app) => WorldLinks.frame(app);

test("the record's rules: a cave mouth joins the Surface map and the top band, a shaft neighbouring bands, inside the world, each id once", () => {
    const world = {
        maps: [
            { id: "s1", type: MAP_TYPES.SURFACE },
            { id: "g1", type: MAP_TYPES.GEOLOGY },
            { id: "u2", type: MAP_TYPES.UNDERGROUND, band: { top: 2, bottom: 4 } },
            { id: "u1", type: MAP_TYPES.UNDERGROUND, band: { top: 0.5, bottom: 2 } },
            { id: "u3", type: MAP_TYPES.UNDERGROUND, band: { top: 4, bottom: 6 } },
        ],
    };
    const link = (fields) => ({ id: "h1", kind: LINK_KINDS.SHAFT, x: 10, y: 10, upper: "u1", lower: "u2", ...fields });
    const read = (fields, root = { width: 100, height: 100 }) => WorldRecord.link(link(fields), WorldRecord.linkMaps(world), root);
    assert.deepEqual(WorldRecord.linkMaps(world), { surface: "s1", bands: ["u1", "u2", "u3"], aerial: null }, "bands by depth");
    assert.ok(read({}), "a shaft between neighbours");
    assert.equal(read({ lower: "u3" }), null, "a shaft between bands that aren't neighbours");
    assert.equal(read({ upper: "u2", lower: "u1" }), null, "a shaft upside down");
    assert.ok(read({ kind: LINK_KINDS.CAVE_MOUTH, upper: "s1", lower: "u1" }), "a cave mouth to the top band");
    assert.equal(read({ kind: LINK_KINDS.CAVE_MOUTH, upper: "s1", lower: "u2" }), null, "a cave mouth on a deeper band");
    assert.equal(read({ kind: LINK_KINDS.CAVE_MOUTH, upper: "g1", lower: "u1" }), null, "the Geology map joins nothing");
    assert.equal(read({ upper: "nowhere" }), null, "a map not in the world");
    assert.equal(read({ kind: "riverSink" }), null, "a kind after v5.0");
    assert.equal(read({ x: 120 }), null, "a point outside the world");
    assert.equal(read({ x: -1 }), null);
    assert.equal(read({ x: "ten" }), null);
    assert.equal(read({ id: "<b>" }), null, "an id not of the module's kind");
    const named = read({ name: '<img src=x onerror="alert(1)">Deepstair', x: 10.03, y: 10.97 });
    assert.equal(named.name, 'img src=x onerror="alert(1)"Deepstair', "names are plain text");
    assert.deepEqual([named.x, named.y], [10, 11], "points to a sixteenth of a root pixel");
    assert.equal(named.place, null);
    const listed = WorldRecord.validLinks(world, [link({}), link({}), link({ id: "h2", lower: "u3" }), "not a link", link({ id: "h3" })]);
    assert.deepEqual(listed.map((each) => each.id), ["h1", "h3"], "duplicates and broken links dropped alone");
    assert.deepEqual(WorldRecord.removedLinks(["mc1_2", "mc1_2", "s1-c1_1-c2_2", "h1", 7, "<x>"]), ["mc1_2", "s1-c1_1-c2_2"], "only generated ids, once");
    assert.deepEqual(WorldRecord.removedLinks(["ai3_4", "gc1_2", "hai3_4", "a<b>"]), ["ai3_4", "gc1_2"], "a sky anchor's and a gate's too (Layers 2.5c)");
    assert.equal(WorldRecord.linksOf(listed, "u2").length, 2);
    assert.equal(WorldRecord.withoutMap(listed, "u1").length, 0);
});

test("a cave mouth's reading is the light one, read safely: numbers bounded, names plain, a shaft reads nothing", () => {
    const world = { maps: [{ id: "s1", type: MAP_TYPES.SURFACE }, { id: "u1", type: MAP_TYPES.UNDERGROUND, band: { top: 0.5, bottom: 2 } }, { id: "u2", type: MAP_TYPES.UNDERGROUND, band: { top: 2, bottom: 3 } }] };
    const maps = WorldRecord.linkMaps(world);
    const digest = "a".repeat(32);
    const reading = { digest, height: 99999, slope: -4, land: "lava", faces: 400, road: "<i>the Kingsway</i>", nearest: [{ name: "<b>Castford</b>", km: 31, bearing: 12 }, { name: "", km: 2 }, { name: "A", km: 1 }, { name: "B", km: 2 }, { name: "C", km: 3 }], culture: "Hill<folk>", at: "2026-12-01T10:00:00Z" };
    const mouth = WorldRecord.link({ id: "h1", kind: LINK_KINDS.CAVE_MOUTH, x: 1, y: 1, upper: "s1", lower: "u1", reading }, maps);
    assert.deepEqual(mouth.reading, { digest, height: 20000, slope: 0, land: "land", faces: 360, road: "ithe Kingsway/i", nearest: [{ name: "bCastford/b", km: 31, bearing: 12 }, { name: "A", km: 1, bearing: null }], culture: "Hillfolk", at: "2026-12-01T10:00:00Z" });
    assert.equal(WorldRecord.link({ id: "h1", kind: LINK_KINDS.CAVE_MOUTH, x: 1, y: 1, upper: "s1", lower: "u1", reading: { ...reading, digest: "not a hash" } }, maps).reading, null);
    assert.equal(WorldRecord.link({ id: "h2", kind: LINK_KINDS.SHAFT, x: 1, y: 1, upper: "u1", lower: "u2", reading }, maps).reading, null, "a shaft keeps no reading");
});

test("bearings run clockwise from north; a point inside a polygon", () => {
    assert.equal(bearingOf(0, 0, 0, -1), 0);
    assert.equal(bearingOf(0, 0, 1, 0), 90);
    assert.equal(bearingOf(0, 0, 0, 1), 180);
    assert.equal(bearingOf(0, 0, -1, 0), 270);
    const square = [0, 0, 10, 0, 10, 10, 0, 10];
    assert.ok(insidePolygon(square, 5, 5));
    assert.ok(!insidePolygon(square, 15, 5));
});

test("a cave mouth moved in from its wall lies in its cavern, also where the wall bends back; the plain step is kept wherever it does", () => {
    const square = [0, 0, 10, 0, 10, 10, 0, 10];
    assert.deepEqual(insetPoint(square, { x: 0, y: 0 }, 1, 2), { x: 1, y: 2 });
    // A U: from the top of its left arm, the way to a heart in the right arm crosses the bay
    const bay = [0, 0, 3, 0, 3, 8, 7, 8, 7, 0, 10, 0, 10, 10, 0, 10];
    assert.ok(!insidePolygon(bay, 3 + 1, 0 + 0.5));
    const moved = insetPoint(bay, { x: 3, y: 0 }, 1, 0.5);
    assert.ok(insidePolygon(bay, moved.x, moved.y));
});

test("cave mouths on dry ground at least STEEP_DEG steep, clear of the surface's settlements, each reading the digest at its point", { skip: SURFACE_SKIP }, async () => {
    const app = await studio();
    const top = app.underground.ordered[0];
    const surface = WorldLinks.surfaceNow(app);
    assert.ok(surface, "the surface read from the Geology map's digest");
    WorldLinks.generate(app);
    const mouths = WorldLinks.all(app).filter((link) => link.kind === LINK_KINDS.CAVE_MOUTH);
    const generated = top.caverns.filter((cavern) => cavern.generated).length;
    assert.ok(mouths.length > 0 && mouths.length <= Math.round(generated * FILRODENSWMB.LINKS.ENTRANCE_SHARE), `a share of the top band's caverns (${mouths.length} of ${generated})`);
    const digest = Digest.unpack((await loadP0Digest()).record);
    const frame = frameOf(app);
    for (const mouth of mouths) {
        assert.equal(mouth.upper, "surface");
        assert.equal(mouth.lower, top.id);
        assert.match(mouth.id, /^mc\d+_\d+$/, "its id from its cavern");
        assert.equal(mouth.generated.key, mouth.id.slice(1));
        const at = WorldLinks.toMap(app, mouth, frame);
        const ground = Digest.sample(digest, at.x, at.y);
        assert.ok(ground.land && !ground.sea && !ground.lake, "on dry land");
        assert.equal(mouth.reading.digest, app.geology.surface.hash, "stamped with the digest's hash");
        assert.equal(mouth.reading.height, Math.round(ground.heightM), "the digest's height at its point");
        assert.equal(mouth.reading.slope, Math.round(ground.slopeDeg * 10) / 10);
        assert.equal(mouth.reading.land, "land");
        const cavern = top.caverns.find((each) => each.id === mouth.generated.key);
        assert.ok(insidePolygon(cavern.points, mouth.x, mouth.y), "inside its cavern");
    }
    // A settlement over one mouth keeps the next generation 25 km clear of it
    const first = mouths[0];
    const at = WorldLinks.toMap(app, first, frame);
    app.mapPins = [{ id: "p1", icon: "city", name: "Castford", pinStyle: "city", x: at.x, y: at.y }];
    WorldLinks.generate(app);
    const clearPx = FILRODENSWMB.LINKS.CLEAR_OF_SURFACE_KM / WorldLinks.surfaceNow(app).kmPerRootPx;
    const again = WorldLinks.all(app).filter((link) => link.kind === LINK_KINDS.CAVE_MOUTH);
    assert.ok(!again.some((link) => link.id === first.id), "the mouth under the settlement is gone");
    for (const mouth of again) assert.ok(Math.hypot(mouth.x - first.x, mouth.y - first.y) >= clearPx, "every mouth 25 km clear");
    // A hand mouth near it reads the settlement as its nearest place
    const near = { id: "h1", kind: LINK_KINDS.CAVE_MOUTH, x: first.x + 1, y: first.y, upper: "surface", lower: top.id };
    const reading = WorldLinks.readingOf(app, near);
    assert.equal(reading.nearest[0].name, "Castford");
    assert.equal(reading.nearest[0].bearing, 270, "west of the mouth");
});

test("shafts lie inside a cavern of both bands, one a cavern, SHAFTS_PER_PAIR a pair; ids stay through a regeneration", { skip: SURFACE_SKIP }, async () => {
    const app = await studio();
    const [upper, lower] = app.underground.ordered;
    WorldLinks.generate(app);
    const shafts = WorldLinks.all(app).filter((link) => link.kind === LINK_KINDS.SHAFT);
    assert.equal(shafts.length, FILRODENSWMB.LINKS.SHAFTS_PER_PAIR);
    const caverns = (map) => new Map(map.caverns.map((cavern) => [cavern.id, cavern]));
    const [above, below] = [caverns(upper), caverns(lower)];
    const used = new Set();
    for (const shaft of shafts) {
        assert.equal(shaft.upper, upper.id);
        assert.equal(shaft.lower, lower.id);
        const [, number, top, bottom] = shaft.id.match(/^s(\d+)-(c\d+_\d+)-(c\d+_\d+)$/);
        assert.equal(Number(number), upper.number);
        assert.ok(insidePolygon(above.get(top).points, shaft.x, shaft.y) && insidePolygon(below.get(bottom).points, shaft.x, shaft.y), "inside both caverns");
        assert.ok(!used.has(`u${top}`) && !used.has(`l${bottom}`), "one shaft a cavern");
        used.add(`u${top}`);
        used.add(`l${bottom}`);
    }
    const before = WorldLinks.all(app).map((link) => link.id);
    WorldLinks.generate(app);
    assert.deepEqual(WorldLinks.all(app).map((link) => link.id), before, "the same ids placed again");
});

test("the generator keeps the reader's links (by hand, edited, locked) and never places a deleted one again", { skip: SURFACE_SKIP }, async () => {
    const app = await studio();
    WorldLinks.generate(app);
    const [first, second, third] = WorldLinks.all(app);
    const top = app.underground.ordered[0];
    const hand = { id: "hmine", kind: LINK_KINDS.CAVE_MOUTH, x: first.x + 2, y: first.y + 2, upper: "surface", lower: top.id, place: null, reading: null, generated: null };
    const moved = { ...second, x: second.x + 0.5, generated: { ...second.generated, edited: true } };
    const links = WorldLinks.all(app)
        .filter((link) => link.id !== third.id)
        .map((link) => (link.id === second.id ? moved : link));
    assert.ok(WorldLinks.change(app, [...links, hand], { key: "edit" }, [third.id]));
    WorldLinks.generate(app);
    const now = WorldLinks.all(app);
    assert.ok(now.some((link) => link.id === "hmine"), "a link by hand kept");
    assert.deepEqual(now.find((link) => link.id === second.id), moved, "an edited one kept as it is");
    assert.ok(!now.some((link) => link.id === third.id), "a deleted one not placed again");
    assert.ok(Links.isKept(hand) && Links.isKept(moved) && !Links.isKept(first));
});

test("a link's change is one undo step of the map it is made on, its deletions with it; Redo puts it back", { skip: SURFACE_SKIP }, async () => {
    const app = await studio();
    WorldLinks.generate(app);
    const before = WorldLinks.all(app);
    const gone = before[0];
    app.changes.length = 0;
    assert.ok(WorldLinks.change(app, before.slice(1), { key: "FILRODENSWMB.UI.UndoStepDelete" }, [gone.id]));
    assert.equal(WorldLinks.change(app, before.slice(1), { key: "again" }, [gone.id]), false, "no change, no step");
    assert.deepEqual(app.surfaceDocument.globalHistoryLedger, [WorldLinks.LEDGER], "on the Surface map's ledger");
    assert.ok(app.changes[0].has("surface") && app.changes[0].has(gone.lower), "the maps at its ends told");
    assert.deepEqual(WorldLinks.next(app, true), { key: "FILRODENSWMB.UI.UndoStepDelete" });
    const redo = [];
    assert.ok(WorldLinks.step(app, true, redo));
    assert.deepEqual(WorldLinks.all(app), before);
    assert.deepEqual(app.removedLinks, []);
    assert.ok(WorldLinks.step(app, false, []));
    assert.equal(WorldLinks.find(app, gone.id), null);
    assert.deepEqual(app.removedLinks, [gone.id]);
    // A step of the map the reader is on: an Underground map's document holds its own
    const underground = app.underground.ordered[0];
    app.document = underground.document;
    assert.ok(WorldLinks.change(app, [], { key: "clear" }));
    assert.equal(underground.document.globalHistoryLedger.at(-1), WorldLinks.LEDGER);
    assert.equal(WorldLinks.next(app, true).key, "clear");
    app.document = app.surfaceDocument;
    assert.equal(WorldLinks.next(app, true).key, "FILRODENSWMB.UI.UndoStepDelete", "each map its own steps");
});

test("Remake's and Refresh's steps carry the links they placed again; Undo puts them back", { skip: SURFACE_SKIP }, async () => {
    const app = await studio();
    WorldLinks.generate(app);
    const before = WorldLinks.all(app);
    WorldLinks.replace(app, before.slice(2));
    const step = { links: WorldLinks.stepOf(app, before) };
    assert.equal(WorldLinks.stepOf(app, WorldLinks.all(app)), undefined, "nothing changed, nothing carried");
    WorldLinks.restore(app, step, true);
    assert.deepEqual(WorldLinks.all(app), before);
    WorldLinks.restore(app, step, false);
    assert.equal(WorldLinks.all(app).length, before.length - 2);
});

test("a cave mouth's reading goes out of date with the surface's digest, and Refresh reads it again", { skip: SURFACE_SKIP }, async () => {
    const app = await studio();
    WorldLinks.generate(app);
    const mouth = WorldLinks.all(app).find((link) => link.kind === LINK_KINDS.CAVE_MOUTH);
    const hand = { ...mouth, id: "hmine", generated: null, reading: { ...mouth.reading } };
    WorldLinks.replace(app, [...WorldLinks.all(app), hand]);
    assert.ok(!WorldLinks.stale(app, hand));
    const hash = app.geology.surface.hash;
    app.geology.surface = { ...app.geology.surface, hash: "b".repeat(32) };
    assert.ok(WorldLinks.stale(app, WorldLinks.find(app, "hmine")), "out of date once the hash moves on");
    const { world } = app;
    app.world = { ...world, held: true };
    assert.ok(!WorldLinks.stale(app, WorldLinks.find(app, "hmine")), "never in a held regional world, whose readings are its parent's (Ken's 25b tests)");
    app.world = world;
    assert.ok(!Links.stale({ ...hand, kind: LINK_KINDS.SHAFT }, "c".repeat(32)), "a shaft is never out of date");
    WorldLinks.generate(app, { maps: [app.underground.ordered[0].id], reread: true });
    assert.equal(WorldLinks.find(app, "hmine").reading.digest, "b".repeat(32), "the reader's own mouth read again");
    assert.ok(!WorldLinks.stale(app, WorldLinks.find(app, "hmine")));
    app.geology.surface = { ...app.geology.surface, hash };
});

test("a map removed takes its links; a band moved past another loses its shafts; a map between two bands takes their shafts' place", { skip: SURFACE_SKIP }, async () => {
    const app = await studio({ bands: [{ top: 0.5, bottom: 2 }, { top: 2, bottom: 4 }, { top: 4, bottom: 6 }] });
    WorldLinks.generate(app);
    const [first, second, third] = app.underground.ordered;
    const shafts = (upper, lower) => WorldLinks.all(app).filter((link) => link.upper === upper.id && link.lower === lower.id);
    assert.ok(shafts(first, second).length && shafts(second, third).length);
    const { gone, kept } = WorldLinks.withoutMap(app, second.id);
    assert.equal(gone.length, shafts(first, second).length + shafts(second, third).length, "Remove…'s count");
    assert.ok(kept.every((link) => link.upper !== second.id && link.lower !== second.id));
    // The second band moved below the third: the rules refuse its old shafts
    const moved = { maps: WorldLinks.asWorld(app).maps.map((map) => (map.id === second.id ? { ...map, band: { top: 6, bottom: 7 } } : map)) };
    const after = WorldLinks.afterMaps(app, moved);
    assert.equal(after.gone.length, shafts(first, second).length + shafts(second, third).length);
    assert.ok(after.kept.some((link) => link.kind === LINK_KINDS.CAVE_MOUTH), "the cave mouths stay");
    // A map added between the first two bands: their shafts go, the new map's are placed
    const top = app.underground.ordered[0];
    await app.underground.remove?.(second.id);
    WorldLinks.replace(app, WorldLinks.asLinks(app, WorldLinks.all(app)));
    WorldLinks.generate(app);
    assert.ok(shafts(top, third).length > 0, "the bands either side, neighbours now, joined");
    const between = await app.underground.add({ band: { top: 2, bottom: 3 } });
    WorldLinks.generate(app, { maps: [between.id] });
    assert.equal(shafts(top, third).length, 0, "their shafts gone");
    assert.ok(shafts(top, between).length > 0 && shafts(between, third).length > 0);
});

test("links are saved with the world, each end under its map's saved id; a world with none gains no field", { skip: SURFACE_SKIP }, async () => {
    const app = await studio();
    WorldLinks.generate(app);
    const links = WorldLinks.all(app);
    const [first, second] = app.underground.ordered;
    const settings = { setup: {} };
    const map = (id, linkId, type, extra = {}) => ({ id, linkId, type, data: { x: 1 }, changed: true, card: extra, blobs: [], page: null });
    const result = await Worlds.save({
        world: null,
        name: "Linked",
        settings,
        maps: [map(null, "surface", MAP_TYPES.SURFACE), map(null, first.id, MAP_TYPES.UNDERGROUND, { number: 1, band: first.file.band }), map(null, second.id, MAP_TYPES.UNDERGROUND, { number: 2, band: second.file.band })],
        links,
        removedLinks: ["mc1_1", "<x>"],
    });
    const saved = result.world;
    const ids = Object.fromEntries(result.maps.map((each, index) => [["surface", first.id, second.id][index], each.id]));
    assert.equal(saved.links.length, links.length, "every link kept");
    for (const [index, link] of saved.links.entries()) {
        assert.equal(link.id, links[index].id);
        assert.equal(link.upper, ids[links[index].upper]);
        assert.equal(link.lower, ids[links[index].lower]);
    }
    assert.deepEqual(saved.removedLinks, ["mc1_1"]);
    const reopened = await Worlds.get(saved.id);
    assert.deepEqual(reopened.links, saved.links, "read back the same");
    WorldLinks.saved(app, saved, new Map(Object.entries(ids)));
    assert.deepEqual(WorldLinks.all(app), saved.links);
    // A world saved with no links has no links field (the round trip of the five fixtures)
    const plain = await Worlds.save({ world: null, name: "Plain", settings, maps: [map(null, "surface", MAP_TYPES.SURFACE)] });
    assert.ok(!("links" in plain.world) && !("removedLinks" in plain.world));
});

test("a link's name (Sub B2b3b): one of its kind's forms, the same for the same link every time; the generator names its links", { skip: SURFACE_SKIP }, async () => {
    const app = await studio();
    const forms = (kind) => FILRODENSWMB.LINKS.FORMS[kind];
    const mouth = { id: "hmine", kind: LINK_KINDS.CAVE_MOUTH, x: 100, y: 100 };
    const name = WorldLinks.nameFor(app, mouth);
    assert.equal(typeof name, "string");
    assert.ok(name.length > 0);
    assert.equal(WorldLinks.nameFor(app, mouth), name, "the same every time");
    assert.ok(forms(LINK_KINDS.CAVE_MOUTH).length === 3 && forms(LINK_KINDS.SHAFT).length === 3);
    WorldLinks.generate(app);
    assert.ok(WorldLinks.all(app).every((link) => typeof link.name === "string" && link.name.length > 0), "every generated link named");
    const again = WorldLinks.all(app).map((link) => link.name);
    WorldLinks.generate(app);
    assert.deepEqual(WorldLinks.all(app).map((link) => link.name), again, "named the same when placed again");
});

test("a link's visibility (Sub B2b3b): GM only and Hidden kept, Everyone left out, anything else read as Everyone", () => {
    const world = { maps: [{ id: "s1", type: MAP_TYPES.SURFACE }, { id: "u1", type: MAP_TYPES.UNDERGROUND, band: { top: 0.5, bottom: 2 } }] };
    const maps = WorldRecord.linkMaps(world);
    const read = (visibility) => WorldRecord.link({ id: "h1", kind: LINK_KINDS.CAVE_MOUTH, x: 1, y: 1, upper: "s1", lower: "u1", visibility }, maps);
    assert.equal(read("gm").visibility, "gm");
    assert.equal(read("none").visibility, "none");
    assert.ok(!("visibility" in read("all")));
    assert.ok(!("visibility" in read("<script>")));
    assert.ok(FILRODENSWMB.LABELS.PLACEMENT.PIN_TIERS.link.order > Math.max(...Object.entries(FILRODENSWMB.LABELS.PLACEMENT.PIN_TIERS).filter(([tier]) => tier !== "link").map(([, value]) => value.order)), "links' names laid out last");
});

test("links have a look of their own, not a pin style (Ken, 2026-12-06): never a pin icon, the Link label style added", async () => {
    const { existsSync } = await import("node:fs");
    const { LinkStyles } = await import("../../src/studios/world/app/LinkStyles.js");
    assert.ok(!Object.hasOwn(FILRODENSWMB.INFRASTRUCTURE_ICONS, "swap_vertical_circle"), "not among the pin icons");
    const look = LinkStyles.look();
    assert.match(look.path, /\/assets\/icons\/swap_vertical_circle\.svg$/, "the interface's icon, with its own licence");
    assert.ok(existsSync(new URL(`../../${FILRODENSWMB.LINKS.LOOK.ICON}`, import.meta.url)));
    assert.ok(!existsSync(new URL("../../assets/pinhead-icons/swap_vertical_circle.svg", import.meta.url)), "no Material icon among the Pinhead icons");
    const app = { uiState: { customPinStyles: [{ id: "a", tier: "city" }], customLabelStyles: [] }, world: null, underground: { maps: [{}] } };
    assert.ok(LinkStyles.ensure(app));
    assert.deepEqual(app.uiState.customPinStyles.map((style) => style.tier), ["city"], "the pin styles left alone");
    assert.deepEqual(app.uiState.customLabelStyles.map((style) => style.id), [LinkStyles.LABEL_ID]);
    assert.equal(LinkStyles.ensure(app), false, "nothing more the second time");
});

test("a link is marked with the way it leads from the map in view (B2b3d): down from its upper end, up from its lower", async () => {
    const { existsSync } = await import("node:fs");
    const { LinkStyles } = await import("../../src/studios/world/app/LinkStyles.js");
    const { LINKS_INSPECT } = await import("../../src/studios/world/inspect/LinkKinds.js");
    const mouth = { id: "m1", kind: "caveMouth", upper: "surface", lower: "u1" };
    const shaft = { id: "s1", kind: "shaft", upper: "u1", lower: "u2" };
    assert.equal(LinkStyles.direction(mouth, "surface"), "down");
    assert.equal(LinkStyles.direction(mouth, "u1"), "up");
    assert.equal(LinkStyles.direction(shaft, "u1"), "down");
    assert.equal(LinkStyles.direction(shaft, "u2"), "up");
    assert.match(LinkStyles.look("down").path, /\/assets\/icons\/arrow_circle_down\.svg$/);
    assert.match(LinkStyles.look("up").path, /\/assets\/icons\/arrow_circle_up\.svg$/);
    assert.equal(LinkStyles.look("down").color, LinkStyles.look().color, "the same colour and size as links in general");
    assert.equal(LinkStyles.look("up").scale, LinkStyles.look().scale);
    assert.equal(LinkStyles.iconOf(shaft, "u1"), "arrow-circle-down");
    assert.equal(LinkStyles.iconOf(shaft, "u2"), "arrow-circle-up");
    assert.equal(typeof LINKS_INSPECT.iconOf, "function", "Inspect marks each link by its direction");
    const css = stylesheet(ICONS_SHEET);
    for (const { path, icon } of [FILRODENSWMB.LINKS.LOOK.DOWN, FILRODENSWMB.LINKS.LOOK.UP]) {
        assert.ok(existsSync(new URL(`../../${path}`, import.meta.url)), `${path} in the interface icons`);
        assert.ok(css.includes(`.fwmb-icon--${icon} {`) && css.includes(`../${path}`), `fwmb-icon--${icon} in the icons' sheet`);
    }
});

test("sky anchors (Layers 4): one under each of the Aerial map's islands, joining it to the Surface map with the surface's reading; they follow their islands through Remake islands…, an edited one kept; a landing joins the same two maps", { skip: SURFACE_SKIP }, async () => {
    const { AerialMaps } = await import("../../src/studios/world/layers/AerialMaps.js");
    const app = await studio({ bands: [] });
    app.worldState = app.uiState;
    app.aerialChanged = () => {};
    app.aerial = new AerialMaps(app);
    const sky = await app.aerial.add({});
    WorldLinks.generate(app);
    const anchors = WorldLinks.all(app).filter((link) => link.kind === LINK_KINDS.SKY_ANCHOR);
    assert.equal(anchors.length, sky.anchors.length);
    assert.ok(anchors.length > 0);
    const frame = frameOf(app);
    for (const anchor of anchors) {
        assert.deepEqual([anchor.upper, anchor.lower], [sky.id, "surface"], "the Aerial map above, the Surface map below");
        assert.equal(anchor.reading?.digest, app.geology.surface.hash, "the surface's reading where it stands");
        const at = WorldLinks.toMap(app, anchor, frame);
        assert.ok(sky.islandAt(at.x, at.y), "under its island");
        assert.ok(anchor.name, "named as the generator names its links");
    }
    assert.deepEqual(WorldLinks.maps(app), { surface: "surface", bands: [], aerial: sky.id });
    // A landing by hand joins the same maps, the Aerial map its upper end; the other way round is refused
    const landing = { id: "hland", kind: LINK_KINDS.LANDING, x: anchors[0].x, y: anchors[0].y, upper: sky.id, lower: "surface", place: null, reading: null, generated: null };
    assert.equal(WorldLinks.asLinks(app, [landing]).length, 1);
    assert.equal(WorldLinks.asLinks(app, [{ ...landing, upper: "surface", lower: sky.id }]).length, 0);
    assert.equal(WorldLinks.asLinks(app, [{ ...landing, kind: LINK_KINDS.SKY_ANCHOR, lower: "nowhere" }]).length, 0);
    // An edited anchor is the reader's; Remake islands… with another seed moves the rest with their islands
    const edited = { ...anchors[0], x: anchors[0].x + 1, generated: { ...anchors[0].generated, edited: true } };
    WorldLinks.replace(app, [...WorldLinks.all(app).filter((link) => link.id !== edited.id), edited, landing]);
    sky.remake({ seed: "another sky" });
    WorldLinks.generate(app, { maps: [sky.id] });
    const after = WorldLinks.all(app);
    assert.deepEqual(after.find((link) => link.id === edited.id), edited, "the edited anchor kept");
    assert.ok(after.some((link) => link.id === "hland"), "the landing kept");
    // A deleted one stays deleted through a save and an opening (Layers 2.5c)
    const gone = after.find((link) => link.kind === LINK_KINDS.SKY_ANCHOR && !Links.isKept(link));
    const world = { ...WorldLinks.asWorld(app), links: after.filter((link) => link.id !== gone.id), removedLinks: [gone.id] };
    WorldLinks.load(app, JSON.parse(JSON.stringify({ ...world, removedLinks: WorldRecord.removedLinks(world.removedLinks) })));
    WorldLinks.generate(app, { maps: [sky.id] });
    assert.equal(WorldLinks.find(app, gone.id), null, "never placed again");
    app.removedLinks = [];
    WorldLinks.generate(app, { maps: [sky.id] });
    assert.ok(WorldLinks.find(app, gone.id), "and placed again only when no longer deleted");
    const generated = after.filter((link) => link.kind === LINK_KINDS.SKY_ANCHOR && !Links.isKept(link));
    assert.deepEqual(new Set(generated.map((link) => link.id)), new Set(sky.anchors.map((anchor) => `a${anchor.island}`).filter((id) => id !== edited.id)), "the rest under the islands as they are now");
    // Removing the Aerial map takes its links with it
    assert.equal(WorldLinks.withoutMap(app, sky.id).kept.length, 0);
    // The Links tool places a landing by hand on an island, from either map; never in open sky
    const { LinkTool } = await import("../../src/studios/world/app/LinkTool.js");
    const choose = LinkTool.choose;
    LinkTool.choose = () => {};
    try {
        assert.deepEqual(LinkTool.kinds(app).map((kind) => kind.value), ["landing"], "on the Surface map with no bands: a landing up");
        Object.assign(app, { mapType: MAP_TYPES.AERIAL, aerialShown: sky, document: sky.document });
        assert.deepEqual(LinkTool.kinds(app).map((kind) => [kind.value, kind.other]), [["landing", "surface"]]);
        const [island] = sky.anchors;
        const placed = LinkTool.place(app, island.x, island.y);
        assert.deepEqual([placed?.kind, placed?.upper, placed?.lower], [LINK_KINDS.LANDING, sky.id, "surface"]);
        assert.ok(placed.name && placed.reading === null && placed.generated === null);
        assert.equal(LinkTool.place(app, -50, -50), null, "open sky");
    } finally {
        LinkTool.choose = choose;
    }
});

test("a settlement at each end (Layers 2.5b) is kept only when ticked: anything but true is no tick, and an unticked link gains no field", () => {
    const world = { maps: [{ id: "s1", type: MAP_TYPES.SURFACE }, { id: "u1", type: MAP_TYPES.UNDERGROUND, band: { top: 0.5, bottom: 2 } }] };
    const maps = WorldRecord.linkMaps(world);
    const read = (seat) => WorldRecord.link({ id: "h1", kind: LINK_KINDS.CAVE_MOUTH, x: 1, y: 1, upper: "s1", lower: "u1", seat }, maps);
    assert.equal(read(true).seat, true);
    for (const seat of [undefined, null, false, "true", "", 1, 0, {}, []]) assert.ok(!("seat" in read(seat)), JSON.stringify(seat));
});

/** The studio's world saved as MapStudio saves it, its links and their steps then named by its maps' saved ids. */
async function saveLinked(app) {
    const bands = app.underground.ordered;
    const map = (linkId, type, card) => ({ id: null, linkId, type, data: { x: 1 }, changed: true, card, blobs: [], page: null });
    const maps = [map(app.surfaceDocument.id, MAP_TYPES.SURFACE), ...bands.map((band, index) => map(band.id, MAP_TYPES.UNDERGROUND, { number: index + 1, band: band.file.band }))];
    const old = maps.map((each) => each.linkId);
    const result = await Worlds.save({ world: null, name: "Linked", settings: { setup: {} }, maps, links: WorldLinks.all(app), removedLinks: app.removedLinks ?? [] });
    WorldLinks.saved(app, result.world, new Map(old.map((id, index) => [id, result.maps[index].id])));
    const known = new Set(result.maps.map((each) => each.id));
    return () => WorldLinks.all(app).filter((link) => !known.has(link.upper) || !known.has(link.lower)).length;
}

test("Undo after a first save puts links back that join the world's saved maps: a link's step, a run's and a layer map's refresh", { skip: SURFACE_SKIP }, async () => {
    const { VectorHistory } = await import("../../src/studios/world/app/VectorHistory.js");
    const linked = async () => {
        const app = await studio();
        Object.assign(app, { pinHistory: [], pinRedoStack: [], globalHistoryLedger: [], globalRedoLedger: [] });
        Object.assign(app.surfaceDocument, { pinHistory: app.pinHistory, pinRedoStack: app.pinRedoStack });
        WorldLinks.generate(app);
        const all = WorldLinks.all(app);
        assert.ok(all.length > 1);
        return { app, all };
    };

    const own = await linked();
    WorldLinks.change(own.app, own.all.slice(1), { key: "delete" }, [own.all[0].id]);
    let lost = await saveLinked(own.app);
    WorldLinks.step(own.app, true, []);
    assert.deepEqual([WorldLinks.all(own.app).length, lost()], [own.all.length, 0], "a deleted link");

    const run = await linked();
    WorldLinks.replace(run.app, run.all.slice(1));
    VectorHistory.push(run.app, VectorHistory.composite([VectorHistory.edited(["x"]), VectorHistory.links(run.all, run.all.slice(1))]));
    lost = await saveLinked(run.app);
    VectorHistory.step(run.app, true);
    assert.deepEqual([WorldLinks.all(run.app).length, lost()], [run.all.length, 0], "a run");

    const layer = await linked();
    const [band] = layer.app.underground.ordered;
    const step = { links: { before: layer.all, after: layer.all.slice(1) } };
    band.history.push(step);
    WorldLinks.replace(layer.app, step.links.after);
    lost = await saveLinked(layer.app);
    WorldLinks.replace(layer.app, step.links.before);
    assert.equal(lost(), 0, "a layer map's refresh");
});

test("an island's settlement source, and its ways down, are none while its mesh is open but its land is not made", async () => {
    const { SettlementSource } = await import("../../src/studios/world/settlement/SettlementSource.js");
    const { WaysDown } = await import("../../src/studios/world/settlement/WaysDown.js");
    const sky = { id: "skyDoc", mapPins: [] };
    const app = { mapWidth: 60, mapHeight: 40, meshSession: { mesh: {} }, uiState: { world: null, customPinStyles: [] }, surfaceDocument: { id: "surface", mapPins: [] }, document: sky, underground: { ordered: [] }, aerial: { made: { id: "sky", document: sky } }, worldLinks: [{ id: "ai0_0", kind: "skyAnchor", x: 20, y: 20, upper: "sky", lower: "surface" }] };
    assert.equal(app.currentElevationData, undefined);
    assert.equal(SettlementSource.of(app, { sky: true }), null);
    assert.equal(WaysDown.into(app, SettlementSource.of(app, { sky: true })), null);
});
