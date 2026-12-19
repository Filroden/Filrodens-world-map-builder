/**
 * The Local studio's jobs: a settlement's versions built, framed, drawn and kept. Each version is
 * built once and kept here, by id, until it is released, so its tiles can be drawn from it as the
 * canvas pans and zooms; of the version the user keeps, its households are copied back to the main
 * thread once (for the households card), and its town only where this thread cannot draw it.
 *
 * The worker (LocalWorker.js) serves these tasks; where workers cannot be used, LocalWorkers runs
 * the same tasks on the main thread. Each takes its payload and returns `{ value, transfer }`.
 *
 * Drawing needs an OffscreenCanvas (Chromium, Firefox, Foundry's Electron); without one the
 * versions are built here and the thumbnails and tiles are drawn on the main thread from the plain
 * copies instead (`canDraw` false).
 */
import { FILRODENSWMB } from "../../config.js";
import { createNamer } from "../../kernel/names/PersonNames.js";
import { hinterlandView, townView } from "./engine/Framing.js";
import { householdsOf } from "./engine/Households.js";
import { plain } from "./engine/Plain.js";
import { buildTown } from "./engine/Town.js";
import { buildPlace, isPlaceSpec, placeBuilder } from "./engine/Underground.js";
import { drawMine } from "./render/CanvasMine.js";
import { drawTown } from "./render/CanvasTown.js";
import { ATLAS, CAVE, floorStyle, themeStyle } from "./render/Styles.js";

/** Whether this thread can draw off screen. */
export const canDraw = () => typeof OffscreenCanvas !== "undefined";

/** The versions built here, by id: { input, town, households, view }. */
const versions = new Map();

/** The places with levels built here, by id (L-under): what Underground.buildPlace gave, or a
 * version's builder (Underground.placeBuilder), its levels each held in `versions` as `<id>#<k>`. */
const places = new Map();

/**
 * A level's id among the versions held (L-under b): its place's version id and its index. A
 * version of a place with levels holds each level it has built as a version of its own, so a
 * level is drawn, kept and pointed at as a town is.
 * @param {string} id - The place's version id.
 * @param {number} k - The level, 0 the top.
 */
export const levelId = (id, k) => `${id}#${k}`;

/** A level's id taken apart: its place's version id and its index, or null for a version's own id. */
export function levelOfId(id) {
    const at = String(id).lastIndexOf("#");
    if (at < 0) return null;
    const k = Number(String(id).slice(at + 1));
    return Number.isInteger(k) && k >= 0 ? { id: String(id).slice(0, at), k } : null;
}

const now = () => (globalThis.performance ? globalThis.performance.now() : Date.now());

/** The version `id`, or an error naming it. */
function versionOf(id) {
    const version = versions.get(id);
    if (!version) throw new Error(`no version ${id} is held here`);
    return version;
}

/**
 * A style from its description: the atlas, or the theme's from its tokens (plain values, read from
 * the studio's stylesheet on the main thread).
 * @param {{name?: "atlas"|"theme", tokens?: Object<string, string>, mode?: "light"|"dark"}|null} style
 */
export function styleOf(style) {
    return style?.name === "theme" && style.tokens ? themeStyle(style.tokens, style.mode ?? "light") : ATLAS;
}

/**
 * The culture records the households read: each culture's Household heads setting (Automatic until
 * the culture's Names section sets one, N3) and its lineage, as the namer resolves it from the
 * culture's name base.
 */
export function householdCultures(input, namer) {
    return (input.cultures ?? []).map((culture) => ({ ...culture, heads: culture.heads ?? "auto", lineage: namer.cultureOf(culture.name).settings.lineage }));
}

/** The namer for a settlement: its cultures, and the places near it for names from places. */
export function namerFor(input) {
    return createNamer({ cultures: input.cultures ?? [], nearby: (input.neighbours ?? []).map((n) => n.name) });
}

/**
 * Each house and farmhouse marked with what the drawing reads of its household: its culture,
 * wealth and trade group (yards, gardens and the household views), its people and its head's age
 * (the People per house and Age of the head views).
 */
function markBuildings(town, households) {
    for (const h of [...households.houses, ...households.farms]) {
        const building = town.buildings[h.index];
        if (!building) continue;
        building.culture = h.culture;
        building.wealth = h.wealth;
        building.group = h.group;
        building.people = h.members.length;
        building.headAge = h.members[0]?.age ?? null;
    }
}

/**
 * The homes' footprints, in the households' order (the houses, then the farmhouses), for pointing
 * at a house on the main thread: every point of every footprint in one array, in metres from the
 * frame's centre, and where each home's points start (one more than the homes, the last the end).
 */
export function footprintsOf(town, households) {
    const homes = [...households.houses, ...households.farms];
    let count = 0;
    for (const h of homes) count += town.buildings[h.index]?.poly.length ?? 0;
    const points = new Float32Array(count * 2);
    const offsets = new Uint32Array(homes.length + 1);
    let at = 0;
    homes.forEach((h, k) => {
        offsets[k] = at / 2;
        for (const [x, y] of town.buildings[h.index]?.poly ?? []) {
            points[at++] = x;
            points[at++] = y;
        }
    });
    offsets[homes.length] = at / 2;
    return { points, offsets };
}

/**
 * Whether a view is one a settlement map's canvas, cards and pictures ask for: no coarser than
 * VIEW_LIMITS.COARSEST of the frame's longer side a pixel, and no wider or taller than
 * VIEW_LIMITS.SPAN times it. The drawing's widths have floors in pixels, so a view of a far larger
 * area (a canvas that measured itself before it was shown asked for one 3,355 km a side) costs
 * seconds and gigabytes for a picture that shows nothing.
 * @param {object} town - Its frame, in metres.
 * @param {{rect: number[], mPerPx: number}} view
 */
export function viewFits(town, view) {
    const { COARSEST, SPAN } = FILRODENSWMB.LOCAL.VIEW_LIMITS;
    const side = Math.max(town.frame.width, town.frame.height);
    const [x0, y0, x1, y1] = view.rect;
    return view.mPerPx > 0 && view.mPerPx <= side / COARSEST && x1 - x0 <= side * SPAN && y1 - y0 <= side * SPAN;
}

/** Throws where a view does not fit (see viewFits). */
export function checkView(town, view) {
    if (!viewFits(town.frame ? town : (town.town ?? town.mine ?? town), view)) throw new RangeError(`a view of ${Math.round(view.rect[2] - view.rect[0])} m at ${view.mPerPx} m a pixel is outside the settlement's frame`);
}

/**
 * A town wall's material by the place's size (Ken, 2026-11-23; LOCAL.WALLS): stone for a capital
 * or a city whatever its people, or for a place of PALISADE_BELOW people or more; earth bank and
 * palisade below that. A castle is always stone (the renderer's own rule). Only the drawing reads
 * it, so no fingerprint moves.
 * @param {{population?: number, tier?: string, kind?: string}} input - The settlement's input.
 * @returns {"stone"|"palisade"}
 */
export function wallMaterialOf(input) {
    const { PALISADE_BELOW, STONE_TIERS } = FILRODENSWMB.LOCAL.WALLS;
    if (STONE_TIERS.includes(input?.tier) || input?.kind === "city") return "stone";
    return (input?.population ?? 0) >= PALISADE_BELOW ? "stone" : "palisade";
}

/**
 * Draws a rectangle of a town onto a new canvas.
 * @param {object} town
 * @param {{rect: number[], mPerPx: number, widthPx: number, heightPx: number}} view
 * @param {object} [options] - style (see styleOf), cultures ({[name]: {roof, wall, wallMaterial}}),
 *     theme (null or "culture"), layers, and makeCanvas (width, height) for a thread with no
 *     OffscreenCanvas.
 */
export function drawView(town, view, { style = null, cultures = {}, theme = null, layers, makeCanvas = (w, h) => new OffscreenCanvas(w, h) } = {}) {
    const canvas = makeCanvas(view.widthPx, view.heightPx);
    const options = { cultures, theme, now, wallMaterial: wallMaterialOf(town.input) };
    if (layers) options.layers = layers;
    drawTown(canvas.getContext("2d"), town, view, styleOf(style), options);
    return canvas;
}

/**
 * The look a level is drawn in (L-under b): its own where it is below (a carved level and a mine
 * the cave's, an open floor its floor's biome's), else the look chosen (a town, an island town, an
 * open floor's Entrance and the town before a gate, which are on the surface).
 * @param {{role?: string, town?: object}} entry
 * @param {object} look - The look chosen (styleOf's).
 */
export function levelStyle(entry, look) {
    if (entry.role === "gate" || entry.role === "dwellings" || entry.role === "mine") return CAVE;
    if (entry.role === "floor") return floorStyle(entry.town?.input?.floor?.biome);
    return look;
}

/**
 * Draws a rectangle of a version or a level onto a new canvas: a town (drawView), or a place's
 * level (L-under b) in its own look, with the town before its gate, the marks of the stairs and
 * shafts it shares (its labels' layer) and, with `above`, the level above it drawn over it, faint
 * (Show the level above, l-under-plan.md §4, 5: one level, never every level stacked).
 * @param {object} entry - A version held (see `versions`), or a level's.
 * @param {{rect: number[], mPerPx: number, widthPx: number, heightPx: number}} view
 * @param {object} [options] - As drawView's, and `above` ({entry, alpha}) and `words`.
 */
export function drawEntry(entry, view, { style = null, cultures = {}, theme = null, layers, above = null, words = null, makeCanvas = (w, h) => new OffscreenCanvas(w, h) } = {}) {
    if (!entry.role) return drawView(entry.town, view, { style, cultures, theme, layers, makeCanvas });
    const canvas = makeCanvas(view.widthPx, view.heightPx);
    const ctx = canvas.getContext("2d");
    drawLevel(ctx, entry, view, { style, cultures, theme, layers, words });
    if (above?.entry && (!layers || layers.some((layer) => layer !== "labels"))) {
        ctx.save();
        ctx.globalAlpha = Math.max(0.05, Math.min(1, above.alpha ?? 0.4));
        // The level above's picture only (its labels are its own), over this one
        const layer = makeCanvas(view.widthPx, view.heightPx);
        drawLevel(layer.getContext("2d"), above.entry, view, { style, cultures, theme, layers: (layers ?? []).filter((name) => name !== "labels") });
        ctx.drawImage(layer, 0, 0);
        ctx.restore();
    }
    return canvas;
}

function drawLevel(ctx, entry, view, { style, cultures, theme, layers, words }) {
    const look = styleOf(style);
    const own = levelStyle(entry, look);
    if (entry.mine) return drawMine(ctx, entry.mine, view, own, { links: entry.links, levelIndex: entry.k, words, layers: layers ?? null });
    const options = { cultures, theme, now, wallMaterial: wallMaterialOf(entry.town.input), outside: entry.outside ?? null, outsideStyle: look, links: entry.links, levelIndex: entry.k, words };
    if (layers) options.layers = layers;
    drawTown(ctx, entry.town, view, own, options);
}

/** A canvas as something to send: an ImageBitmap off screen, the canvas itself on the main thread. */
function picture(canvas) {
    return typeof canvas.transferToImageBitmap === "function" ? canvas.transferToImageBitmap() : canvas;
}

/** The town view drawn at a size, its whole width (a version's card). */
function thumbnailOf(town, view, { widthPx, heightPx }, options) {
    const mPerPx = Math.max(view.width / widthPx, view.height / heightPx);
    const cx = (view.rect[0] + view.rect[2]) / 2;
    const cy = (view.rect[1] + view.rect[3]) / 2;
    const rect = [cx - (widthPx * mPerPx) / 2, cy - (heightPx * mPerPx) / 2, cx + (widthPx * mPerPx) / 2, cy + (heightPx * mPerPx) / 2];
    return drawView(town, { rect, mPerPx, widthPx, heightPx }, options);
}

export const TASKS = {
    /** What this thread can do. */
    hello() {
        return { value: { canDraw: canDraw() } };
    },

    /**
     * Builds a version and keeps it: its framings, figures and timings back, with the thumbnail
     * of its town view where a size is asked for and this thread can draw (else the plain town, for
     * the main thread to draw it).
     * @param {{id: string, input: object, thumbnail?: {widthPx: number, heightPx: number, style?: object, layers?: string[]}}} payload
     */
    build({ id, input, thumbnail = null }) {
        // A place with levels (L-under b): the level it opens on built, and the rest when asked for
        if (isPlaceSpec(input)) {
            const builder = placeBuilder(input);
            places.set(id, builder);
            return levelValue(id, builder, builder.opens, { thumbnail });
        }
        const started = now();
        const town = buildTown(input);
        const builtMs = now() - started;
        const framed = now();
        const view = townView(town);
        const framingMs = now() - framed;
        versions.set(id, { input, town, households: null, view });
        // What the map's own title, scale bar and north arrow read (the renderer's labels layer),
        // so the canvas can draw them once over its tiles
        const label = { name: town.name, kind: town.kind, wall: !!town.wall, shore: !!town.shore };
        const value = { id, frame: { ...town.frame }, kind: town.kind, label, townView: view, hinterlandView: hinterlandView(town), stats: town.stats, engineRevision: town.engineRevision, timings: { buildMs: builtMs, framingMs } };
        const transfer = [];
        if (thumbnail && canDraw()) {
            const drawn = now();
            const bitmap = picture(thumbnailOf(town, view, thumbnail, { style: thumbnail.style, layers: thumbnail.layers }));
            value.timings.thumbnailMs = now() - drawn;
            value.thumbnail = bitmap;
            transfer.push(bitmap);
        } else if (thumbnail) {
            value.town = plain(town);
        }
        return { value, transfer };
    },

    /**
     * The version kept: its households worked out (named by its cultures), its houses marked for
     * the drawing, and its households copied back once with the homes' footprints (moved, not
     * copied) and the land the frame holds; with its town where it is asked for (a thread that
     * cannot draw it; the town is tens of MB, most of it its terrain).
     */
    keep({ id, town = true }) {
        const version = versionOf(id);
        const started = now();
        // A mine's level has no households: its miners live on the level above it
        if (!version.town) return { value: { id, households: null, homes: null, land: null, ms: 0, ...(town ? { entry: plainEntry(version) } : {}) }, transfer: [] };
        if (version.outside && !version.households) {
            // An Entrance's households are its hold's and the town's before its gate, as one level's
            const namer = namerFor(version.input);
            const inside = householdsOf(version.town, { cultures: householdCultures(version.input, namer), namer });
            const outside = householdsOf(version.outside, { cultures: householdCultures(version.outside.input, namer), namer });
            markBuildings(version.town, inside);
            markBuildings(version.outside, outside);
            version.households = joinHouseholds(inside, outside);
            version.parts = { inside, outside };
        }
        if (!version.households) {
            const namer = namerFor(version.input);
            version.households = householdsOf(version.town, { cultures: householdCultures(version.input, namer), namer });
            markBuildings(version.town, version.households);
        }
        const homes = version.parts ? joinFootprints(footprintsOf(version.town, version.parts.inside), footprintsOf(version.outside, version.parts.outside)) : footprintsOf(version.town, version.households);
        const value = { id, households: plain(version.households), homes, land: plain(version.town.land ?? null), ms: now() - started };
        if (town) value[version.role ? "entry" : "town"] = version.role ? plainEntry(version) : plain(version.town);
        return { value, transfer: [homes.points.buffer, homes.offsets.buffer] };
    },

    /**
     * A rectangle of a version drawn at a resolution.
     * @param {{id: string, view: {rect: number[], mPerPx: number, widthPx: number, heightPx: number}, style?: object, cultures?: object, theme?: string|null, layers?: string[]}} payload
     */
    tile({ id, view, style = null, cultures = {}, theme = null, layers, above = null }) {
        const version = versionOf(id);
        checkView(version, view);
        const started = now();
        // Show the level above (L-under b): the level above this one, where it is built here
        const over = above && version.place ? versions.get(levelId(version.place, version.k - 1)) : null;
        const bitmap = picture(drawEntry(version, view, { style, cultures, theme, layers, above: over ? { entry: over, alpha: above.alpha } : null }));
        return { value: { id, bitmap, ms: now() - started, above: !!over }, transfer: [bitmap] };
    },

    /**
     * One more level of a place built (L-under b; see build): its framings, figures and timings
     * back as a version's are, with a thumbnail where asked for.
     * @param {{id: string, k: number, thumbnail?: object}} payload - The place's version id and the level.
     */
    level({ id, k, thumbnail = null }) {
        const builder = places.get(id);
        if (!builder?.names) throw new Error(`no place ${id} is held here`);
        return levelValue(id, builder, k, { thumbnail });
    },

    /** Versions dropped (a place's with every level it built). */
    release({ ids }) {
        for (const id of ids) {
            versions.delete(id);
            places.delete(id);
            for (const [other, version] of versions) if (version.place === id) versions.delete(other);
        }
        return { value: { held: versions.size + places.size } };
    },

    /**
     * Builds a place with its levels (L-under: a place below, a surface mining town, a mine of its
     * own, a town of one level; PlaceInput's spec) and keeps it: its levels' figures and timings
     * back as plain data.
     * @param {{id: string, spec: object}} payload
     */
    place({ id, spec }) {
        const started = now();
        const place = buildPlace(spec);
        places.set(id, place);
        return { value: { id, ...placeSummary(place), workerMs: Math.round(now() - started) } };
    },
};

/**
 * A place's levels as plain figures (L-under): each level's key, name, role and plan, its people,
 * its town's stats and timings or its mine's; its links between levels; its food over the levels;
 * the time it took.
 * @param {object} place - Underground.buildPlace's.
 */
export function placeSummary(place) {
    const levels = place.levels.map((level) => ({
        key: level.key,
        name: level.name,
        role: level.role,
        plan: level.plan ?? null,
        people: level.town ? level.town.input.population : 0,
        stats: level.town ? level.town.stats : level.mine.stats,
        timings: level.town ? { ...level.town.timings } : { mine: level.mine.ms },
        outside: level.outside ? { people: level.outside.input.population, stats: level.outside.stats } : null,
    }));
    return {
        kind: place.kind,
        name: place.name,
        population: place.population,
        style: place.style,
        frame: { ...place.frame },
        gate: place.gate,
        levels,
        links: place.links.map((link) => ({ p: [link.p[0], link.p[1]], kind: link.kind, joins: [...link.joins] })),
        food: place.food ? structuredClone(place.food) : null,
        ms: place.ms,
    };
}

/**
 * A level of a place built and held (L-under b): its figures back as a version's are (its frame
 * the place's, its town view its own, an Entrance's taking in the town before its gate), with the
 * place's levels, people, style and the level it opens on, and its thumbnail where asked for.
 */
function levelValue(id, builder, k, { thumbnail = null } = {}) {
    const started = now();
    const level = builder.level(k);
    if (!level) throw new Error(`${builder.name} has no level ${k}`);
    const builtMs = now() - started;
    const key = levelId(id, k);
    const entry = versions.get(key) ?? { place: id, k, key: level.key, role: level.role, input: level.town?.input ?? null, town: level.town ?? null, mine: level.mine ?? null, outside: level.outside ?? null, links: builder.links(k), households: null, frame: builder.frame };
    const view = entry.view ?? levelView(entry, builder.frame);
    entry.view = view;
    versions.set(key, entry);
    const town = entry.town;
    const label = town ? { name: builder.name, kind: town.kind, wall: !!town.wall, shore: !!town.shore } : { name: builder.name, kind: "mine", wall: false, shore: false };
    const frame = { ...builder.frame };
    const value = {
        id,
        levelId: key,
        level: k,
        frame,
        kind: town?.kind ?? "mine",
        label,
        townView: view,
        hinterlandView: { rect: [-frame.width / 2, -frame.height / 2, frame.width / 2, frame.height / 2], width: frame.width, height: frame.height },
        stats: town ? town.stats : level.mine.stats,
        // Its stairs and shafts, which the canvas's labels mark and name (plain, to cross threads)
        links: (entry.links ?? []).map((link) => ({ p: [link.p[0], link.p[1]], kind: link.kind, joins: [...link.joins] })),
        place: { kind: builder.kind, style: builder.style, levels: builder.names, people: builder.people, opens: builder.opens, gate: builder.gate, built: builder.names.map((_, j) => builder.built(j)) },
        timings: { buildMs: builtMs },
    };
    const transfer = [];
    if (thumbnail && canDraw()) {
        const mPerPx = Math.max(view.width / thumbnail.widthPx, view.height / thumbnail.heightPx);
        const cx = (view.rect[0] + view.rect[2]) / 2;
        const cy = (view.rect[1] + view.rect[3]) / 2;
        const rect = [cx - (thumbnail.widthPx * mPerPx) / 2, cy - (thumbnail.heightPx * mPerPx) / 2, cx + (thumbnail.widthPx * mPerPx) / 2, cy + (thumbnail.heightPx * mPerPx) / 2];
        const bitmap = picture(drawEntry(entry, { rect, mPerPx, widthPx: thumbnail.widthPx, heightPx: thumbnail.heightPx }, { style: thumbnail.style, layers: thumbnail.layers }));
        value.thumbnail = bitmap;
        transfer.push(bitmap);
    } else if (thumbnail) {
        value.entry = plainEntry(entry);
    }
    return { value, transfer };
}

/**
 * A level's town view (L-under b): a town's own, an Entrance's taking in the town before its gate
 * (the gate and the town a visitor arrives at), a mine's its ways and 150 m round them.
 */
export function levelView(entry, frame) {
    if (entry.town) {
        const own = townView(entry.town);
        if (!entry.outside) return own;
        const other = townView(entry.outside);
        const rect = [Math.min(own.rect[0], other.rect[0]), Math.min(own.rect[1], other.rect[1]), Math.max(own.rect[2], other.rect[2]), Math.max(own.rect[3], other.rect[3])];
        return viewOf(rect, frame);
    }
    const points = (entry.mine?.ways ?? []).flatMap((way) => way.poly ?? way.points ?? []);
    if (!points.length) return viewOf([-frame.width / 2, -frame.height / 2, frame.width / 2, frame.height / 2], frame);
    const MARGIN = 150;
    const xs = points.map((p) => p[0]);
    const ys = points.map((p) => p[1]);
    return viewOf([Math.min(...xs) - MARGIN, Math.min(...ys) - MARGIN, Math.max(...xs) + MARGIN, Math.max(...ys) + MARGIN], frame);
}

/** A view of a box, kept within the frame, its width and height in metres. */
function viewOf(rect, frame) {
    const [x0, y0, x1, y1] = [Math.max(rect[0], -frame.width / 2), Math.max(rect[1], -frame.height / 2), Math.min(rect[2], frame.width / 2), Math.min(rect[3], frame.height / 2)];
    return { rect: [x0, y0, x1, y1], width: x1 - x0, height: y1 - y0 };
}

/** A level as plain data, for a thread that cannot draw it (its town, mine and the town before its gate). */
function plainEntry(entry) {
    return { place: entry.place, k: entry.k, key: entry.key, role: entry.role, frame: entry.frame, links: entry.links, town: entry.town ? plain(entry.town) : null, mine: entry.mine ? plain(entry.mine) : null, outside: entry.outside ? plain(entry.outside) : null };
}

/** Two towns' households as one level's: the hold's first, then the town's before its gate. */
function joinHouseholds(a, b) {
    const totals = { people: (a.totals?.people ?? 0) + (b.totals?.people ?? 0), houses: (a.totals?.houses ?? 0) + (b.totals?.houses ?? 0) };
    for (const key of Object.keys({ ...a.totals, ...b.totals })) {
        if (key in totals) continue;
        const x = a.totals?.[key];
        const y = b.totals?.[key];
        if (Number.isFinite(x) || Number.isFinite(y)) totals[key] = (x ?? 0) + (y ?? 0);
        else if (isCounts(x) && isCounts(y)) {
            const sum = {};
            for (const [name, n] of [...Object.entries(x ?? {}), ...Object.entries(y ?? {})]) sum[name] = (sum[name] ?? 0) + n;
            totals[key] = sum;
        } else totals[key] = x ?? y;
    }
    return { ...a, houses: [...a.houses, ...b.houses], farms: [...a.farms, ...b.farms], totals };
}

/** Counts by name (a culture's houses and the like): a plain object of numbers, or nothing. */
const isCounts = (x) => x == null || (typeof x === "object" && !Array.isArray(x) && Object.values(x).every(Number.isFinite));

/** Two sets of footprints as one, in that order (see footprintsOf). */
function joinFootprints(a, b) {
    const points = new Float32Array(a.points.length + b.points.length);
    points.set(a.points, 0);
    points.set(b.points, a.points.length);
    const offsets = new Uint32Array(a.offsets.length + b.offsets.length - 1);
    offsets.set(a.offsets.subarray(0, a.offsets.length - 1), 0);
    const shift = a.points.length / 2;
    for (let k = 0; k < b.offsets.length; k++) offsets[a.offsets.length - 1 + k] = b.offsets[k] + shift;
    return { points, offsets };
}
