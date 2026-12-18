import { FILRODENSWMB } from "../../../config.js";
import { MAP_TYPES, SKY_LIMITS, WorldRecord } from "../../../kernel/worlds/WorldRecord.js";
import { platform } from "../../../platform/index.js";
import { LayerCartography } from "../app/MapCartography.js";
import { MapDocument } from "../app/MapDocument.js";
import { MapSettings } from "../app/MapSettings.js";
import { MeshLoader } from "../mesh/MeshLoader.js";
import { Mesh, MeshBuilder } from "../mesh/MeshBuilder.js";
import { MeshSession } from "../mesh/MeshSession.js";
import { decodeOwners } from "../mesh/OwnerLayer.js";
import { createMeshBlock } from "../mesh/Schema.js";
import { Frame } from "./Frame.js";
import { PaintStrokes } from "../tools/PaintStrokes.js";
import { AerialFile } from "./AerialFile.js";
import { Digest } from "./Digest.js";
import { Islands } from "./Islands.js";

/**
 * A new Aerial map's Coastline Fracture (Ken, 4a's checkpoint): about half the Surface map's
 * default, so its coasts read as natural but stay closer to their masks. 0 looked wrong; the
 * fracture's warp and noise are sized to continents, so the larger a small island is drawn the
 * more of its mask it keeps (see Islands.defaultsFor).
 */
const COASTLINE_FRACTURE = 0.102;

/** What it shows for the session: the surface beneath its sea of cloud, and how strongly. */
export const AERIAL_VIEW = Object.freeze({ islands: true, surface: true, opacity: 0.35 });

/** A new band's base stands this far (km) above the Surface map's highest ground, rounded up to BAND_STEP_KM. */
const BAND_CLEARANCE_KM = 0.5;
const BAND_STEP_KM = 0.5;
/** A new band's thickness (km). */
const BAND_THICKNESS_KM = 3;
/** The frozen temperature grid keeps at most this many samples (see #climateFrom). */
const CLIMATE_SAMPLES = 65536;
/** Metres in a km. */
const M_PER_KM = 1000;

/**
 * The open world's Aerial map (Layers 4), as the studio holds it: its file, its **map document**
 * of the Surface map's kind (its own terrain buffers, land masks, strokes, rivers, faults, undo
 * and, from 4b, its run; plan §3b), its own settings beside the world's (MapSettings.view), and
 * what makes the layer: its islands' settings and seed, the table of the islands the generator
 * made (see Islands.remake), its band of height and the surface's temperature it was made from.
 *
 * **Made from the surface, then the reader's.** Its islands are made once, from its settings and
 * the lift painted; its temperature is the Surface map's below as the digest gave it then (frozen,
 * so the Aerial map changes only with **Refresh from surface…**, as the other layer maps); its
 * islands move only with **Remake islands…**, which keeps the reader's own (a hand-drawn island,
 * an edited one, a deleted one stays deleted). Each is one step of its own undo history, ordered
 * with its masks' and strokes' steps by its document's ledger.
 *
 * **Its terrain** is made the first time it is shown in a session (MapStudio#showTerrainMap), from
 * its masks by the Surface map's Guided pipeline, its sea drawn as a sea of cloud.
 */
export class AerialMap {
    /**
     * @param {object} app - The studio (MapStudio).
     * @param {{file: object, mapId?: string|null}} options
     */
    constructor(app, { file, mapId = null }) {
        this.#app = app;
        /** The saved map's id, or null before its first save. */
        this.mapId = mapId;
        const { masks = [], history = [], rivers = [], faults = [], own = {}, cartography = null, decorations = [], pins = [], roads = [], labels = [], layerSets = [], owners = null, influences = null, run = null, parentRun = null, ...rest } = file;
        /** Its file, less what its document holds (its masks, strokes, rivers, faults, decorations, and its run's and Populate's content). */
        this.file = rest;
        /** Its own settings (MapSettings.OWN), the climate beneath among them; read through its document's settings view. */
        this.own = { ...own, cloudSea: true };
        /** Its map document (decision 60): its terrain, masks, strokes, rivers, faults, mesh session and undo history. */
        this.document = new MapDocument({ type: MAP_TYPES.AERIAL, savedId: mapId });
        this.document.settings = MapSettings.view(this.own, () => app.worldState ?? app.uiState);
        this.document.landMasks = masks;
        this.document.manualRivers = rivers;
        this.document.tectonicFaults = faults;
        this.document.mapDecorations = decorations;
        // Its run's places, routes, regions and labels and the reader's own (4b), as the Surface map's document holds them
        this.document.mapPins = pins;
        this.document.mapRoutes = roads;
        this.document.mapLabels = labels;
        this.document.layerSets = layerSets;
        this.document.modelRun = run;
        // A regional world's: its parent's run on its area, carried at the cut (4b), as a regional Surface map's
        this.document.parentRun = parentRun;
        /** Its region sets' owner arrays and its influences as saved, until its mesh opens (see openMesh). */
        this.#owners = owners;
        this.#influences = influences;
        /** Its brush strokes as saved, handed to its brush engine when its terrain is first made. */
        this.strokesSaved = history;
        /** Its own scale bar and border (FA4d; see LayerCartography). */
        this.cartography = new LayerCartography(app, cartography);
        /** Whether its terrain has been made this session (see MapStudio#showTerrainMap). */
        this.terrainMade = false;
        /** Whether the map has changes a save must write. */
        this.changed = !mapId;
        /** Whether it is being made now. */
        this.busy = false;
        /** Its own undo steps for Remake islands… and Refresh from surface… (see LayerHistory), ordered by its document's ledger. */
        this.history = [];
        this.redo = [];
        /** What the last Remake islands… kept and made (see Islands.remake), for Map setup. */
        this.report = null;
        /** What it shows for the session (Show the surface and its opacity). */
        this.view = { ...AERIAL_VIEW };
        /** Raised whenever what it draws changes, so its thumbnail is drawn again. */
        this.stamp = 0;
        this.drawnThumbnail = null;
        /** Map setup's changes not made yet (its settings, seed and band), held until Remake islands…; never saved. */
        this.draft = {};
        this.#climateNow();
    }

    #app;
    #owners;
    #influences;

    /** Its id in the open world: its saved id, or its type before its first save. */
    get id() {
        return WorldRecord.openId(MAP_TYPES.AERIAL, this.mapId);
    }

    /** Its band of height, km above the datum. */
    get band() {
        return this.file.band;
    }

    /** Whether it has been made (its islands made from the surface at least once). */
    get exists() {
        return !!this.file.madeAt;
    }

    /** Its names: its own, else "Aerial map". */
    get names() {
        return AerialFile.names(this.file, (key, values) => platform.i18n.format(key, values));
    }

    /** Whether it is out of date: the surface's digest now is not the one it was made from. */
    get stale() {
        const surface = this.#app.geology?.surface;
        return this.exists && !!surface && !!this.file.madeFrom && surface.hash !== this.file.madeFrom;
    }

    /** Whether it can be made or remade here (a regional world's is carried from its parent, 4b). */
    get makeable() {
        return !this.file.carried;
    }

    /** Its masks (its document's), each island, satellite or the reader's own. */
    get masks() {
        return this.document.landMasks ?? [];
    }

    // ------------------------------------------------------------------ making

    /**
     * The band a new Aerial map is given (Ken's answer 4): its base above the Surface map's highest
     * ground (the digest's), rounded up, and BAND_THICKNESS_KM thick, within SKY_LIMITS.
     * @param {object|null} record - The Surface map's digest record.
     * @returns {{base: number, top: number}}
     */
    static bandFor(record) {
        let peakM = 0;
        const digest = record ? Digest.unpack(record) : null;
        if (digest) for (const value of digest.peakM) if (value > peakM) peakM = value;
        const base = Math.min(SKY_LIMITS.MAX_BASE_KM, Math.max(SKY_LIMITS.BASE_KM, Math.ceil((peakM / M_PER_KM + BAND_CLEARANCE_KM) / BAND_STEP_KM) * BAND_STEP_KM));
        return { base, top: Math.min(SKY_LIMITS.TOP_KM, base + BAND_THICKNESS_KM) };
    }

    /**
     * Its own settings as a new Aerial map takes them (as a layer map's Cartography): the Surface
     * map's, but Guided at the current terrain rules (islands are drawn as land masks, never
     * Advanced; Y4), its seed its own, no ocean ridges (there is no sea floor below the cloud) and
     * its sea a sea of cloud. Its Coastline Fracture starts at COASTLINE_FRACTURE.
     * @param {object} world - The world's settings (the Surface map's).
     * @param {string} seed
     * @returns {object}
     */
    static ownFor(world, seed) {
        return MapSettings.ownFrom(world, {
            generationEngine: "guided",
            terrainVersion: FILRODENSWMB.TERRAIN_VERSION.CURRENT,
            terrainUpgradeDismissed: false,
            mapSeed: seed,
            oceanRidges: 0,
            coastlineFracture: COASTLINE_FRACTURE,
            generatorStale: false,
        });
    }

    /**
     * Makes it from the digest the Surface map gives now: its temperature beneath, then its islands
     * (keeping the reader's own, see Islands.remake), stamped with the digest's hash and the time.
     * @param {{record: object, hash: string}} surface
     * @returns {boolean} Whether it was made.
     */
    make(surface) {
        if (!surface?.record || !this.makeable) return false;
        this.busy = true;
        try {
            this.file.climate = AerialMap.#climateFrom(surface.record);
            this.#remakeIslands();
            this.file = { ...this.file, madeFrom: surface.hash, madeAt: new Date().toISOString() };
            this.#climateNow();
            this.changed = true;
            this.stamp++;
            return true;
        } finally {
            this.busy = false;
        }
    }

    /** Its islands made again from its settings and seed, the reader's kept. */
    #remakeIslands() {
        const frame = Frame.of({ mapWidth: this.#app.mapWidth, mapHeight: this.#app.mapHeight, world: this.#app.worldState?.world ?? null });
        const painted = this.#painted();
        const made = Islands.build({ frame: { width: frame.width, height: frame.height, kmPerPx: frame.kmPerPx }, seed: this.file.seed, settings: this.file.settings, painted });
        let number = 0;
        const toMask = (record) => {
            if (record.kind === "island") number++;
            return { id: record.id, name: platform.i18n.format(record.kind === "island" ? "FILRODENSWMB.UI.AerialIslandName" : "FILRODENSWMB.UI.AerialIsletName", { number }), operation: "add", points: record.points };
        };
        const done = Islands.remake(this.masks, this.file.islands ?? [], made, toMask);
        this.document.landMasks = done.masks;
        this.file = { ...this.file, islands: done.table };
        this.report = done.report;
    }

    /** The lift painted (−1 to 1 at a map point), or null with none painted. */
    #painted() {
        const strokes = this.file.strokes ?? [];
        if (!strokes.length) return null;
        const width = this.#app.mapWidth;
        const height = this.#app.mapHeight;
        const paint = PaintStrokes.paint(strokes, width, height, (stroke) => (stroke.lift === "raise" ? 1 : stroke.lift === "lower" ? 2 : 0));
        return (x, y) => {
            const code = paint[Math.min(height - 1, Math.max(0, Math.floor(y))) * width + Math.min(width - 1, Math.max(0, Math.floor(x)))];
            return code === 1 ? 1 : code === 2 ? -1 : 0;
        };
    }

    /**
     * The surface's temperature from a digest, frozen: its samples averaged in blocks so the grid
     * keeps at most CLIMATE_SAMPLES (see AerialFile.climate).
     * @param {object} record
     * @returns {{columns: number, rows: number, block: number, values: Uint8Array}|null}
     */
    static #climateFrom(record) {
        const digest = Digest.unpack(record);
        if (!digest) return null;
        const step = Math.max(1, Math.ceil(Math.sqrt((digest.columns * digest.rows) / CLIMATE_SAMPLES)));
        const columns = Math.ceil(digest.columns / step);
        const rows = Math.ceil(digest.rows / step);
        const values = new Uint8Array(columns * rows);
        for (let row = 0; row < rows; row++) {
            for (let column = 0; column < columns; column++) {
                let sum = 0;
                let count = 0;
                for (let r = row * step; r < Math.min(digest.rows, (row + 1) * step); r++) {
                    for (let c = column * step; c < Math.min(digest.columns, (column + 1) * step); c++) {
                        sum += digest.temperature[r * digest.columns + c];
                        count++;
                    }
                }
                values[row * columns + column] = count ? Math.round(sum / count) : 0;
            }
        }
        return { columns, rows, block: digest.block * step, values };
    }

    /** Its own settings given the climate beneath it, with its Warmth (read by MapStateManager.getDerivedMapParameters). */
    #climateNow() {
        const climate = this.file.climate;
        if (climate) this.own.climateBase = { ...climate, warmth: this.file.settings.warmth };
        else delete this.own.climateBase;
    }

    /**
     * Remake islands… (Map setup): its settings, seed and band as given, its islands made again
     * keeping the reader's own. Its temperature beneath is kept (Refresh from surface… reads it again).
     * @param {{settings?: object, seed?: string, band?: object}} change
     * @returns {{before: object}|null} The map before, for its undo step.
     */
    remake({ settings, seed, band } = {}) {
        if (!this.makeable) return null;
        const before = this.snapshot();
        const nextBand = band ? WorldRecord.skyBand(band) : this.file.band;
        this.file = { ...this.file, settings: settings ? AerialFile.settings({ ...this.file.settings, ...settings }) : this.file.settings, seed: seed ?? this.file.seed, band: nextBand ?? this.file.band };
        if (seed !== undefined) this.own.mapSeed = this.file.seed;
        this.#remakeIslands();
        this.#climateNow();
        this.draft = {};
        this.changed = true;
        this.stamp++;
        return { before };
    }

    /**
     * Refresh from surface…: the surface's temperature read again from the digest now, and its stamp
     * brought up to date. Its islands are kept as they are.
     * @returns {{before: object}|null}
     */
    refresh() {
        const surface = this.#app.geology?.surface;
        if (!surface?.record || !this.makeable) return null;
        const before = this.snapshot();
        this.file = { ...this.file, climate: AerialMap.#climateFrom(surface.record), madeFrom: surface.hash, madeAt: new Date().toISOString() };
        this.#climateNow();
        this.changed = true;
        this.stamp++;
        return { before };
    }

    /** Map setup's draft: a change held until Remake islands…. */
    redraft(change) {
        this.draft = { ...this.draft, ...change };
    }

    /** Whether Map setup holds changes Remake islands… would make. */
    get drafting() {
        return Object.keys(this.draft).length > 0;
    }

    /** Its settings, seed and band as Map setup shows them: the draft's over the file's. */
    get drafted() {
        return { settings: { ...this.file.settings, ...(this.draft.settings ?? {}) }, seed: this.draft.seed ?? this.file.seed, band: this.draft.band ?? this.file.band };
    }

    /** Sets the band at once (Map setup: a band changes how heights read, never the islands). */
    setBand(band) {
        const checked = WorldRecord.skyBand(band);
        if (!checked) return false;
        this.file = { ...this.file, band: checked };
        this.changed = true;
        return true;
    }

    /** Sets its Warmth at once (it changes the climate, never the islands). */
    setWarmth(warmth) {
        this.file = { ...this.file, settings: AerialFile.settings({ ...this.file.settings, warmth }) };
        this.#climateNow();
        this.changed = true;
    }

    // ------------------------------------------------------------------ undo

    /** The map as it is, for an undo step (Remake islands…, Refresh from surface…). */
    snapshot() {
        return { file: this.file, own: { ...this.own }, masks: platform.utils.deepClone(this.masks), report: this.report };
    }

    /** Puts the map back as a snapshot had it. */
    restore(snapshot) {
        this.file = snapshot.file;
        for (const key of Object.keys(this.own)) delete this.own[key];
        Object.assign(this.own, snapshot.own);
        this.document.landMasks = snapshot.masks;
        this.report = snapshot.report ?? null;
        this.changed = true;
        this.stamp++;
    }

    // ------------------------------------------------------------------ its anchors

    /**
     * Where its sky anchors stand (plan §8, question 7): one under each island the generator made
     * (not its satellites, nor the reader's own), at the heart of the island's outline as it is now,
     * in map pixels, keyed by the island's id.
     * @returns {Array<{island: string, x: number, y: number}>}
     */
    get anchors() {
        const islands = new Set((this.file.islands ?? []).filter((row) => row.kind === "island").map((row) => row.id));
        return this.masks.filter((mask) => islands.has(mask.id) && mask.operation !== "subtract" && mask.points?.length >= 3).map((mask) => ({ island: mask.id, ...Islands.heartOf(mask.points) }));
    }

    /** The island (or the reader's own land) at a map point, or null: where a landing may stand. */
    islandAt(x, y) {
        if (!this.exists) return null;
        // The last drawn on top, as the canvas draws them; an Ocean mask over land takes it away
        for (const mask of [...this.masks].reverse()) {
            if (mask.operation === "settings" || !(mask.points?.length >= 3) || !Islands.inside(mask.points, x, y)) continue;
            return mask.operation === "subtract" ? null : mask;
        }
        return null;
    }

    // ------------------------------------------------------------------ what it holds

    /**
     * What it holds, for Map setup, its card and its page: its islands and satellites as the
     * generator made them and still stand, and the reader's own (hand-drawn, edited).
     */
    get summary() {
        if (!this.exists) return null;
        const rows = new Map((this.file.islands ?? []).map((row) => [row.id, row]));
        const counts = { islands: 0, satellites: 0, drawn: 0, edited: 0 };
        for (const mask of this.masks) {
            if (mask.operation === "settings") continue;
            const row = rows.get(mask.id);
            if (!row) counts.drawn++;
            else if (row.hash !== Islands.pointsHash(mask.points)) counts.edited++;
            if (row?.kind === "satellite") counts.satellites++;
            else if (row) counts.islands++;
        }
        return counts;
    }

    // ------------------------------------------------------------------ its mesh (4b)

    static #loader = null;

    /** Its mesh session (its document's), once its terrain has been made this session. */
    get meshSession() {
        return this.document.meshSession;
    }

    /**
     * Opens its mesh session (4b), as its terrain is first made (MapStudio#makeAerialTerrain): its
     * mesh from its saved block, or a block made for the world's frame and its own seed and kept in
     * its file (made the same again from the same seed, so a map saved before 4b is not marked
     * changed for it), with its region sets' owners and its influences as saved, each that fits.
     * Its per-cell summaries are read from its terrain once made (MeshIntegration.prepareRender).
     * @returns {Promise<object>} The session.
     */
    async openMesh() {
        if (this.document.meshSession) return this.document.meshSession;
        const app = this.#app;
        const meshData = { mapWidth: app.mapWidth, mapHeight: app.mapHeight, seed: this.own.mapSeed ?? this.file.seed, params: { latTop: app.worldState?.latTop, latBottom: app.worldState?.latBottom }, world: app.worldState?.world ?? null };
        const fits = this.file.mesh && this.file.mesh.width === app.mapWidth && this.file.mesh.height === app.mapHeight && this.file.mesh.version === FILRODENSWMB.MESH.ALGORITHM_VERSION;
        const block = fits ? this.file.mesh : createMeshBlock(meshData);
        this.file = { ...this.file, mesh: block };
        const params = MeshBuilder.paramsFor({ ...meshData, mesh: block });
        AerialMap.#loader ??= MeshLoader.create().catch(() => null);
        const loader = await AerialMap.#loader;
        const data = loader ? await loader.load(params).catch(() => null) : null;
        if (this.document.meshSession) return this.document.meshSession;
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
        const influences = this.#influences;
        this.#influences = null;
        const session = new MeshSession({ mesh, meshBlock: block, layerSets: this.document.layerSets ?? [], owners, influences });
        this.document.meshSession = session;
        // A run saved for other cells (a mesh made again) is no longer the map's
        if (this.document.modelRun && this.document.modelRun.cellCount !== mesh.modelCount) this.document.modelRun = null;
        return session;
    }

    // ------------------------------------------------------------------ saving

    /** Its file as it is now: its own fields, its document's content and its own settings. */
    fileNow() {
        const document = this.document;
        const own = { ...this.own };
        delete own.climateBase;
        return AerialFile.write({
            ...this.file,
            own,
            masks: document.landMasks ?? [],
            history: document.brushEngine?.history ?? this.strokesSaved ?? [],
            rivers: document.manualRivers ?? [],
            faults: document.tectonicFaults ?? [],
            ...this.cartography.fileFields(document.mapDecorations),
            ...this.#content(),
        });
    }

    /** Its run's and Populate's content as its file holds it (4b; see UndergroundFile.content): only what it has. */
    #content() {
        const document = this.document;
        const session = this.meshSession;
        const out = {};
        if (document.mapRoutes?.length) out.roads = document.mapRoutes;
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
        // Its influences, only when any is painted, so a map never painted saves no field
        const influences = session ? session.influences?.encode() : this.#influences;
        if (influences) out.influences = influences;
        if (document.modelRun) out.run = document.modelRun;
        if (document.parentRun) out.parentRun = document.parentRun;
        return out;
    }

    /**
     * What a save hands Worlds for it (see UndergroundMap.saveEntry): its file, and its card with
     * its band and name.
     */
    async saveEntry({ asNew, thumbnail = null }) {
        const file = this.fileNow();
        const card = { sky: file.band, ...(file.name ? { name: file.name } : {}), ...(file.madeFrom ? { madeFrom: file.madeFrom } : {}), ...(thumbnail ? { thumbnail } : {}) };
        return { id: asNew ? null : this.mapId, type: MAP_TYPES.AERIAL, data: file, changed: this.changed || asNew || !this.mapId, card, blobs: [] };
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
