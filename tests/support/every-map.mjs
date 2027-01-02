// Makes one of each kind of map with the module's own code, in Node or in a browser's page, and names
// every part of it by a fingerprint, so that the same part made somewhere else can be compared to the
// last digit (tests/browser/three-browsers.test.mjs).
//
// The world is P0JBVA: its Surface map in Guided and in Advanced (and with a curved rift whose edge a
// browser's own Math.hypot once moved by a pixel), its Geology, Underground and Aerial maps, a run of
// Peoples and realms, and a regional world cut from it. Then towns of every sort, with their households.
import { inputsFor, KINDS } from "./exact-inputs.mjs";

await import("../mesh/foundry-stubs.mjs");

const src = (path) => import(`../../src/${path}.js`);
const WORLD = "studios/world/";

/** A rift that bends, in P0JBVA's map pixels. */
const CURVED_RIFT = [[830, 509], [902, 573], [971, 532], [1123, 459], [1269, 518], [1464, 594]].map(([x, y]) => ({ x, y }));

/** The towns of tests/local/fixtures/inputs/ made here, by what each one shows. */
const TOWNS = Object.freeze({ coastal: "Ambergarde", walledCity: "Graymoutht", inland: "Sprinbell", walled: "Lostshearmi", small: "Grironcairn", capital: "Bellde" });

/** JSON with typed arrays, maps and sets as plain lists. */
const json = (value) => JSON.stringify(value, (_key, v) => (ArrayBuffer.isView(v) ? Array.from(v) : v instanceof Map || v instanceof Set ? [...v] : v));

async function fingerprint(value) {
    const bytes = ArrayBuffer.isView(value) ? new Uint8Array(value.buffer, value.byteOffset, value.byteLength).slice() : new TextEncoder().encode(json(value));
    return [...new Uint8Array(await crypto.subtle.digest("SHA-256", bytes))].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

/**
 * Makes every map.
 * @param {(path: string) => Promise<string>} read - A file's text, by its path from the repository's root.
 * @returns {Promise<Record<string, string>>} Each part's fingerprint, by its name.
 */
export async function everyMap(read) {
    const { installPlatform, platform } = await src("platform/index");
    let id = 0;
    installPlatform({
        ...platform,
        worldLocks: undefined,
        notify: { warn: () => {}, info: () => {}, error: () => {} },
        i18n: { localize: (key) => key, format: (key, values) => `${key}:${JSON.stringify(values ?? {})}`, lang: "en" },
        templates: { render: async () => "" },
        utils: { ...platform.utils, randomID: () => `r${String(++id).padStart(15, "0")}`, deepClone: (v) => structuredClone(v), mergeObject: (a, b) => Object.assign(a, b) },
    });
    const made = {};
    const keep = async (name, value) => {
        if (value === undefined || value === null) throw new Error(`${name} was not made`);
        made[name] = await fingerprint(value);
    };
    // The functions themselves first, so that a fault in one of them is named by it
    const ExactMath = await src("kernel/util/ExactMath");
    for (const name of Object.keys(KINDS)) await keep(`ExactMath: ${name}`, Float64Array.from(inputsFor(name, 20000), (given) => ExactMath[name](...given)));
    await makeWorld(read, keep);
    await makeTowns(read, keep);
    return made;
}

// ------------------------------------------------------------------ the world's maps

/** A Surface map's (or any map's) terrain, climate and rivers, as the studio makes them. */
async function makeSurface(payload, { upwind = null, own = null, landMasks = null } = {}) {
    const { setupApp } = await import("./pipeline-setup.mjs");
    const { ProceduralOrchestrator } = await src(`${WORLD}ProceduralOrchestrator`);
    const app = setupApp(payload);
    app.markDirty = () => {};
    app.upwindMargin = upwind;
    for (const list of ["mapRoutes", "mapLabels", "mapDecorations"]) app[list] ??= [];
    if (own) Object.assign(app.uiState, own);
    if (landMasks) app.landMasks = landMasks;
    await ProceduralOrchestrator.processTopographyPhase(app);
    await ProceduralOrchestrator.processClimatePhase(app, null);
    ProceduralOrchestrator.processFeaturePhase(app, false);
    return app;
}

async function keepSurface(keep, name, app) {
    await keep(`${name}: heights`, app.currentElevationData);
    await keep(`${name}: lakes`, app.bufferWaterMask);
    await keep(`${name}: rivers`, app.bufferRiverMap);
    await keep(`${name}: moisture`, app.currentMoistureData);
    await keep(`${name}: temperature`, app.currentTemperatureData);
    await keep(`${name}: river lines`, (app.currentRiverData?.vectors ?? []).map((river) => river.path.map((p) => [p.x, p.y])));
}

async function makeWorld(read, keep) {
    const { FILRODENSWMB } = await src("config");
    const { effectiveKmPerPx } = await src(`${WORLD}mesh/Schema`);
    const { Digest } = await src(`${WORLD}layers/Digest`);
    const { Geology } = await src(`${WORLD}layers/Geology`);
    const { Frame } = await src(`${WORLD}layers/Frame`);
    const text = await read("tests/mesh/fixtures/p0jbva.json");

    await keepSurface(keep, "Advanced", await makeSurface({ ...JSON.parse(text), generationEngine: "advanced", landMasks: [] }));
    const bent = { ...JSON.parse(text), generationEngine: "guided" };
    bent.tectonicFaults[0].points = CURVED_RIFT;
    await keepSurface(keep, "Guided, with a curved rift", await makeSurface(bent));

    const payload = { ...JSON.parse(text), generationEngine: "guided" };
    const app = await makeSurface(payload);
    await keepSurface(keep, "Guided", app);
    const seaLevel = app.uiState.seaLevel;
    const surface = {
        width: app.mapWidth,
        height: app.mapHeight,
        kmPerPx: effectiveKmPerPx(payload),
        seaLevel,
        metresPerUnit: FILRODENSWMB.MESH.METRES_PER_UNIT,
        elevation: app.currentElevationData,
        waterMask: app.bufferWaterMask,
        riverMap: app.bufferRiverMap,
        moisture: app.currentMoistureData,
        temperature: app.currentTemperatureData,
    };

    const record = Digest.record(Digest.build(surface, seaLevel), { faults: Geology.faultsOf(payload.tectonicFaults), plates: app.plateModel ?? null });
    const hash = await Digest.hash(record);
    const seed = Geology.seedOf(payload.seed);
    const geology = Geology.make({ digest: Digest.unpack(record), frame: Frame.of(payload), seed });
    await keep("Geology: the surface it is made from", hash);
    await keep("Geology: rock", Uint8Array.from(geology.raster));
    await keep("Geology: deposits", geology.deposits);

    const { UndergroundMaps } = await src(`${WORLD}layers/UndergroundMaps`);
    const { AerialMaps } = await src(`${WORLD}layers/AerialMaps`);
    const ui = { latTop: payload.params.latTop, latBottom: payload.params.latBottom, mapSeed: payload.seed, world: null, seaLevel, coastlineFracture: payload.params.coastlineFracture ?? 0.5, cultures: [] };
    const studio = { mapWidth: app.mapWidth, mapHeight: app.mapHeight, uiState: ui, worldState: ui, surfaceMade: true, geology: { surface: { record, hash }, ready: async () => {} }, undergroundChanged() {}, aerialChanged() {} };
    studio.underground = new UndergroundMaps(studio);
    const under = await studio.underground.add({ band: { top: 0.5, bottom: 2 } });
    await keep("Underground: floor", Int32Array.from(under.mask));
    await keep("Underground: as saved", { ...under.fileNow(), madeAt: null });
    await keep("Underground: tunnels", under.routes);

    studio.aerial = new AerialMaps(studio);
    const sky = await studio.aerial.add({});
    await keep("Aerial: islands", sky.masks);
    await keepSurface(keep, "Aerial", await makeSurface({ ...payload, tectonicFaults: [], manualRivers: [], history: [], mapPins: [] }, { own: sky.own, landMasks: sky.masks }));

    await makeRun(read, keep, { app, payload, surface, geology, seed });

    const { RegionalExtractor } = await src(`${WORLD}app/RegionalExtractor`);
    app.uiState.regionalAlignGrid = false;
    app.currentSaveId = "p0";
    const { payload: cut } = RegionalExtractor.createPayload(app, { x: 620, y: 420, width: 400, height: 320 }, { targetWidth: 1600, mesh: false, align: false });
    await keep("Regional: what it takes from its parent", { params: cut.params, rivers: cut.manualRivers, masks: cut.landMasks, pins: cut.mapPins });
    await keepSurface(keep, "Regional", await makeSurface(cut, { upwind: cut.upwindMargin ?? null }));
}

/** Peoples and realms, worked out on the world's map. The fixture has no cultures, so two are given. */
async function makeRun(read, keep, { app, payload, surface, geology, seed }) {
    const { MeshBuilder } = await src(`${WORLD}mesh/MeshBuilder`);
    const { buildGeneratorPayload } = await src(`${WORLD}generator/GeneratorInput`);
    const { runGenerator } = await src(`${WORLD}generator/Pipeline`);
    const mesh = MeshBuilder.fromMapData({ ...payload, mesh: JSON.parse(await read("tests/mesh/fixtures/p0jbva-realms.json")).mesh });
    const people = (id, name, nameBase, more) => ({ id, name, color: "#4f7942", nameBase, openness: 0.5, density: 1, miningAffinity: 0.3, habitat: {}, ...more });
    const given = buildGeneratorPayload({
        mesh,
        buffers: { elevation: surface.elevation, moisture: surface.moisture, temperature: surface.temperature, waterMask: surface.waterMask },
        seaLevel: surface.seaLevel,
        kmPerPx: surface.kmPerPx,
        riverData: app.currentRiverData,
        mapSeed: payload.seed,
        settings: { cultures: [people("hill", "Hillfolk", "English", { dwelling: "both" }), people("stone", "Stonefolk", "Dwarven", { habitat: { coast: -0.3, river: 0 } })], underground: { mines: true } },
    });
    given.rock = Uint8Array.from(geology.raster);
    given.deposits = geology.deposits.map(({ id, x, y, kind, richness }) => ({ id, x, y, kind, richness }));
    given.geologySeed = seed;
    const result = await runGenerator(given, { pause: () => Promise.resolve() });
    delete result.timings;
    for (const [name, value] of Object.entries(result)) if (value !== undefined && value !== null) await keep(`Run: ${name}`, value);
}

// ------------------------------------------------------------------ the settlement maps

async function makeTowns(read, keep) {
    const { buildTown } = await src("studios/local/engine/Town");
    const { householdsOf } = await src("studios/local/engine/Households");
    const { frameFor } = await src("studios/local/engine/LocalInput");
    const input = async (name) => JSON.parse(await read(`tests/local/fixtures/inputs/${name}.json`));
    const inputs = {};
    for (const [name, file] of Object.entries(TOWNS)) inputs[name] = await input(file);
    // An island of its own, in the sea and in the sky
    const island = (body, { population, ...place }) => ({
        ...structuredClone(inputs.capital),
        ...place,
        population,
        river: null,
        otherRivers: [],
        roads: [],
        waterRoutes: [],
        walled: false,
        capital: false,
        frame: frameFor(place.kind, population),
        shore: { body, side: 200, stretches: null, island: true },
        water: { body, side: 200 },
    });
    inputs.island = island("sea", { name: "Island village", seed: "v2-island", kind: "village", tier: "village", population: 350, port: false });
    inputs.sky = island("sky", { name: "Cliff-edge town", seed: "v2-sky", kind: "town", tier: "town", population: 2500, port: true });

    for (const [name, place] of Object.entries(inputs)) {
        const town = buildTown(structuredClone(place));
        const people = householdsOf(town);
        await keep(`Town (${name}): buildings`, town.buildings.map(({ kind, poly }) => [kind, poly]));
        await keep(`Town (${name}): streets`, town.streets.map(({ points }) => points));
        await keep(`Town (${name}): fields and wall`, [town.fields.map(({ use, poly }) => [use, poly]), town.wall?.polygon ?? null]);
        await keep(`Town (${name}): households`, [...people.houses, ...people.farms].map((house) => Object.entries(house).filter(([, value]) => typeof value !== "object" || value === null)));
    }
}
