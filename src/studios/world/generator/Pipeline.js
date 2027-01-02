import { FILRODENSWMB } from "../../../config.js";
import { ageEvents } from "./AgeEvents.js";
import { buildModelCells } from "./CellValues.js";
import { CellGraph, EDGE } from "./CellGraph.js";
import { biomeZones } from "./CultureClimate.js";
import { runBand } from "./BandRun.js";
import { runSky } from "./SkyRun.js";
import { engineCultures, engineZones, modelCellAt } from "./CultureInput.js";
import { resolveCultures, sharesOf, spreadCultures, townMix } from "./Cultures.js";
import { feedbackPass } from "./Feedback.js";
import { formerAge } from "./FormerAge.js";
import { GeneratorRevision } from "./GeneratorRevision.js";
import { resolveSettings } from "./GeneratorSettings.js";
import { modelBiomeRaster } from "./ModelBiomes.js";
import { nameEverything } from "./Names.js";
import { buildRealms } from "./Realms.js";
import { minorityReport, rulerOf, spreadRegions } from "./RegionCultures.js";
import { buildRealmsAround, userZones } from "./UserRealms.js";
import { applyUserRivers, uncoveredTraffic, userRoutes } from "./UserRoutes.js";
import { routeChains } from "./RouteChains.js";
import { placeTowns } from "./Towns.js";
import { tierOfPopulation, tradeRounds } from "./Trade.js";
import { belowCultures, belowTowns, placeGates, placeMines, rockCellsOf, setAside, undergroundPlan, unplacedCultures } from "./Underground.js";
import * as ExactMath from "../../../kernel/util/ExactMath.js";

/**
 * The generator's run: the stages in order, with progress reports and the chance to stop.
 *
 *   values -> cultures -> towns -> trade (two rounds) -> realms -> feedback (security and
 *   clearing) -> final trade round -> final realms (the first realms' seats kept) -> names
 *
 * Platform-neutral: it runs in the generation worker (the `generate` task) and, where workers are
 * unavailable, on the main thread, with the same code and therefore the same result. The long
 * stages (towns and trade) are generators that yield their progress, the others plain functions;
 * the run pauses (`pause`, which lets a worker see a
 * cancel message and a page stay responsive) whenever BREATH_MS has passed since the last pause,
 * and stops with GenerationCancelled when asked.
 *
 * One age is simulated: the settings' last age, whose era and strife the run takes.
 */

/** Longest stretch of work between pauses, in ms. */
const BREATH_MS = 40;

/** Thrown inside a run when it is asked to stop with the ages finished (see runGenerator). */
class AgeStopped extends Error {}

/** Thrown (rejected) when a run is cancelled. */
export class GenerationCancelled extends Error {
    constructor() {
        super("Generation cancelled");
        this.name = "AbortError";
    }
}

/**
 * Runs the generator.
 *
 * A run is one or more ages (settings.ages, oldest first; see GeneratorSettings). The model cells
 * are built once. Each age then runs the stages in turn; an age after the first starts from the
 * age before: its land cleared, its towns favoured where the new age places its own (inertia), its
 * roads and lanes already built, and its realm seats kept where a duchy still sits on one. A one-age
 * run is exactly the run of before ages were added.
 *
 * An age may hold a culture event naming one of the map's cultures: it arrives in that age (it is
 * absent from the ages before), or invades (arrives, spreads at an advantage taking land, and the
 * age's strife rises where it takes land from another people).
 *
 * The last age finished is the run's result; the ages before it are kept, in brief, in its history.
 * Asked to stop (isStopping) once an age has finished, the run lets go of the age under way and
 * ends with the ages finished.
 *
 * @param {import("./GeneratorInput.js").GeneratorPayload} payload
 * @param {object} [options]
 * @param {function({stage: string, pct: number, age?: number, ages?: number}): void} [options.onProgress]
 * @param {function(): boolean} [options.isCancelled]
 * @param {function(): boolean} [options.isStopping] - Whether to end with the ages finished.
 * @param {function(): Promise<void>} [options.pause]
 * @param {number} [options.breathMs] - Longest stretch of work between pauses (BREATH_MS).
 * @param {object} [options.rules] - The model's rules (see GeneratorRevision.rules) in place of the
 *     payload's revision's, for checks that a rule's legacy setting gives the older run.
 * An Underground map's run (B3b, case A) is this run on its band's cells (`payload.band`; see
 * BandRun), which take the place of the cells read from terrain: no case B of its own, the
 * people-below rule, each tunnel an edge at its winding length. The Aerial map's run (Layers 4b)
 * is this run on its own terrain, with the world's ages as the sky takes them (`payload.sky`; see
 * SkyRun).
 *
 * @returns {Promise<object>} The run's result (see assembleResult).
 */
export function runGenerator(payload, options = {}) {
    if (payload?.band && !payload.band.pass) return runBand(payload, options, runGenerator);
    if (payload?.sky && !payload.sky.pass) return runSky(payload, options, runGenerator);
    return runModel(payload, options);
}

/** The run itself (see runGenerator), on the Surface map's cells or a band's. */
async function runModel(payload, { onProgress = null, isCancelled = () => false, isStopping = () => false, pause = defaultPause, breathMs = BREATH_MS, rules = null } = {}) {
    const settings = resolveSettings(payload.settings, payload.mapSeed);
    const ages = settings.ages;
    const driver = new StageDriver({ onProgress, isCancelled, isStopping, pause, breathMs, ages: ages.length });
    // The rules the run follows (see GeneratorRevision): the current ones unless the payload names older
    const revision = GeneratorRevision.ofPayload(payload);
    const run = { settings, revision, width: payload.width, rules: rules ?? GeneratorRevision.rules(revision), age: ages.at(-1), timings: {} };
    // The model cell under a point on the map (an event's place), or -1 off the map
    run.cellAt = (point) => modelCellAt(point, payload);

    // Which cultures live where (U-surface's case B, from REVISION_3): the surface run takes every
    // culture but those living only underground; the underground run, before it, those living below
    // A band's run has no case B of its own
    const plan = payload.band ? null : undergroundPlan(payload, settings, run.rules);
    const people = cultureList(plan ? { ...settings, cultures: plan.surface } : settings, payload);
    // The biome each pixel shows, read in the same pass only when a culture's climate is its chosen biomes
    const shown = !payload.band && people.some((culture) => culture.habitat?.biomes) ? new Uint8Array(payload.elevation.length) : null;
    // A band's cells are given (BandCells), read from its caverns, not from terrain
    run.cells = await driver.step("values", () => (payload.band ? payload.band.cells : buildModelCells({ ...payload, biome: modelBiomeRaster(payload, shown) }, settings.world, run.rules)), run);
    if (shown) attachBiomeZones(people, shown, payload);
    markWetCells(run.cells, run.rules);
    // Settlement pins the run must build on, in every age
    run.seatsOffLand = [];
    run.cells.seats = run.rules.seats ? seatsOf(payload.seats, run.cells, run.seatsOffLand) : null;
    // The entered populations the present age's towns are held to, by model cell (none without any)
    run.targets = seatTargets(run.cells.seats);
    // The map's own realms, duchies and counties, which the present age's realms are built round
    run.userZones = run.rules.userRegions ? userZones(payload.userRegions, run.cells) : null;
    // And the cultures they are given (see RegionCultures), read with the zones
    run.userRegions = run.userZones ? payload.userRegions : null;
    run.graph = new CellGraph(run.cells);
    // On a band, each tunnel an edge at its winding length and cost (see BandCells)
    if (payload.band) for (const { a, b, km } of payload.band.tunnelEdges) {
        const edge = run.graph.edge(a, b);
        if (edge >= 0) run.graph.edgeKm[edge] = km;
    }
    // The map's own routes, which the run's trade may use in every age (see UserRoutes)
    run.userRoutes = run.rules.userRoutes ? userRoutes(payload.routes, run.graph) : null;
    if (run.userRoutes) applyUserRivers(run.graph, run.userRoutes.rivers);
    // The underground run, on the Surface map's rock country, and its places' set-asides from their
    // surface cells, before the surface run (see Underground)
    run.below = plan?.settlements && plan.underground.length ? await runBelow(run, driver, payload, settings, plan) : null;
    if (run.below) setAside(run.cells, run.below.places);

    let previous = null;
    const history = [];
    // Each earlier age as it ran, for naming its places once the present's are named
    const pastAges = [];
    let last = null;
    let before = null;
    for (let index = 0; index < ages.length; index++) {
        if (index > 0 && isStopping()) break;
        driver.setAge(index);
        // A band's peoples spread by the people-below rule (see Cultures.spreadCultures)
        const finished = await runAge(run, driver, { settings, people, ages, index, previous, below: !!payload.band }).catch((error) => {
            if (error instanceof AgeStopped) return null;
            throw error;
        });
        if (!finished) break;
        if (last) {
            history.push(ageHistory(run.graph, last, last.era));
            pastAges.push(last);
        }
        before = last;
        last = finished.age;
        previous = finished.next(previous);
    }
    // Naming the places is the run's last step, whatever was asked: it is never let go
    driver.endAges();
    run.cultures = last.cultures;
    run.agesRun = history.length + 1;
    const { feedback, finalTrade, finalRealms } = last;
    const former = before ? formerAge(run.graph, before, last, settings.nameBase) : null;
    const formerNames = former ? { towns: former.ruins, castles: former.castles } : null;
    const pastForNames = pastAges.map((age) => ({ cultures: age.cultures, towns: age.finalTrade.towns, castles: age.feedback.castles, realms: age.finalRealms }));
    // The underground places' gates, away from the surface's towns, once the surface run has placed them
    if (run.below) {
        const started = performance.now();
        placeGates(payload, run.below.places, finalTrade.towns.map((town) => townPoint(run, town)));
        run.timings.gates = Math.round(performance.now() - started);
    }
    const belowNames = run.below ? { cultures: run.below.age.cultures, towns: run.below.places.map((place) => ({ cell: place.model, population: place.population, culture: place.culture })) } : null;
    const names = await driver.step("names", () => nameEverything({ seed: settings.seed, nameBase: settings.nameBase, cultures: run.cultures, towns: finalTrade.towns, castles: feedback.castles, realms: finalRealms, former: formerNames, history: pastForNames, idNames: run.rules.idNames, cleanNames: run.rules.cleanNames, below: belowNames }), run);
    driver.report("names", 1);
    const result = assembleResult(run, { feedback, finalTrade, finalRealms, names });
    if (plan) {
        const started = performance.now();
        undergroundResult(run, result, { plan, payload, feedback, finalRealms, names });
        if (result.underground) run.timings.mines = Math.round(performance.now() - started);
    }
    result.history = history.map((age, at) => namedHistory(age, names.history[at], run.cultures));
    result.ages = { asked: ages.length, run: run.agesRun };
    // What each age's events acted on (the realm, the disaster's centre), oldest first
    result.events = [...pastAges, last].map((age) => age.events.map(({ partition, ...entry }) => ({ ...entry, ...(partition ? { crownSeats: partition.crownSeats ?? [] } : {}) })));
    if (former) Object.assign(result, formerResult(run, result, former, names, history));
    return result;
}

/**
 * One age's stages, from the age before (`previous`; none for the first). Returns the age, and how
 * the next age starts from it.
 */
async function runAge(run, driver, { settings, people, ages, index, previous, below = false }) {
    // The age's era and events (see AgeEvents): the age as the stages read it, the world, and the rest
    const events = ageEvents(run, ages, index, previous);
    const age = events.age;
    const { list: listed, invader } = agePeople(settings, people, ages, index);
    const list = events.people(listed);
    // The cultures the map's own regions are given hold in the present age only, as the regions
    const present = index === ages.length - 1;
    const regions = present && run.userZones ? spreadRegions(run.userRegions, list) : null;
    const cultures = await driver.step("cultures", () => spreadCultures(run.graph, resolveCultures(list), { invader, scales: events.scales(list), regions, below }), run);
    const common = { cultures, world: events.world, rules: run.rules };
    const userBuilt = run.userRoutes?.built ?? null;
    // The map's own regions hold in the present age only: the ages before are its history
    const userZonesOfAge = index === ages.length - 1 ? run.userZones : null;
    // Entered populations hold in the present age only, as the map's own regions do
    const targets = index === ages.length - 1 ? run.targets : null;
    const realmsOf = (context) => (userZonesOfAge ? buildRealmsAround(run.graph, { ...context, userZones: userZonesOfAge }) : buildRealms(run.graph, context));
    const towns = await driver.stage("towns", () => placeTowns(run.graph, { ...common, era: age, previous }), run);
    const trade = await driver.stage("trade", () => tradeRounds(run.graph, { ...common, towns: towns.towns, cellPop: towns.cellPop, totalPop: towns.totalPop, built: previous?.built ?? null, userBuilt, targets }), run);
    const realms = await driver.step("realms", () => {
        const context = { ...common, towns: trade.towns, cellPop: towns.cellPop, traffic: trade.traffic, keptSeats: previous?.seats ?? null };
        const withExtra = (extra) => ({ ...context, ...extra, keptSeats: extra.barredSeats && context.keptSeats ? new Set([...context.keptSeats].filter((seat) => !extra.barredSeats.has(seat))) : context.keptSeats });
        // A realm event acts on a realm of this age: the realms built once without it (with the unions lasting from before) find it
        if (!events.realmEvents) return realmsOf(withExtra(events.realmExtra));
        return realmsOf(withExtra(events.resolveRealms(realmsOf(withExtra(events.realmExtra)))));
    }, run);
    const invaded = invader >= 0 && previous ? invasionStrife(run.cells, cultures, invader, previous, age.strife) : null;
    const strifeAt = events.strifeAt(invaded);
    const feedback = await driver.step("feedback", () => feedbackPass(run.graph, { ...common, towns: trade.towns, cellPop: towns.cellPop, traffic: trade.traffic, realms, strife: age.strife, strifeAt }), run);

    const final = { traffic: trade.traffic, security: feedback.security, royalSeats: feedback.royalSeats, tradeWar: events.tradeWar(realms) };
    const finalTrade = await driver.stage("finalTrade", () => tradeRounds(run.graph, { ...common, towns: feedback.towns, cellPop: feedback.cellPop, totalPop: feedback.totalPop, final, userBuilt, targets }), run);
    const finalRealms = await driver.step("finalRealms", () => realmsOf({ ...common, towns: finalTrade.towns, cellPop: feedback.cellPop, traffic: finalTrade.traffic, fixedSeats: feedback.royalSeats, ...events.realmExtra }), run);

    return {
        age: { cultures, feedback, finalTrade, finalRealms, era: age, events: events.report },
        next: (before) => ({
            towns: finalTrade.towns,
            cleared: feedback.cleared,
            // Roads and lanes stay built from age to age, used or not
            built: builtEdges(run.graph, finalTrade.traffic, before?.built ?? null),
            seats: new Set(finalRealms.realms.map((realm) => realm.seat)),
            realmOfCell: finalRealms.realmOfCell,
            // The unions lasting into the next age (see AgeEvents)
            unions: events.lastingUnions(finalRealms),
            dominantId: Array.from(cultures.dominant, (culture) => (culture >= 0 ? (cultures.cultures[culture].id ?? null) : null)),
        }),
    };
}

/**
 * The underground run (U-surface's case B; see Underground): the module's own stages, one age (the
 * present's era and strife, no events), on the Surface map's rock country, with the cultures living
 * below and the people-below rule, the map's underground pins as its seats. Null when the map has no
 * rock country to live in (or the run no rock to read). Its places come back before their gates
 * and names.
 */
async function runBelow(run, driver, payload, settings, plan) {
    const started = performance.now();
    const rock = rockCellsOf(payload, run.cells);
    if (!rock) return null;
    const graph = new CellGraph(rock.cells);
    const list = belowCultures(plan.underground, payload);
    const sub = { settings: { ...settings, cultures: plan.underground }, revision: run.revision, width: run.width, rules: run.rules, age: run.age, timings: {}, cells: rock.cells, graph, userZones: null, userRegions: null, userRoutes: null, targets: seatTargets(rock.cells.seats), seatsOffLand: [...rock.offRock], cellAt: () => -1 };
    const present = { ...settings.ages.at(-1), events: [] };
    const finished = await runAge(sub, driver.below(), { settings: sub.settings, people: list, ages: [present], index: 0, previous: null, below: true });
    const places = belowTowns(rock, finished.age);
    // Each place built on an underground pin is that pin (see Materialise), and what it could not honour is reported
    const seated = places.map((place) => ({ kind: "town", cell: place.node, population: place.population }));
    const seats = markSeatPlaces(sub, seated, new Set(), finished.age.finalTrade.towns);
    seated.forEach((entry, index) => {
        if (entry.seat) places[index].seat = entry.seat;
    });
    run.timings.underground = Math.round(performance.now() - started);
    return { rock, age: finished.age, places, seats };
}

/** Where a surface town stands, for its distance to a gate: its shore or river pixel, else its cell's site. */
function townPoint(run, town) {
    const place = placeShore(run, town);
    if (place.at) return { x: place.at[0] + 0.5, y: place.at[1] + 0.5 };
    return { x: run.cells.x[town.cell], y: run.cells.y[town.cell] };
}

/**
 * The run's result below ground (U-surface's case B), from REVISION_3: the underground places, each
 * near the surface with its gate, cultures, set-aside and any mine; the mines of their own; each
 * kind's demand and what was worked; the cultures with nowhere to live; and the share of gates
 * clear of the surface's settlements. A surface town working a mine gains `mine`, and each place
 * below counts towards the surface realm, duchy and county its gate stands in (never a seat).
 * Nothing is written when the run had nothing to do below (Underground settlements off or no one
 * below, Mines off, no one unplaced), so such a run is today's.
 */
function undergroundResult(run, result, { plan, payload, feedback, finalRealms, names }) {
    const below = run.below;
    const unplaced = unplacedCultures(plan, !!below);
    const minesOn = plan.mines && Array.isArray(payload.deposits);
    if (!below && !minesOn && !unplaced.length) return;
    const cultureIds = below ? below.age.cultures.cultures.map((culture) => culture.id ?? null) : [];
    const places = (below?.places ?? []).map((place) => {
        const realm = finalRealms.realmOfCell[place.model];
        const record = {
            kind: "underground",
            cell: place.model,
            x: place.x,
            y: place.y,
            name: names.below.get(place.model) ?? "",
            tier: place.tier,
            population: place.population,
            underground: true,
            nearSurface: true,
            gateClearKm: place.gateClearKm,
            surfaceSetAside: place.surfaceSetAside,
            culture: cultureIds[place.culture] ?? null,
            cultures: place.mix.map(([culture, share]) => ({ culture: cultureIds[culture] ?? null, share: round(share, 3) })),
            security: round(place.security, 3),
            realm: realm >= 0 ? realm : null,
            mine: null,
        };
        if (place.seat) record.seat = place.seat;
        return record;
    });
    // Each counts towards the surface realm its gate stands in (Ken, 2026-11-30), never its seat
    for (const place of places) {
        const add = (list, unitOfCell) => {
            const unit = unitOfCell[place.cell];
            if (unit >= 0 && list[unit]) list[unit].population += place.population;
        };
        add(result.realms, finalRealms.realmOfCell);
        add(result.duchies, finalRealms.duchyOfCell);
        add(result.counties, finalRealms.countyOfCell);
    }
    const peopleBelow = places.reduce((sum, place) => sum + place.population, 0);
    const surfaceTowns = result.places.filter((place) => place.kind === "town").map((place) => ({ cell: place.cell, ...townPoint(run, { cell: place.cell, port: place.port, navigable: place.navigable }), record: place }));
    const mines = placeMines({ payload, enabled: minesOn, surfacePlaces: surfaceTowns, surfaceCultures: run.cultures, belowPlaces: places.map((place, index) => ({ ...place, culture: below.places[index].culture, model: place.cell, record: place })), belowCultures: below?.age.cultures ?? null, routes: result.routes, people: feedback.totalPop + peopleBelow });
    const gateClear = FILRODENSWMB.GENERATOR.UNDERGROUND.GATE_CLEAR_KM;
    const gated = places.filter((place) => Number.isFinite(place.gateClearKm));
    result.underground = {
        places,
        ownMines: mines.own,
        demand: Object.fromEntries(Object.entries(mines.demand).map(([kind, value]) => [kind, Math.round(value)])),
        worked: mines.worked,
        mines: minesOn,
        unplaced,
        gatesClear: gated.length ? round((100 * gated.filter((place) => place.gateClearKm >= gateClear).length) / gated.length, 1) : null,
        people: peopleBelow,
        rockCells: below?.rock.cells.count ?? 0,
    };
    if (below?.seats) result.seats = mergeSeats(result.seats, below.seats);
}

/** The surface run's seat report with the underground run's added to it (see markSeatPlaces). */
function mergeSeats(surface, below) {
    if (!surface) return below;
    const merged = { used: surface.used + below.used, unhonoured: [...surface.unhonoured, ...below.unhonoured] };
    for (const key of ["short", "givenUp", "links"]) {
        const list = [...(surface[key] ?? []), ...(below[key] ?? [])];
        if (list.length) merged[key] = list;
    }
    return merged;
}

/** The cultures of a run (the map's, in the engine's form); with none, the default culture speaking the run's name style. */
function cultureList(settings, payload) {
    if (settings.cultures.length) return engineCultures(settings.cultures, payload);
    return [{ ...FILRODENSWMB.GENERATOR.CULTURES.DEFAULT, nameBase: settings.nameBase }];
}

/**
 * Gives each culture whose climate is its chosen biomes the zones of those biomes on the map as it
 * is now (see CultureClimate.biomeZones), so it follows later terrain, climate and biome edits. A
 * chosen biome the map does not know (a deleted custom biome) or does not show anywhere adds no
 * zone; with none left the culture has no climate limit, as with none chosen.
 */
function attachBiomeZones(people, shown, payload) {
    const metres = payload.metresPerUnit ?? FILRODENSWMB.MESH.METRES_PER_UNIT;
    const rasters = { shown, elevation: payload.elevation, moisture: payload.moisture, temperature: payload.temperature };
    for (const culture of people) {
        const ids = culture.habitat?.biomes;
        if (!ids) continue;
        const zones = engineZones(biomeZones(ids, rasters), payload.seaLevel, metres);
        if (zones) culture.habitat.zones = zones;
    }
}

/**
 * The cultures living in an age: every map culture but those a peoples event brings in a later
 * age (each arrives in the first age with one naming it; with none left, the default culture), and
 * the index among them of the one invading in this age (-1).
 */
function agePeople(settings, people, ages, index) {
    if (!settings.cultures.length) return { list: people, invader: -1 };
    const peoples = new Set(FILRODENSWMB.GENERATOR.EVENTS.PEOPLES);
    const arrives = new Map();
    ages.forEach((age, at) => {
        for (const event of age.events ?? []) if (peoples.has(event.kind) && !arrives.has(event.culture)) arrives.set(event.culture, at);
    });
    const list = people.filter((culture) => !(arrives.get(culture.id) > index));
    if (!list.length) return { list: [{ ...FILRODENSWMB.GENERATOR.CULTURES.DEFAULT, nameBase: settings.nameBase }], invader: -1 };
    const invasion = (ages[index].events ?? []).find((event) => event.kind === "invasion");
    return { list, invader: invasion ? list.findIndex((culture) => culture.id === invasion.culture) : -1 };
}

/**
 * The age's strife at each cell under an invasion: higher (AGES.INVASION.STRIFE) on land the invader
 * now holds that another people held in the age before.
 */
function invasionStrife(cells, cultures, invader, previous, strife) {
    const raised = Math.min(1, strife + FILRODENSWMB.GENERATOR.AGES.INVASION.STRIFE);
    const invaderId = cultures.cultures[invader].id ?? null;
    const strifeAt = new Float64Array(cells.count).fill(strife);
    for (let cell = 0; cell < cells.count; cell++) {
        if (cultures.dominant[cell] === invader && previous.dominantId[cell] !== null && previous.dominantId[cell] !== invaderId) strifeAt[cell] = raised;
    }
    return strifeAt;
}

/** The edges built as roads and lanes: those carrying trade now, and those built before. */
function builtEdges(graph, traffic, before) {
    const built = new Uint8Array(graph.edgeCount);
    for (let edge = 0; edge < graph.edgeCount; edge++) built[edge] = before?.[edge] || (traffic[edge] > 0 && graph.edgeKind[edge] !== EDGE.RIVER) ? 1 : 0;
    return built;
}

/**
 * What the age before the present left (see FormerAge), as the result carries it: its ruins and
 * abandoned castles named, its old roads chained as routes are (roads only), and on every place
 * of the present and every ruin its tier in each age (-1 where it was none; 0 city, 1 large town,
 * 2 town), with the age it was last a realm's seat for a former capital (ages counted from 1).
 */
function formerResult(run, result, former, names, history) {
    const formerAgeNumber = history.length;
    const tiersAt = history.map((age) => {
        const tiers = new Map();
        for (let index = 0; index < age.places.length; index += 3) tiers.set(age.places[index], age.places[index + 1]);
        return tiers;
    });
    const agesOf = (cell, now) => [...tiersAt.map((tiers) => tiers.get(cell) ?? -1), now];
    for (const place of result.places) {
        if (place.kind !== "town") continue;
        place.ages = agesOf(place.cell, place.tier);
        if (former.formerSeats.has(place.cell)) place.formerCapital = formerAgeNumber;
    }
    const ruins = former.ruins.map((ruin) => ({
        kind: "ruin",
        cell: ruin.cell,
        name: names.former.towns.get(ruin.cell),
        formerTier: ruin.formerTier,
        formerAge: formerAgeNumber,
        formerCapital: ruin.formerCapital ? formerAgeNumber : null,
        population: Math.round(ruin.population),
        ages: agesOf(ruin.cell, -1),
    }));
    const abandonedCastles = former.castles.map((castle, index) => ({ kind: "abandonedCastle", cell: castle.cell, name: names.former.castles[index].name, keep: names.former.castles[index].keep, formerAge: formerAgeNumber }));
    const nodes = [...result.places.map((place) => place.cell), ...ruins.map((ruin) => ruin.cell)];
    const oldRoads = routeChains(run.graph, uncoveredTraffic(former.oldTraffic, run.userRoutes?.covered), nodes).filter((chain) => chain.transport === "road");
    return { ruins, abandonedCastles, oldRoads };
}

/**
 * An earlier age in brief, kept in the run's history so the map's past can be shown: its era and strife,
 * its places (cell, tier and whether a realm's seat, three numbers each), castles, realm seats and
 * people (one each per realm, in the realms' order), each cell's realm, each cell's main culture (as that age's
 * cultures count them, until namedHistory) and the land edges that carried its trade (its roads).
 */
function ageHistory(graph, age, settingsOfAge) {
    const seats = age.finalRealms.realms.map((realm) => realm.seat);
    const seatCells = new Set(seats);
    const roads = [];
    for (let edge = 0; edge < graph.edgeCount; edge++) if (age.finalTrade.traffic[edge] > 0 && graph.edgeKind[edge] === EDGE.LAND) roads.push(edge);
    const people = peopleByUnit(age.feedback.cellPop, age.finalRealms);
    return {
        development: settingsOfAge.development,
        plague: settingsOfAge.plague,
        strife: settingsOfAge.strife,
        places: age.finalTrade.towns.flatMap((town) => [town.cell, town.tier, seatCells.has(town.cell) ? 1 : 0]),
        castles: age.feedback.castles.map((castle) => castle.cell),
        seats,
        realmPeople: Array.from(people.realm, Math.round),
        realm: Int32Array.from(age.finalRealms.realmOfCell),
        culture: Int32Array.from(age.cultures.dominant),
        cultureIds: age.cultures.cultures.map((culture) => culture.id ?? null),
        roadFrom: Int32Array.from(roads, (edge) => graph.edgeA[edge]),
        roadTo: Int32Array.from(roads, (edge) => graph.edgeB[edge]),
    };
}

/**
 * An earlier age's brief with its names (see Names.nameEverything), and its cells' cultures counted
 * as the run's own cultures are (by id, since a later age can bring in a people the earlier ones
 * lacked); a people the present does not know (the default people of an age before every map
 * culture had arrived) counts as none.
 */
function namedHistory(age, names, presentCultures) {
    const { cultureIds, ...kept } = age;
    const presentIds = presentCultures.cultures.map((culture) => culture.id ?? null);
    const toPresent = cultureIds.map((id) => presentIds.indexOf(id));
    const places = [];
    for (let index = 0; index < age.places.length; index += 3) places.push(names.places.get(age.places[index]) ?? "");
    return {
        ...kept,
        culture: Int32Array.from(age.culture, (culture) => (culture >= 0 ? toPresent[culture] : -1)),
        placeNames: places,
        castleNames: names.castles.map((castle) => castle.name),
        castleKeeps: names.castles.map((castle) => castle.keep),
        realmNames: names.realms,
    };
}

function defaultPause() {
    return new Promise((resolve) => setTimeout(resolve, 0));
}

/** Runs stages, turning their yielded fractions into overall progress, pausing and cancelling. */
class StageDriver {
    #last = performance.now();
    #age = 0;
    #agesDone = false;

    constructor({ onProgress, isCancelled, isStopping = () => false, pause, breathMs, ages = 1 }) {
        this.#options = { isCancelled, pause, breathMs };
        this.breathMs = breathMs;
        this.ages = ages;
        this.isStopping = isStopping;
        this.onProgress = onProgress;
        this.isCancelled = isCancelled;
        this.pause = pause;
        const stages = FILRODENSWMB.GENERATOR.STAGES;
        const total = stages.reduce((sum, stage) => sum + stage.weight, 0);
        let before = 0;
        this.span = new Map(stages.map((stage) => {
            const span = { start: before / total, width: stage.weight / total };
            before += stage.weight;
            return [stage.id, span];
        }));
    }

    #options;

    /**
     * A driver for the underground run's stages (U-surface): it pauses and cancels as this one does,
     * and reports its whole run as this one's "underground" stage.
     */
    below() {
        let reported = 0;
        return new StageDriver({
            ...this.#options,
            onProgress: ({ pct }) => {
                if (pct === reported) return;
                reported = pct;
                this.report("underground", pct / 100);
            },
        });
    }

    /** Runs one stage that does its work in one go (a plain function) and returns its value. */
    async step(id, work, run) {
        await this.#breathe(id, 0, true);
        const started = performance.now();
        const value = work();
        run.timings[id] = Math.round(performance.now() - started);
        return value;
    }

    /** Runs one stage that reports as it goes (a generator function) to its return value. */
    async stage(id, makeGenerator, run) {
        await this.#breathe(id, 0, true);
        const started = performance.now();
        const steps = makeGenerator();
        for (;;) {
            const { value, done } = steps.next();
            if (done) {
                run.timings[id] = Math.round(performance.now() - started);
                return value;
            }
            await this.#breathe(id, value, false);
        }
    }

    /** The age under way (0 first): progress runs through the ages in turn. */
    setAge(index) {
        this.#age = index;
    }

    /** The ages are done: a stop asked for now changes nothing. */
    endAges() {
        this.#agesDone = true;
    }

    report(id, fraction) {
        const span = this.span.get(id);
        const withinAge = span.start + span.width * Math.min(1, Math.max(0, fraction));
        if (this.ages <= 1) {
            this.onProgress?.({ stage: id, pct: Math.min(100, Math.round(100 * withinAge)) });
            return;
        }
        const pct = Math.min(100, Math.round((100 * (this.#age + withinAge)) / this.ages));
        this.onProgress?.({ stage: id, pct, age: this.#age + 1, ages: this.ages });
    }

    async #breathe(id, fraction, always) {
        if (!always && performance.now() - this.#last < this.breathMs) return;
        this.report(id, fraction);
        await this.pause();
        this.#last = performance.now();
        if (this.isCancelled()) throw new GenerationCancelled();
        // An age after the first lets go when asked to stop: the ages finished are the run
        if (this.#age > 0 && !this.#agesDone && this.isStopping()) throw new AgeStopped();
    }
}

// ------------------------------------------------------------------ the result

/**
 * The run's output as plain data (typed arrays and plain objects, so it can leave a worker as
 * transferables): the model cells' values, the places, the realm hierarchy and the routes. Cell
 * ids are model cell ids, which are also the display mesh's ids of the model sites.
 */
function assembleResult(run, { feedback, finalTrade, finalRealms, names }) {
    const { cells, graph, cultures, settings } = run;
    const seats = new Set(finalRealms.realms.map((realm) => realm.seat));
    const places = [
        ...finalTrade.towns.map((town) => townPlace(run, town, names, seats, feedback.cellPop)),
        ...feedback.castles.map((castle, index) => castlePlace(castle, names.castles[index])),
    ];
    // No route is laid where the map already has one of its own (see UserRoutes)
    const routes = routeChains(graph, uncoveredTraffic(finalTrade.traffic, run.userRoutes?.covered), finalTrade.towns.map((town) => town.cell));
    const people = peopleByUnit(feedback.cellPop, finalRealms);
    const realmMix = unitCultures(cultures, finalRealms.realmOfCell, feedback.cellPop, finalRealms.realms.length);
    const duchyMix = unitCultures(cultures, finalRealms.duchyOfCell, feedback.cellPop, finalRealms.duchies.length);
    const countyMix = unitCultures(cultures, finalRealms.countyOfCell, feedback.cellPop, finalRealms.counties.length);
    return {
        revision: run.revision,
        settings,
        modelCells: modelCellOutput(run, feedback, finalRealms),
        modelGraph: { neighbourStart: Int32Array.from(cells.neighbourStart), neighbourList: Int32Array.from(cells.neighbourList) },
        trade: tradeOutput(graph, finalTrade.traffic),
        // Each culture as the run used it: the map's id (none for the default culture), its name and
        // colour then, and its homeland cells (given, or placed) with how many points it was given
        // and how many of the points it was given were left out (off the map, or not on land)
        cultures: cultures.cultures.map((culture, index) => ({
            id: culture.id ?? null,
            name: culture.name,
            color: culture.color ?? null,
            nameBase: culture.nameBase,
            homelands: Array.from(cultures.homelands[index]),
            homelandsAuto: cultures.homelandNotes[index].auto,
            homelandsLeftOut: Math.max(0, (culture.homelandsGiven ?? 0) - (culture.homelandCells?.length ?? 0)) + cultures.homelandNotes[index].offLand,
        })),
        places,
        realms: finalRealms.realms.map((realm, index) => ({
            kind: realm.kind,
            seat: realm.seat,
            name: names.realms[index].name,
            capital: names.realms[index].capital,
            duchies: realm.duchies,
            population: Math.round(people.realm[index]),
            landKm2: Math.round(realm.landKm2),
            cultures: realmMix[index],
            rulingCulture: rulerOf(realm, { userRegions: run.userRegions, cultures: cultures.cultures, duchies: finalRealms.duchies, counties: finalRealms.counties }) ?? rulingCulture(cultures, places, realm.seat),
            ...userFields(realm),
        })),
        // Duchies and counties name their largest culture (-1 for none)
        duchies: finalRealms.duchies.map((duchy, index) => ({ seat: duchy.seat, name: names.duchies[index], realm: finalRealms.realmOfDuchy[index], counties: duchy.counties, population: Math.round(people.duchy[index]), culture: duchyMix[index][0]?.[0] ?? -1, ...userFields(duchy) })),
        counties: finalRealms.counties.map((county, index) => ({ seat: county.seat, name: names.counties[index], duchy: finalRealms.duchyOfCounty[index], population: Math.round(people.county[index]), culture: countyMix[index][0]?.[0] ?? -1, ...userFields(county) })),
        routes,
        stats: statistics(run, { feedback, finalTrade, finalRealms, routes, places }),
        seats: markSeatPlaces(run, places, seats, finalTrade.towns),
        ...regionReport(run, cultures, finalRealms, { realms: realmMix, duchies: duchyMix, counties: countyMix }),
        timings: run.timings,
        cellCount: cells.count,
    };
}

/**
 * What the run says of the cultures the map's own regions were given (see RegionCultures), only
 * when there is something to say: `regionCultures.minority`, each region whose first culture holds
 * under half its people.
 */
function regionReport(run, cultures, finalRealms, mixes) {
    const minority = minorityReport(run.userRegions, cultures.cultures, finalRealms, mixes);
    return minority.length ? { regionCultures: { minority } } : {};
}

/**
 * A realm's ruling culture: the culture of the town at its seat (the people of its capital, so a
 * realm whose land is mostly another people's is ruled by its capital's), else the culture holding
 * the seat's cell; -1 for none. The realm's other cultures are its subject peoples.
 */
function rulingCulture(cultures, places, seat) {
    const capital = places.find((place) => place.kind === "town" && place.cell === seat);
    if (capital && Number.isInteger(capital.culture)) return capital.culture;
    return cultures.dominant[seat] ?? -1;
}

/**
 * What a realm unit built round the map's own regions carries for the display (see UserRealms):
 * `user`, the key of the user region it stands for, and a county's `zone`. Nothing otherwise, so a
 * run without user regions is as it always was.
 */
function userFields(unit) {
    const fields = {};
    if (unit.user !== undefined) fields.user = unit.user;
    if (unit.zone !== undefined) fields.zone = unit.zone;
    return fields;
}

/**
 * Ties each seat to the place the run built on it (the place's `seat`: the pins it stands for), and
 * reports how many seats there were and each pin whose seat the run could not honour as asked: a
 * port on a cell that cannot load ships (kept as a town), a capital that is no realm's seat, or a
 * settlement on a cell with no town. Null without seats.
 *
 * With entered populations it also reports, only when there is something to say: `short`, each pin
 * whose town the round's townspeople could not bring to its figure (entered, and made: what the
 * land and trade supported), and `givenUp`, each pin whose town gave up people to hold to its
 * figure (how many went to other towns, and how many stayed in the countryside).
 *
 * A link's seat (Layers 2.5b) stands apart from the pins': its place gets a pin of its own where the
 * link stands (`stand`; its links on `links`), unless a settlement pin shares its cell and is the
 * place. The report's `links`, only with some, gives each its place's index, or why it has none.
 * @returns {{used: number, unhonoured: {pin: string, kind: string, reason: string}[], links?: {link: string, x: number, y: number, place?: number, reason?: string}[], short?: {pin: string, entered: number, made: number}[], givenUp?: {pin: string, toTowns: number, toCountry: number}[]}|null}
 */
function markSeatPlaces(run, places, realmSeats, towns = []) {
    const seats = run.cells.seats;
    const off = run.seatsOffLand ?? [];
    const links = off.filter((entry) => entry.link !== undefined);
    if (!seats && !off.length) return null;
    const placeAt = new Map();
    for (const place of places) if (!placeAt.has(place.cell) || place.kind === "town") placeAt.set(place.cell, place);
    const castleAt = new Map(places.filter((place) => place.kind === "castle").map((place) => [place.cell, place]));
    const unhonoured = off.filter((entry) => entry.link === undefined);
    const townAt = new Map(towns.map((town) => [town.cell, town]));
    const entered = [];
    let used = 0;
    for (const [cell, seat] of seats ?? []) {
        const place = seat.kind === "castle" ? castleAt.get(cell) : placeAt.get(cell);
        const town = place?.kind === "town" ? place : null;
        let reason = null;
        if (!place || (seat.kind !== "castle" && !town)) reason = "noPlace";
        else if (seat.kind === "port" && !town.port) reason = "dry";
        else if (seat.kind === "capital" && !realmSeats.has(cell)) reason = "notCapital";
        if (place && seat.pins.length) place.seat = [...seat.pins];
        for (const { link, x, y, at } of seat.links ?? []) {
            links.push(town ? { link, x, y, place: places.indexOf(town) } : { link, x, y, reason: "noPlace" });
            if (!town || seat.pins.length) continue;
            town.links = [...(town.links ?? []), link];
            town.stand ??= at ?? [x, y];
        }
        used += seat.pins.length;
        if (reason) for (const pin of seat.pins) unhonoured.push({ pin, kind: seat.kind, reason });
        if (town && seat.target !== undefined) entered.push({ seat, town, held: townAt.get(cell) });
    }
    const report = { used, unhonoured };
    const short = [];
    const givenUp = [];
    for (const { seat, town, held } of entered) {
        // A share of a percent short is the rounding of the townspeople shared out, not a shortfall
        if (town.population < seat.target * SHORT_BELOW) short.push({ pin: seat.targetPin, entered: Math.round(seat.target), made: town.population });
        const toTowns = Math.round(held?.givenToTowns ?? 0);
        const toCountry = Math.round(held?.givenToCountry ?? 0);
        if (toTowns + toCountry > 0) givenUp.push({ pin: seat.targetPin, toTowns, toCountry });
    }
    if (short.length) report.short = short;
    if (givenUp.length) report.givenUp = givenUp;
    if (links.length) report.links = links;
    return report;
}

/** A town made under this share of its entered figure is reported short of it. */
const SHORT_BELOW = 0.995;

/** The entered populations of the seats that have one, by model cell; null when none has. */
function seatTargets(seats) {
    if (!seats) return null;
    const targets = new Map();
    for (const [cell, seat] of seats) if (seat.target !== undefined) targets.set(cell, seat.target);
    return targets.size ? targets : null;
}

/**
 * The people living in each realm, duchy and county: the sum of their cells' population. (The
 * realms' own totals add the townspeople to the countryside for their tax base; the towns' people
 * are already counted in the cells, so these are the headcounts to report.)
 */
function peopleByUnit(cellPop, realms) {
    const realm = new Float64Array(realms.realms.length);
    const duchy = new Float64Array(realms.duchies.length);
    const county = new Float64Array(realms.counties.length);
    for (let cell = 0; cell < cellPop.length; cell++) {
        if (realms.realmOfCell[cell] >= 0) realm[realms.realmOfCell[cell]] += cellPop[cell];
        if (realms.duchyOfCell[cell] >= 0) duchy[realms.duchyOfCell[cell]] += cellPop[cell];
        if (realms.countyOfCell[cell] >= 0) county[realms.countyOfCell[cell]] += cellPop[cell];
    }
    return { realm, duchy, county };
}

const round = (value, places) => Math.round(value * ExactMath.pow(10, places)) / ExactMath.pow(10, places);

function townPlace(run, town, names, seats, cellPop) {
    const mix = town.mix ?? townMix(run.cultures, run.cells, cellPop, town.cell, 3 - town.tier);
    return {
        kind: "town",
        cell: town.cell,
        name: names.towns.get(town.cell),
        tier: town.tier,
        capital: seats.has(town.cell),
        population: Math.round(town.population),
        origin: town.origin,
        port: !!town.port,
        coastal: !!town.coastal,
        navigable: !!town.navigable,
        fortified: !!town.fortified,
        security: round(town.security ?? 1, 3),
        culture: town.culture ?? mix[0][0],
        mix: mix.map(([culture, share]) => [culture, round(share, 3)]),
        ...placeShore(run, town),
    };
}

/**
 * Where a place stands within its cell, with the shore pins rule (see GeneratorRevision.rules): a
 * port on its own shore, a town on a navigable river beside it, as a pixel ({ at: [x, y] }); none
 * otherwise, and it stands on its cell's site.
 */
function placeShore(run, town) {
    const { cells } = run;
    const pixel = town.port ? (cells.shorePixel?.[town.cell] ?? -1) : town.navigable ? (cells.riverPixel?.[town.cell] ?? -1) : -1;
    if (pixel < 0) return {};
    const width = run.width;
    return { at: [pixel % width, Math.floor(pixel / width)] };
}

/**
 * Each seat kind's town tier (0 city, 1 large town, 2 town); a castle has none. `entered` is a pin
 * whose style has no settlement tier but which has a town's population entered: its tier is its
 * population's (see seatsOf).
 */
const SEAT_TIERS = Object.freeze({ capital: 0, city: 0, largeTown: 1, town: 2, fortifiedTown: 2, port: 2, castle: undefined, entered: undefined });

/** How many rings of neighbours a seat on land in a model cell the model counts as water looks through for a land cell (see landCellFor). */
const SEAT_LAND_RINGS = 2;

/**
 * The map's settlement pins as seats (see GeneratorInput), by model cell: { kind, tier, pins }.
 * Where several stand in one cell, the biggest tier's kind is the seat's, and every pin is its.
 * Seats of kinds the world model has no counterpart for are left out.
 *
 * A model cell is water when less than half its pixels are land (CellValues), so a pin standing on
 * land by a coast often lies in a model cell the model counts as sea. Such a seat (its pin on land,
 * `land`) is built in the land model cell nearest the pin within SEAT_LAND_RINGS rings (see
 * landCellFor). A seat whose pin stands on water is left out (reason `water`), and so is one on
 * land the model has no land cell near, an islet or a thin spit smaller than half a model cell
 * (reason `islet`); its pins are listed in `offLand`.
 *
 * A seat may carry an entered population, `target` (a castle never does): its town is held to that
 * figure in the present age (see Trade). An `entered` seat's tier is the target's; where several
 * pins in one cell have one, the largest is the cell's, and `targetPin` names its pin.
 *
 * A link's seat (Layers 2.5b; see RunSources.linkSeats) has a `link` in place of a pin, and is kept
 * on its cell's `links`; one its map already refused (`refused`: water, or rock on an Underground
 * map) is listed in `offLand` with why.
 * @returns {Map<number, {kind: string, tier: number|undefined, pins: string[], links?: object[], target?: number, targetPin?: string}>|null}
 */
function seatsOf(list, cells, offLand) {
    if (!Array.isArray(list) || !list.length) return null;
    const seats = new Map();
    for (const seat of list) {
        const { kind, pin } = seat;
        const isLink = seat.link !== undefined;
        const named = isLink ? { link: seat.link, x: seat.x, y: seat.y } : { pin, kind };
        if (isLink && seat.refused) {
            offLand.push({ ...named, reason: seat.refused });
            continue;
        }
        if (!Number.isInteger(seat.cell) || seat.cell < 0 || seat.cell >= cells.count || !Object.hasOwn(SEAT_TIERS, kind)) continue;
        const cell = cells.water[seat.cell] ? landCellFor(cells, seat) : seat.cell;
        if (cell < 0) {
            offLand.push({ ...named, reason: seat.land === true ? "islet" : "water" });
            continue;
        }
        const target = kind !== "castle" && Number.isFinite(seat.target) && seat.target >= 0 ? seat.target : undefined;
        if (kind === "entered" && target === undefined) continue;
        const tier = kind === "entered" ? tierOfPopulation(target) : SEAT_TIERS[kind];
        const held = seats.get(cell);
        if (!held) {
            const entry = isLink ? { kind, tier, pins: [], links: [{ ...named, at: seat.at }] } : { kind, tier, pins: [pin] };
            if (target !== undefined) Object.assign(entry, { target, targetPin: pin });
            seats.set(cell, entry);
            continue;
        }
        if (isLink) (held.links ??= []).push({ ...named, at: seat.at });
        else held.pins.push(pin);
        if ((tier ?? Infinity) < (held.tier ?? Infinity)) Object.assign(held, { kind, tier });
        if (target !== undefined && !(held.target >= target)) Object.assign(held, { target, targetPin: pin });
    }
    return seats.size ? seats : null;
}

/**
 * For a seat whose model cell is water: when its pin stands on land (`land`, with the pin's map
 * point `x`, `y`), the land model cell nearest that point among the cell's neighbours out to
 * SEAT_LAND_RINGS rings; -1 when the pin stands on water or no land cell lies that near. A seat
 * from an older payload without `land` counts as on water, as it always did.
 */
function landCellFor(cells, { cell, land, x, y }) {
    if (land !== true || !Number.isFinite(x) || !Number.isFinite(y)) return -1;
    const seen = new Set([cell]);
    let ring = [cell];
    for (let step = 0; step < SEAT_LAND_RINGS && ring.length; step++) {
        const next = [];
        for (const at of ring) {
            for (let slot = cells.neighbourStart[at]; slot < cells.neighbourStart[at + 1]; slot++) {
                const other = cells.neighbourList[slot];
                if (seen.has(other)) continue;
                seen.add(other);
                next.push(other);
            }
        }
        const dry = next.filter((other) => !cells.water[other] && cells.landKm2[other] > 0);
        if (dry.length) return dry.reduce((best, other) => (ExactMath.hypot(cells.x[other] - x, cells.y[other] - y) < ExactMath.hypot(cells.x[best] - x, cells.y[best] - y) ? other : best));
        ring = next;
    }
    return -1;
}

/**
 * Which land cells may load ships (cells.wet, read by CellGraph.portCost): with the port water
 * rule, those whose own pixels are at least that share sea or lake; water cells always. Without
 * the rule there is no such list and every coastal cell may.
 */
function markWetCells(cells, rules) {
    if (rules.portWaterShare === null) return;
    const wet = new Uint8Array(cells.count);
    for (let cell = 0; cell < cells.count; cell++) wet[cell] = cells.water[cell] || cells.waterShare[cell] >= rules.portWaterShare ? 1 : 0;
    cells.wet = wet;
}

function castlePlace(castle, name) {
    return { kind: "castle", cell: castle.cell, name: name.name, keep: name.keep, reason: castle.reason, security: round(castle.security, 3) };
}

/**
 * Each unit's people by culture (a realm's, duchy's or county's), largest first: the shares of its
 * cells weighted by their people.
 * @param {import("./Cultures.js").CultureData} cultures
 * @param {Int32Array} unitOfCell - Each cell's unit, or -1.
 * @param {Float64Array} cellPop
 * @param {number} count - How many units there are.
 * @returns {[number, number][][]}
 */
function unitCultures(cultures, unitOfCell, cellPop, count) {
    const totals = Array.from({ length: count }, () => new Map());
    for (let cell = 0; cell < unitOfCell.length; cell++) {
        const unit = unitOfCell[cell];
        if (unit < 0 || unit >= count) continue;
        for (const [culture, share] of sharesOf(cultures, cell)) totals[unit].set(culture, (totals[unit].get(culture) ?? 0) + share * cellPop[cell]);
    }
    return totals.map((byCulture) => {
        const sum = [...byCulture.values()].reduce((total, value) => total + value, 0) || 1;
        return [...byCulture.entries()].map(([culture, value]) => [culture, round(value / sum, 3)]).sort((a, b) => b[1] - a[1] || a[0] - b[0]);
    });
}

function modelCellOutput(run, feedback, realms) {
    const { cells, cultures } = run;
    return {
        capacity: Float32Array.from(cells.food),
        // The land each cell holds, so a thematic layer can give its people and food per area
        landArea: Float32Array.from(cells.landKm2),
        population: Float32Array.from(feedback.cellPop),
        security: Float32Array.from(feedback.security),
        cleared: Float32Array.from(feedback.cleared),
        realm: Int32Array.from(realms.realmOfCell),
        duchy: Int32Array.from(realms.duchyOfCell),
        county: Int32Array.from(realms.countyOfCell),
        water: Uint8Array.from(cells.water),
        culture: Int32Array.from(cultures.dominant),
        shareStart: Int32Array.from(cultures.shareStart),
        shareCulture: Int32Array.from(cultures.shareCulture),
        shareValue: Float32Array.from(cultures.shareValue),
    };
}

/** How a trade edge's kind is saved: the transport its route takes (see RouteChains). */
const TRADE_KIND = Object.freeze({ [EDGE.LAND]: 0, [EDGE.RIVER]: 1, [EDGE.SEA]: 2, [EDGE.PORT]: 2 });

/**
 * The trade the last round carried, edge by edge, for the thematic trade layer: each edge with
 * any traffic as its two model cells, its transport (0 road, 1 river, 2 sea) and its traffic as a
 * share of the busiest edge's (the rounds' traffic is already scaled so; see Trade).
 * @returns {{from: Int32Array, to: Int32Array, kind: Uint8Array, value: Float32Array}}
 */
function tradeOutput(graph, traffic) {
    const used = [];
    for (let edge = 0; edge < graph.edgeCount; edge++) if (traffic[edge] > 0) used.push(edge);
    return {
        from: Int32Array.from(used, (edge) => graph.edgeA[edge]),
        to: Int32Array.from(used, (edge) => graph.edgeB[edge]),
        kind: Uint8Array.from(used, (edge) => TRADE_KIND[graph.edgeKind[edge]]),
        value: Float32Array.from(used, (edge) => traffic[edge]),
    };
}

/** Counts and totals for the run's report and the parity checks. */
function statistics(run, { feedback, finalTrade, finalRealms, routes, places }) {
    const { graph, cells } = run;
    const towns = places.filter((place) => place.kind === "town");
    const km = { road: 0, river: 0, sea: 0 };
    for (let edge = 0; edge < graph.edgeCount; edge++) {
        if (!(finalTrade.traffic[edge] > 0)) continue;
        const kind = graph.edgeKind[edge];
        if (kind === EDGE.RIVER) km.river += graph.edgeKm[edge];
        else if (kind === EDGE.SEA) km.sea += graph.edgeKm[edge];
        else km.road += graph.edgeKm[edge];
    }
    let land = 0;
    let landKm2 = 0;
    for (let cell = 0; cell < cells.count; cell++) {
        if (cells.water[cell]) continue;
        land++;
        landKm2 += cells.landKm2[cell];
    }
    return {
        modelCells: cells.count,
        landCells: land,
        // The land the people live on, for Results' people per km² (see GeneratePanel.results)
        landKm2: Math.round(landKm2),
        population: Math.round(feedback.totalPop),
        kingdoms: finalRealms.realms.filter((realm) => realm.kind === "kingdom").length,
        independents: finalRealms.realms.filter((realm) => realm.kind === "independent").length,
        duchies: finalRealms.duchies.length,
        counties: finalRealms.counties.length,
        cities: towns.filter((town) => town.tier === 0).length,
        largeTowns: towns.filter((town) => town.tier === 1).length,
        towns: towns.filter((town) => town.tier === 2).length,
        castles: feedback.castles.length,
        fortified: towns.filter((town) => town.fortified).length,
        roadKm: Math.round(km.road),
        riverKm: Math.round(km.river),
        seaKm: Math.round(km.sea),
        routes: routes.length,
    };
}
