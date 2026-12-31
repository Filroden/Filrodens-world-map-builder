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
// moves with what the band reads only; and a band run again gives the same places. B3c: the
// influences painted on a band reach its run, its fingerprint and its file; its travel network;
// Undo and Redo of its run; and its cavern mask kept as runs for Undo. L-under a: the band's
// settlement source (BandSettlementSource) and a place's spec and levels made from it.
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
const { WorldRecord } = await import("../../src/kernel/worlds/WorldRecord.js");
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
    const checkpoint = readJson(new URL("../../tests/fixtures/tutorial-v4/08-places-and-labels.json", import.meta.url));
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

test("each band's places are pins of the Surface map's tiers, never the Underground ones, on its open floor, its tunnels untouched", { skip: SURFACE_SKIP }, () => {
    const { app, top, deep, tunnels } = world;
    const T = FILRODENSWMB.GENERATOR.PIN_TIERS;
    // One set of styles above and below (Ken's B3c tests): the Underground tiers are the Surface map's case B's
    const tiers = new Set(Object.values(T).filter((tier) => !FILRODENSWMB.GENERATOR.UNDERGROUND.TIERS.includes(tier)));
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

test("a population entered on a band's pin is its run's to build to, and marks the run out of date", { skip: SURFACE_SKIP }, () => {
    const { app, deep } = world;
    const changed = () => BandGeneration.onBand(app, deep, () => RunInputs.changed(app, UNDERGROUND_INPUTS));
    const seats = () => BandGeneration.seats(app, deep, BandGeneration.cells(app, deep));
    const before = seats();
    const pin = made(deep, "town").find((each) => !each.generated.edited && !each.generated.locked);
    assert.ok(!before.some((seat) => seat.pin === pin.id), "a generated pin is no seat");
    pin.userFigures = { population: 25000 };
    try {
        const own = seats().find((seat) => seat.pin === pin.id);
        assert.equal(own?.target, 25000);
        assert.deepEqual(changed(), ["seats"]);
        // On a style of no tier it is a seat of its own kind, from a town's population up
        const style = pin.pinStyle;
        pin.pinStyle = "none";
        assert.equal(seats().find((seat) => seat.pin === pin.id)?.kind, "entered");
        pin.userFigures.population = 40;
        assert.ok(!seats().some((seat) => seat.pin === pin.id), "a village's figure builds no town");
        pin.pinStyle = style;
    } finally {
        delete pin.userFigures;
    }
    assert.deepEqual([seats(), changed()], [before, []]);
});

test("a run held to an entered population makes that town of it", { skip: SURFACE_SKIP }, async () => {
    const { app, deep } = world;
    const pin = made(deep, "town").sort((a, b) => a.generated.population - b.generated.population).at(-3);
    const settings = BandGeneration.settings(app, deep);
    pin.userFigures = { population: Math.round(pin.generated.population / 2) };
    try {
        const built = BandGeneration.cells(app, deep, settings.world?.density ?? 1);
        const seat = BandGeneration.seats(app, deep, built).find((each) => each.pin === pin.id);
        const result = await runGenerator(BandGeneration.payload(app, deep, settings, built), quick);
        const place = result.places.find((each) => each.seat?.includes(pin.id));
        assert.ok(place, "its town is the pin's");
        assert.ok(Math.abs(place.population / seat.target - 1) < 0.05, `${place.population} for ${seat.target}`);
    } finally {
        delete pin.userFigures;
    }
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

test("each kind of map offers its own tiers' pin styles: the Surface map's case B dwellings above only, the rest and the reader's own on both (B3c)", async () => {
    const { PinStyles } = await import("../../src/studios/world/app/PinStyles.js");
    const app = { uiState: {}, mapType: "surface" };
    PinStyles.ensure(app);
    app.uiState.customPinStyles.push({ id: "mine0000own00001", name: "Shrine", icon: "star" });
    const city = app.uiState.customPinStyles.find((style) => style.tier === "undergroundCity");
    const tiers = () => new Set(PinStyles.offered(app).map((style) => style.tier ?? "own"));
    const above = tiers();
    assert.ok(above.has("city") && above.has("ruinedTown") && above.has("undergroundCity") && above.has("own"), "the Surface map's run's tiers, its case B dwellings below and the reader's own");
    app.mapType = "underground";
    const below = tiers();
    assert.ok(below.has("capital") && below.has("city") && below.has("town") && below.has("castle") && below.has("ruinedTown") && below.has("own"), "the same styles below");
    assert.ok(!below.has("undergroundCity") && !below.has("undergroundTown"), "never the case B dwellings' own");
    assert.ok(PinStyles.offered(app, city.id).includes(city), "a pin's chosen style stays shown");
});

// ---------------------------------------------------------------------------- B3c: exploring below

test("influences painted on a band reach its run: more food where Capacity is raised, in its fingerprint and its file (B3c)", { skip: SURFACE_SKIP }, async () => {
    const { app, deep } = world;
    const { MAX_INFLUENCE_LEVEL } = await import("../../src/studios/world/mesh/Influences.js");
    const influences = deep.meshSession.influences;
    const food = (built) => built.cells.food.reduce((sum, value) => sum + value, 0);
    const plain = food(deep.bandCells(1));
    const changed = () => BandGeneration.onBand(app, deep, () => RunInputs.changed(app, UNDERGROUND_INPUTS));
    assert.deepEqual(changed(), []);
    influences.layer("capacity").owners.fill(MAX_INFLUENCE_LEVEL);
    try {
        assert.ok(food(deep.bandCells(1)) > plain * 1.2, "the floor feeds more");
        assert.equal(food(deep.bandCells(1, { influences: false })), plain, "the base layer reads the floor as it is");
        assert.deepEqual(changed(), ["influences"]);
        // A run saved before B3c (no influences in its fingerprint) is out of date by them too (Ken's B3c tests)
        const inputs = deep.document.modelRun.inputs;
        deep.document.modelRun.inputs = { ...inputs, influences: undefined };
        assert.deepEqual(changed(), ["influences"]);
        deep.document.modelRun.inputs = inputs;
        // Saved with the band and read back; a field that is not text is dropped
        const file = JSON.parse(JSON.stringify(deep.fileNow()));
        assert.equal(typeof file.influences?.capacity, "string");
        assert.equal(UndergroundFile.read(file).influences.capacity, file.influences.capacity);
        const bad = { ...file, influences: JSON.parse('{"capacity": 7, "security": {"x": 1}, "__proto__": {"polluted": true}}') };
        assert.equal(UndergroundFile.read(bad).influences ?? null, null);
        assert.equal({}.polluted, undefined);
    } finally {
        influences.restoreKind("capacity", null);
    }
    assert.deepEqual(changed(), []);
});

test("a band's travel network: its open floor and tunnels joined, rock reached by no edge, each tunnel marked a road (B3c)", { skip: SURFACE_SKIP }, async () => {
    const { deep } = world;
    const { bandTravelGraph } = await import("../../src/studios/world/travel/TravelGraph.js");
    const built = deep.bandCells(1, { influences: false });
    const mesh = deep.meshSession.mesh;
    const graph = bandTravelGraph(built, mesh);
    assert.equal(graph.count, mesh.modelCount, "on the band mesh's model cells");
    const open = new Set(built.modelOf);
    let rockEdges = 0;
    for (let cell = 0; cell < graph.count; cell++) if (!open.has(cell)) rockEdges += graph.adjStart[cell + 1] - graph.adjStart[cell];
    assert.equal(rockEdges, 0, "no edge reaches rock");
    const tunnels = graph.tunnel.reduce((sum, flag) => sum + flag, 0);
    assert.ok(tunnels > 0 && tunnels <= built.tunnelEdges.length, `${tunnels} tunnel edges`);
    for (let edge = 0; edge < graph.tunnel.length; edge++) {
        if (graph.tunnel[edge]) assert.ok(open.has(graph.edgeA[edge]) && open.has(graph.edgeB[edge]), "a tunnel joins open floor");
    }
    // Every open cell reaches another: the band is one network, but for caverns no tunnel reaches
    const joined = built.modelOf.filter((cell) => graph.adjStart[cell + 1] > graph.adjStart[cell]).length;
    assert.ok(joined / built.modelOf.length > 0.9, `${joined} of ${built.modelOf.length} open cells joined`);
    // Every tunnel open to walk is kept, into a dark lake or sea with no dry floor too (Ken's B3c
    // tests: such tunnels were lost, and journeys went the long way round); only a flooded tunnel
    // or one into a drowned cavern is left out
    const ended = new Set(built.tunnelEnds.map((end) => end.id));
    const flooded = FILRODENSWMB.ROUTES.FLOODED_TUNNEL_STYLE;
    const kindOf = (node) => deep.network.nodes[node].kind;
    const lost = deep.network.tunnels.filter((tunnel) => !ended.has(tunnel.id) && tunnel.route.quickStyle !== flooded && kindOf(tunnel.a) !== "drowned" && kindOf(tunnel.b) !== "drowned");
    assert.deepEqual(lost.map((tunnel) => tunnel.id), [], "no walkable tunnel lost");
});

test("Undo takes a band's run off its document as one step, and Redo puts it back (B3c)", { skip: SURFACE_SKIP }, async () => {
    const { app, deep } = world;
    const { VectorHistory } = await import("../../src/studios/world/app/VectorHistory.js");
    const pins = () => deep.document.mapPins.map((pin) => pin.id).sort();
    const ran = pins();
    const run = deep.document.modelRun;
    const steps = deep.document.pinHistory.length;
    await runBand(app, deep);
    assert.equal(deep.document.pinHistory.length, steps + 1, "the run is one step of the band's");
    const again = pins();
    BandGeneration.onBand(app, deep, () => VectorHistory.step(app, true));
    assert.deepEqual(pins(), ran, "the pins as before the run");
    assert.equal(deep.document.modelRun, run, "and its run");
    BandGeneration.onBand(app, deep, () => VectorHistory.step(app, false));
    assert.deepEqual(pins(), again);
    // A pin moved by hand is a step of its own, undone alone
    const pin = deep.document.mapPins.find((each) => each.generated);
    const at = [pin.x, pin.y];
    BandGeneration.onBand(app, deep, () => {
        VectorHistory.push(app, VectorHistory.snapshot(app));
        pin.x += 5;
    });
    BandGeneration.onBand(app, deep, () => VectorHistory.step(app, true));
    const back = deep.document.mapPins.find((each) => each.id === pin.id);
    assert.deepEqual([back.x, back.y], at);
    assert.deepEqual(pins(), again, "the run kept");
});

test("a cavern mask kept as runs for Undo (FA1's 14.5): the same values, a fraction of the size, the same array while it is still held (B3c)", async () => {
    const { MaskRuns } = await import("../../src/studios/world/layers/MaskRuns.js");
    const mask = new Int32Array(400 * 300).fill(-1);
    for (let y = 50; y < 150; y++) mask.fill(3, y * 400 + 60, y * 400 + 200);
    for (let y = 180; y < 260; y++) mask.fill(7, y * 400 + 250, y * 400 + 390);
    const packed = MaskRuns.pack(mask);
    assert.ok(packed.runs.byteLength < mask.byteLength / 20, `${packed.runs.byteLength} bytes for ${mask.byteLength}`);
    assert.equal(MaskRuns.unpack(packed), mask, "the array itself while held");
    const rebuilt = MaskRuns.unpack({ ...packed, held: null });
    assert.notEqual(rebuilt, mask);
    assert.deepEqual(rebuilt, mask, "made again from its runs");
    assert.equal(MaskRuns.pack(null), null);
    assert.equal(MaskRuns.unpack(null), null);
});

test("the band's settlement source (L-under a): each place's cavern, tunnels, gate and run cell, and a place built from it with its levels", { skip: SURFACE_SKIP }, async () => {
    const { app, top } = world;
    const { BandSettlementSource } = await import("../../src/studios/world/settlement/BandSettlementSource.js");
    const { placeInputFrom } = await import("../../src/studios/local/engine/PlaceInput.js");
    const { buildPlace } = await import("../../src/studios/local/engine/Underground.js");
    const source = BandSettlementSource.of(app, top);
    assert.ok(source, "made");
    const towns = made(top, "town").filter((pin) => pin.generated.cavern);
    const mines = made(top, "mine");
    assert.equal(source.places.filter((place) => place.kind === "underground").length, towns.length, "every settlement of the run, castles left out");
    assert.equal(source.places.filter((place) => place.kind === "mine").length, mines.length, "and its mines of their own");
    for (const place of source.places.filter((each) => each.kind === "underground")) {
        const walls = place.cavern.outline.distancesKm;
        assert.equal(walls.length, 72, `${place.name}: its walls on 72 bearings`);
        assert.ok(walls.every((d) => d > 0 && d <= 8), `${place.name}: its walls within reach`);
        assert.ok(place.cavern.radiusKm > 0 && place.cavern.floorBiome, `${place.name}: its cavern's size and floor`);
        assert.ok(place.tunnels.every((tunnel) => Number.isInteger(tunnel.bearing) && tunnel.bearing >= 0 && tunnel.bearing < 360 && ["main", "side"].includes(tunnel.class)), `${place.name}: its tunnels`);
        assert.ok(place.security === null || (place.security >= 0 && place.security <= 1), `${place.name}: its security`);
    }
    const gated = source.places.filter((place) => place.nearSurface);
    assert.equal(gated.length, towns.filter((pin) => pin.generated.nearSurface).length);
    for (const place of gated) assert.ok(Number.isInteger(place.gateBearing) && Number.isFinite(place.gate.x), `${place.name}: its gate's bearing and point`);
    // Its band's heat, as its run's cells have it, and its mines' miners (Layers 2.5c)
    const { cells } = BandGeneration.cells(app, top);
    const warmth = [...cells.temperature].find((value) => Number.isFinite(value));
    for (const place of source.places) assert.ok(Math.abs(place.heat - warmth) < 0.001, `${place.name}: its band's heat`);
    for (const pin of mines) assert.equal(placeInputFrom(source, { id: pin.id }).miners, pin.generated.mine.households, `${pin.name}: its miners`);
    // A gate the reader deleted stays deleted through a save (Layers 2.5c)
    // (this world's gates are its caverns' own mouths, so one place's is made at its gate, as where a cavern has none)
    {
        const pin = made(top, "town").find((each) => each.generated.gate && each.generated.gateAt);
        assert.ok(pin, "a place with a gate");
        const gateId = "gc99_99";
        const was = { links: app.worldLinks, removed: app.removedLinks, gate: pin.generated.gate };
        pin.generated.gate = gateId;
        app.removedLinks = WorldRecord.removedLinks([gateId]);
        WorldLinks.generate(app);
        assert.equal(WorldLinks.find(app, gateId), null, "the deleted gate is not placed again");
        app.removedLinks = [];
        WorldLinks.generate(app);
        assert.ok(WorldLinks.find(app, gateId), "but is when it is not deleted");
        Object.assign(app, { worldLinks: was.links, removedLinks: was.removed });
        pin.generated.gate = was.gate;
    }
    // The smallest place near the surface, built: its Entrance on its gate's bearing
    const small = [...gated].sort((a, b) => a.population - b.population)[0];
    const spec = placeInputFrom(source, { id: small.id }, { style: "carved" });
    assert.ok(spec.tunnels.length || spec.gateBearing !== null, "a way in");
    const place = buildPlace(spec);
    assert.equal(place.levels[0].key, "entrance");
    assert.ok(place.levels[0].town.gate && place.outside, "its great gate and the town before it");
    assert.equal(place.population, small.population);
});

// ---------------------------------------------------------------------------- Layers 2.5b: links as seats

test("links with a settlement at each end: ticked, both maps' runs are out of date by their seats alone; run again, each has its settlement at the link, a cave mouth's as its gate, or says why not", { skip: SURFACE_SKIP }, async () => {
    const { app, top, deep } = world;
    const { LinkTool, LinkEditor } = await import("../../src/studios/world/app/LinkTool.js");
    const { LinkSeats } = await import("../../src/studios/world/app/LinkSeats.js");
    const { GeneratePanel } = await import("../../src/studios/world/app/GeneratePanel.js");
    Object.assign(app, { surfaceDocument: app.onSurface(() => app.document) });
    app.mapType = "underground";
    const changed = (map) => BandGeneration.onBand(app, map, () => RunInputs.changed(app, UNDERGROUND_INPUTS));
    await runBand(app, top);
    await runBand(app, deep);
    app.document = top.document;
    const wasShown = Object.getOwnPropertyDescriptor(app, "undergroundShown");
    Object.defineProperty(app, "undergroundShown", { configurable: true, get: () => app.underground.ordered.find((map) => map.document === app.document) ?? null });
    try {
        WorldLinks.generate(app);
        assert.deepEqual([changed(top), changed(deep)], [[], []], "with none ticked, the fingerprints are as they were");
        // Every link the generator places stands on floor the run can build on, but those into dark water
        const every = WorldLinks.all(app);
        app.worldLinks = every.map((link) => ({ ...link, seat: true }));
        for (const map of [top, deep]) {
            const seats = BandGeneration.linkSeats(app, map, BandGeneration.cells(app, map));
            assert.ok(seats.length > 0);
            assert.deepEqual(seats.filter((seat) => seat.refused === "rock"), [], `${map.names.full}: none in rock`);
            for (const seat of seats.filter((each) => each.refused)) assert.notEqual(map.network.nodes.find((node) => `m${node.id}` === seat.link)?.kind ?? "drowned", "cavern", `${seat.link} is over dark water`);
        }
        app.worldLinks = every;

        const gates = new Set(made(top, "town").map((pin) => pin.generated.gate).filter(Boolean));
        const dry = new Set(top.network.nodes.filter((node) => node.kind === "cavern").map((node) => `m${node.id}`));
        const mouth = every.find((link) => dry.has(link.id) && !gates.has(link.id)) ?? every.find((link) => link.kind === "caveMouth");
        const shaft = every.find((link) => link.kind === "shaft");
        // One placed by hand in rock, which no run below can build at
        const frame = top.frame();
        const rock = top.mask.findIndex((cavern, pixel) => cavern < 0 && [-6, 0, 6].every((dy) => [-6, 0, 6].every((dx) => (top.mask[pixel + dy * frame.width + dx] ?? 0) < 0)));
        const at = Frame.toRoot(frame, rock % frame.width, Math.floor(rock / frame.width));
        app.worldLinks = WorldLinks.asLinks(app, [...every, { id: "hrock", kind: "caveMouth", name: "Deepgate", x: at.x, y: at.y, upper: WorldLinks.maps(app).surface, lower: top.id, place: null, reading: null, generated: null }]);

        assert.equal(LinkTool.update(app, shaft.id, { seat: true }, "x"), true);
        assert.deepEqual([changed(top), changed(deep)], [["seats"], ["seats"]], "a shaft's two maps");
        assert.equal(WorldLinks.find(app, shaft.id).generated.edited, true, "ticked, the generator's link is the reader's to keep");
        WorldLinks.step(app, true, []);
        assert.deepEqual([changed(top), changed(deep)], [[], []], "undone in one step");
        WorldLinks.step(app, false, []);
        LinkTool.update(app, mouth.id, { seat: true }, "x");
        LinkTool.update(app, "hrock", { seat: true }, "x");
        assert.equal(LinkEditor.context(app, WorldLinks.find(app, mouth.id)).seat.lines.length, 0, "nothing said before a run");
        assert.equal(LinkTool.rows(app).filter((row) => row.seat).length, 3, "three rows marked");

        const share = Math.max(1, Math.round(made(top, "town").filter((pin) => pin.generated.cavern).length * BAND.NEAR_SURFACE_SHARE));
        await runBand(app, top);
        await runBand(app, deep);
        app.document = top.document;
        assert.deepEqual([changed(top), changed(deep)], [[], []], "run again, both are up to date");

        for (const [map, link] of [[top, mouth], [top, shaft], [deep, shaft]]) {
            const point = LinkSeats.pointOf(app, link);
            const pin = LinkSeats.built(app, WorldLinks.find(app, link.id), map.document)?.pin;
            assert.ok(pin, `${link.id} on ${map.names.full}`);
            assert.ok(Math.hypot(pin.x - point.x, pin.y - point.y) <= 6, "the settlement stands at the link");
            assert.equal(pin.generated.kind, "town");
        }
        const gate = made(top, "town").find((pin) => pin.generated.gate === mouth.id);
        assert.equal(gate, LinkSeats.built(app, WorldLinks.find(app, mouth.id), top.document).pin, "the cave mouth is its settlement's gate");
        assert.equal(WorldLinks.find(app, mouth.id).place, gate.id, "and names it");
        const near = made(top, "town").filter((pin) => pin.generated.nearSurface);
        assert.ok(near.length > 1 && near.length <= share + 2, `${near.length}: its share besides`);
        assert.equal(new Set(near.map((pin) => pin.generated.cavern)).size, near.length, "still one a cavern");
        assert.equal(WorldLinks.all(app).filter((link) => link.id === "hrock").length, 1);

        assert.deepEqual(LinkSeats.refused(app).map(({ link, reason }) => [link.id, reason]), [["hrock", "rock"]]);
        const notices = GeneratePanel.bandResults(app).notices.filter((notice) => notice.text === "FILRODENSWMB.UI.GenerateSeatLinksHeading");
        assert.equal(notices.length, 1);
        assert.deepEqual(LinkEditor.context(app, WorldLinks.find(app, "hrock")).seat.lines, notices[0].items, "the inspector says the same line");

        // Saved and read back with the run
        const back = UndergroundFile.read(JSON.parse(JSON.stringify(top.fileNow())));
        assert.deepEqual(back.run.seats.links, top.document.modelRun.seats.links);

        // Its settlement is the run's own, made again at the link by the next run; moved, the run has nothing to say of it
        LinkTool.update(app, mouth.id, { x: mouth.x + 3, y: mouth.y }, "x");
        assert.deepEqual([changed(top), changed(deep)], [["seats"], []]);
        assert.equal(LinkSeats.built(app, WorldLinks.find(app, mouth.id), top.document), null);
    } finally {
        if (wasShown) Object.defineProperty(app, "undergroundShown", wasShown);
        else delete app.undergroundShown;
    }
});
