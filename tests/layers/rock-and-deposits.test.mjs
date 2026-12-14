// The Geology map's own work (Layers 1, L2a): painted rock kept as strokes (RockStrokes), painted
// live exactly as replayed, Erase back to the generated rock, water never painted, the rock still
// painted counted from the paint; the deposits
// read again from the rock shown after a stroke; deposits placed, changed, removed and brought
// back (DepositEdits); thinning when zoomed out, in nested cells (DepositThinning); the file's strokes and edits
// read safely (GeologyFile); and the Geology map's own history (LayerHistory), each step one undo,
// apart from the Surface map's. On a stand-in studio, the jobs on the main thread.
import "../mesh/foundry-stubs.mjs";
import assert from "node:assert/strict";
import { test } from "node:test";
import { installPlatform, platform } from "../../src/platform/index.js";
import { createWebStore, MemoryRecords } from "../../src/platform/web/store.js";

let next = 0;
installPlatform({ ...platform, store: createWebStore(new MemoryRecords()), utils: { ...platform.utils, randomID: () => `r${++next}` }, i18n: { localize: (key) => key, format: (key, values) => `${key}${JSON.stringify(values ?? {})}`, lang: "en" }, templates: { render: async () => "<p>page</p>" } });

const { GeologyMap } = await import("../../src/studios/world/layers/GeologyMap.js");
const { RockStrokes, codeOf } = await import("../../src/studios/world/layers/RockStrokes.js");
const { Geology, ROCK } = await import("../../src/studios/world/layers/Geology.js");
const { GeologyFile } = await import("../../src/studios/world/layers/GeologyFile.js");
const { MAX_STROKE_POINTS } = await import("../../src/studios/world/tools/PaintStrokes.js");
const { DepositEdits } = await import("../../src/studios/world/layers/DepositEdits.js");
const { DepositThinning } = await import("../../src/studios/world/layers/DepositThinning.js");
const { LayerHistory } = await import("../../src/studios/world/layers/LayerHistory.js");
const { DepositText } = await import("../../src/studios/world/layers/DepositText.js");

const SIZE = 96;

/** A stand-in studio with a small surface: sea in the west, land rising to mountains in the east. */
function studio() {
    const count = SIZE * SIZE;
    const elevation = Float32Array.from({ length: count }, (_, i) => 0.2 + ((i % SIZE) / SIZE) * 0.75);
    const water = Float32Array.from(elevation, (value) => (value < 0.35 ? 1 : 0));
    const app = {
        surfaceMade: true,
        processingTasks: 0,
        world: null,
        mapWidth: SIZE,
        mapHeight: SIZE,
        uiState: { seaLevel: 0.35, latTop: 60, latBottom: -60, mapSeed: "TEST", world: null },
        currentElevationData: elevation,
        bufferWaterMask: water,
        bufferRiverMap: new Uint8Array(count),
        currentMoistureData: new Float32Array(count).fill(0.5),
        currentTemperatureData: new Float32Array(count).fill(0.5),
        tectonicFaults: [],
        plateModel: null,
        geologyChanged() {},
    };
    app.geology = new GeologyMap(app);
    return app;
}

/** A studio whose Geology map is made. */
async function made() {
    const app = studio();
    await app.geology.open(null);
    app.geology.surfaceChanged();
    app.geology.settle();
    await app.geology.ready();
    assert.ok(app.geology.exists);
    return app;
}

/** Paints a stroke as the brush does, point by point. */
function paint(app, rock, size, points) {
    app.geology.beginStroke(rock, size);
    for (const { x, y } of points) app.geology.extendStroke(x, y);
    return app.geology.endStroke();
}

const LINE = [
    { x: 60, y: 20 },
    { x: 61.5, y: 22 },
    { x: 70, y: 30 },
    { x: 71, y: 30.5 },
    { x: 80, y: 50 },
];

test("a stroke painted live paints exactly what the same stroke replayed paints", async () => {
    const app = await made();
    const live = new Uint8Array(SIZE * SIZE);
    // The stroke under way is a PaintSession, as on every layer map (FA4c 2.1)
    const session = RockStrokes.start("granite", 6);
    for (const point of LINE) session.extend(point.x, point.y, codeOf("granite"), live, SIZE, SIZE);
    const stroke = session.stroke;
    const replayed = RockStrokes.paint([stroke], SIZE, SIZE);
    assert.deepEqual(live, replayed);
    assert.ok(replayed.some((code) => code === codeOf("granite")));

    // And the map's own stroke ends as a replay of its strokes gives it
    paint(app, "granite", 6, LINE);
    assert.deepEqual(app.geology.paint, replayed);
});

test("paint wins per pixel over the generated rock, never over water; Erase puts the generated rock back", async () => {
    const app = await made();
    const { generated } = app.geology.made;
    const before = new Uint8Array(app.geology.made.raster);
    // A stroke across the coast, from the sea into the land
    const done = paint(app, "volcanic", 5, [{ x: 5, y: 50 }, { x: 60, y: 50 }]);
    assert.ok(done);
    const raster = app.geology.made.raster;
    let painted = 0;
    for (let pixel = 0; pixel < raster.length; pixel++) {
        if (generated[pixel] === ROCK.water) assert.equal(raster[pixel], ROCK.water, "water stays water");
        else if (app.geology.paint[pixel]) {
            assert.equal(raster[pixel], ROCK.volcanic);
            painted++;
        } else assert.equal(raster[pixel], generated[pixel]);
    }
    assert.ok(painted > 0);
    assert.notDeepEqual(raster, before);
    // The rock still painted: its land pixels, their share of the land and the box they lie in
    const [area] = app.geology.paintedRock;
    assert.equal(app.geology.paintedRock.length, 1);
    assert.equal(area.rock, "volcanic");
    assert.equal(area.pixels, painted);
    assert.equal(area.share, painted / generated.filter((code) => code !== ROCK.water).length);
    assert.ok(area.bounds.minX > 0 && area.bounds.maxX <= 65 && area.bounds.minY >= 45 && area.bounds.maxY <= 55);

    // Erase over the whole stroke: the rock made from the surface again, and no rock painted (the strokes kept, for Undo)
    paint(app, null, 8, [{ x: 0, y: 50 }, { x: 70, y: 50 }]);
    assert.deepEqual(app.geology.made.raster, generated);
    assert.deepEqual(app.geology.file.strokes.map((stroke) => stroke.rock), ["volcanic", null]);
    assert.deepEqual(app.geology.paintedRock, []);
});

test("the generated deposits are read again from the rock shown after a stroke, their ids kept", async () => {
    const app = await made();
    const sites = new Map(app.geology.made.generatedDeposits.map((deposit) => [deposit.id, deposit]));
    // Paint the whole land metamorphic: the deposits there follow the painted rock
    const rows = [];
    for (let y = 0; y < SIZE; y += 8) rows.push({ x: 0, y }, { x: SIZE, y });
    paint(app, "metamorphic", 10, rows);
    const after = app.geology.made.generatedDeposits;
    for (const deposit of after) assert.equal(deposit.rock, "metamorphic");
    // An id is a site of the root world's grid: a deposit there before and after is at the same place
    let same = 0;
    for (const deposit of after) {
        const was = sites.get(deposit.id);
        if (!was) continue;
        assert.deepEqual([deposit.x, deposit.y], [was.x, was.y]);
        same++;
    }
    assert.ok(same > 0, "some sites keep a deposit through the stroke");
    assert.equal(app.geology.made.deposits.length, after.length);
});

test("deposits placed, changed, removed and brought back, each as new edits; a generated deposit keeps its type and richness", () => {
    const generated = { id: "d1_2", x: 10, y: 10, kind: "ore", rock: "granite", richness: 0.44, made: "generated" };
    let edits = { hand: [], removed: [], edits: {} };
    const placed = DepositEdits.place(edits, { id: "h1", x: 20.1234, y: 30, kind: "gems", rock: "granite" });
    assert.deepEqual(placed.deposit, { id: "h1", x: 20.12, y: 30, kind: "gems", richness: 0.5, rock: "granite" });
    assert.equal(DepositEdits.place(edits, { id: "h2", x: 1, y: 1, kind: "gold" }), null, "a type not known");
    assert.equal(edits.hand.length, 0, "the old edits are never changed");
    edits = placed.edits;

    // A hand-placed deposit is the user's in full
    const hand = { ...edits.hand[0], made: "hand" };
    edits = DepositEdits.change(edits, hand, { kind: "ore", richness: 0.9, name: "  Old Crow vein ", visibility: "gm", description: "Deep." });
    assert.deepEqual(edits.hand[0], { id: "h1", x: 20.12, y: 30, kind: "ore", richness: 0.9, rock: "granite", name: "Old Crow vein", visibility: "gm", description: "Deep." });
    assert.equal(DepositEdits.change(edits, { ...edits.hand[0], made: "hand" }, { kind: "ore", richness: 0.9, name: "Old Crow vein", visibility: "gm", description: "Deep." }), null, "nothing changed");

    // A generated one: only its name, visibility and description; everyone's visibility is not kept
    edits = DepositEdits.change(edits, generated, { kind: "salt", richness: 1, name: "Kingsquarry", visibility: "all", description: "" });
    assert.deepEqual(edits.edits, { d1_2: { name: "Kingsquarry" } });
    const shown = Geology.mergeDeposits([generated], edits);
    assert.deepEqual(shown.find((deposit) => deposit.id === "d1_2"), { ...generated, name: "Kingsquarry" });

    // Removed: kept by id, with its name for Bring back; brought back
    edits = DepositEdits.remove(edits, generated);
    assert.deepEqual(edits.removed, ["d1_2"]);
    assert.equal(Geology.mergeDeposits([generated], edits).some((deposit) => deposit.id === "d1_2"), false);
    assert.deepEqual(DepositEdits.changed(edits, [generated]), [{ deposit: { ...generated, name: "Kingsquarry" }, removed: true, fields: { name: "Kingsquarry" } }]);
    edits = DepositEdits.restore(edits, "d1_2");
    assert.deepEqual(edits.removed, []);
    assert.equal(Geology.mergeDeposits([generated], edits).find((deposit) => deposit.id === "d1_2").name, "Kingsquarry");

    // Its name taken back off: its edits go with it
    edits = DepositEdits.change(edits, { ...generated, name: "Kingsquarry" }, { name: "" });
    assert.deepEqual(edits.edits, {});

    // A hand-placed one removed goes
    edits = DepositEdits.remove(edits, { ...edits.hand[0], made: "hand" });
    assert.deepEqual(edits.hand, []);
});

test("thinning keeps the richest generated deposit a cell (ties by id) and every hand-placed one, the cells nested", () => {
    const deposits = [
        { id: "d0_0", x: 5, y: 5, richness: 0.2, made: "generated" },
        { id: "d0_1", x: 8, y: 6, richness: 0.7, made: "generated" },
        { id: "d0_2", x: 9, y: 9, richness: 0.7, made: "generated" },
        { id: "d1_0", x: 45, y: 5, richness: 0.1, made: "generated" },
        { id: "h1", x: 6, y: 6, richness: 0, made: "hand" },
    ];
    const ids = (list) => list.map((deposit) => deposit.id);
    // Wanting cells of 40 map pixels draws the nearest, 32: one generated deposit in each of the two
    assert.deepEqual(ids(DepositThinning.thin(deposits, 1, 40)), ["d0_1", "d1_0", "h1"]);
    // Wanting 50 draws cells of 64, all four in one: the richest, the lower id on a tie
    assert.deepEqual(ids(DepositThinning.thin(deposits, 1, 50)), ["d0_1", "h1"]);
    // A pan never changes it (the cells are the map's); the order is the deposits' own
    assert.deepEqual(ids(DepositThinning.thin([...deposits].reverse(), 1, 40)).sort(), ["d0_1", "d1_0", "h1"]);
    // Zoomed in far enough, every deposit
    assert.equal(DepositThinning.thin(deposits, 40, 40).length, deposits.length);
});

test("a deposit drawn stays drawn as the map zooms in, at every step of the zoom", () => {
    const deposits = Array.from({ length: 400 }, (_, i) => ({ id: `d${String(i).padStart(3, "0")}`, x: (i * 37) % 500, y: (i * 91) % 300, richness: Math.round(((i * 13) % 10) / 3) / 3, made: "generated" }));
    const levels = DepositThinning.levels(deposits);
    let drawn = null;
    for (let scale = 0.05; scale <= 8; scale *= 1.07) {
        const now = new Set(DepositThinning.thin(deposits, scale, 40, levels));
        if (drawn) for (const deposit of drawn) assert.ok(now.has(deposit), `${deposit.id} drawn at the last zoom step and not at ${scale.toFixed(3)}`);
        drawn = now;
    }
    assert.equal(drawn.size, deposits.length);
    // The levels worked out once draw the same deposits as working them out at each zoom
    assert.deepEqual(DepositThinning.thin(deposits, 0.5, 40, levels), DepositThinning.thin(deposits, 0.5, 40));
});

test("the file's strokes and deposit edits are read safely: what is not a stroke or an edit is dropped, the caps kept", () => {
    const strokes = [
        { rock: "granite", size: 12.34567, points: [{ x: 1.23456, y: 2 }, { x: "3", y: 4 }, { x: 5, y: 6 }] },
        { rock: null, size: 8, points: [{ x: 1, y: 1 }] },
        { rock: "water", size: 8, points: [{ x: 1, y: 1 }] },
        { rock: "gold", size: 8, points: [{ x: 1, y: 1 }] },
        { rock: "granite", size: 0.5, points: [{ x: 1, y: 1 }] },
        { rock: "granite", size: 8, points: [] },
        { rock: "granite", size: 8, points: Array.from({ length: MAX_STROKE_POINTS + 10 }, (_, i) => ({ x: i, y: i })) },
        "stroke",
    ];
    const edits = {
        d1_2: { name: "  Kingsquarry ", visibility: "gm", description: "Quarried since the kings." },
        d3_4: { visibility: "all" },
        "../d": { name: "x" },
        d5_6: { visibility: "secret", name: 7 },
    };
    const read = GeologyFile.read({ version: 1, strokes, deposits: { hand: [{ id: "h1", x: 1, y: 1, kind: "ore", visibility: "none", description: "Lost." }], removed: [], edits } });
    assert.deepEqual(read.strokes.slice(0, 2), [
        { rock: "granite", size: 12.346, points: [{ x: 1.23, y: 2 }, { x: 5, y: 6 }] },
        { rock: null, size: 8, points: [{ x: 1, y: 1 }] },
    ]);
    assert.equal(read.strokes.length, 3);
    assert.equal(read.strokes[2].points.length, MAX_STROKE_POINTS);
    assert.deepEqual(read.deposits.edits, { d1_2: { name: "Kingsquarry", visibility: "gm", description: "Quarried since the kings." } });
    assert.deepEqual(read.deposits.hand, [{ id: "h1", x: 1, y: 1, kind: "ore", richness: 0.5, visibility: "none", description: "Lost." }]);
    // Round trip
    assert.deepEqual(GeologyFile.read(structuredClone(read)), read);
    assert.deepEqual(GeologyFile.write(read), read);
});

test("the Geology map keeps its own history: a stroke, a deposit placed and a refresh are each one undo step, undone and redone in order", async () => {
    const app = await made();
    const geology = app.geology;
    const strokeStep = paint(app, "granite", 6, LINE);
    LayerHistory.push(geology, { type: "strokes", before: strokeStep.before, after: strokeStep.after, label: { key: "paint" } });
    const painted = new Uint8Array(geology.made.raster);
    const before = geology.depositEdits;
    const after = DepositEdits.place(before, { id: "h9", x: 80, y: 40, kind: "salt" }).edits;
    geology.setDepositEdits(after);
    LayerHistory.push(geology, { type: "deposits", before, after, label: { key: "place" } });
    assert.ok(geology.deposit("h9"));

    assert.equal(LayerHistory.next(geology, true).label.key, "place", "Undo names the step it takes");
    LayerHistory.step(geology, true);
    assert.equal(geology.deposit("h9"), null, "the deposit undone");
    assert.deepEqual(geology.made.raster, painted, "the stroke still there");
    LayerHistory.step(geology, true);
    assert.deepEqual(geology.made.raster, geology.made.generated, "the stroke undone");
    assert.equal(LayerHistory.can(geology, true), false);
    LayerHistory.step(geology, false);
    LayerHistory.step(geology, false);
    assert.deepEqual(geology.made.raster, painted);
    assert.ok(geology.deposit("h9"));
    // A new step forgets what was undone
    LayerHistory.step(geology, true);
    LayerHistory.push(geology, { type: "deposits", before: geology.depositEdits, after: geology.depositEdits, label: { key: "x" } });
    assert.equal(LayerHistory.can(geology, false), false);
});

test("painted rock, placed and changed deposits stay through Refresh from surface", async () => {
    const app = await made();
    const geology = app.geology;
    paint(app, "limestone", 6, LINE);
    const generated = geology.made.generatedDeposits[0];
    let edits = DepositEdits.place(geology.depositEdits, { id: "h1", x: 80, y: 40, kind: "salt" }).edits;
    edits = DepositEdits.change(edits, generated, { name: "Kingsquarry", visibility: "gm" });
    geology.setDepositEdits(edits);
    // The surface moves on, and the map is refreshed from it
    for (let i = 0; i < app.currentElevationData.length; i++) app.currentElevationData[i] += 0.01;
    geology.surfaceChanged();
    geology.settle();
    await geology.ready();
    assert.ok(geology.stale);
    assert.ok(await geology.refresh());
    assert.equal(geology.file.strokes.length, 1);
    assert.ok(geology.made.raster.some((code) => code === ROCK.limestone), "the painted rock shows on the refreshed map");
    assert.ok(geology.deposit("h1"));
    const kept = geology.deposit(generated.id);
    if (kept) assert.equal(kept.name, "Kingsquarry", "a generated deposit still there keeps its name");
    // And through a save and a load
    const entry = await geology.saveEntry({ asNew: false });
    assert.deepEqual(GeologyFile.read(entry.data).strokes, geology.file.strokes);
    assert.deepEqual(GeologyFile.read(entry.data).deposits, geology.file.deposits);
});

test("a deposit's title is its name, or its type's, with its richness in a word", () => {
    assert.equal(DepositText.richnessKey(0.1), "poor");
    assert.equal(DepositText.richnessKey(0.3), "fair");
    assert.equal(DepositText.richnessKey(0.59), "fair");
    assert.equal(DepositText.richnessKey(0.6), "rich");
    assert.equal(DepositText.richnessKey(Number.NaN), "poor");
    assert.equal(DepositText.name({ kind: "ore" }), "FILRODENSWMB.UI.DepositOf.ore");
    assert.equal(DepositText.name({ kind: "ore", name: "Old Crow vein" }), "Old Crow vein");
});

test("a step on a deposit is outlined around it when Undo or Redo is hovered, as a pin's is (Ken, FA4b testing)", async () => {
    const { GeologyRockTool } = await import("../../src/studios/world/layers/GeologyRockTool.js");
    const app = await made();
    app.geologyEdited = () => {};
    app.uiState.geologyDepositKind = "salt";
    assert.ok(GeologyRockTool.place(app, 80, 40), "placed");
    const step = LayerHistory.next(app.geology, true);
    {
        assert.ok(step.bounds && step.bounds.minX < 80 && step.bounds.maxX > 80 && step.bounds.minY < 40 && step.bounds.maxY > 40, JSON.stringify(step?.bounds));
    }
    assert.deepEqual(GeologyRockTool.bounds({ x: 10, y: 20 }), { minX: -40, minY: -30, maxX: 60, maxY: 70 });
    assert.equal(GeologyRockTool.bounds(null), null);
    assert.equal(GeologyRockTool.bounds({ x: "a", y: 2 }), null);
});
