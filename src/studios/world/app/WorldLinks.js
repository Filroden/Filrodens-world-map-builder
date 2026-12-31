import { FILRODENSWMB } from "../../../config.js";
import { LINK_KINDS, MAP_TYPES, WorldRecord } from "../../../kernel/worlds/WorldRecord.js";
import { Digest } from "../layers/Digest.js";
import { Frame } from "../layers/Frame.js";
import { Links } from "../layers/Links.js";
import { platform } from "../../../platform/index.js";
import { LinkSeats } from "./LinkSeats.js";
import { placeName } from "../../../kernel/names/PlaceNames.js";
import { RandomNames } from "./RandomNames.js";
import { ThematicRun } from "./ThematicRun.js";
import { VectorHistory } from "./VectorHistory.js";

/** The ledger's name for a link step (see record). */
const LEDGER = "links";
/** A link's point is kept to 1/POINT_STEPS of a root pixel (see WorldRecord.link). */
const POINT_STEPS = 16;
/** A link placed by hand has an id of its own form (see LinkTool.place): a gate named by one is that link, never the generator's to make. */
const BY_HAND = /^h/;
/** Each map document's link steps: `{undo: [{before, after, label}], redo: […]}`. */
const histories = new WeakMap();

const historyOf = (document) => {
    if (!histories.has(document)) histories.set(document, { undo: [], redo: [] });
    return histories.get(document);
};

/**
 * The open world's links between its maps (Sub B2b3; plan §2.3 and §5): held by the studio while
 * the world is open (`app.worldLinks`), saved with the world (Worlds.save's `links`), each end
 * named by its map's id in the open world (the Surface map's document id, an Underground map's
 * id; see WorldRecord.openId), turned to saved ids by the save.
 *
 * **Undo:** a link is the world's, but a change to it is a step **of the map it is made on**
 * (plan §9): its before and after go in that map document's own link steps, and its ledger names
 * them (`links`), so Undo on that map steps back through them in order with its other steps.
 *
 * **The generator** (Ken's answer 7): cave mouths and shafts are placed when an Underground map is
 * made, remade or refreshed (see generate), the reader's own kept (Links.merge). A cave mouth's
 * reading of the surface above it is taken when it is placed and again with Refresh from surface
 * on the top band.
 */
/**
 * The world's bands, top first: its Underground maps, and those left out (FA2), whose links are
 * kept as they are and between whose neighbours no shaft is placed past them.
 */
function bandsOf(app) {
    return app.underground?.bands ?? [];
}

/** The open world's Aerial map's id (Layers 4), made or left out, or null. */
function aerialOf(app) {
    return app.aerial?.made?.id ?? app.aerial?.leftOut?.mapId ?? null;
}

/** Every open map document a link step can be in: the Surface map's, the bands' and the Aerial map's. */
function documentsOf(app) {
    return [app.surfaceDocument, ...(app.underground?.ordered ?? []).map((map) => map.document), app.aerial?.map?.document].filter(Boolean);
}

/** Why a run could not build at a link (Pipeline.markSeatPlaces' reasons), as words. */
const SEAT_WHY = Object.freeze({
    water: "FILRODENSWMB.UI.LinkSeatWater",
    islet: "FILRODENSWMB.UI.LinkSeatIslet",
    rock: "FILRODENSWMB.UI.LinkSeatRock",
    noPlace: "FILRODENSWMB.UI.LinkSeatNoPlace",
});

/** A map's name in a sentence: “the Surface map” as it is, any other's in quotes. */
function quotedMap(app, mapId) {
    const name = WorldLinks.mapName(app, mapId);
    return mapId === WorldLinks.maps(app).surface ? name : platform.i18n.format("FILRODENSWMB.UI.LinkSeatMapNamed", { map: name });
}

/**
 * The top band's pin a kept cave mouth leads to: the one its run gave it as its gate, else the
 * settlement built at it, else the pin it named before while that is still there.
 */
function placeBelow(app, link, document) {
    const pins = document.mapPins ?? [];
    const pin = pins.find((each) => (each.generated ?? each.modelled)?.gate === link.id) ?? (link.seat ? LinkSeats.built(app, link, document)?.pin : null) ?? pins.find((each) => each.id === link.place);
    return pin?.id ?? null;
}

export const WorldLinks = Object.freeze({
    LEDGER,

    /** The open world's links (an empty list with none). */
    all(app) {
        return app.worldLinks ?? [];
    },

    /** The links a map holds (an end on it), by its id in the open world. */
    on(app, mapId) {
        return WorldRecord.linksOf(WorldLinks.all(app), mapId);
    },

    /** A link by id, or null. */
    find(app, id) {
        return WorldLinks.all(app).find((link) => link.id === id) ?? null;
    },

    /**
     * The maps a link may join in the open world, by their open ids (see WorldRecord.linkMaps):
     * the Surface map, the Underground maps top band first, and the Aerial map (Layers 4).
     */
    maps(app) {
        const surface = app.surfaceMade ? (app.surfaceDocument?.id ?? MAP_TYPES.SURFACE) : null;
        return { surface, bands: bandsOf(app).map((map) => map.id), aerial: aerialOf(app) };
    },

    /** The world record's maps as the link rules read them (for WorldRecord.validLinks on the open world). */
    asWorld(app) {
        const maps = WorldLinks.maps(app);
        return {
            maps: [...(maps.surface ? [{ id: maps.surface, type: MAP_TYPES.SURFACE }] : []), ...bandsOf(app).map((map) => ({ id: map.id, type: MAP_TYPES.UNDERGROUND, band: map.band })), ...(maps.aerial ? [{ id: maps.aerial, type: MAP_TYPES.AERIAL }] : [])],
        };
    },

    /**
     * Links read by the rules against the open world's maps and size (see WorldRecord.validLinks):
     * what a change keeps.
     */
    asLinks(app, links) {
        const frame = WorldLinks.frame(app);
        return WorldRecord.validLinks(WorldLinks.asWorld(app), links, { width: frame.rootW, height: frame.rootH });
    },

    /** The links a world opens with, read safely, and the generated ones the reader deleted. */
    load(app, world) {
        app.worldLinks = WorldRecord.validLinks(world ?? {}, world?.links);
        app.removedLinks = WorldRecord.removedLinks(world?.removedLinks);
    },

    /**
     * After a save: the links as the world record now holds them (each end under its map's saved
     * id), and every step that puts links back renamed the same way, so Undo after a save still
     * finds its maps: each open map's own link steps, its runs' (VectorHistory) and its layer
     * maps' refreshes and remakes (LayerHistory, whose steps carry stepOf's links).
     * @param {object} app
     * @param {object} world - The saved record.
     * @param {Map<string, string>} renamed - Each map's id before the save to its saved id.
     */
    saved(app, world, renamed) {
        app.worldLinks = WorldRecord.validLinks(world, world?.links);
        if (!renamed?.size) return;
        const rename = (links) => links.map((link) => ({ ...link, upper: renamed.get(link.upper) ?? link.upper, lower: renamed.get(link.lower) ?? link.lower }));
        for (const document of documentsOf(app)) {
            const history = historyOf(document);
            for (const step of [...history.undo, ...history.redo]) {
                step.before = rename(step.before);
                step.after = rename(step.after);
            }
            VectorHistory.renameLinks(document, rename);
        }
        for (const map of [...(app.underground?.ordered ?? []), app.aerial?.made].filter(Boolean)) {
            for (const step of [...(map.history ?? []), ...(map.redo ?? [])]) {
                if (step.links) step.links = { before: rename(step.links.before), after: rename(step.links.after) };
            }
        }
    },

    /**
     * Sets the world's links as one step of the map document in view (plan §9), for Undo.
     * @param {object} app
     * @param {object[]} links - The links after the change.
     * @param {{key: string, values?: object}} label - The step's name for Undo's tooltip.
     * @param {string[]} [removed] - The generated links the reader deleted, after the change (unchanged when left out).
     * @returns {boolean} Whether anything changed.
     */
    change(app, links, label, removed = undefined) {
        const before = WorldLinks.all(app);
        const removedBefore = app.removedLinks ?? [];
        const removedAfter = removed ?? removedBefore;
        if (JSON.stringify(before) === JSON.stringify(links) && JSON.stringify(removedBefore) === JSON.stringify(removedAfter)) return false;
        app.worldLinks = links;
        app.removedLinks = removedAfter;
        const document = app.document;
        if (document) {
            const history = historyOf(document);
            history.undo.push({ before, after: links, removedBefore, removedAfter, label });
            history.redo = [];
            if (history.undo.length > FILRODENSWMB.LIMITS.HISTORY_MAX) history.undo.shift();
            document.globalHistoryLedger.push(LEDGER);
            document.globalRedoLedger = [];
            if (document.globalHistoryLedger.length > FILRODENSWMB.LIMITS.HISTORY_MAX) document.globalHistoryLedger.shift();
        }
        app.linksChanged?.(WorldLinks.touched(before, links));
        return true;
    },

    /**
     * Sets the world's links with no step of its own: as part of another step (a map removed, a
     * remake, the generator after a map is made), which owns its Undo.
     */
    replace(app, links) {
        const before = WorldLinks.all(app);
        app.worldLinks = links;
        app.linksChanged?.(WorldLinks.touched(before, links));
    },

    /**
     * Steps the map in view's link history (Undo or Redo).
     * @returns {boolean} Whether there was a step.
     */
    step(app, isUndo, targetLedger) {
        const history = historyOf(app.document);
        const step = (isUndo ? history.undo : history.redo).pop();
        if (!step) return false;
        (isUndo ? history.redo : history.undo).push(step);
        app.worldLinks = isUndo ? step.before : step.after;
        app.removedLinks = (isUndo ? step.removedBefore : step.removedAfter) ?? app.removedLinks ?? [];
        targetLedger.push(LEDGER);
        app.linksChanged?.(WorldLinks.touched(step.before, step.after));
        return true;
    },

    /** The next link step's name in a direction, on the map in view, or null. */
    next(app, isUndo) {
        const history = historyOf(app.document);
        return (isUndo ? history.undo : history.redo).at(-1)?.label ?? null;
    },

    /**
     * The links before and after a step another history owns (an Underground map's Remake caverns
     * or Refresh from surface, which place the generator's links again), for that step to carry:
     * Undo and Redo put them back with it (see restore).
     * @param {object[]} before
     * @returns {{before: object[], after: object[]}|undefined} Nothing when nothing changed.
     */
    stepOf(app, before) {
        const after = WorldLinks.all(app);
        return JSON.stringify(before) === JSON.stringify(after) ? undefined : { before, after };
    },

    /** Puts back the links a step another history owns carried (see stepOf), undone or redone. */
    restore(app, step, isUndo) {
        if (!step?.links) return;
        app.worldLinks = isUndo ? step.links.before : step.links.after;
        app.linksChanged?.(WorldLinks.touched(step.links.before, step.links.after));
    },

    /**
     * The maps whose links differ between two lists of the world's links (an end of a link added,
     * removed or changed), by id: the maps a save writes again, so their journal pages list them.
     * @returns {Set<string>}
     */
    touched(before, after) {
        const key = (link) => JSON.stringify(link);
        const was = new Map((before ?? []).map((link) => [link.id, key(link)]));
        const now = new Map((after ?? []).map((link) => [link.id, key(link)]));
        const maps = new Set();
        for (const link of [...(before ?? []), ...(after ?? [])]) {
            if (was.get(link.id) === now.get(link.id)) continue;
            maps.add(link.upper);
            maps.add(link.lower);
        }
        return maps;
    },

    /** Forgets every map's link steps (the world closed or opened again). */
    reset(app) {
        for (const document of documentsOf(app)) histories.delete(document);
    },

    // -------------------------------------------------------------------------- where they are drawn

    /** The open world's frame (the Surface map's, which every Underground map is made at). */
    frame(app) {
        return Frame.of({ mapWidth: app.mapWidth, mapHeight: app.mapHeight, world: app.uiState?.world ?? null });
    },

    /** A link's point on the map in view, in map pixels. */
    toMap(app, link, frame = WorldLinks.frame(app)) {
        return Frame.fromRoot(frame, link.x, link.y);
    },

    /** A map point as a link keeps it, in root-world pixels. */
    toRoot(app, x, y, frame = WorldLinks.frame(app)) {
        return Frame.toRoot(frame, x, y);
    },

    /** The id of the map in view a link may have an end on (the Surface map, an Underground map, the Aerial map), or null (the Geology map). */
    here(app) {
        if (app.mapType === MAP_TYPES.UNDERGROUND) return app.undergroundShown?.id ?? null;
        if (app.mapType === MAP_TYPES.AERIAL) return app.aerialShown?.id ?? null;
        if (app.mapType === MAP_TYPES.SURFACE) return app.surfaceMade ? (app.surfaceDocument?.id ?? null) : null;
        return null;
    },

    /**
     * The name of a map a link joins, by its id in the open world: "the Surface map", or an
     * Underground map's short name ("The Deeps", "Underground 2"; Ken, 2026-12-06: no
     * "Underground map:" before it, as the layer switcher's segments).
     */
    mapName(app, id) {
        const maps = WorldLinks.maps(app);
        if (id === maps.surface) return platform.i18n.localize("FILRODENSWMB.UI.LinkSurfaceMap");
        if (id && id === maps.aerial) return app.aerial?.made?.names.short ?? platform.i18n.localize("FILRODENSWMB.UI.LayerAerialFull");
        const map = app.underground?.find(id);
        return map ? map.names.short : id;
    },

    // -------------------------------------------------------------------------- the surface's reading

    /**
     * What a cave mouth reads the surface from now (see Links.reading): the Surface map's digest
     * (its hash, and a sampler in root-world pixels), its settlements, roads and run, all in
     * root-world pixels; null before the Surface map is made.
     * @param {object} app
     * @returns {object|null}
     */
    surfaceNow(app) {
        const surface = app.geology?.surface;
        if (!surface?.record) return null;
        let digest;
        try {
            digest = Digest.unpack(surface.record);
        } catch {
            return null;
        }
        const frame = Frame.of({ mapWidth: app.mapWidth, mapHeight: app.mapHeight, world: app.uiState.world ?? null });
        const toMap = (x, y) => Frame.fromRoot(frame, x, y);
        const toRoot = (x, y) => Frame.toRoot(frame, x, y);
        const digestAt = (x, y) => {
            const at = toMap(x, y);
            return at.x < 0 || at.y < 0 || at.x > frame.width || at.y > frame.height ? null : Digest.sample(digest, at.x, at.y);
        };
        return app.onSurface(() => {
            const mesh = app.meshSession?.mesh ?? null;
            const settlements = [];
            const places = [];
            for (const pin of app.mapPins ?? []) {
                if (!pin.icon || !pin.name) continue;
                const root = toRoot(pin.x, pin.y);
                places.push({ name: pin.name, x: root.x, y: root.y });
                if (WorldLinks.isSettlementPin(app, pin)) settlements.push(root);
            }
            const roads = [];
            if (mesh) {
                for (const route of app.mapRoutes ?? []) {
                    if (route.transport && route.transport !== "road") continue;
                    const points = [];
                    for (const cell of route.cells ?? []) {
                        const root = toRoot(mesh.siteX(cell), mesh.siteY(cell));
                        points.push(root.x, root.y);
                    }
                    if (points.length) roads.push({ name: route.name ?? null, points });
                }
            }
            // The run's leading culture in the display cell there (as the information bar reads it)
            const source = mesh && (app.modelRun || app.parentRun) ? ThematicRun.source(app) : null;
            const cultureAt = source
                ? (x, y) => {
                      const at = toMap(x, y);
                      return source.cultureAt(mesh.cellAt(at.x, at.y))?.name ?? null;
                  }
                : null;
            // The name base of the people at a point (a cave mouth's name; see nameFor)
            const nameBaseAt = (x, y) => {
                const at = toMap(x, y);
                const cell = mesh ? mesh.cellAt(at.x, at.y) : -1;
                return app.onSurface(() => RandomNames.nameBaseAt(app, cell >= 0 ? [cell] : []));
            };
            return { hash: surface.hash, digestAt, kmPerRootPx: frame.kmPerPx * frame.zoom, settlements, places, roads, cultureAt, nameBaseAt };
        });
    },

    /**
     * The Surface map's settlements now, in root-world pixels, and its scale (km per root pixel):
     * the part of surfaceNow a band's gates keep clear of, without reading the surface's digest
     * (B3c: Update all's look reads it for every band; see BandReads.clearOfInReach). Null before
     * the Surface map is made.
     * @returns {{settlements: {x: number, y: number}[], kmPerRootPx: number}|null}
     */
    settlementsNow(app) {
        if (!app.geology?.surface?.record) return null;
        const frame = Frame.of({ mapWidth: app.mapWidth, mapHeight: app.mapHeight, world: app.uiState.world ?? null });
        const settlements = app.onSurface(() => (app.mapPins ?? []).filter((pin) => pin.icon && pin.name && WorldLinks.isSettlementPin(app, pin)).map((pin) => Frame.toRoot(frame, pin.x, pin.y)));
        return { settlements, kmPerRootPx: frame.kmPerPx * frame.zoom };
    },

    /**
     * Whether a pin is a settlement (a place a cave mouth keeps clear of, and whose ways out are
     * badges on it; see WaysOut): one with a settlement tier, on either map.
     */
    isSettlementPin(app, pin) {
        const styles = app.uiState?.customPinStyles ?? [];
        const tier = styles.find((style) => style.id === pin.pinStyle)?.tier ?? pin.generated?.tier ?? null;
        return !!tier && !["landmark", "ruin", "castle", "abandonedCastle", "mine"].includes(tier) && !tier.startsWith("ruined");
    },

    /**
     * A cave mouth's reading taken now (null for a shaft, or with no surface yet), stamped with when it was read.
     * @param {object} app
     * @param {object} link
     * @param {object|null} [surface] - surfaceNow, when already taken.
     */
    readingOf(app, link, surface = undefined) {
        if (!WorldLinks.readsSurface(link)) return null;
        const now = surface === undefined ? WorldLinks.surfaceNow(app) : surface;
        // At its point as the record keeps it (to a sixteenth of a root pixel), so a reading taken again agrees
        const reading = now ? Links.reading({ x: Math.round(link.x * POINT_STEPS) / POINT_STEPS, y: Math.round(link.y * POINT_STEPS) / POINT_STEPS }, now) : null;
        return reading ? { ...reading, at: new Date().toISOString() } : null;
    },

    /** Whether a link reads the surface where it stands: a cave mouth, and a sky anchor (Layers 4). */
    readsSurface(link) {
        return link?.kind === LINK_KINDS.CAVE_MOUTH || link?.kind === LINK_KINDS.SKY_ANCHOR;
    },

    /**
     * Whether a link's reading is out of date with the surface as it is now. Never in a held
     * regional world: its links and their readings are its parent's, read from the parent's surface.
     */
    stale(app, link) {
        if (app.world?.held) return false;
        return Links.stale(link, app.geology?.surface?.hash ?? null);
    },

    // -------------------------------------------------------------------------- the generator

    /**
     * The generator's links placed again (Ken's answer 7): the top band's cave mouths and every
     * pair of neighbouring bands' shafts, from the maps' caverns as they are now; the reader's own
     * kept, the reader's deletions not placed again (see Links.merge). As part of the step that
     * called it (a map made, remade or refreshed): no step of its own.
     * @param {object} app
     * @param {{maps?: string[]|null, reread?: boolean}} [options] - Only links with an end on these maps are placed again
     *     (all when left out); with `reread`, every cave mouth on them reads the surface again.
     */
    generate(app, { maps: only = null, reread = false } = {}) {
        const ids = WorldLinks.maps(app);
        const bands = (app.underground?.ordered ?? []).filter((map) => map.exists && map.file?.band);
        const byId = new Map(bands.map((map) => [map.id, map]));
        const made = [];
        const surface = WorldLinks.surfaceNow(app);
        const top = byId.get(ids.bands[0]);
        if (ids.surface && top && surface && !top.carried) {
            for (const mouth of Links.caveMouths({ caverns: top.caverns, digestAt: surface.digestAt, settlements: surface.settlements, kmPerRootPx: surface.kmPerRootPx })) {
                const link = { ...mouth, upper: ids.surface, lower: top.id, place: null };
                made.push({ ...link, reading: WorldLinks.readingOf(app, link, surface) });
            }
            // The gates of the top band's run (B3b; see BandGeneration.gates): each a cave mouth naming
            // its place, the cavern's own mouth where the world gave it one, else one at the gate
            for (const pin of top.document?.mapPins ?? []) {
                const gate = pin.generated?.nearSurface ? pin.generated.gate : null;
                if (!gate) continue;
                const mouth = made.find((link) => link.id === gate);
                if (mouth) {
                    mouth.place = pin.id;
                    continue;
                }
                // A cave mouth placed by hand with a settlement at each end (Layers 2.5b) is there already
                if (BY_HAND.test(gate)) continue;
                const at = pin.generated.gateAt;
                if (!at || !Number.isFinite(at.x) || !Number.isFinite(at.y)) continue;
                const link = { id: gate, kind: LINK_KINDS.CAVE_MOUTH, x: at.x, y: at.y, upper: ids.surface, lower: top.id, place: pin.id, generated: { kind: "link", key: gate, edited: false, locked: false } };
                made.push({ ...link, reading: WorldLinks.readingOf(app, link, surface) });
            }
        }
        for (let k = 0; k + 1 < ids.bands.length; k++) {
            const upper = byId.get(ids.bands[k]);
            const lower = byId.get(ids.bands[k + 1]);
            if (!upper || !lower || upper.carried || lower.carried) continue;
            for (const shaft of Links.shafts({ upper: upper.caverns, lower: lower.caverns, upperNumber: upper.file.number })) made.push({ ...shaft, upper: upper.id, lower: lower.id, place: null, reading: null });
        }
        // A sky anchor under each of the Aerial map's generated islands (Layers 4), at its heart, reading the surface below
        const aerial = app.aerial?.made;
        if (ids.surface && ids.aerial && aerial?.exists && !aerial.file.carried) {
            const frame = WorldLinks.frame(app);
            for (const anchor of aerial.anchors) {
                const root = WorldLinks.toRoot(app, anchor.x, anchor.y, frame);
                const link = { id: `a${anchor.island}`, kind: LINK_KINDS.SKY_ANCHOR, x: root.x, y: root.y, upper: ids.aerial, lower: ids.surface, place: null, generated: { kind: "link", key: anchor.island, edited: false, locked: false } };
                made.push({ ...link, reading: WorldLinks.readingOf(app, link, surface) });
            }
        }
        const scope = only ? new Set(only) : null;
        // A link on a map left out (FA2) is kept as it is: never placed again nor dropped
        const leftOut = new Set([...(app.underground?.leftOut ?? []).map((map) => map.mapId), ...(app.aerial?.leftOut ? [app.aerial.leftOut.mapId] : [])]);
        const covers = (link) => !leftOut.has(link.upper) && !leftOut.has(link.lower) && (!scope || scope.has(link.upper) || scope.has(link.lower));
        const placed = made.filter(covers).map((link) => ({ ...link, name: WorldLinks.nameFor(app, link, surface) }));
        let merged = Links.merge(WorldLinks.all(app), placed, (link) => !!link.generated && covers(link), app.removedLinks ?? []);
        // Refresh from surface on the top band: the reader's own cave mouths read the surface again too
        if (reread && surface) merged = merged.map((link) => (WorldLinks.readsSurface(link) && covers(link) && !placed.includes(link) ? { ...link, reading: WorldLinks.readingOf(app, link, surface) } : link));
        // A kept cave mouth names the top band's place it leads to as its run now has it (Layers 2.5b)
        if (top?.document) merged = merged.map((link) => (link.kind === LINK_KINDS.CAVE_MOUTH && link.lower === top.id && covers(link) && Links.isKept(link) ? { ...link, place: placeBelow(app, link, top.document) } : link));
        WorldLinks.replace(app, WorldLinks.asLinks(app, merged));
    },

    /**
     * What a map's last run did at a link with a settlement at each end (Layers 2.5b; see
     * LinkSeats.built), as a line: the settlement there, or why there is none. Null when the run
     * has nothing to say of it as it is now.
     * @param {object} app
     * @param {object} link
     * @param {string} mapId - The map at one of its ends.
     * @returns {string|null}
     */
    seatLine(app, link, mapId) {
        const built = LinkSeats.built(app, link, LinkSeats.documentOf(app, mapId));
        if (!built) return null;
        const { i18n } = platform;
        const map = quotedMap(app, mapId);
        if (built.pin) return i18n.format("FILRODENSWMB.UI.LinkSeatBuilt", { name: built.pin.name || i18n.localize("FILRODENSWMB.UI.GenerateSeatUnnamed"), map });
        return WorldLinks.seatRefusal(app, link, mapId, built.reason);
    },

    /** Why a map's run could not build at a link, as a line ("Cave mouth “Deepgate”: in rock on “The Deeps”"). */
    seatRefusal(app, link, mapId, reason) {
        const { i18n } = platform;
        // Water on the Aerial map is the open sky
        const key = reason === "water" && mapId === aerialOf(app) ? "FILRODENSWMB.UI.LinkSeatOpenSky" : (SEAT_WHY[reason] ?? SEAT_WHY.noPlace);
        return i18n.format("FILRODENSWMB.UI.LinkSeatRefused", { kind: WorldLinks.kindName(link), name: WorldLinks.nameOf(link), why: i18n.format(key, { map: quotedMap(app, mapId) }) });
    },

    /**
     * A link's name as the module gives it (Sub B2b3b): a name in the language of the people there
     * (a cave mouth's, the surface culture's above it; a shaft's, the world's default name style
     * until the bands have cultures of their own) in one of its kind's forms ("Kineley Delve",
     * "Ostra Well"), the same for the same link every time (keyed by its id).
     * @param {object} app
     * @param {object} link
     * @param {object|null} [surface] - surfaceNow, when already taken.
     * @returns {string}
     */
    nameFor(app, link, surface = undefined) {
        const below = WorldLinks.readsSurface(link) || link.kind === LINK_KINDS.LANDING;
        const now = surface === undefined && below ? WorldLinks.surfaceNow(app) : surface;
        const fallback = app.worldState?.generatorSettings?.nameBase || app.uiState?.generatorSettings?.nameBase || FILRODENSWMB.GENERATOR.DEFAULT_NAME_BASE;
        const nameBase = below && now?.nameBaseAt ? now.nameBaseAt(link.x, link.y) : fallback;
        const forms = (FILRODENSWMB.LINKS.FORMS[link.kind] ?? []).map((form) => platform.i18n.localize(form));
        return placeName({ mapSeed: String(app.worldState?.mapSeed ?? app.uiState?.mapSeed ?? ""), itemId: link.id, roll: 0, nameBase, descriptor: { forms, always: true, short: true } });
    },

    /** A link's kind as words ("Cave mouth", "Shaft", "Sky anchor", "Landing"). */
    kindName(link) {
        return platform.i18n.localize(FILRODENSWMB.LINKS.KINDS[link?.kind]?.label ?? FILRODENSWMB.LINKS.KINDS.caveMouth.label);
    },

    /** A link's name as shown: its own, else by its kind ("A cave mouth"; board Sb6). */
    nameOf(link) {
        return link?.name || platform.i18n.localize(FILRODENSWMB.LINKS.KINDS[link?.kind]?.unnamed ?? FILRODENSWMB.LINKS.KINDS.caveMouth.unnamed);
    },

    /** The map at a link's other end from a map, by id. */
    otherEnd(link, mapId) {
        return link.upper === mapId ? link.lower : link.upper;
    },

    /**
     * The links a map's removal takes with it (Remove…'s count), and the world's links without them.
     * @returns {{gone: object[], kept: object[]}}
     */
    withoutMap(app, mapId) {
        const all = WorldLinks.all(app);
        return { gone: WorldRecord.linksOf(all, mapId), kept: WorldRecord.withoutMap(all, mapId) };
    },

    /**
     * The links that no longer join neighbouring maps once a band moves or a map is added between
     * two (Remake caverns moving a band past another, Add a map…): every link the rules now refuse.
     * @param {object} app
     * @param {{maps: object[]}} world - The world's maps as they will be (see asWorld).
     * @returns {{gone: object[], kept: object[]}}
     */
    afterMaps(app, world) {
        const kept = WorldRecord.validLinks(world, WorldLinks.all(app));
        const ids = new Set(kept.map((link) => link.id));
        return { gone: WorldLinks.all(app).filter((link) => !ids.has(link.id)), kept };
    },
});
