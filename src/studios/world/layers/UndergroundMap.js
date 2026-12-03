import { MAP_TYPES } from "../../../kernel/worlds/WorldRecord.js";
import { platform } from "../../../platform/index.js";
import { GenerationWorkers } from "../tools/GenerationWorkers.js";
import { Digest } from "./Digest.js";
import { Frame } from "./Frame.js";
import { LayerJobs } from "./LayerJobs.js";
import { Realm } from "./Realm.js";
import { UndergroundFile } from "./UndergroundFile.js";
import { UndergroundFloor } from "./UndergroundFloor.js";

/** How strongly the surface shows beneath the caverns, at first (Show the surface's opacity; board Sb4). */
const DEFAULT_SURFACE_OPACITY = 0.35;
/** The Underground map's readable page in Foundry's journal. */
const PAGE_TEMPLATE = "modules/filrodens-world-map-builder/templates/world/journal-underground.hbs";

/**
 * One of the open world's Underground maps (Sub B2a2), as the studio holds it: its saved file, with
 * its network (its caverns and tunnels, see Realm), and the cavern under each pixel of the world's
 * frame (its mask), made from the network as the map opens.
 *
 * **Made from the surface, then left alone.** The network is made from the Surface map's digest
 * (the one the Geology map takes, see GeologyMap) and saved whole in the map's file, so its caverns
 * never move until **Refresh from surface** (the digest as it is now, the same band and settings)
 * or **Remake caverns** (a new band, setting or seed). It is out of date when the digest the
 * Surface map gives now differs from the one it was made from. Each of those is one step of the
 * map's own undo history (see GeologyHistory, whose refresh step it shares), kept apart from the
 * Surface map's and the Geology map's.
 *
 * **A regional world** carries its parent's network from the cut (a network is built over a root
 * world, so every crop finds the same caverns): its file names no digest, so it is never out of date
 * by its own surface, and it is neither refreshed nor remade here. Cut again… brings its parent's.
 */
export class UndergroundMap {
    /**
     * @param {object} app - The studio (MapStudio).
     * @param {{file: object, mapId?: string|null}} options
     */
    constructor(app, { file, mapId = null }) {
        this.#app = app;
        /** The saved map's id, or null before its first save. */
        this.mapId = mapId;
        /** Its file (see UndergroundFile). */
        this.file = file;
        /** The cavern under each pixel (its index in the network, or -1 for rock), once made. */
        this.mask = null;
        /** Whether the map has changes a save must write. */
        this.changed = !mapId;
        /** Whether its network or mask is being made now. */
        this.busy = false;
        /** Its own undo steps and those undone (see GeologyHistory). */
        this.history = [];
        this.redo = [];
        /**
         * What it shows for the session: its own parts (Show's Caverns, Dark water and Tunnels; Sub
         * B2a2b2a), and the surface beneath it at an opacity (a guide only).
         */
        this.view = { caverns: true, water: true, tunnels: true, surface: true, opacity: DEFAULT_SURFACE_OPACITY };
        /** Raised whenever what it draws changes, so its picture and thumbnail are drawn again. */
        this.stamp = 0;
        /** Its thumbnail as last drawn, by stamp (see thumbnail). */
        this.drawnThumbnail = null;
        /**
         * Map setup's changes not made yet (its band, settings and seed), held until Remake caverns…
         * makes them, so several can be changed first (Ken, 2026-12-02); never saved.
         */
        this.draft = {};
    }

    /** What the file would be with Map setup's draft (see draft): the band, settings and seed shown. */
    get drafted() {
        const draft = this.draft;
        return { band: draft.band ?? this.file.band, settings: { ...this.file.settings, ...(draft.settings ?? {}) }, seed: draft.seed ?? this.file.seed };
    }

    /** Whether the draft differs from the map as made (Remake caverns… is on). */
    get drafting() {
        const now = this.drafted;
        return JSON.stringify([now.band, now.settings, now.seed]) !== JSON.stringify([this.file.band, this.file.settings, this.file.seed]);
    }

    /**
     * Changes the draft: a band, settings or a seed; a value the map already has is dropped from it.
     * @param {{band?: object, settings?: object, seed?: string}} changes
     */
    redraft(changes) {
        const next = { ...this.draft, ...changes, settings: { ...(this.draft.settings ?? {}), ...(changes.settings ?? {}) } };
        const draft = {};
        if (next.band && JSON.stringify(next.band) !== JSON.stringify(this.file.band)) draft.band = next.band;
        const settings = Object.fromEntries(Object.entries(next.settings).filter(([key, value]) => value !== this.file.settings[key]));
        if (Object.keys(settings).length) draft.settings = settings;
        if (next.seed !== undefined && next.seed !== this.file.seed) draft.seed = next.seed;
        this.draft = draft;
    }

    #app;
    /** Its floor as last made, with the mask and network it was made from (see floor). */
    #floor = null;

    /**
     * Its floor at the world's frame (see UndergroundFloor): what lies at each pixel and how far it
     * is from the cavern's wall, made once for each mask. A dry cavern made before its network kept
     * the seepage above it reads it from the digest the Surface map gives now.
     * @returns {object|null} Null while the map is not made.
     */
    floor() {
        if (!this.exists) return null;
        const kept = this.#floor;
        if (kept?.mask === this.mask && kept.network === this.network) return kept.floor;
        const { width, height } = this.frame();
        const floor = UndergroundFloor.of({ mask: this.mask, network: this.network, width, height, moistureOf: this.#moistureNow() });
        this.#floor = { mask: this.mask, network: this.network, floor };
        return floor;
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
     * ("underground-1"), which never changes as other maps are added or removed (B2a1 §3: never
     * from Math.random, which the checks seed).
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

    /** Its network, or null while it is not made. */
    get network() {
        return this.file.network;
    }

    /** Whether it is made: its network, and its mask at the world's frame. */
    get exists() {
        return !!this.file.network && !!this.mask;
    }

    /** Whether its network is its parent's, carried by the cut (a regional world's): never refreshed or remade here. */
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

    /**
     * Makes its mask from the network it holds (opening a saved map, or a regional world's carried
     * one); a file with no network that can be read is made again from the surface as it is now.
     * @returns {Promise<boolean>} Whether it is made.
     */
    async load() {
        if (this.file.network) return this.#run({ network: this.file.network });
        const surface = this.#app.geology?.surface;
        if (!surface || !this.makeable) return false;
        console.warn("FWMB | An Underground map's saved caverns can't be read, so they are made again from the Surface map.");
        const made = await this.make(surface);
        if (made) this.changed = true;
        return made;
    }

    /**
     * Makes its network from a digest (the one the Surface map gives now), with its band, settings
     * and seed, and its mask with it.
     * @param {{record: object, hash: string}} surface
     * @returns {Promise<boolean>} Whether it was made.
     */
    async make(surface) {
        const file = this.file;
        const made = await this.#run({ record: surface.record, band: file.band, seed: file.seed, settings: file.settings });
        if (!made) return false;
        this.file = { ...this.file, madeFrom: surface.hash, madeAt: new Date().toISOString() };
        return true;
    }

    /** Runs the network job (in the generation worker, or here where there is none), keeping what it made. */
    async #run(input) {
        const frame = this.frame();
        const job = { ...input, frame };
        this.busy = true;
        try {
            const result = await GenerationWorkers.runOne("network", job, { alone: () => LayerJobs.network(job) });
            this.file = { ...this.file, network: result.network };
            this.mask = result.mask;
            this.stamp++;
            return true;
        } catch (error) {
            console.warn("FWMB | An Underground map could not be made:", error);
            return false;
        } finally {
            this.busy = false;
        }
    }

    /**
     * Refresh from surface: its network made again from the digest the Surface map gives now, with
     * the same band, settings and seed.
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
     * Remake caverns: a new band, setting or seed (or a new name, which remakes nothing), the
     * network made again from the digest the Surface map gives now.
     * @param {{name?: string, band?: object, settings?: object, seed?: string}} changes
     * @returns {Promise<{before: object}|null>} What it was before (for Undo), or null when nothing changed.
     */
    async remake(changes) {
        const before = this.snapshot();
        const next = UndergroundFile.read({ ...this.file, ...changes, settings: { ...this.file.settings, ...(changes.settings ?? {}) } });
        if (!next) return null;
        const remakes = JSON.stringify([next.band, next.settings, next.seed]) !== JSON.stringify([this.file.band, this.file.settings, this.file.seed]);
        if (!remakes && next.name === this.file.name) return null;
        if (!remakes) {
            this.file = { ...this.file, name: next.name };
            this.changed = true;
            this.stamp++;
            return { before };
        }
        const surface = this.#app.geology?.surface;
        if (!surface || this.carried || !this.makeable) return null;
        this.file = { ...this.file, name: next.name, band: next.band, settings: next.settings, seed: next.seed };
        if (!(await this.make(surface))) {
            this.restore(before);
            return null;
        }
        // Made: nothing is left to remake
        this.draft = {};
        this.changed = true;
        return { before };
    }

    /** The map's state, for Undo (see restore). */
    snapshot() {
        return { file: this.file, mask: this.mask };
    }

    /** Puts the map back as a snapshot had it (Undo and Redo of Refresh from surface and Remake caverns). */
    restore(snapshot) {
        this.file = snapshot.file;
        this.mask = snapshot.mask;
        this.changed = true;
        this.stamp++;
    }

    /** What it holds, for Map setup and its page: caverns by kind, tunnels by class, and the share of the map open floor. */
    get summary() {
        const network = this.file.network;
        if (!network) return null;
        const kinds = { cavern: 0, lake: 0, sea: 0 };
        for (const node of network.nodes) kinds[node.kind]++;
        const tunnels = { main: 0, side: 0 };
        for (const tunnel of network.tunnels) tunnels[tunnel.class]++;
        let open = 0;
        for (const cavern of this.mask ?? []) if (cavern >= 0) open++;
        return { caverns: network.nodes.length, kinds, tunnels, openShare: this.mask?.length ? open / this.mask.length : 0, networks: Realm.components(network) };
    }

    /**
     * What a save hands Worlds for this map (see Worlds.save).
     * @param {{asNew: boolean, thumbnail?: string|null}} options - Save as gives the map a new id.
     * @returns {Promise<object>}
     */
    async saveEntry({ asNew, thumbnail = null }) {
        const file = UndergroundFile.write(this.file);
        const card = { number: file.number, band: file.band, ...(file.name ? { name: file.name } : {}), ...(file.madeFrom ? { madeFrom: file.madeFrom } : {}), ...(thumbnail ? { thumbnail } : {}) };
        return {
            id: asNew ? null : this.mapId,
            type: MAP_TYPES.UNDERGROUND,
            data: file,
            changed: this.changed || asNew || !this.mapId,
            card,
            blobs: [],
            page: await this.#page(),
        };
    }

    /** After a save: its id, and nothing left to write. */
    saved(mapId) {
        if (mapId) this.mapId = mapId;
        this.changed = false;
    }

    /** The map's readable page (Foundry's journal): its band, its caverns by kind and its tunnels. */
    async #page() {
        const { i18n } = platform;
        const summary = this.summary;
        if (!summary || !platform.templates?.render) return null;
        const lang = i18n.lang;
        const number = (value) => value.toLocaleString(lang);
        const html = await platform.templates.render(PAGE_TEMPLATE, {
            band: i18n.format("FILRODENSWMB.UI.UndergroundBandValue", { top: number(this.file.band.top), bottom: number(this.file.band.bottom) }),
            caverns: number(summary.kinds.cavern),
            lakes: number(summary.kinds.lake),
            seas: number(summary.kinds.sea),
            tunnels: i18n.format("FILRODENSWMB.UI.UndergroundTunnelsValue", { main: number(summary.tunnels.main), side: number(summary.tunnels.side) }),
        });
        return { name: this.names.full, html };
    }
}
