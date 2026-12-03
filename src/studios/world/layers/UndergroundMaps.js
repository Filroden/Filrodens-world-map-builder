import { BAND_LIMITS, MAP_TYPES, MAX_UNDERGROUND, WorldRecord } from "../../../kernel/worlds/WorldRecord.js";
import { platform } from "../../../platform/index.js";
import { UndergroundFile } from "./UndergroundFile.js";
import { UndergroundMap } from "./UndergroundMap.js";

/** The first Underground map's band, km below the datum (the prototype's; board Sb1b). */
const FIRST_BAND = Object.freeze({ top: 0.5, bottom: 2 });

/**
 * The open world's Underground maps (Sub B2a2): each one an UndergroundMap, listed by depth (the
 * top band first), and the saved ones removed since the world was last saved, which that save
 * deletes. A world holds as many as the user adds (MAX_UNDERGROUND at most), their bands never
 * overlapping (plan §3, question 4).
 *
 * **Opening a world** reads each one's file and makes its mask from the network saved in it (in
 * the generation worker), beside the Surface map's opening; nothing of it is awaited before the
 * Surface map's frame is read, so each mask is made at the world's frame (as GeologyMap's opening).
 */
export class UndergroundMaps {
    /** @param {object} app - The studio (MapStudio). */
    constructor(app) {
        this.#app = app;
        this.reset();
    }

    #app;
    /** What the opening is still loading, its promise. */
    #loading = null;
    /** Bumped by reset, so a load finishing for a world since closed is dropped. */
    #generation = 0;

    /** Forgets everything: no world, or another world, is open. */
    reset() {
        this.#generation++;
        this.#loading = null;
        /** The world's Underground maps, in no order (see ordered). */
        this.maps = [];
        /** The saved ids of those removed since the last save. */
        this.removed = [];
    }

    /** Its Underground maps by depth, the top band first, then by number. */
    get ordered() {
        return [...this.maps].sort((a, b) => a.band.top - b.band.top || a.number - b.number);
    }

    /** Those made (each with its mask), by depth: what the layer switcher lists. */
    get made() {
        return this.ordered.filter((map) => map.exists);
    }

    /** One of them by its id in the open world (its saved id, or its unsaved one; see UndergroundMap.id), or null. */
    find(id) {
        return (id && this.maps.find((map) => map.id === id || (map.mapId && map.mapId === id))) || null;
    }

    /** Whether any of them has changes a save must write, or one was removed. */
    get changed() {
        return this.removed.length > 0 || this.maps.some((map) => map.changed);
    }

    /**
     * Opens a saved world's Underground maps: each file read and its mask made. One whose file
     * can't be read is left out (and kept as it is in the store until the world is next saved,
     * which keeps every map it doesn't hand over).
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
        const cards = WorldRecord.orderedMaps(world).filter((map) => map.type === MAP_TYPES.UNDERGROUND);
        for (const card of cards) {
            const file = UndergroundFile.read(await platform.store.loadMapData(card.id));
            if (generation !== this.#generation) return;
            if (!file) {
                console.warn("FWMB | An Underground map's file can't be read, so it is left out.");
                continue;
            }
            const map = new UndergroundMap(this.#app, { file, mapId: card.id });
            this.maps.push(map);
        }
        // The masks once the Surface map's frame is read (the store's read above is awaited first)
        for (const map of [...this.maps]) {
            await map.load();
            if (generation !== this.#generation) return;
        }
        this.#app.undergroundChanged?.();
    }

    /** Waits for the opening and any map being made, so a save writes them as they are. */
    async ready() {
        await this.#loading;
        while (this.maps.some((map) => map.busy)) await new Promise((resolve) => setTimeout(resolve, 20));
    }

    /** The lowest number no Underground map of the world has (kept when others are added or removed; plan §4). */
    nextNumber() {
        const taken = new Set(this.maps.map((map) => map.number));
        for (let number = 1; number <= MAX_UNDERGROUND; number++) if (!taken.has(number)) return number;
        return null;
    }

    /**
     * The band Add a map… offers: the first map's 0.5 to 2 km; then the next below the deepest, as
     * thick as it, as far as the deepest a band may go (plan §3, question 4); null when there is no
     * room left below.
     * @returns {{top: number, bottom: number}|null}
     */
    nextBand() {
        const deepest = this.ordered.reduce((low, map) => (!low || map.band.bottom > low.bottom ? map.band : low), null);
        if (!deepest) return { ...FIRST_BAND };
        const thick = deepest.bottom - deepest.top;
        const top = deepest.bottom;
        if (top + BAND_LIMITS.MIN_KM <= BAND_LIMITS.BOTTOM_KM + 1e-6) return { top, bottom: Math.min(BAND_LIMITS.BOTTOM_KM, Math.round((top + thick) * 1000) / 1000) };
        // No room below the deepest (Sub B2a2b1): the first free depth above it, as thick as the
        // deepest where it fits, else the whole of it
        const slot = this.freeSlots().find((gap) => gap.usable);
        if (!slot) return null;
        return { top: slot.top, bottom: Math.min(slot.bottom, Math.round((slot.top + thick) * 1000) / 1000) };
    }

    /**
     * The free depths between the world's bands (WorldRecord.freeBands), the depth gauge's slots
     * (Sub B2a2b1): in Map setup a map's own band is free for itself, so the depths either side of
     * it are one slot.
     * @param {string|null} [exceptId] - The map whose own band counts as free.
     * @returns {{top: number, bottom: number, usable: boolean}[]}
     */
    freeSlots(exceptId = null) {
        return WorldRecord.freeBands(this.maps.filter((map) => map.id !== exceptId).map((map) => map.band));
    }

    /**
     * Why a band can't be given to a map, or null when it can: outside the limits or too thin, or
     * overlapping another of the world's maps (named).
     * @param {{top: number, bottom: number}} band
     * @param {string|null} [exceptId] - The map being changed, which its own band doesn't overlap.
     * @returns {{reason: "limits"|"overlap", map?: UndergroundMap}|null}
     */
    bandRefusal(band, exceptId = null) {
        const checked = WorldRecord.band(band);
        if (!checked) return { reason: "limits" };
        const other = this.ordered.find((map) => map.id !== exceptId && WorldRecord.bandsOverlap(checked, map.band));
        return other ? { reason: "overlap", map: other } : null;
    }

    /**
     * Adds an Underground map (Add a map…): numbered, named if given, with its band, its network
     * made from the digest the Surface map gives now. Marks nothing saved: the next save writes it.
     * @param {{name?: string, band: {top: number, bottom: number}}} options
     * @returns {Promise<UndergroundMap|null>} The map, or null when it can't be made.
     */
    async add({ name = "", band }) {
        const number = this.nextNumber();
        if (!number || this.bandRefusal(band)) return null;
        await this.#app.geology?.ready?.();
        const surface = this.#app.geology?.surface;
        if (!surface) return null;
        const file = UndergroundFile.create({ number, name, seed: UndergroundFile.seedFor(this.#app.uiState.mapSeed, number), band });
        if (!file) return null;
        const map = new UndergroundMap(this.#app, { file });
        if (!map.makeable || !(await map.make(surface))) return null;
        this.maps.push(map);
        return map;
    }

    /**
     * Removes one (Remove…, once confirmed): gone from the open world now, and from the store at
     * the next save (closing without saving keeps it). Can't be undone.
     * @param {string} id
     * @returns {UndergroundMap|null} The map removed.
     */
    remove(id) {
        const map = this.find(id);
        if (!map) return null;
        this.maps = this.maps.filter((each) => each !== map);
        if (map.mapId) this.removed.push(map.mapId);
        return map;
    }

    /**
     * What a save hands Worlds for each of them, by depth (see UndergroundMap.saveEntry).
     * @param {{asNew: boolean, thumbnail: function(UndergroundMap): (string|null)}} options
     * @returns {Promise<object[]>}
     */
    async saveEntries({ asNew, thumbnail }) {
        await this.ready();
        const entries = [];
        for (const map of this.ordered) if (map.network) entries.push({ map, entry: await map.saveEntry({ asNew, thumbnail: thumbnail(map) }) });
        return entries;
    }

    /** After a save: those removed are gone from the store too. */
    saved() {
        this.removed = [];
    }

    /**
     * The files a regional world cut from this one takes (plan §6.3): each map's network whole,
     * with its number, name, band, settings and seed, and no digest named, so it is carried.
     * @returns {object[]}
     */
    filesForCut() {
        return this.ordered.filter((map) => map.network).map((map) => UndergroundFile.write({ ...map.file, madeFrom: null, madeAt: null }));
    }
}
