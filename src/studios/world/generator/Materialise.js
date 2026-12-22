import { FILRODENSWMB } from "../../../config.js";
import { cultureId, cultureMix } from "./CultureIds.js";
import { resolveOutput } from "./GeneratorSettings.js";
import { buildPolitical, installPolitical } from "./MaterialiseRegions.js";
import { buildRoutes } from "./MaterialiseRoutes.js";

/**
 * Writes a generator run onto the map as ordinary, editable content: a political layer set
 * (MaterialiseRegions), routes (MaterialiseRoutes), and a pin for every settlement and castle.
 * Everything made carries `generated` details (the run, what it is, its tier, its index in the
 * run, its population, and the edited and locked flags a re-run reads), and nothing the map
 * already holds is changed.
 *
 * Platform-neutral: the studio passes in the localised words and how styles are found and applied
 * (see Generation.js), so this runs and is tested under Node.
 */

/**
 * The pin style tier a place takes: a realm's seat is a capital; a city is a city; a walled or
 * port town shows as such; otherwise a large town or a town; a castle is a castle.
 */
export function placeTier(place) {
    const T = FILRODENSWMB.GENERATOR.PIN_TIERS;
    if (place.kind === "castle") return T.castle;
    if (place.capital) return T.capital;
    if (place.tier === 0) return T.city;
    if (place.fortified) return T.fortifiedTown;
    if (place.port) return T.port;
    return place.tier === 1 ? T.largeTown : T.town;
}

/**
 * @param {import("../mesh/MeshSession.js").MeshSession} session - The open map's session (its mesh and terrain summaries).
 * @param {object} result - A generator run (Pipeline.runGenerator).
 * @param {object} options
 * @param {string} options.runId
 * @param {Function} options.idFactory
 * @param {Array} options.layerSets - The map's layer sets before the run (not changed).
 * @param {object} options.names - { set, levels: [3], titles: { kingdom, duchy, county }, castles: { castle, keep, hold, tower },
 *     formerCapital } (localised; titles, castle names and the former capital's name hold "{name}").
 * @param {number} options.watersPx - The realms' territorial waters, in map pixels.
 * @param {function(string, string): object|null} options.routeStyleFor
 * @param {function(object): object} options.routeStyleFields
 * @param {function(string): object|null} options.pinStyleFor - The pin style of a tier.
 * @param {function(object, object): void} options.applyPinStyle - Writes a style's look onto a pin.
 * @param {function(string): object} [options.regionLabel] - The label look of a political level's
 *     regions by kind (realm, duchy, county).
 * @param {object} [options.output] - What to write (see GeneratorSettings.resolveOutput): the levels
 *     below Realms, the settlement tiers, the kinds of route and whether names are shown.
 * @param {function(string): string} [options.depositVisibility] - A Geology map deposit's visibility
 *     by id ("all", "gm" or "none"), which a mine of its own takes (U-surface).
 * @returns {{set: object, owners: Object<string, string>, routes: object[], pins: object[]}} The
 *     political set and its levels' encoded owners (already installed in the session), the routes
 *     and the pins, for the caller to add to the map.
 */
export function materialise(session, result, options) {
    const { runId, idFactory } = options;
    const output = resolveOutput(options.output);
    const political = buildPolitical(session, result, { runId, idFactory, names: options.names, watersPx: options.watersPx, regionLabel: options.regionLabel, output, userRegions: options.userRegions ?? null });
    const owners = installPolitical(session, options.layerSets, political.set, political.owners);
    const routes = buildRoutes(session, result, { runId, idFactory, styleFor: options.routeStyleFor, styleFields: options.routeStyleFields, transports: output.routes });
    const pins = buildPins(session, result, { ...options, output });
    // The settlements at links' ends (Layers 2.5b), which stand there whatever pin is kept beside them
    const standing = new Set(pins.filter((pin) => result.places[pin.generated.sourceId]?.links).map((pin) => pin.id));
    // The places below ground and the mines of their own (U-surface's case B)
    pins.push(...buildBelowPins(session, result, { ...options, output }));
    // An Underground map's mines of its own (B3b), as case B's
    if (result.band?.mines?.own?.length) pins.push(...buildBelowPins(session, { underground: { places: [], ownMines: result.band.mines.own } }, { ...options, output }));
    const seated = [...seatedFigures(result, options.runId), ...seatedBelow(result, options.runId)];
    // What the age before the present left: its ruins, abandoned castles and old roads
    if (output.history) {
        pins.push(...buildFormerPins(session, result, { ...options, output }));
        if (output.routes.road !== false) routes.push(...buildRoutes(session, { routes: result.oldRoads ?? [] }, { runId, idFactory, styleFor: (_transport, routeClass) => options.routeStyleFor("old", routeClass), styleFields: options.routeStyleFields, old: true }));
    }
    return { set: political.set, owners, routes, pins, seated, standing };
}

/**
 * What the run gave each place built on a seat (a settlement pin already on the map, which gets
 * no new pin): the pins it stands for, and its figures as a pin's generated details keep them.
 * @returns {{pins: string[], figures: object}[]}
 */
function seatedFigures(result, runId) {
    const seated = [];
    result.places.forEach((place, index) => {
        if (!Array.isArray(place.seat)) return;
        const town = place.kind === "town";
        const figures = { run: runId, sourceId: index, tier: placeTier(place), population: town ? (place.population ?? null) : null, culture: cultureId(result, place.culture), ...cultureMix(result, place.mix), ...pastOf(place), ...mineOf(place) };
        if (town) Object.assign(figures, { capital: !!place.capital, fortified: !!place.fortified, port: !!place.port });
        seated.push({ pins: place.seat, figures });
    });
    return seated;
}

/** The Output switch of each settlement size tier (a place's tier 0, 1 and 2). */
const SIZE_TIERS = Object.freeze(["city", "largeTown", "town"]);

/**
 * Whether a place gets a pin: a capital always, and a settlement asked for at a link's end (Layers
 * 2.5b); otherwise as its kind or size tier is switched on
 * (castles; cities, large towns and towns by their tier 0, 1 and 2).
 */
function placeWanted(place, places) {
    if (place.capital || place.links) return true;
    if (place.kind === "castle") return places.castle !== false;
    return places[SIZE_TIERS[place.tier] ?? "town"] !== false;
}

/**
 * A pin for every place wanted, on its tier's style. Its name shows from its style's name level
 * (see DetailLevel.ofName), so only a run with names switched off hides labels. Each keeps its
 * place's index in the run as its sourceId.
 */
function buildPins(session, result, { runId, idFactory, names, pinStyleFor, applyPinStyle, output, tierOf = placeTier }) {
    const pins = [];
    result.places.forEach((place, index) => {
        // A place built on a seat is the settlement pin already there (see seatedFigures)
        if (Array.isArray(place.seat) || !placeWanted(place, output.places)) return;
        const tier = tierOf(place);
        // A former capital keeps its own style, and says what it was after its name
        const former = Number.isInteger(place.formerCapital) && output.history;
        const { x, y, cell } = standingPoint(session, place);
        const pin = {
            id: idFactory(),
            name: former ? formerCapitalName(placeName(place, names), names) : placeName(place, names),
            description: "",
            icon: FILRODENSWMB.PINS.DEFAULT_ICON,
            x,
            y,
            scale: FILRODENSWMB.PINS.DEFAULT_SCALE,
            color: FILRODENSWMB.PINS.DEFAULT_COLOR,
            visibility: "all",
            pinStyle: null,
            label: { fontSize: FILRODENSWMB.PINS.DEFAULT_SCALE },
            cell,
            nameSource: "generated",
            generated: { run: runId, kind: place.kind, tier, sourceId: index, population: place.population ?? null, culture: cultureId(result, place.culture), ...cultureMix(result, place.mix), ...pastOf(place), ...mineOf(place), edited: false, locked: false },
        };
        const style = pinStyleFor(tier);
        if (style) applyPinStyle(pin, style);
        if (!output.labels) pin.label.visibility = "none";
        pins.push(pin);
    });
    return pins;
}

/**
 * The mine a place works, as its generated details keep it (U-surface): its deposit's kind, the
 * deposit's id and richness, its stopes and the households working them; nothing for a place
 * working none.
 */
function mineOf(place) {
    const mine = place?.mine;
    if (!mine) return {};
    return { mine: { kind: mine.kind, deposit: mine.deposit, richness: mine.richness, stopes: mine.stopes, households: mine.households } };
}

/** An underground place's tier as a pin style tier (see UNDERGROUND.TIERS). */
export function belowTier(place) {
    const tiers = FILRODENSWMB.GENERATOR.UNDERGROUND.TIERS;
    return tiers[Math.min(tiers.length - 1, Math.max(0, place.tier ?? 2))];
}

/** An underground place's own figures, as its generated details and its seat's keep them. */
function belowFigures(place) {
    const mix = (place.cultures ?? []).filter((entry) => entry.culture !== null).map(({ culture, share }) => ({ culture, share }));
    return {
        population: place.population ?? null,
        culture: place.culture ?? null,
        ...(mix.length ? { mix } : {}),
        underground: true,
        nearSurface: true,
        gateClearKm: place.gateClearKm ?? null,
        surfaceSetAside: place.surfaceSetAside ?? 0,
        mine: mineOf(place).mine ?? null,
    };
}

/** What the underground run gave each place built on an underground pin (see seatedFigures). */
function seatedBelow(result, runId) {
    return (result.underground?.places ?? []).filter((place) => Array.isArray(place.seat)).map((place, index) => ({ pins: place.seat, figures: { run: runId, sourceId: index, tier: belowTier(place), ...belowFigures(place) } }));
}

/**
 * A pin for each underground place (standing at its gate, on its tier's style) and each mine of its
 * own (at its deposit, on the Mine style), as their Output switches say. A mine of its own takes its
 * deposit's visibility (`depositVisibility`, the Geology map's), so a GM-only deposit's mine is
 * GM-only and a hidden one's hidden; a place working such a deposit stays visible. Each keeps its
 * index among its kind as its sourceId.
 */
function buildBelowPins(session, result, { runId, idFactory, names, pinStyleFor, applyPinStyle, output, depositVisibility = () => "all" }) {
    const below = result.underground;
    if (!below) return [];
    const T = FILRODENSWMB.GENERATOR.PIN_TIERS;
    const pin = ({ x, y, cell, name, tier, visibility, generated }) => {
        const made = {
            id: idFactory(),
            name,
            description: "",
            icon: FILRODENSWMB.PINS.DEFAULT_ICON,
            x,
            y,
            scale: FILRODENSWMB.PINS.DEFAULT_SCALE,
            color: FILRODENSWMB.PINS.DEFAULT_COLOR,
            visibility,
            pinStyle: null,
            label: { fontSize: FILRODENSWMB.PINS.DEFAULT_SCALE },
            cell,
            nameSource: "generated",
            generated: { run: runId, tier, ...generated, edited: false, locked: false },
        };
        const style = pinStyleFor(tier);
        if (style) applyPinStyle(made, style);
        if (!output.labels) made.label.visibility = "none";
        return made;
    };
    const cellAt = (x, y, fallback) => {
        const cell = session.cellAt?.(x, y);
        return Number.isInteger(cell) && cell >= 0 ? cell : fallback;
    };
    const pins = [];
    if (output.places.underground !== false) {
        below.places.forEach((place, index) => {
            if (Array.isArray(place.seat)) return;
            const tier = belowTier(place);
            pins.push(pin({ x: place.x, y: place.y, cell: cellAt(place.x, place.y, place.cell), name: place.name, tier, visibility: "all", generated: { kind: "underground", sourceId: index, ...belowFigures(place) } }));
        });
    }
    if (output.places.ownMines !== false) {
        below.ownMines.forEach((mine, index) => {
            const visibility = VISIBILITY.has(depositVisibility(mine.deposit)) ? depositVisibility(mine.deposit) : "all";
            const template = names.mines?.[mine.kind] ?? names.mines?.ore ?? "";
            pins.push(pin({ x: mine.x, y: mine.y, cell: cellAt(mine.x, mine.y, mine.cell), name: template, tier: T.mine, visibility, generated: { kind: "mine", sourceId: index, population: null, culture: null, mine: mineOf({ mine }).mine } }));
        });
    }
    return pins;
}

const VISIBILITY = new Set(["all", "gm", "none"]);

/**
 * Where a place's pin stands: the point the run gave it on open floor (`stand`, an Underground
 * map's place, whose cell's site may lie in rock; B3b), on the display cell there; else on its
 * standing cell's site (see standingCell).
 * @returns {{x: number, y: number, cell: number}}
 */
function standingPoint(session, place) {
    const { mesh } = session;
    if (Array.isArray(place.stand) && Number.isFinite(place.stand[0]) && Number.isFinite(place.stand[1])) {
        const [x, y] = place.stand;
        const cell = session.cellAt?.(x, y);
        return { x, y, cell: Number.isInteger(cell) && cell >= 0 ? cell : place.cell };
    }
    const cell = standingCell(session, place);
    return { x: mesh.siteX(cell), y: mesh.siteY(cell), cell };
}

/**
 * The display cell a place's pin stands on: for a place the run gave a pixel to stand at (a port's
 * shore, a river town's river; see Pipeline.placeShore), the land display cell of its model cell
 * nearest that pixel, the one under it when that is land; else the model cell's own site.
 */
function standingCell(session, place) {
    const { mesh } = session;
    if (!Array.isArray(place.at)) return place.cell;
    const [x, y] = place.at;
    if (!Number.isInteger(x) || !Number.isInteger(y) || x < 0 || y < 0 || x >= mesh.width || y >= mesh.height) return place.cell;
    const land = session.aggregates?.land ?? null;
    const isLand = (cell) => !land || land[cell] === 1;
    const under = mesh.cellRaster[y * mesh.width + x];
    if (mesh.parentOf[under] === place.cell && isLand(under)) return under;
    let best = place.cell;
    let bestD = Infinity;
    for (const child of mesh.childrenOf(place.cell)) {
        if (!isLand(child)) continue;
        const d = (mesh.siteX(child) - x - 0.5) ** 2 + (mesh.siteY(child) - y - 0.5) ** 2;
        if (d < bestD) {
            bestD = d;
            best = child;
        }
    }
    return best;
}

/** A place's past, as its generated details keep it (with more than one age): its tier in each age, and when it was last a realm's seat. */
function pastOf(place) {
    const past = {};
    if (Array.isArray(place.ages)) past.ages = place.ages;
    if (Number.isInteger(place.formerCapital)) past.formerCapital = place.formerCapital;
    return past;
}

/** A living former capital's name: its own, with what it was after it ("Brill (former capital)"). */
function formerCapitalName(name, names) {
    return (names.formerCapital ?? "{name}").replaceAll("{name}", name);
}

/** The ruins' style tier of each size tier then (a place's tier 0, 1 and 2). */
const RUINED_TIERS = Object.freeze(["ruinedCity", "ruinedLargeTown", "ruinedTown"]);

/** A ruin's tier: a ruined capital when it was a realm's seat, else by its size then. */
export function ruinTier(ruin) {
    const T = FILRODENSWMB.GENERATOR.PIN_TIERS;
    if (Number.isInteger(ruin.formerCapital)) return T.ruinedCapital;
    return T[RUINED_TIERS[ruin.formerTier] ?? "ruinedTown"];
}

/**
 * A pin for each ruin and abandoned castle the age before the present left, named as its people
 * named it then, each on its ruined tier's style (the tier's own icon in the ruins' colour; see
 * ruinTier). Their names show as their styles say, unless names are switched off. Each keeps its
 * index among its kind as its sourceId.
 */
function buildFormerPins(session, result, { runId, idFactory, names, pinStyleFor, applyPinStyle, output, ruinTierOf = ruinTier, abandonedTier = FILRODENSWMB.GENERATOR.PIN_TIERS.abandonedCastle }) {
    const { mesh } = session;
    const pin = (place, index, kind, tier, name, extra) => {
        // An Underground map's on the open floor the run gave it (B3b), else on its cell's site
        const stand = Array.isArray(place.stand) ? place.stand : null;
        const made = {
            id: idFactory(),
            name,
            description: "",
            icon: FILRODENSWMB.PINS.DEFAULT_ICON,
            x: stand ? stand[0] : mesh.siteX(place.cell),
            y: stand ? stand[1] : mesh.siteY(place.cell),
            scale: FILRODENSWMB.PINS.DEFAULT_SCALE,
            color: FILRODENSWMB.PINS.DEFAULT_COLOR,
            visibility: "all",
            pinStyle: null,
            label: { fontSize: FILRODENSWMB.PINS.DEFAULT_SCALE },
            cell: place.cell,
            nameSource: "generated",
            generated: { run: runId, kind, tier, sourceId: index, population: null, culture: null, formerAge: place.formerAge, ...extra, edited: false, locked: false },
        };
        const style = pinStyleFor(tier);
        if (style) applyPinStyle(made, style);
        if (!output.labels) made.label.visibility = "none";
        return made;
    };
    const ruins = (result.ruins ?? []).map((ruin, index) => pin(ruin, index, "ruin", ruinTierOf(ruin), ruin.name, {
        formerTier: ruin.formerTier,
        formerPopulation: ruin.population,
        ages: ruin.ages,
        ...(Number.isInteger(ruin.formerCapital) ? { formerCapital: ruin.formerCapital } : {}),
    }));
    const castles = (result.abandonedCastles ?? []).map((castle, index) => pin(castle, index, "abandonedCastle", abandonedTier, placeName({ ...castle, kind: "castle" }, names), {}));
    return [...ruins, ...castles];
}

/** A place's name: a town's own, or a castle's name with its kind of keep ("Ashford Keep"). */
function placeName(place, names) {
    if (place.kind !== "castle") return place.name;
    const template = names.castles[place.keep] ?? names.castles.castle;
    return template.replaceAll("{name}", place.name);
}
