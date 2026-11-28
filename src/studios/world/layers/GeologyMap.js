import { FILRODENSWMB } from "../../../config.js";
import { Blobs } from "../../../kernel/data/Blobs.js";
import { MAP_TYPES, WorldRecord } from "../../../kernel/worlds/WorldRecord.js";
import { Worlds } from "../../../kernel/worlds/Worlds.js";
import { platform } from "../../../platform/index.js";
import { effectiveKmPerPx } from "../mesh/Schema.js";
import { GenerationWorkers } from "../tools/GenerationWorkers.js";
import { Frame } from "./Frame.js";
import { Geology } from "./Geology.js";
import { GeologyFile } from "./GeologyFile.js";
import { LayerJobs } from "./LayerJobs.js";

/** How long the terrain must stay settled before the surface's digest is taken again (ms). */
const SETTLE_MS = 400;
/** How strongly the surface shows beneath the rock, at first (Show the surface's opacity). */
const DEFAULT_SURFACE_OPACITY = 0.6;
/** The Geology map's readable page in Foundry's journal. */
const PAGE_TEMPLATE = "modules/filrodens-world-map-builder/templates/world/journal-geology.hbs";

/**
 * The open world's Geology map, as the studio holds it: its saved file, the digest it was made from,
 * and the rock and deposits made from that digest; and the digest the Surface map gives now, which
 * tells whether the Geology map is out of date.
 *
 * **Made from the surface, then left alone.** The Geology map reads the Surface map only through a
 * digest (see Digest), frozen when the map is made. Editing the Surface map's terrain, its sea level
 * or its climate never changes the Geology map: it only makes the digest the Surface map would give
 * now differ from the one the Geology map was made from, which is what out of date means. Refresh
 * from surface makes it again from the digest as it is now, keeping what the user did to it.
 *
 * **The surface's digest** is taken again in the generation worker once the terrain has settled
 * after any refresh (an edit, an undo, a climate change), and when a world opens. Its hash is
 * compared, so Undo back to the same terrain clears the mark, and biome paint, pins or a run, which
 * don't change the digest, never set it.
 *
 * **Every world has one** once its Surface map is made: a new world's, and an older world's, is made
 * in the background from the first digest taken, with nothing marked unsaved; it is kept with the
 * next save, which waits for it.
 *
 * The world's **datum** (the height the digest measures from) is the world record's; a world that
 * has none yet takes the Surface map's sea level when its first digest is taken, and keeps it.
 */
export class GeologyMap {
    /** @param {object} app - The studio (MapStudio). */
    constructor(app) {
        this.#app = app;
        /**
         * What the Geology map shows (the Show menu's Geology section, for the session): its rock,
         * its deposits, and the surface beneath them at an opacity (a guide only, never exported).
         */
        this.view = { rock: true, deposits: true, surface: true, opacity: DEFAULT_SURFACE_OPACITY };
        this.reset();
    }

    #app;
    /** A pending settle's timer, and whether the terrain has changed since the last digest. */
    #settleTimer = null;
    #surfaceChanged = false;
    /** The digest job running, its promise; and the newest asked for since (see #takeDigest). */
    #digesting = null;
    #digestAgain = false;
    /** What the map's opening is still loading, its promise. */
    #loading = null;
    /** Bumped by reset, so a job finishing for a world since closed is dropped. */
    #generation = 0;

    /** Forgets everything: no world, or another world, is open. */
    reset() {
        clearTimeout(this.#settleTimer);
        this.#settleTimer = null;
        this.#surfaceChanged = false;
        this.#digestAgain = false;
        this.#generation++;
        this.#loading = null;
        /** The saved map's id, or null before its first save. */
        this.mapId = null;
        /** Its file (see GeologyFile), or null while it is not made. */
        this.file = null;
        /** The digest's record it was made from, and that record's hash. */
        this.record = null;
        this.madeFrom = null;
        /** The rock raster, the deposits shown, the plate boundaries and the summary. */
        this.made = null;
        /** The digest the Surface map gives now ({record, hash}), once taken. */
        this.surface = null;
        /** The world's datum while the world record has none (a world not saved since). */
        this.datum = null;
        /** Whether the map has changes a save must write (made, refreshed). */
        this.changed = false;
        /** Whether it is being made or refreshed now. */
        this.busy = false;
        /** Refresh from surface's undo steps (the map before each, see snapshot), and those undone. */
        this.history = [];
        this.redo = [];
    }

    /** Whether the world has a Geology map (made, or loaded). */
    get exists() {
        return !!this.file && !!this.made;
    }

    /** Whether it is out of date: the digest the Surface map gives now differs from the one it was made from. */
    get stale() {
        return this.exists && !!this.surface && this.surface.hash !== this.madeFrom;
    }

    /** The world's datum: the record's, or the one fixed for a world not saved since. */
    get worldDatum() {
        return WorldRecord.datumOf(this.#app.world) ?? this.datum;
    }

    /**
     * Opens a saved world's Geology map: its file, the digest blob it names (checked against its
     * hash), and the rock made again from that digest. A world with none, or with one that can't
     * be read, gets one made from the first digest taken (see settle).
     * @param {object|null} world
     * @returns {Promise<void>}
     */
    open(world) {
        this.reset();
        const generation = this.#generation;
        this.#loading = this.#load(world, generation).finally(() => {
            if (generation === this.#generation) this.#loading = null;
        });
        return this.#loading;
    }

    async #load(world, generation) {
        const mapId = Worlds.mapOf(world, MAP_TYPES.GEOLOGY);
        if (!mapId) return;
        const file = GeologyFile.read(await platform.store.loadMapData(mapId));
        const bytes = file?.madeFrom ? await platform.store.loadMapBlob(mapId, file.madeFrom) : null;
        const record = bytes ? await Blobs.unpack(bytes, file.madeFrom) : null;
        if (generation !== this.#generation) return;
        if (!record) {
            console.warn("FWMB | The Geology map's saved digest can't be read, so it is made again from the Surface map.");
            this.mapId = mapId;
            return;
        }
        const made = await this.#make(record, file.seed);
        if (generation !== this.#generation || !made) return;
        Object.assign(this, { mapId, file, record, madeFrom: file.madeFrom, made, changed: false });
    }

    /** The terrain is being refreshed: its digest is taken again once it settles. */
    surfaceChanged() {
        this.#surfaceChanged = true;
    }

    /**
     * The studio has finished its work: if the terrain changed since the last digest, the digest is
     * taken again once it has stayed settled for a moment.
     */
    settle() {
        if (!this.#surfaceChanged || !this.#app.surfaceMade) return;
        clearTimeout(this.#settleTimer);
        this.#settleTimer = setTimeout(() => {
            this.#settleTimer = null;
            if (this.#app.processingTasks > 0) return;
            this.#surfaceChanged = false;
            this.#takeDigest();
        }, SETTLE_MS);
    }

    /**
     * Waits for anything under way (the opening's load, a digest, the making of the map), so a save
     * writes the map as it is.
     * @returns {Promise<void>}
     */
    async ready() {
        if (this.#settleTimer) {
            clearTimeout(this.#settleTimer);
            this.#settleTimer = null;
            this.#surfaceChanged = false;
            this.#takeDigest();
        }
        await this.#loading;
        while (this.#digesting) await this.#digesting;
    }

    /**
     * Refresh from surface: makes the map again from the digest the Surface map gives now, keeping
     * what the user did to it (painted rock, placed deposits, removed deposits stay removed).
     * @returns {Promise<{before: object}|null>} What it was before (for Undo), or null when nothing changed.
     */
    async refresh() {
        await this.ready();
        if (!this.surface || !this.exists || this.surface.hash === this.madeFrom) return null;
        const before = this.snapshot();
        this.busy = true;
        try {
            const made = await this.#make(this.surface.record, this.#app.uiState.mapSeed, this.file);
            if (!made) return null;
            this.file = { ...this.file, madeFrom: this.surface.hash, madeAt: new Date().toISOString(), seed: this.#app.uiState.mapSeed };
            Object.assign(this, { record: this.surface.record, madeFrom: this.surface.hash, made, changed: true });
            return { before };
        } finally {
            this.busy = false;
        }
    }

    /** The map's state, for Undo (see restore). */
    snapshot() {
        return { file: this.file, record: this.record, madeFrom: this.madeFrom, made: this.made };
    }

    /** Puts the map back as a snapshot had it (Undo and Redo of Refresh from surface). */
    restore(snapshot) {
        Object.assign(this, snapshot, { changed: true });
    }

    /**
     * What a save hands Worlds for this map (see Worlds.save), or null while there is none.
     * @param {{asNew: boolean}} options - Save as gives the map a new id, so its blob goes with it.
     * @returns {Promise<object|null>}
     */
    async saveEntry({ asNew }) {
        await this.ready();
        if (!this.exists) return null;
        const { hash, bytes } = await Blobs.pack(this.record);
        // The blob's hash is the record's (Blobs hashes the same JSON), so the card names what is kept
        if (hash !== this.madeFrom) console.warn("FWMB | The Geology map's digest changed hash on saving; it is kept under its new hash.");
        const changed = this.changed || asNew || !this.mapId;
        const file = GeologyFile.write({ ...this.file, madeFrom: hash });
        return {
            id: asNew ? null : this.mapId,
            type: MAP_TYPES.GEOLOGY,
            data: file,
            changed,
            card: { madeFrom: hash },
            blobs: [{ hash, bytes }],
            page: await this.#page(),
        };
    }

    /** The Surface map's card's digest field: the hash of the digest it gives now, when taken. */
    surfaceCard() {
        return this.surface ? { digest: this.surface.hash } : {};
    }

    /** After a save: the map's id, and nothing left to write. */
    saved(mapId) {
        if (mapId) this.mapId = mapId;
        this.changed = false;
        if (this.worldDatum !== null) this.datum = null;
    }

    /** The rock shares and deposits by kind, or null. */
    get summary() {
        return this.made?.summary ?? null;
    }

    /** Takes the digest the Surface map gives now (one job at a time; the newest request wins). */
    async #takeDigest() {
        if (this.#digesting) {
            this.#digestAgain = true;
            return;
        }
        const generation = this.#generation;
        this.#digesting = this.#digestOnce(generation).finally(() => {
            this.#digesting = null;
            if (this.#digestAgain && generation === this.#generation) {
                this.#digestAgain = false;
                this.#takeDigest();
            }
        });
        await this.#digesting;
    }

    async #digestOnce(generation) {
        const app = this.#app;
        await this.#loading;
        if (generation !== this.#generation || !app.surfaceMade || !app.currentElevationData) return;
        if (this.worldDatum === null) this.datum = app.uiState.seaLevel;
        const input = this.#digestInput();
        const result = await GenerationWorkers.runOne("digest", input, { alone: () => LayerJobs.digest(this.#digestInput()) }).catch((error) => {
            console.warn("FWMB | The surface digest could not be taken:", error);
            return null;
        });
        if (!result || generation !== this.#generation) return;
        const wasStale = this.stale;
        this.surface = result;
        // A world with no Geology map yet gets one, made from this digest, kept with the next save
        if (!this.exists) await this.#makeFirst(generation);
        if (this.stale !== wasStale || !wasStale) app.geologyChanged?.();
    }

    /** The digest job's input: copies of the rasters it reads, the datum, and what the rock reads besides. */
    #digestInput() {
        const app = this.#app;
        const mapData = { mapHeight: app.mapHeight, params: { latTop: app.uiState.latTop, latBottom: app.uiState.latBottom }, world: app.uiState.world ?? null };
        return {
            surface: {
                width: app.mapWidth,
                height: app.mapHeight,
                kmPerPx: effectiveKmPerPx(mapData),
                seaLevel: app.uiState.seaLevel,
                metresPerUnit: FILRODENSWMB.MESH.METRES_PER_UNIT,
                elevation: app.currentElevationData,
                waterMask: app.bufferWaterMask,
                riverMap: app.bufferRiverMap,
                moisture: app.currentMoistureData,
                temperature: app.currentTemperatureData,
            },
            datum: this.worldDatum,
            faults: Geology.faultsOf(app.tectonicFaults),
            plates: app.plateModel ?? null,
        };
    }

    /** Makes the world's first Geology map from the digest just taken. */
    async #makeFirst(generation) {
        const seed = this.#app.uiState.mapSeed;
        this.busy = true;
        try {
            const made = await this.#make(this.surface.record, seed);
            if (!made || generation !== this.#generation) return;
            const file = GeologyFile.create({ madeFrom: this.surface.hash, seed, madeAt: new Date().toISOString() });
            Object.assign(this, { file, record: this.surface.record, madeFrom: this.surface.hash, made, changed: true });
        } finally {
            this.busy = false;
        }
    }

    /**
     * The rock and deposits made from a digest, in the generation worker (or here, where there is
     * none), with the user's deposit edits applied.
     * @returns {Promise<object|null>}
     */
    async #make(record, mapSeed, file = null) {
        const frame = Frame.of({ mapWidth: this.#app.mapWidth, mapHeight: this.#app.mapHeight, world: this.#app.uiState.world ?? null, params: { latTop: this.#app.uiState.latTop, latBottom: this.#app.uiState.latBottom } });
        const input = { record, frame, seed: Geology.seedOf(mapSeed ?? ""), paint: null };
        try {
            const made = await GenerationWorkers.runOne("geology", input, { alone: () => LayerJobs.geology(input) });
            const deposits = Geology.mergeDeposits(made.deposits, file?.deposits ?? {});
            return { ...made, deposits, summary: Geology.summary(made.raster, deposits) };
        } catch (error) {
            console.warn("FWMB | The Geology map could not be made:", error);
            return null;
        }
    }

    /** The map's readable page (Foundry's journal): its rock shares and its deposits by kind. */
    async #page() {
        const { i18n } = platform;
        const summary = this.summary;
        if (!summary || !platform.templates?.render) return null;
        const lang = i18n.lang;
        const rocks = Object.entries(summary.shares).map(([rock, share]) => ({ name: i18n.localize(`FILRODENSWMB.UI.Rock.${rock}`), share: share.toLocaleString(lang) }));
        const kinds = Object.entries(summary.kinds).map(([kind, count]) => ({ name: i18n.localize(`FILRODENSWMB.UI.Deposit.${kind}`), count: count.toLocaleString(lang) }));
        const html = await platform.templates.render(PAGE_TEMPLATE, { rocks, kinds, deposits: summary.deposits.toLocaleString(lang) });
        return { name: i18n.localize("FILRODENSWMB.UI.LayerGeologyFull"), html };
    }
}
