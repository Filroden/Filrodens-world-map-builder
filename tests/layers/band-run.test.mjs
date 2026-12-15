// An Underground map's run (B3b; BandGeneration, BandRun, BandCells), promoted from B3a's Y8
// harness: P0JBVA with checkpoint 08's cultures (Hillfolk living on both maps) and two peoples
// living only below, its Geology map, and two bands (0.5 to 2 km, 2 to 3.5 km), each run on a
// stand-in studio as Generate on the band would: its cells, its payload, the run (on the main
// thread here) and the run written onto the band's own document.
//
// Checked: the places are pins of the band's own tiers, on open floor, the tunnels untouched; the
// world's ages reach below by each event kind's rule; the top band's gates are cave mouths naming
// their places, the deeper band none; the deposits a band works are never worked above; the file
// keeps the band's pins, roads, regions and run, and refuses what does not fit; the fingerprint
// moves with what the band reads only; and a band run again gives the same places.
import "../mesh/foundry-stubs.mjs";
import assert from "node:assert/strict";
import { before, test } from "node:test";
import { installPlatform, platform } from "../../src/platform/index.js";
import { SURFACE_SKIP, loadP0Surface, p0Studio } from "./helpers.mjs";
import { readJson } from "../generator/helpers.mjs";

let nextId = 0;
installPlatform({
    ...platform,
    worldLocks: undefined,
    notify: { warn: () => {}, info: () => {}, error: () => {} },
    i18n: { localize: (key) => key, format: (key, values) => `${key}:${JSON.stringify(values ?? {})}`, lang: "en" },
    utils: { ...platform.utils, randomID: () => `r${String(++nextId).padStart(15, "0")}`, deepClone: (value) => structuredClone(value), mergeObject: (target, source) => Object.assign(target, source) },
});

const { FILRODENSWMB } = await import("../../src/config.js");
const { runGenerator } = await import("../../src/studios/world/generator/Pipeline.js");
const { Digest } = await import("../../src/studios/world/layers/Digest.js");
const { Frame } = await import("../../src/studios/world/layers/Frame.js");
const { Geology } = await import("../../src/studios/world/layers/Geology.js");
const { MapDocument } = await import("../../src/studios/world/app/MapDocument.js");
const { BandGeneration } = await import("../../src/studios/world/app/BandGeneration.js");
const { RunInputs, UNDERGROUND_INPUTS } = await import("../../src/studios/world/app/RunInputs.js");
const { UndergroundFile } = await import("../../src/studios/world/layers/UndergroundFile.js");
const { WorldLinks } = await import("../../src/studios/world/app/WorldLinks.js");
const UNDERGROUND = await import("../../src/studios/world/layers/UndergroundKind.js");

const quick = { pause: () => Promise.resolve() };
const BAND = FILRODENSWMB.GENERATOR.BAND;
const STONEFOLK = { id: "stonefolk", name: "Stonefolk", color: "#b0794b", nameBase: "Dwarven", openness: 0.5, density: 1, dwelling: "underground", miningAffinity: 0.8, habitat: { coast: -0.3, river: 0 }, homelands: [] };
const DEEPFOLK = { id: "deepfolk", name: "Deepfolk", color: "#7a5aa6", nameBase: "Elven", openness: 0.3, density: 1, dwelling: "underground", miningAffinity: 0.4, habitat: { coast: 0.4, river: 0 }, homelands: [] };

/** The stand-in studio with its two bands run, and what each run gave. */
let world = null;

/** A band run as Generate runs it (BandGeneration.run without its overlay): its cells, payload, run and apply. */
async function runBand(app, map) {
    app.document = map.document;
    const settings = BandGeneration.settings(app, map);
    const built = BandGeneration.cells(app, map, settings.world?.density ?? 1);
    const result = await runGenerator(BandGeneration.payload(app, map, settings, built), quick);
    BandGeneration.apply(app, map, result, settings);
    return result;
}

before(async () => {
    if (SURFACE_SKIP) return;
    const checkpoint = readJson(new URL("../../samples/tutorial/08-places-and-labels.json", import.meta.url));
    const settings = structuredClone(checkpoint.generatorSettings);
    const cultures = checkpoint.cultures.map((culture) => (culture.name === "Hillfolk" ? { ...culture, dwelling: "both", miningAffinity: 0.3 } : { ...culture }));
    // Events of each rule: a people living only below arriving, a plague, a famine, a placed disaster and a held civil war
    settings.ages[1].events = [...settings.ages[1].events, { kind: "arrival", culture: "deepfolk" }, { kind: "plague" }, { kind: "famine" }, { kind: "disaster", place: { x: 700, y: 700 } }, { kind: "civilWar", place: { x: 850, y: 1050 } }];
    const app = await p0Studio();
    // The studio's document accessors (decision 60), with the Surface map's document and onSurface
    class Stub {}
    MapDocument.expose(Stub);
    Object.setPrototypeOf(app, Stub.prototype);
    const surface = new MapDocument();
    app.document = surface;
    app.surfaceMade = true;
    app.onSurface = (read) => {
        const was = app.document;
        app.document = surface;
        try {
            return read();
        } finally {
            app.document = was;
        }
    };
    Object.assign(app.uiState, { cultures: [...cultures, STONEFOLK, DEEPFOLK], generatorSettings: { ...settings, underground: { mines: true } }, customPinStyles: [], customLabelStyles: [], customRouteStyles: [], customRegionStyles: [] });
    Object.assign(app, { worldLinks: [], removedLinks: [], linksChanged: () => {}, _repaintVectors: () => {}, markDirty: () => {} });
    // Its Geology map, made from the surface as the studio makes it
    const { mapData, surface: rasters } = loadP0Surface();
    const digest = Digest.build(rasters, rasters.seaLevel);
    const record = Digest.record(digest, { faults: Geology.faultsOf(mapData.tectonicFaults), plates: null });
    const made = Geology.make({ digest: Digest.unpack(record), frame: Frame.of(mapData), seed: Geology.seedOf(mapData.seed) });
    Object.assign(app.geology, { exists: true, made, file: { seed: mapData.seed }, deposit: () => ({ visibility: "all" }) });
    const top = await app.underground.add({ band: { top: 0.5, bottom: 2 } });
    const deep = await app.underground.add({ band: { top: 2, bottom: 3.5 } });
    const tunnels = { top: top.routes.length, deep: deep.routes.length };
    const results = { top: await runBand(app, top), deep: await runBand(app, deep) };
    world = { app, top, deep, tunnels, results, events: settings.ages.reduce((sum, age) => sum + (age.events?.length ?? 0), 0) };
});

/** A band's pins the run made, of a kind. */
const made = (map, kind = null) => map.document.mapPins.filter((pin) => pin.generated && (!kind || pin.generated.kind === kind));

test("each band's places are pins of its own tiers, on its open floor, its tunnels untouched", { skip: SURFACE_SKIP }, () => {
    const { app, top, deep, tunnels } = world;
    const T = BAND.PIN_TIERS;
    const tiers = new Set([T.capital, ...T.sizes, T.castle, T.former, T.mine]);
    for (const map of [top, deep]) {
        const run = map.document.modelRun;
        assert.ok(run, `${map.names.full} has a run`);
        assert.equal(run.bandRevision, BAND.REVISION);
        const towns = made(map, "town");
        assert.ok(towns.length > 5, `${map.names.full}: ${towns.length} settlements`);
        assert.ok(towns.some((pin) => pin.generated.tier === T.capital), "a realm's seat");
        for (const pin of made(map)) assert.ok(tiers.has(pin.generated.tier), `${pin.generated.kind} as ${pin.generated.tier}`);
        const width = map.frame().width;
        for (const pin of towns) {
            assert.equal(pin.generated.underground, true);
            assert.ok(map.mask[Math.floor(pin.y) * width + Math.floor(pin.x)] >= 0, `${pin.name} stands on open floor`);
            assert.ok(pin.generated.cavern, `${pin.name} names its cavern`);
        }
        assert.ok(map.document.layerSets.some((set) => set.levels[0]?.regions.some((region) => region.generated?.kind === "realm")), "its realms");
        assert.ok(map.roads.every((route) => route.transport !== FILRODENSWMB.ROUTES.TUNNEL_TRANSPORT), "its roads are on its floors");
        BandGeneration.onBand(app, map, () => assert.equal(RunInputs.stale(app, UNDERGROUND_INPUTS), false, "up to date once run"));
    }
    assert.deepEqual({ top: top.routes.length, deep: deep.routes.length }, tunnels, "a run never changes the tunnels");
});

test("the world's ages reach below by each event kind's rule (Ken, b3-plan.md §10, 4)", { skip: SURFACE_SKIP }, () => {
    const { top, events } = world;
    const report = top.document.modelRun.band.events;
    assert.equal(report.kept + report.dropped.length, events, "every event kept or dropped, once");
    const why = (kind) => report.dropped.filter((entry) => entry.kind === kind).map((entry) => entry.why);
    assert.deepEqual(why("famine"), ["never"], "a famine stays on the surface");
    assert.deepEqual(why("plague"), [], "a plague reaches below");
    assert.deepEqual(why("arrival"), [], "the arrival of a people living below reaches it");
    for (const entry of report.dropped) assert.ok(["never", "livesAbove", "bothWorlds", "noPlace", "outOfReach", "notHeld"].includes(entry.why), `${entry.kind}: ${entry.why}`);
});

test("the top band's places near the surface each have a gate, a cave mouth naming its place; the deeper band none", { skip: SURFACE_SKIP }, () => {
    const { app, top, deep } = world;
    const towns = made(top, "town").filter((pin) => pin.generated.cavern);
    const gated = towns.filter((pin) => pin.generated.nearSurface);
    assert.ok(gated.length >= 1 && gated.length <= Math.max(1, Math.round(towns.length * BAND.NEAR_SURFACE_SHARE)), `${gated.length} of ${towns.length}`);
    assert.equal(new Set(gated.map((pin) => pin.generated.cavern)).size, gated.length, "one a cavern");
    const links = new Map(WorldLinks.all(app).map((link) => [link.id, link]));
    for (const pin of gated) {
        const link = links.get(pin.generated.gate);
        assert.ok(link, `${pin.name}'s gate ${pin.generated.gate} is a link`);
        assert.equal(link.place, pin.id, "naming its place");
        assert.ok(pin.generated.gateClearKm === null || pin.generated.gateClearKm > 0);
    }
    assert.equal(made(deep).filter((pin) => pin.generated.nearSurface).length, 0);
});

test("mines below work the deposits in reach for their own people first, never one worked above (Ken, B3a's checkpoint)", { skip: SURFACE_SKIP }, () => {
    const { top, deep } = world;
    const worked = (map) => new Set(map.document.mapPins.map((pin) => pin.generated?.mine?.deposit).filter((deposit) => deposit !== undefined && deposit !== null).map(String));
    const above = worked(top);
    for (const deposit of worked(deep)) assert.ok(!above.has(deposit), `deposit ${deposit} worked on both bands`);
    const mines = top.document.modelRun.band.mines;
    assert.ok(mines, "the top band read the Geology map");
    assert.equal(mines.own, made(top, "mine").length, "its own mines are its pins");
});

test("the band's file keeps its pins, roads, regions, owners and run, and refuses what does not fit", { skip: SURFACE_SKIP }, () => {
    const { top } = world;
    const file = JSON.parse(JSON.stringify(top.fileNow()));
    const back = UndergroundFile.read(file);
    assert.equal(back.pins.length, top.document.mapPins.length);
    assert.equal(back.roads?.length ?? 0, top.roads.length);
    assert.equal(back.layerSets.length, top.document.layerSets.length);
    assert.ok(Object.keys(back.owners ?? {}).length > 0, "who holds each cell");
    assert.equal(back.run.run, top.document.modelRun.run);
    assert.equal(back.run.bandRevision, BAND.REVISION);
    // Input safety (rules.md): each field read in its range, ids unique, nothing reaching a prototype,
    // and a run made on another mesh not read
    const bad = structuredClone(file);
    bad.pins = [...bad.pins, { id: "x", x: "far", y: null }, JSON.parse('{"__proto__": {"polluted": true}, "id": "y", "x": 1e12}'), { ...bad.pins[0] }];
    bad.run = { ...bad.run, cellCount: bad.run.cellCount + 1 };
    const checked = UndergroundFile.read(bad);
    assert.ok(checked.pins.every((pin) => Number.isFinite(pin.x) && Number.isFinite(pin.y) && Math.abs(pin.x) < 1e9), "every point a point on the map");
    assert.equal(new Set(checked.pins.map((pin) => pin.id)).size, checked.pins.length, "ids unique");
    assert.equal(checked.run ?? null, null, "a run that does not fit its mesh dropped");
    assert.equal({}.polluted, undefined);
    assert.equal(Object.getPrototypeOf(checked.pins.at(-1)), Object.prototype);
});

test("its fingerprint moves with what the band reads: its homelands, its settings", { skip: SURFACE_SKIP }, () => {
    const { app, deep } = world;
    const changed = () => BandGeneration.onBand(app, deep, () => RunInputs.changed(app, UNDERGROUND_INPUTS));
    assert.deepEqual(changed(), []);
    const file = deep.file;
    deep.file = { ...file, homelands: { stonefolk: [{ x: 900, y: 900 }] } };
    assert.deepEqual(changed(), ["homelands"]);
    deep.file = { ...file, runSettings: { ...(file.runSettings ?? {}), world: { ...(file.runSettings?.world ?? {}), density: 1.7 } } };
    assert.deepEqual(changed(), ["settings"]);
    deep.file = file;
    assert.deepEqual(changed(), []);
});

test("a band run again with the same settings gives the same places, named alike", { skip: SURFACE_SKIP }, async () => {
    const { app, deep } = world;
    const places = () => made(deep, "town").map((pin) => [pin.name, Math.round(pin.x), Math.round(pin.y), pin.generated.tier]).sort((a, b) => (a[0] < b[0] ? -1 : 1));
    const before = places();
    await runBand(app, deep);
    assert.deepEqual(places(), before);
});

test("a regional world's cut carries the band's pins, labels, regions and roads in its crop, and the reader's own move its fingerprint", { skip: SURFACE_SKIP }, () => {
    const { app, top } = world;
    const { mapData } = loadP0Surface();
    const crop = { mapWidth: 800, mapHeight: 600, world: { zoom: 2, originX: 300, originY: 250, rootW: 2000, rootH: 1600 }, params: mapData.params };
    const [file] = app.underground.filesForCut(crop);
    const checked = UndergroundFile.read(JSON.parse(JSON.stringify(file)));
    assert.ok(checked, "a file the band's reader takes");
    assert.ok(checked.pins.length > 0 && checked.pins.length < top.document.mapPins.length, `${checked.pins.length} of ${top.document.mapPins.length} pins, those in the crop`);
    assert.ok(checked.pins.every((pin) => pin.x >= 0 && pin.x <= 800 && pin.y >= 0 && pin.y <= 600), "at the regional world's pixels");
    assert.ok(checked.layerSets.length > 0 && Object.keys(checked.owners ?? {}).length > 0, "its realms, on the crop's mesh");
    assert.equal(checked.run ?? null, null, "its run stays its parent's");
    assert.equal(checked.homelands ?? null, null);
    // The crop fingerprint: only what is the reader's own
    const { UNDERGROUND_KIND } = UNDERGROUND;
    const frame = top.frame();
    const plan = { cropBox: { x: 600, y: 500, width: 800, height: 600 }, zoomScale: 1 };
    const before = JSON.stringify(UNDERGROUND_KIND.cut.print(app, plan));
    const pin = top.document.mapPins.find((each) => each.generated && each.x > 650 && each.x < 1350 && each.y > 550 && each.y < 1050);
    assert.ok(pin && frame.width > 0, "a generated pin in the crop");
    pin.x += 1;
    assert.equal(JSON.stringify(UNDERGROUND_KIND.cut.print(app, plan)), before, "a generated pin moving changes nothing of the reader's");
    pin.generated.edited = true;
    assert.notEqual(JSON.stringify(UNDERGROUND_KIND.cut.print(app, plan)), before, "an edited one is the reader's");
    pin.x -= 1;
    delete pin.generated.edited;
});

test("the band's own pin styles are made as the Surface map's are: an id, a colour and a label of their own, each made once", () => {
    const app = { uiState: {} };
    const find = BandGeneration.pinStyleFinder(app);
    const capital = find("undergroundCapital");
    const hold = find("abandonedHold");
    for (const style of [capital, hold]) {
        assert.equal(typeof style.id, "string");
        assert.ok(style.id.length > 0 && style.color && style.label?.quickStyle, `${style.tier} shaped as a style`);
    }
    assert.equal(find("undergroundCapital"), capital, "found again, not made again");
    assert.equal(app.uiState.customPinStyles.filter((style) => style.tier === "undergroundCapital").length, 1);
    assert.ok(find("undergroundCity")?.id, "a tier the Surface map's defaults hold comes from them");
});

test("each kind of map offers its own tiers' pin styles: the band's below, the Surface map's above, the reader's own and a pin's chosen one on both", async () => {
    const { PinStyles } = await import("../../src/studios/world/app/PinStyles.js");
    const app = { uiState: {}, mapType: "surface" };
    PinStyles.ensure(app);
    const find = BandGeneration.pinStyleFinder(app);
    const hold = find("abandonedHold");
    find("undergroundCapital");
    app.uiState.customPinStyles.push({ id: "mine0000own00001", name: "Shrine", icon: "star" });
    const tiers = () => new Set(PinStyles.offered(app).map((style) => style.tier ?? "own"));
    const above = tiers();
    assert.ok(above.has("city") && above.has("undergroundCity") && above.has("own"), "the Surface map's run's tiers, its case B dwellings below and the reader's own");
    assert.ok(!above.has("abandonedHold") && !above.has("undergroundCapital"), "never the band's own");
    app.mapType = "underground";
    const below = tiers();
    assert.ok(below.has("undergroundCapital") && below.has("abandonedHold") && below.has("castle") && below.has("own"));
    assert.ok(!below.has("city") && !below.has("port") && !below.has("ruin"), "never the surface's");
    app.mapType = "surface";
    assert.ok(PinStyles.offered(app, hold.id).includes(hold), "a pin's chosen style stays shown");
});
