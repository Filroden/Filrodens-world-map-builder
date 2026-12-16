import { FILRODENSWMB } from "../../../config.js";
import { MAP_TYPES } from "../../../kernel/worlds/WorldRecord.js";
import { platform } from "../../../platform/index.js";
import { MapDocument } from "../app/MapDocument.js";
import { MeshLoader } from "../mesh/MeshLoader.js";
import { Mesh, MeshBuilder } from "../mesh/MeshBuilder.js";
import { MeshSession } from "../mesh/MeshSession.js";
import { decodeOwners } from "../mesh/OwnerLayer.js";
import { extractRegionalVectors } from "../mesh/RegionalMesh.js";
import { retraceLine } from "../mesh/Resample.js";
import { createMeshBlock } from "../mesh/Schema.js";
import { GenerationWorkers } from "../tools/GenerationWorkers.js";
import { CavernRemake } from "./CavernRemake.js";
import { Caverns } from "./Caverns.js";
import { BandCells } from "../generator/BandCells.js";
import { Digest } from "./Digest.js";
import { Frame } from "./Frame.js";
import { LayerJobs } from "./LayerJobs.js";
import { Realm } from "./Realm.js";
import { Tunnels } from "./Tunnels.js";
import { TERRAIN_SETTINGS, UndergroundFile } from "./UndergroundFile.js";
import { UndergroundBiomes } from "./UndergroundBiomes.js";
import { UndergroundFloor } from "./UndergroundFloor.js";
import { WATER_CHOICES, Water } from "./Water.js";
import { StrokeHistory } from "../tools/StrokeHistory.js";
import { PaintSession } from "../tools/PaintSession.js";
import { UndergroundPaint } from "./UndergroundPaint.js";
import { UndergroundCut } from "./UndergroundCut.js";
import { PaintedAreas } from "../app/PaintedAreas.js";
import { LayerCartography } from "../app/MapCartography.js";
import { MaskRuns } from "./MaskRuns.js";

/**
 * What an Underground map shows at first (its kind's `view`, FA4d 6.1): its caverns, dark water and
 * tunnels, and the surface beneath them at an opacity (fainter than the Geology map's, on purpose:
 * board Sb4).
 */
export const UNDERGROUND_VIEW = Object.freeze({ caverns: true, water: true, tunnels: true, surface: true, opacity: 0.35 });
/** Metres in a km (the band is kept in km, rock over a cavern in metres). */
const M_PER_KM = 1000;
/** A record's points are kept to 1/16 of a root pixel (Caverns' quantum). */
const QUANTUM_STEPS = 16;
/** A cavern drawn by hand has at least this many nodes. */
const MIN_EDIT_NODES = 3;
/** An area typed this close to the cavern's own is no change. */
const AREA_EPSILON = 0.001;
/** A cavern's name, at most this long (as an Underground map's own). */
const MAX_CAVERN_NAME = 60;

/** A generated marker marked edited (the reader changed it: a remake keeps it); null for a hand-made cavern. */
function edited(generated) {
    return generated ? { ...generated, edited: true } : null;
}

/**
 * One of the open world's Underground maps, as the studio holds it (Sub B2a2; its records since
 * Sub B2b1): its saved file, its caverns as records (see Caverns), the generated caverns the reader
 * deleted, its **map document** (decision 60: its tunnels as routes, its band's mesh session, its
 * undo history; the Routes tool works on it as on the Surface map's), and the cavern under each
 * pixel of the world's frame (its mask), drawn from the records through its Cavern fracture.
 *
 * **Its water** (Sub B2b1b) follows from its caverns' heights in the band and its Terrain card's
 * Water level and Lakes (see Water): each cavern dry, with a dark lake, in the underground sea or
 * drowned, worked out from the records whenever they or the settings change, never saved. Water
 * level also sets its generated tunnels' style (Flooded tunnel where both ends lie under the band's
 * water); the reader's own tunnels keep theirs.
 *
 * **Made from the surface, then the reader's.** Its caverns and tunnels are made from the Surface
 * map's digest and saved, so they move only with **Refresh from surface** (the digest as it is
 * now) or **Remake caverns** (a new band, setting or seed); both keep the reader's records
 * (hand-made, edited or locked) by the module's rule for Generate (see CavernRemake). It is out of
 * date when the digest the Surface map gives now differs from the one it was made from. Each of
 * those is one step of its undo history, beside the Routes tool's steps in its document's ledger.
 *
 * **The band's mesh** is the Surface map's kind (MeshBuilder, the world's frame), its block made
 * once, when the map is first made, from its seed then: Randomize and Remake caverns change the
 * caverns, never the mesh, so the reader's tunnels keep their cells.
 *
 * **A regional world** carries its parent's records from the cut (see UndergroundMaps.filesForCut):
 * its file names no digest, so it is never out of date by its own surface, and it is neither
 * refreshed nor remade here; Cut again… brings its parent's.
 */
/** A map's strokes while it has none (one array, so the paint made from none is kept; see #paintNow). */
const NO_STROKES = Object.freeze([]);

export class UndergroundMap {
    /**
     * @param {object} app - The studio (MapStudio).
     * @param {{file: object, mapId?: string|null}} options
     */
    constructor(app, { file, mapId = null }) {
        this.#app = app;
        /** The saved map's id, or null before its first save. */
        this.mapId = mapId;
        const { caverns = [], removed = [], routes = [], roads = [], pins = [], labels = [], layerSets = [], owners = null, influences = null, run = null, cartography = null, decorations = [], ...rest } = file;
        /** Its file, less its records (see caverns, removed and the document's routes). */
        this.file = rest;
        /** Its caverns (see Caverns), and the ids of generated caverns the reader deleted. */
        this.caverns = caverns;
        this.removed = removed;
        /** Its map document (decision 60): its tunnels, mesh session and undo history. */
        this.document = new MapDocument({ type: MAP_TYPES.UNDERGROUND, savedId: mapId });
        // Its tunnels, then its run's roads and the reader's own (B3b), as one list the Routes tool edits
        this.document.mapRoutes = roads.length ? [...routes, ...roads] : routes;
        // Its run's places, regions and labels (B3b), as the Surface map's document holds them
        this.document.mapPins = pins;
        this.document.mapLabels = labels;
        this.document.layerSets = layerSets;
        this.document.modelRun = run;
        /** Its region sets' owner arrays as saved, until its band's mesh opens (see #openMesh). */
        this.#owners = owners;
        /** Its influences as saved (B3c; see Influences), until its band's mesh opens. */
        this.#influences = influences;
        // Its decorations are its document's, as the Surface map's are (FA4d), so Undo steps them with its tunnels
        this.document.mapDecorations = decorations;
        /** Its own scale bar and border (FA4d; see LayerCartography). */
        this.cartography = new LayerCartography(app, cartography);
        UndergroundMap.#shareSurface(app, this.document);
        /** The cavern under each pixel (its index in `caverns`, or -1 for rock), once drawn. */
        this.mask = null;
        /** Whether the map has changes a save must write. */
        this.changed = !mapId;
        /** Whether its caverns or mask are being made now. */
        this.busy = false;
        /** Its own undo steps for Remake and Refresh (see LayerHistory), ordered by its document's ledger. */
        this.history = [];
        this.redo = [];
        /** What the last Remake caverns or Refresh from surface kept and made (see CavernRemake), for Map setup. */
        this.report = null;
        /**
         * What it shows for the session: its own parts (Show's Caverns, Dark water and Tunnels), and
         * the surface beneath it at an opacity.
         */
        this.view = { ...UNDERGROUND_VIEW };
        /** Raised whenever what it draws changes, so its picture and thumbnail are drawn again. */
        this.stamp = 0;
        /** Its thumbnail as last drawn, by stamp (see UndergroundStudio.thumbnail). */
        this.drawnThumbnail = null;
        /** Map setup's changes not made yet (its band, settings and seed), held until Remake caverns…; never saved. */
        this.draft = {};
    }

    /**
     * The Surface map's buffers and terrain working state, shared by an Underground map's document:
     * the Surface map is drawn beneath it (Show the surface) and read by its information bar, and an
     * Underground map has no terrain of its own. Reads and writes go to the Surface map's document
     * (`app.surfaceDocument`), or to the document's own where the studio has none (the tests).
     */
    static #shareSurface(app, document) {
        for (const field of ["terrain", ...MapDocument.WORKING]) {
            const own = { value: document[field] };
            Object.defineProperty(document, field, {
                configurable: true,
                enumerable: true,
                get: () => (app.surfaceDocument ? app.surfaceDocument[field] : own.value),
                set: (value) => {
                    if (app.surfaceDocument) app.surfaceDocument[field] = value;
                    else own.value = value;
                },
            });
        }
    }

    #app;
    /** Its region sets' owner arrays as saved (encoded), handed to its session as its mesh opens. */
    #owners = null;
    #influences = null;
    /** Its tunnels as last read from its document's routes (see routes). */
    #tunnels = null;
    /** Its floor as last made, with the mask and caverns it was made from (see floor). */
    #floor = null;
    /** Its floor with the paint over it (see floor), with what it was made from. */
    #painted = null;
    /** Its painted biomes (see UndergroundPaint): the strokes they were made from, their codes and the paint. */
    #paint = null;
    /** The biome stroke under way (see beginStroke): its PaintSession, the buffers it stamps, and the map as it was. */
    #stroke = null;
    /** Its network as Inspect and the floor read it, made for its caverns and tunnels (see network). */
    #view = null;
    /** The tunnels' cost cells on its mesh, with what they were read for. */
    #cells = null;

    /**
     * Its tunnels: routes on its band's mesh, in its document, less its run's roads and the
     * reader's own (B3b), which are the document's routes of other transports. The document's own
     * list while it holds only tunnels (every band before B3b), so readers keep their identity checks.
     */
    get routes() {
        const all = this.document.mapRoutes;
        const kept = this.#tunnels;
        if (kept?.all === all && kept.length === all.length && kept.version === this.routesVersion) return kept.list;
        const isTunnel = (route) => route.transport === FILRODENSWMB.ROUTES.TUNNEL_TRANSPORT;
        const list = all.every(isTunnel) ? all : all.filter(isTunnel);
        this.#tunnels = { all, length: all.length, version: this.routesVersion, list };
        return list;
    }

    /** Its document's routes that are not tunnels: its run's roads and the reader's own (B3b). */
    get roads() {
        return this.document.mapRoutes.filter((route) => route.transport !== FILRODENSWMB.ROUTES.TUNNEL_TRANSPORT);
    }

    /** Sets its tunnels, keeping its other routes (its roads) after them. */
    #setTunnels(tunnels) {
        const roads = this.roads;
        this.document.mapRoutes = roads.length ? [...tunnels, ...roads] : tunnels;
    }

    /** Its band mesh's session, once open. */
    get meshSession() {
        return this.document.meshSession;
    }

    /** What the file would be with Map setup's draft (see draft): the band, settings and seed shown. */
    get drafted() {
        const draft = this.draft;
        return { band: draft.band ?? this.file.band, settings: { ...this.file.settings, ...(draft.settings ?? {}) }, seed: draft.seed ?? this.file.seed };
    }

    /** Whether the draft differs from the map as made (Remake caverns… is on). */
    get drafting() {
        const now = this.drafted;
        return JSON.stringify([now.band, UndergroundMap.#remade(now.settings), now.seed]) !== JSON.stringify([this.file.band, UndergroundMap.#remade(this.file.settings), this.file.seed]);
    }

    /** The settings that remake caverns: all but the Terrain card's, which only change how they are drawn and their water. */
    static #remade(settings) {
        return Object.fromEntries(Object.entries(settings).filter(([key]) => !TERRAIN_SETTINGS.includes(key)));
    }

    /**
     * Changes the draft: a band, settings or a seed; a value the map already has is dropped from it.
     * The Terrain card's settings are never drafted (see setTerrain).
     * @param {{band?: object, settings?: object, seed?: string}} changes
     */
    redraft(changes) {
        const next = { ...this.draft, ...changes, settings: { ...(this.draft.settings ?? {}), ...(changes.settings ?? {}) } };
        const draft = {};
        if (next.band && JSON.stringify(next.band) !== JSON.stringify(this.file.band)) draft.band = next.band;
        const settings = Object.fromEntries(Object.entries(next.settings).filter(([key, value]) => !TERRAIN_SETTINGS.includes(key) && value !== this.file.settings[key]));
        if (Object.keys(settings).length) draft.settings = settings;
        if (next.seed !== undefined && next.seed !== this.file.seed) draft.seed = next.seed;
        this.draft = draft;
    }

    /**
     * Its network as the floor, Inspect and the information bar read it (B2a2's shape, made from
     * the records): `nodes` its caverns at their hearts with their size in km, `tunnels` its routes
     * with the caverns they join (their index, or -1) and their length; made once for its caverns
     * and routes. Null while it is not made.
     * @returns {object|null}
     */
    get network() {
        const meta = this.file.network;
        if (!meta) return null;
        const kept = this.#view;
        const waters = this.waters();
        const nodes = kept?.caverns === this.caverns && kept.meta === meta && kept.waters === waters ? kept.nodes : this.#nodes(meta, waters);
        if (kept?.nodes === nodes && kept.routes === this.routes && kept.version === this.routesVersion) return kept.network;
        const network = { ...meta, nodes, tunnels: this.#tunnelsOf(meta) };
        this.#view = { caverns: this.caverns, meta, waters, nodes, routes: this.routes, version: this.routesVersion, network };
        return network;
    }

    /** Its caverns as the network's nodes: at their hearts, with their size in km, and their kind and water (see waters). */
    #nodes(meta, waters) {
        return this.caverns.map((record, k) => {
            const [x, y] = Caverns.heartOf(record);
            const node = { id: record.id, kind: waters[k].kind, water: waters[k], x, y, radiusKm: Caverns.radiusOf(record) * meta.kmPerPx, rockM: record.rockM, record };
            if (record.moisture !== undefined) node.moisture = record.moisture;
            return node;
        });
    }

    /** Its caverns' water as last worked out, with what it was worked out from (see waters). */
    #waters = null;

    /**
     * Each cavern's water (Water.waters: its kind, where its water comes from, how high it stands),
     * in its caverns' order, from their heights and the Terrain card's Water level and Lakes;
     * worked out once for each.
     * @returns {Array<{kind: string, source: string|null, share: number}>}
     */
    waters() {
        const { band, settings } = this.file;
        const kept = this.#waters;
        if (kept?.caverns === this.caverns && kept.band === band && kept.waterLevel === settings.waterLevel && kept.lakes === settings.lakes) return kept.waters;
        const waters = Water.waters(this.caverns, { band, waterLevel: settings.waterLevel, lakes: settings.lakes });
        this.#waters = { caverns: this.caverns, band, waterLevel: settings.waterLevel, lakes: settings.lakes, waters };
        return waters;
    }

    /** The Tunnel styles a generated tunnel takes, by its class or the band's water (see Tunnels.styleByWater). */
    static get TUNNEL_STYLES() {
        return { ...FILRODENSWMB.ROUTES.TUNNEL_STYLES, flooded: FILRODENSWMB.ROUTES.FLOODED_TUNNEL_STYLE };
    }

    /** Its generated tunnels styled by the band's water as it is now (see Tunnels.styleByWater); whether any changed. */
    #styleTunnels() {
        const routes = this.routes;
        const styled = Tunnels.styleByWater(routes, this.caverns, { band: this.file.band, waterLevel: this.file.settings.waterLevel }, UndergroundMap.TUNNEL_STYLES);
        if (styled.every((route, k) => route === routes[k])) return false;
        this.#setTunnels(styled);
        this.routesTouched();
        return true;
    }

    /** Its tunnels as the network's: the caverns each joins (their index, or -1) and its length in km. */
    #tunnelsOf(meta) {
        const index = new Map(this.caverns.map((cavern, k) => [cavern.id, k]));
        const frame = this.frame();
        const mesh = this.meshSession?.mesh ?? null;
        const kmPerMapPx = meta.kmPerPx / frame.zoom;
        return this.routes.map((route) => {
            const [from, to] = mesh ? CavernRemake.endsOf(route, this.caverns, mesh, frame) : [route.generated?.from ?? null, route.generated?.to ?? null];
            const lengthKm = mesh ? +(Tunnels.lengthOf(Tunnels.drawnLine(route, mesh, { meander: 0 })) * kmPerMapPx).toFixed(1) : 0;
            return { id: route.id, a: index.get(from) ?? -1, b: index.get(to) ?? -1, class: route.class === "main" ? "main" : "side", lengthKm, route };
        });
    }

    /**
     * Told when its tunnels may have changed in place (the Routes tool's edits, their undo): what
     * reads them (Inspect, the canvas) reads them again.
     */
    routesTouched() {
        this.routesVersion++;
    }

    /** Raised by routesTouched. */
    routesVersion = 0;

    /**
     * Its floor at the world's frame (see UndergroundFloor): what lies at each pixel and how far it
     * is from the cavern's wall, made once for each mask.
     * @returns {object|null} Null while the map is not made.
     */
    /**
     * Its run's cells (BandCells) from the map as it is now: its floor, caverns and tunnels, and
     * the influences painted on it (B3c). Read by its run (BandGeneration) and Travel (BandTravel).
     * @param {number} [density] - The world's density (Peoples and realms' World).
     * @param {{influences?: boolean}} [options] - influences: false for the floor as it is, before any painting (the Influences tool's base layer, Travel).
     * @returns {object}
     */
    bandCells(density = 1, { influences: painted = true } = {}) {
        const network = this.network;
        const nodes = network.nodes.map((node) => ({ id: node.id, x: node.x, y: node.y, kind: node.kind, rockM: node.rockM, moisture: node.moisture, radiusKm: node.radiusKm }));
        const flooded = FILRODENSWMB.ROUTES.FLOODED_TUNNEL_STYLE;
        const tunnels = network.tunnels.map((tunnel) => ({ id: tunnel.id, a: tunnel.a, b: tunnel.b, lengthKm: tunnel.lengthKm, class: tunnel.class, flooded: tunnel.route.quickStyle === flooded }));
        const session = this.meshSession;
        const influences = painted && session.influences?.any() ? { capacity: session.influences.pixels(session.mesh, "capacity"), security: session.influences.pixels(session.mesh, "security") } : null;
        return BandCells.build({ floor: this.floor(), mask: this.mask, nodes, tunnels, mesh: session.mesh, frame: this.frame(), band: this.file.band, density, influences });
    }

    floor() {
        if (!this.exists) return null;
        const network = this.network;
        const table = this.biomeTable();
        const kept = this.#floor;
        let ruled = kept?.floor ?? null;
        if (!(kept?.mask === this.mask && kept.nodes === network.nodes && kept.table === table)) {
            const frame = this.frame();
            ruled = UndergroundFloor.of({ mask: this.mask, network, width: frame.width, height: frame.height, frame, seed: this.file.network.seed, moistureOf: this.#moistureNow(), table });
            this.#floor = { mask: this.mask, nodes: network.nodes, table, floor: ruled };
        }
        // The painted biomes over the rules' floor (Sub B2b4): kept as long as both are the same
        const paint = this.#paintNow();
        const painted = this.#painted;
        if (painted?.ruled === ruled && painted.paint === paint) return painted.floor;
        const floor = { ...ruled, base: ruled.classes, baseCaverns: ruled.caverns, classes: ruled.classes.slice(), caverns: ruled.caverns.slice() };
        if (paint.paint) UndergroundPaint.compose(floor, paint.paint, UndergroundPaint.kindsOf(paint.codes, floor.kinds), this.mask);
        this.#painted = { ruled, paint, floor };
        return floor;
    }

    // ------------------------------------------------------------------ painted biomes (the Biomes tool, Sub B2b4)

    /** Its painted biomes made from its strokes, kept until the strokes change (see UndergroundPaint). */
    #paintNow() {
        const strokes = this.file.strokes ?? NO_STROKES;
        // Made again when the biomes change too: a biome's place, or a biome come back, decides where its strokes paint
        const table = this.biomeTable();
        if (this.#paint?.strokes === strokes && this.#paint.table === table) return this.#paint;
        const frame = this.frame();
        const codes = UndergroundPaint.codes(strokes);
        this.#paint = { strokes, table, codes, paint: UndergroundPaint.paint(strokes, frame.width, frame.height, codes, (key) => this.#placeOf(key)) };
        return this.#paint;
    }

    /** Where a biome lies now in the world's table ("floor" or "shore"), or null where the world has none. */
    #placeOf(key) {
        return this.biomeTable().find((row) => row.key === key)?.where ?? null;
    }

    /** Whether the reader may paint its biomes now (as editing its caverns). */
    get paintable() {
        return this.#editable();
    }

    /** The biome painted at a map pixel (its key), or null where none is drawn there (see Inspect). */
    paintedAt(x, y) {
        const floor = this.floor();
        const paint = this.#paint?.paint;
        if (!floor || !paint) return null;
        const pixel = Math.floor(y) * floor.width + Math.floor(x);
        if (pixel < 0 || pixel >= floor.classes.length || floor.classes[pixel] === floor.base[pixel]) return null;
        return floor.kinds[floor.classes[pixel]]?.key ?? null;
    }

    /**
     * Its painted biomes as shown now (Sub B2b4b): each biome painted and showing, by key, with its
     * pixels, its share of the open floor (dry floor and shore) and its box; not the strokes, so
     * Erase and paint that can't show where it lies are left out. Worked out again when the floor
     * or the strokes change.
     * @returns {{key: string, pixels: number, share: number, bounds: object}[]}
     */
    get paintedBiomes() {
        const floor = this.floor();
        if (!floor) return [];
        const strokes = this.file.strokes ?? NO_STROKES;
        const kept = this.#paintedBiomes;
        if (!this.#stroke && kept?.floor === floor && kept.strokes === strokes) return kept.areas;
        const { classes, base, kinds, width } = floor;
        const tally = new Map();
        let open = 0;
        for (let pixel = 0; pixel < classes.length; pixel++) {
            if (kinds[base[pixel]]?.group !== "floor") continue;
            open++;
            if (classes[pixel] !== base[pixel]) PaintedAreas.grow(tally, classes[pixel], pixel % width, Math.floor(pixel / width));
        }
        const areas = [...tally].sort(([a], [b]) => a - b).map(([value, area]) => ({ key: kinds[value].key, pixels: area.pixels, share: open ? area.pixels / open : 0, bounds: area.bounds }));
        this.#paintedBiomes = { floor, strokes, areas };
        return areas;
    }

    /** Its painted biomes last worked out, with what they were worked out from (see paintedBiomes). */
    #paintedBiomes = null;

    /** How many strokes of paint it holds. */
    get strokeCount() {
        return (this.file.strokes ?? []).length;
    }

    /**
     * Starts a biome stroke (the Biomes tool's Paint or Erase).
     * @param {string|null} biome - The biome's key, or null to erase.
     * @param {number} size - The brush's radius in map pixels.
     * @returns {boolean} Whether it started.
     */
    beginStroke(biome, size) {
        if (!this.#editable()) return false;
        const floor = this.floor();
        const paint = this.#paintNow();
        // The first stroke on a map unpainted: a paint of its own, which the stroke paints into
        if (!paint.paint) paint.paint = UndergroundPaint.blank(floor.width, floor.height);
        const targets = UndergroundPaint.targets(paint.paint, biome || null, (key) => this.#placeOf(key));
        if (!targets.length) return false;
        this.#stroke = { session: new PaintSession("biome", biome || null, size), targets, before: this.snapshot(), kinds: null, codes: -1 };
        return true;
    }

    /**
     * The stroke under way taken on to a point, its floor painted there.
     * @returns {{minX: number, minY: number, maxX: number, maxY: number}|null} The pixels it changed, or null.
     */
    extendStroke(x, y) {
        const live = this.#stroke;
        if (!live) return null;
        const floor = this.floor();
        const paint = this.#paint;
        const code = UndergroundPaint.codeOf(live.session.stroke.biome, paint.codes);
        // A biome named for the first time has its code now, so the codes' kinds are read again
        if (live.codes !== paint.codes.size) {
            live.kinds = UndergroundPaint.kindsOf(paint.codes, floor.kinds);
            live.codes = paint.codes.size;
        }
        const bounds = live.session.extend(x, y, code, live.targets, floor.width, floor.height);
        if (!bounds) return null;
        UndergroundPaint.compose(floor, paint.paint, live.kinds, this.mask, bounds, { owns: false });
        return bounds;
    }

    /**
     * Ends the stroke under way: it joins the map's strokes, one undo step.
     * @returns {{before: object, stroke: object}|null} Null when it painted nothing.
     */
    endStroke() {
        const live = this.#stroke;
        this.#stroke = null;
        if (!live?.session.painted) return null;
        const floor = this.floor();
        const stroke = live.session.stroke;
        const strokes = [...(this.file.strokes ?? []), stroke];
        this.file = { ...this.file, strokes };
        // The paint already holds the stroke (painted live as it would be replayed): kept, as is the floor
        this.#paint.strokes = strokes;
        if (live.kinds) UndergroundPaint.compose(floor, this.#paint.paint, live.kinds, this.mask, live.session.bounds);
        this.changed = true;
        this.stamp++;
        return { before: live.before, stroke };
    }

    /** Whether a biome stroke is under way. */
    get stroking() {
        return !!this.#stroke;
    }

    /** The world's underground biome table as last read, with what it was read from (see biomeTable). */
    #table = null;

    /**
     * The world's underground biome table (World › Biomes' Underground group; see UndergroundBiomes):
     * its own biomes, then the built-in ones with their changed colours; read again when either changes.
     * @returns {object[]}
     */
    biomeTable() {
        const state = this.#app.uiState ?? {};
        const custom = state.undergroundBiomes ?? null;
        const colors = state.undergroundBiomeColors ?? null;
        const kept = this.#table;
        if (kept && kept.custom === custom && kept.colors === colors) return kept.table;
        const table = UndergroundBiomes.table({ custom: custom ?? [], colors: colors ?? {} });
        this.#table = { custom, colors, table };
        return table;
    }

    /** The seepage above a cavern from the digest the Surface map gives now, or null with none. */
    #moistureNow() {
        let digest;
        return (node) => {
            const record = this.#app.geology?.surface?.record;
            if (!record) return null;
            try {
                digest ??= Digest.unpack(record);
            } catch {
                return null;
            }
            const zoom = this.frame().zoom;
            return Digest.sample(digest, node.x * zoom, node.y * zoom).moisture;
        };
    }

    /** Its type: what it offers (its tools, its controls). */
    get type() {
        return MAP_TYPES.UNDERGROUND;
    }

    /**
     * Its id in the open world: its saved id, or until its first save one made from its number
     * ("underground-1"), which never changes as other maps are added or removed.
     */
    get id() {
        return this.mapId || UndergroundMap.unsavedId(this.file.number);
    }

    /** The id an Underground map has before its first save. */
    static unsavedId(number) {
        return `${MAP_TYPES.UNDERGROUND}-${number}`;
    }

    /** Its number in the world. */
    get number() {
        return this.file.number;
    }

    /** Its band, km below the datum. */
    get band() {
        return this.file.band;
    }

    /** Whether its file holds records to open (a file in B2a2's shape doesn't: it is made again from the surface). */
    get hasRecords() {
        return !!this.file.network && !!this.file.mesh;
    }

    /** Whether it is made: its records, its mask at the world's frame and its band's mesh. */
    get exists() {
        return !!this.file.network && !!this.mask && !!this.meshSession;
    }

    /** Whether its records are its parent's, carried by the cut (a regional world's): never refreshed or remade here. */
    get carried() {
        return !!this.file.network && !this.file.madeFrom;
    }

    /** Whether it can be made from this world's surface: only over a root world (see Realm.coversRoot). */
    get makeable() {
        return Realm.coversRoot(this.frame());
    }

    /** Whether it is out of date: the digest the Surface map gives now differs from the one it was made from. */
    get stale() {
        const surface = this.#app.geology?.surface;
        return this.exists && !this.carried && !!surface && surface.hash !== this.file.madeFrom;
    }

    /** What it is called: its own name, or "Underground <number>" (short), in full for menus and titles. */
    get names() {
        return UndergroundFile.names(this.file, (key, values) => platform.i18n.format(key, values));
    }

    /** The world's frame (see Frame.of). */
    frame() {
        const app = this.#app;
        return Frame.of({ mapWidth: app.mapWidth, mapHeight: app.mapHeight, world: app.uiState.world ?? null, params: { latTop: app.uiState.latTop, latBottom: app.uiState.latBottom } });
    }

    /** The map data its band's mesh is made for (the world's frame, a given seed). */
    #meshData(seed) {
        const app = this.#app;
        return { mapWidth: app.mapWidth, mapHeight: app.mapHeight, seed, params: { latTop: app.uiState.latTop, latBottom: app.uiState.latBottom }, world: app.uiState.world ?? null };
    }

    static #loader = null;

    /** Opens its band's mesh session from its block (built, or read from the mesh cache). */
    async #openMesh() {
        const block = this.file.mesh;
        const params = MeshBuilder.paramsFor({ ...this.#meshData(this.file.seed), mesh: block });
        UndergroundMap.#loader ??= MeshLoader.create().catch(() => null);
        const loader = await UndergroundMap.#loader;
        const data = loader ? await loader.load(params).catch(() => null) : null;
        // Its run's region sets with their saved owners (B3b), each that fits the band's cells
        const mesh = new Mesh(params, data);
        const owners = {};
        for (const [levelId, encoded] of Object.entries(this.#owners ?? {})) {
            try {
                const array = decodeOwners(encoded);
                if (array.length === mesh.cellCount) owners[levelId] = array;
            } catch {
                // An owner array that can't be read leaves its level's regions unclaimed
            }
        }
        this.#owners = null;
        // Its influences painted (B3c), kept only where they fit its band's cells (see Influences)
        const influences = this.#influences;
        this.#influences = null;
        const session = new MeshSession({ mesh, meshBlock: block, layerSets: this.document.layerSets ?? [], owners, influences });
        this.document.meshSession = session;
        // A run saved for other cells (a band whose mesh was made again) is no longer the band's
        if (this.document.modelRun && this.document.modelRun.cellCount !== mesh.modelCount) this.document.modelRun = null;
        this.#cells = null;
        this.#costFor(session);
        return session;
    }

    /**
     * The tunnels' cost cells on its mesh (roughness, breaches; see Tunnels.cellsOf), read once for
     * the mesh, the band and the digest, and handed to its session as the `tunnel` transport's cost
     * (see RouteEdits.transportCost).
     */
    #costFor(session = this.meshSession) {
        if (!session) return null;
        const record = this.#app.geology?.surface?.record ?? null;
        const meta = this.file.network;
        const key = `${this.file.band.top}|${meta?.seed}|${this.#app.geology?.surface?.hash ?? ""}`;
        if (this.#cells?.session === session && this.#cells.key === key) return this.#cells.cells;
        const digest = record ? Digest.unpack(record) : null;
        const frame = this.frame();
        const digestAt = digest ? (x, y) => Digest.sample(digest, x * frame.zoom, y * frame.zoom) : () => ({ lowM: 0 });
        const cells = Tunnels.cellsOf(session.mesh, frame, digestAt, this.file.band.top * M_PER_KM, meta?.seed ?? 0);
        session.tunnelCost = Tunnels.cost(session.mesh, cells);
        this.#cells = { session, key, cells };
        return cells;
    }

    /**
     * Opens a saved map: its band's mesh, then its mask from its records. A file with no records
     * that can be read (one in B2a2's shape) is made again from the surface as it is now, and left
     * unsaved, so its next save writes its records.
     * @returns {Promise<boolean>} Whether it is made.
     */
    async load() {
        if (this.hasRecords) {
            await this.#openMesh();
            // A map saved before its water came from heights (B2b1's): its generated tunnels flooded by its water now, saved again
            if (this.#styleTunnels()) this.changed = true;
            return this.#drawMask();
        }
        const surface = this.#app.geology?.surface;
        if (!surface || !this.makeable) return false;
        console.warn("FWMB | An Underground map's saved caverns can't be read, so they are made again from the Surface map.");
        const made = await this.make(surface);
        if (made) this.changed = true;
        return made;
    }

    /** Draws its mask from its records (in the generation worker, or here where there is none). */
    async #drawMask() {
        const job = { caverns: this.caverns, frame: this.frame(), seed: this.file.network.seed, fracture: this.file.settings.fracture };
        this.busy = true;
        try {
            const { mask } = await GenerationWorkers.runOne("caverns", job, { alone: () => LayerJobs.caverns(job) });
            this.mask = mask;
            this.stamp++;
            return true;
        } catch (error) {
            console.warn("FWMB | An Underground map's caverns could not be drawn:", error);
            return false;
        } finally {
            this.busy = false;
        }
    }

    /**
     * The new network's caverns from a digest (the one the Surface map gives now), with the map's
     * band, settings and seed: the network less its caverns, the caverns as records, and their mask.
     */
    async #makeCaverns(surface, { band, seed, settings }) {
        const job = { record: surface.record, frame: this.frame(), band, seed, settings };
        this.busy = true;
        try {
            return await GenerationWorkers.runOne("network", job, { alone: () => LayerJobs.network(job) });
        } catch (error) {
            console.warn("FWMB | An Underground map could not be made:", error);
            return null;
        } finally {
            this.busy = false;
        }
    }

    /** The generator's tunnels' makers for a remake: the tree and loops, the routes and a leg (see CavernRemake.tunnels). */
    #tunnelMakers(network, surface) {
        const session = this.meshSession;
        const mesh = session.mesh;
        const frame = this.frame();
        const digest = Digest.unpack(surface.record);
        const digestAt = (x, y) => Digest.sample(digest, x * frame.zoom, y * frame.zoom);
        const cells = this.#costFor(session);
        const topM = network.band.top * M_PER_KM;
        const styles = UndergroundMap.TUNNEL_STYLES;
        return {
            mesh,
            frame,
            makePairs: (caverns, kept) => Tunnels.pairs(caverns, { digestAt, topM, spacingPx: network.spacingPx, seed: network.seed, loops: network.settings.loops, kept }),
            makeRoutes: (caverns, pairs) => Tunnels.routes(caverns, pairs, mesh, frame, cells, { seed: network.seed, styles }),
            leg: (from, to) => Tunnels.leg(mesh, Tunnels.cost(mesh, cells), from, to),
        };
    }

    /**
     * Makes it from a digest (the one the Surface map gives now), with its band, settings and seed,
     * keeping the reader's own records (none on a map made for the first time).
     * @param {{record: object, hash: string}} surface
     * @returns {Promise<boolean>} Whether it was made.
     */
    async make(surface) {
        const file = this.file;
        const made = await this.#makeCaverns(surface, { band: file.band, seed: file.seed, settings: file.settings });
        if (!made) return false;
        // The band's mesh: its block made once, from the seed it has when first made
        if (!this.file.mesh) this.file = { ...this.file, mesh: createMeshBlock(this.#meshData(file.seed)) };
        if (!this.meshSession) await this.#openMesh();
        this.file = { ...this.file, network: made.network, madeFrom: surface.hash, madeAt: new Date().toISOString() };
        const caverns = CavernRemake.caverns(this.caverns, made.caverns, this.removed);
        // The reader's kept caverns given heights in the band where theirs no longer lie in it (a new band)
        caverns.caverns = Water.fit(caverns.caverns, made.network);
        const tunnels = CavernRemake.tunnels(this.routes, caverns.caverns, this.#tunnelMakers(made.network, surface));
        this.caverns = caverns.caverns;
        this.#setTunnels(tunnels.routes);
        this.#styleTunnels();
        this.report = { caverns: caverns.report, tunnels: tunnels.report };
        // The mask is the network's where nothing was kept; else drawn again from the records as they are now
        if (caverns.report.kept) await this.#drawMask();
        else {
            this.mask = made.mask;
            this.stamp++;
        }
        return true;
    }

    /**
     * Refresh from surface: made again from the digest the Surface map gives now, with the same
     * band, settings and seed, the reader's records kept.
     * @returns {Promise<{before: object}|null>} What it was before (for Undo), or null when nothing changed.
     */
    async refresh() {
        const surface = this.#app.geology?.surface;
        if (!surface || !this.exists || this.carried || !this.makeable || surface.hash === this.file.madeFrom) return null;
        const before = this.snapshot();
        if (!(await this.make(surface))) return null;
        this.changed = true;
        return { before };
    }

    /**
     * Remake caverns: a new band, setting or seed (or a new name, which remakes nothing), made again
     * from the digest the Surface map gives now, the reader's records kept.
     * @param {{name?: string, band?: object, settings?: object, seed?: string}} changes
     * @returns {Promise<{before: object}|null>} What it was before (for Undo), or null when nothing changed.
     */
    async remake(changes) {
        const before = this.snapshot();
        const settings = { ...this.file.settings, ...(changes.settings ?? {}) };
        const name = changes.name ?? this.file.name;
        const band = changes.band ?? this.file.band;
        const seed = changes.seed ?? this.file.seed;
        const checked = UndergroundFile.read({ ...UndergroundFile.create({ number: this.file.number, name, seed, band, settings }) });
        if (!checked) return null;
        const remakes = JSON.stringify([checked.band, UndergroundMap.#remade(checked.settings), checked.seed]) !== JSON.stringify([this.file.band, UndergroundMap.#remade(this.file.settings), this.file.seed]);
        if (!remakes && checked.name === this.file.name) return null;
        if (!remakes) {
            this.file = { ...this.file, name: checked.name };
            this.changed = true;
            this.stamp++;
            return { before };
        }
        const surface = this.#app.geology?.surface;
        if (!surface || this.carried || !this.makeable) return null;
        // The Terrain card's settings are never remade (see setTerrain)
        const terrain = Object.fromEntries(TERRAIN_SETTINGS.map((key) => [key, this.file.settings[key]]));
        this.file = { ...this.file, name: checked.name, band: checked.band, settings: { ...checked.settings, ...terrain }, seed: checked.seed };
        if (!(await this.make(surface))) {
            this.restore(before);
            return null;
        }
        this.draft = {};
        this.changed = true;
        return { before };
    }

    /**
     * One of the Terrain card's settings (Map setup; Sub B2b1b), 0 to 1, applied at once, nothing
     * remade: **Cavern fracture** (how roughly the walls are drawn: the mask drawn again),
     * **Water level** (the band's water: the floor drawn again and the generated tunnels styled by
     * it) or **Lakes** (each cavern's own pool: the floor drawn again).
     * @param {"fracture"|"waterLevel"|"lakes"} key
     * @param {number} value
     * @returns {Promise<{before: object}|null>} What it was before (for Undo), or null when nothing changed.
     */
    async setTerrain(key, value) {
        if (!TERRAIN_SETTINGS.includes(key)) return null;
        const next = UndergroundFile.settings({ ...this.file.settings, [key]: value })[key];
        if (!this.exists || next === this.file.settings[key]) return null;
        const before = this.snapshot();
        this.file = { ...this.file, settings: { ...this.file.settings, [key]: next } };
        if (key === "fracture") {
            if (!(await this.#drawMask())) {
                this.restore(before);
                return null;
            }
        } else {
            if (key === "waterLevel") this.#styleTunnels();
            this.stamp++;
        }
        this.changed = true;
        return { before };
    }

    /**
     * Cavern fracture (the Terrain card): see setTerrain.
     * @param {number} value
     * @returns {Promise<{before: object}|null>}
     */
    setFracture(value) {
        return this.setTerrain("fracture", value);
    }

    /**
     * Water level (the Terrain card): see setTerrain.
     * @param {number} value
     * @returns {Promise<{before: object}|null>}
     */
    setWaterLevel(value) {
        return this.setTerrain("waterLevel", value);
    }

    /**
     * Lakes (the Terrain card): see setTerrain.
     * @param {number} value
     * @returns {Promise<{before: object}|null>}
     */
    setLakes(value) {
        return this.setTerrain("lakes", value);
    }

    // ------------------------------------------------------------------ the reader's own edits (the Caverns tool, Sub B2b2)

    /** A cavern by id, or null. */
    cavern(id) {
        return this.caverns.find((record) => record.id === id) ?? null;
    }

    /** A record's points in map pixels (the frame's), flat. */
    toMap(points) {
        const frame = this.frame();
        return points.map((value, k) => (k % 2 ? (value - frame.originY) * frame.zoom : (value - frame.originX) * frame.zoom));
    }

    /** Map pixels' points as a record's (root-world pixels, to Caverns' quantum), flat. */
    toRoot(points) {
        const frame = this.frame();
        const q = (value) => Math.round(value * QUANTUM_STEPS) / QUANTUM_STEPS;
        return points.map((value, k) => q(k % 2 ? frame.originY + value / frame.zoom : frame.originX + value / frame.zoom));
    }

    /**
     * Draws a new cavern by hand from its outline in map pixels (Draw), one undo step. Its heights
     * are given in the band as a generated one's are, and the seepage above it read from the
     * surface; it is never joined by the generator (its tunnels are the reader's to draw).
     * @param {number[]} points - Flat, in map pixels.
     * @returns {Promise<{before: object, id: string}|null>}
     */
    async addCavern(points) {
        if (!this.#editable() || points.length < 2 * MIN_EDIT_NODES) return null;
        const meta = this.file.network;
        const outline = this.toRoot(points);
        const record = { id: `h${platform.utils.randomID()}`, points: outline, heart: null, rockM: Math.round(this.file.band.top * M_PER_KM), generated: null };
        record.heart = Caverns.heartOf(record);
        const moisture = this.#moistureNow()({ x: record.heart[0], y: record.heart[1] });
        if (Number.isFinite(moisture)) record.moisture = moisture;
        const [fitted] = Water.fit([record], { ...meta, band: this.file.band });
        const done = await this.#commit({ caverns: [...this.caverns, fitted] });
        return done ? { ...done, id: fitted.id } : null;
    }

    /**
     * A cavern's new outline in map pixels (its points dragged, added or removed, the whole moved
     * or scaled), one undo step: a generated one is marked edited; its heart moves with it when the
     * whole moves or scales; scaled, its height follows its size (its lowest point kept); and the
     * generated tunnels at it that the reader hasn't locked follow it by their end waypoint (Ken,
     * 2026-12-05: untouched and edited ones; hand-drawn and locked ones stay).
     * @param {string} id
     * @param {number[]} points - Flat, in map pixels.
     * @param {{dx?: number, dy?: number, scale?: number}} [how] - Moved (map pixels) or scaled about its heart.
     * @returns {Promise<{before: object}|null>}
     */
    async reshapeCavern(id, points, { dx = 0, dy = 0, scale = 1 } = {}) {
        const old = this.cavern(id);
        if (!old || !this.#editable() || points.length < 2 * MIN_EDIT_NODES) return null;
        const frame = this.frame();
        const outline = this.toRoot(points);
        if (JSON.stringify(outline) === JSON.stringify(old.points)) return null;
        let next = { ...old, points: outline, generated: edited(old.generated) };
        // Its heart moves with the whole; otherwise kept while it still lies inside (see Caverns.heartOf)
        if (dx || dy) next.heart = [old.heart[0] + dx / frame.zoom, old.heart[1] + dy / frame.zoom];
        next.heart = Caverns.heartOf(next);
        if (scale !== 1) next = this.#refit(next, old);
        const caverns = this.caverns.map((record) => (record.id === id ? next : record));
        return this.#commit({ caverns, routes: this.#follow(old, next) });
    }

    /**
     * Deletes a cavern, one undo step: a generated one's id kept in `removed`, so a remake doesn't
     * bring it back. Its tunnels stay, ending in rock (as a remake leaves them).
     * @param {string} id
     * @returns {Promise<{before: object}|null>}
     */
    async removeCavern(id) {
        const old = this.cavern(id);
        if (!old || !this.#editable()) return null;
        const removed = old.generated && !this.removed.includes(id) ? [...this.removed, id] : this.removed;
        return this.#commit({ caverns: this.caverns.filter((record) => record.id !== id), removed });
    }

    /**
     * A cavern's fields from its inspector, one undo step: its name, its area (km², scaled about its
     * heart), its lowest point (km above the band's bottom; its roof and lowest mouth move with it),
     * its water (null: from Water level and Lakes; or dry, lake, drowned) and Lock. A generated cavern is marked edited by any but Lock.
     * @param {string} id
     * @param {{name?: string, areaKm2?: number, lowestKm?: number, water?: string|null, locked?: boolean}} fields
     * @returns {Promise<{before: object}|null>}
     */
    async changeCavern(id, fields) {
        const old = this.cavern(id);
        if (!old || !this.#editable()) return null;
        if (Number.isFinite(fields.areaKm2) && fields.areaKm2 > 0) {
            const factor = Math.sqrt(fields.areaKm2 / this.areaKm2(old));
            if (Number.isFinite(factor) && Math.abs(factor - 1) > AREA_EPSILON) {
                const [hx, hy] = Caverns.heartOf(old);
                const heart = this.toMap([hx, hy]);
                const mapPoints = this.toMap(old.points).map((value, k) => (k % 2 ? heart[1] + (value - heart[1]) * factor : heart[0] + (value - heart[0]) * factor));
                return this.reshapeCavern(id, mapPoints, { scale: factor });
            }
        }
        let next = { ...old };
        if (fields.name !== undefined) {
            const name = String(fields.name ?? "").trim().slice(0, MAX_CAVERN_NAME);
            if (name) next.name = name;
            else delete next.name;
        }
        if (fields.water !== undefined) {
            if (WATER_CHOICES.includes(fields.water)) next.water = fields.water;
            else delete next.water;
        }
        if (Number.isFinite(fields.lowestKm)) next = this.#lowered(next, fields.lowestKm);
        const changed = JSON.stringify({ ...next, generated: null }) !== JSON.stringify({ ...old, generated: null });
        if (changed) next.generated = edited(old.generated);
        if (fields.locked !== undefined && next.generated && next.generated.locked !== !!fields.locked) next.generated = { ...next.generated, locked: !!fields.locked };
        if (JSON.stringify(next) === JSON.stringify(old)) return null;
        // Only its outline redraws the caverns; the rest redraws the floor
        return this.#commit({ caverns: this.caverns.map((record) => (record.id === id ? next : record)) }, { redraw: false });
    }

    /** A cavern's area in km² (its outline's). */
    areaKm2(record) {
        const kmPerPx = this.file.network?.kmPerPx ?? 1;
        return Math.PI * (Caverns.radiusOf(record) * kmPerPx) ** 2;
    }

    /** A cavern's lowest point in km above its band's bottom. */
    lowestKm(record) {
        return (this.file.band.bottom * M_PER_KM - record.floorM) / M_PER_KM;
    }

    /** Whether the reader may edit its caverns now (made, not busy, not view only, not a carried map). */
    #editable() {
        return this.exists && !this.busy && !this.carried && !this.#app.viewOnly;
    }

    /** A record moved to a new lowest point (km above the band's bottom): its roof and lowest mouth with it, all kept in the band. */
    #lowered(record, lowestKm) {
        const topM = this.file.band.top * M_PER_KM;
        const bottomM = this.file.band.bottom * M_PER_KM;
        const heightM = record.floorM - record.ceilingM;
        const floorM = Math.round(Math.min(bottomM, Math.max(topM + heightM, bottomM - lowestKm * M_PER_KM)));
        const shift = floorM - record.floorM;
        return shift ? { ...record, floorM, ceilingM: record.ceilingM + shift, mouthM: record.mouthM + shift } : record;
    }

    /** A record scaled: its height follows its new size as a generated one's would, its lowest point and its mouth's share of its height kept. */
    #refit(record, old) {
        const meta = this.file.network;
        const fresh = Water.heightsOf(record, { ...meta, band: this.file.band });
        const heightM = fresh.floorM - fresh.ceilingM;
        const oldHeight = old.floorM - old.ceilingM;
        const mouthShare = oldHeight > 0 ? (old.floorM - old.mouthM) / oldHeight : 0.5;
        const topM = this.file.band.top * M_PER_KM;
        const floorM = Math.max(old.floorM, Math.round(topM + heightM));
        const out = { ...record, floorM, ceilingM: Math.round(floorM - heightM), mouthM: Math.round(floorM - heightM * mouthShare) };
        return Water.hasHeights(out, this.file.band) ? out : { ...record, ...Water.fieldsOf(old) };
    }

    /**
     * The tunnels after a cavern moved or changed shape: each generated tunnel at it that the reader
     * hasn't locked has that end's waypoint moved to its new heart and that end's leg found again
     * (its waypoints between kept); hand-drawn and locked tunnels stay as they are.
     */
    #follow(old, next) {
        const session = this.meshSession;
        if (!session) return this.routes;
        const mesh = session.mesh;
        const frame = this.frame();
        const before = this.caverns;
        const [hx, hy] = Caverns.heartOf(next);
        const cell = mesh.cellAt((hx - frame.originX) * frame.zoom, (hy - frame.originY) * frame.zoom);
        const cost = session.tunnelCost ?? Tunnels.cost(mesh, this.#costFor(session));
        let changed = false;
        const routes = this.routes.map((route) => {
            if (!route.generated || route.generated.locked) return route;
            const ends = CavernRemake.endsOf(route, before, mesh, frame);
            let out = route;
            for (const side of [0, 1]) {
                if (ends[side] !== old.id) continue;
                const at = side ? out.waypoints.length - 1 : 0;
                if (out.waypoints[at] === cell) continue;
                const waypoints = [...out.waypoints];
                waypoints[at] = cell;
                const legs = [...out.legs];
                if (side) legs[legs.length - 1] = Tunnels.leg(mesh, cost, waypoints.at(-2), cell);
                else legs[0] = Tunnels.leg(mesh, cost, cell, waypoints[1]);
                out = { ...out, waypoints, legs };
            }
            if (out !== route) changed = true;
            return out;
        });
        return changed ? routes : this.routes;
    }

    /**
     * Makes an edit the map's: its caverns, tunnels and removed ids as given (the rest kept), its
     * caverns drawn again (unless only their fields changed), one undo step's snapshot.
     */
    async #commit({ caverns = this.caverns, routes = this.routes, removed = this.removed }, { redraw = true } = {}) {
        const before = this.snapshot();
        this.caverns = caverns;
        this.removed = removed;
        if (routes !== this.routes) {
            this.#setTunnels(routes);
            this.routesTouched();
        }
        if (redraw && !(await this.#drawMask())) {
            this.restore(before);
            return null;
        }
        // Water level styles the generated tunnels by the band's water; an edit may move an end into or out of it
        this.#styleTunnels();
        this.changed = true;
        this.stamp++;
        return { before };
    }

    /** The map's state, for Undo (see restore): its mask as runs (B3c, FA1's 14.5; see MaskRuns). */
    snapshot() {
        return { file: this.file, caverns: this.caverns, removed: this.removed, routes: this.document.mapRoutes, mask: MaskRuns.pack(this.mask), report: this.report };
    }

    /** Puts the map back as a snapshot had it (Undo and Redo of Refresh from surface, Remake caverns and the Terrain card's settings). */
    restore(snapshot) {
        this.file = snapshot.file;
        this.caverns = snapshot.caverns;
        this.removed = snapshot.removed;
        this.document.mapRoutes = snapshot.routes;
        this.mask = MaskRuns.unpack(snapshot.mask);
        this.report = snapshot.report ?? null;
        this.changed = true;
        this.stamp++;
    }

    /** What it holds, for Map setup and its page: caverns by kind (by their water), tunnels by class (and flooded), the share of the map open floor, the reader's own. */
    get summary() {
        if (!this.file.network) return null;
        const kinds = { cavern: 0, lake: 0, sea: 0, drowned: 0 };
        for (const water of this.waters()) kinds[water.kind]++;
        const tunnels = { main: 0, side: 0, flooded: 0 };
        for (const route of this.routes) {
            tunnels[route.class === "main" ? "main" : "side"]++;
            if (route.quickStyle === FILRODENSWMB.ROUTES.FLOODED_TUNNEL_STYLE) tunnels.flooded++;
        }
        let open = 0;
        for (const cavern of this.mask ?? []) if (cavern >= 0) open++;
        const own = (items) => items.filter((item) => !item.generated || item.generated.edited || item.generated.locked).length;
        return { caverns: this.caverns.length, kinds, tunnels, openShare: this.mask?.length ? open / this.mask.length : 0, own: { caverns: own(this.caverns), tunnels: own(this.routes) } };
    }

    /** Its file as a save writes it (its records with it). */
    fileNow() {
        return UndergroundFile.write({ ...this.file, caverns: this.caverns, removed: this.removed, routes: this.routes, ...this.cartography.fileFields(this.document.mapDecorations), ...this.#content() });
    }

    /** Its run's content as its file holds it (B3b; see UndergroundFile.content): only what it has. */
    #content() {
        const document = this.document;
        const session = this.meshSession;
        const out = {};
        const roads = this.roads;
        if (roads.length) out.roads = roads;
        if (document.mapPins?.length) {
            session?.assignPinCells?.(document.mapPins);
            out.pins = document.mapPins;
        }
        if (document.mapLabels?.length) out.labels = document.mapLabels;
        if (document.layerSets?.length) {
            out.layerSets = document.layerSets;
            if (session) {
                session.setLayerSets(document.layerSets);
                out.owners = session.encodeOwners();
            } else if (this.#owners) out.owners = this.#owners;
        }
        // Its influences (B3c), only when any is painted, so a band never painted saves no field
        const influences = session ? session.influences?.encode() : this.#influences;
        if (influences) out.influences = influences;
        if (document.modelRun) out.run = document.modelRun;
        return out;
    }

    /**
     * Its file as a regional world cut from this one takes it (see UndergroundMaps.filesForCut):
     * the caverns meeting the crop whole, the tunnels traced again on the crop's own band mesh along
     * their drawn lines at the crop's zoom, the painted biomes' strokes reaching the crop moved into
     * its pixels (as the Geology map's are: StrokeHistory.translate), the crop's mesh block, and no
     * digest named.
     * @param {object} crop - The regional map's data (mapWidth, mapHeight, world, params).
     * @returns {object}
     */
    fileForCut(crop) {
        const parent = this.frame();
        const child = Frame.of({ mapWidth: crop.mapWidth, mapHeight: crop.mapHeight, world: crop.world ?? null, params: crop.params ?? {} });
        const meshData = { mapWidth: crop.mapWidth, mapHeight: crop.mapHeight, seed: this.file.seed, params: crop.params ?? {}, world: crop.world ?? null };
        const block = createMeshBlock(meshData);
        const childMesh = MeshBuilder.fromMapData({ ...meshData, mesh: block });
        // The crop in this map's pixels, and how much finer the regional world's are
        const zoomScale = child.zoom / parent.zoom;
        const cropBox = { x: (child.originX - parent.originX) * parent.zoom, y: (child.originY - parent.originY) * parent.zoom, width: child.width / zoomScale, height: child.height / zoomScale };
        // What the cut takes (FA2, 13.2): read by UndergroundCut, as the crop fingerprint reads it
        const taken = UndergroundCut.of(this, { cropBox, zoomScale });
        const toChild = (x, y) => {
            const root = Frame.toRoot(parent, x, y);
            const at = Frame.fromRoot(child, root.x, root.y);
            return [at.x, at.y];
        };
        const routes = [];
        for (const { route, line: drawn } of taken.routes) {
            const line = drawn.map(([x, y], k) => ({ x, y, waypoint: k === 0 || k === drawn.length - 1 }));
            retraceLine(line, childMesh, toChild).forEach((piece, i) => {
                // The first piece keeps the tunnel's id; later ones are "<id>-<n>", as a cut names a road's pieces
                routes.push({ ...structuredClone(route), id: i ? `${route.id}-${i + 1}` : route.id, waypoints: piece.waypoints, legs: piece.legs });
            });
        }
        const strokes = StrokeHistory.translate(taken.strokes, cropBox, zoomScale, child.width, child.height);
        const { runSettings: _runSettings, homelands: _homelands, ...file } = this.file;
        return UndergroundFile.write({ ...file, madeFrom: null, madeAt: null, mesh: block, caverns: taken.caverns, removed: taken.removed, routes, strokes, ...this.#contentForCut(taken, meshData, cropBox, zoomScale) });
    }

    /**
     * Its run's content carried into a regional world's crop (B3b; b3-plan.md §2): its pins and
     * labels standing in it, and its regions (with who holds each cell) and roads on the regional
     * world's mesh, as the Surface map's are cut (RegionalMesh). Its run itself stays its parent's:
     * a held band shows what was carried, and is never run there (b3-plan.md §1, Out).
     */
    #contentForCut(taken, meshData, cropBox, zoomScale) {
        const session = this.meshSession;
        if (!session) return {};
        const move = (item) => {
            const moved = structuredClone(item);
            moved.x = (moved.x - cropBox.x) * zoomScale;
            moved.y = (moved.y - cropBox.y) * zoomScale;
            if (Number.isFinite(moved.label?.x) && Number.isFinite(moved.label?.y)) Object.assign(moved.label, { x: (moved.label.x - cropBox.x) * zoomScale, y: (moved.label.y - cropBox.y) * zoomScale });
            return moved;
        };
        const layerSets = this.document.layerSets ?? [];
        session.setLayerSets(layerSets);
        const { fields, owners } = extractRegionalVectors({ session, layerSets, routes: this.roads, pins: taken.pins.map(move), childMapData: meshData, crop: { x: cropBox.x, y: cropBox.y }, zoom: zoomScale });
        const out = {};
        if (fields.mapPins.length) out.pins = fields.mapPins;
        if (fields.mapRoutes.length) out.roads = fields.mapRoutes;
        if (taken.labels.length) out.labels = taken.labels.map(move);
        if (fields.layerSets.length) {
            out.layerSets = fields.layerSets;
            out.owners = owners;
        }
        return out;
    }

    /**
     * What a save hands Worlds for this map (see Worlds.save).
     * @param {{asNew: boolean, thumbnail?: string|null}} options - Save as gives the map a new id.
     * @returns {Promise<object>}
     */
    async saveEntry({ asNew, thumbnail = null }) {
        const file = this.fileNow();
        const card = { number: file.number, band: file.band, ...(file.name ? { name: file.name } : {}), ...(file.madeFrom ? { madeFrom: file.madeFrom } : {}), ...(thumbnail ? { thumbnail } : {}) };
        return {
            id: asNew ? null : this.mapId,
            type: MAP_TYPES.UNDERGROUND,
            data: file,
            changed: this.changed || asNew || !this.mapId,
            card,
            blobs: [],
        };
    }

    /** After a save: its id, and nothing left to write. */
    saved(mapId) {
        if (mapId) {
            this.mapId = mapId;
            this.document.savedId = mapId;
        }
        this.changed = false;
    }
}
