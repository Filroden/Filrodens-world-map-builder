import { BAND_LIMITS, MAP_TYPES, MAX_UNDERGROUND, WorldRecord } from "../../../kernel/worlds/WorldRecord.js";
import { platform } from "../../../platform/index.js";
import { Frame } from "./Frame.js";
import { UndergroundFile } from "./UndergroundFile.js";
import { UndergroundMap } from "./UndergroundMap.js";
import { LayerLoad } from "./LayerLoad.js";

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
    /** Its opening's load and generation (see LayerLoad). */
    #loads = new LayerLoad();

    /** Forgets everything: no world, or another world, is open. */
    reset() {
        this.#loads.reset();
        /** The world's Underground maps, in no order (see ordered). */
        this.maps = [];
        /** The saved ids of those removed since the last save. */
        this.removed = [];
        /**
         * Those whose saved file can't be read (FA2): each `{mapId, number, name, band, reason,
         * version}` from its card in the world record, its reason "newer" (saved by a newer version
         * of the module) or "unreadable". Kept in the store as they are, never made or saved over
         * until the user chooses Make the Underground map again… (see remake); their numbers and
         * bands stay taken, and their links kept.
         */
        this.leftOut = [];
    }

    /** A left-out map by its saved id, or null. */
    leftOutMap(mapId) {
        return (mapId && this.leftOut.find((map) => map.mapId === mapId)) || null;
    }

    /** Every band the world holds, made or left out, each `{id, band, number}` (the open id of a made map, the saved id of one left out). */
    get bands() {
        return [...this.maps.map((map) => ({ id: map.id, band: map.band, number: map.number })), ...this.leftOut.map((map) => ({ id: map.mapId, band: map.band, number: map.number }))].sort((a, b) => a.band.top - b.band.top || a.number - b.number);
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
        return this.#loads.start((generation) => this.#load(world, generation));
    }

    async #load(world, generation) {
        const cards = WorldRecord.orderedMaps(world).filter((map) => map.type === MAP_TYPES.UNDERGROUND);
        for (const card of cards) {
            const checked = await LayerLoad.read(card.id, (data) => UndergroundFile.check(data));
            if (this.#loads.gone(generation)) return;
            if (!checked.file) {
                console.warn("FWMB | An Underground map's file can't be read, so it is left out and kept as it is.");
                // Its card names its number and band (a card without them can't be made again, so it is left as it is)
                const band = WorldRecord.band(card.band);
                if (band && Number.isInteger(card.number)) {
                    const held = { mapId: card.id, number: card.number, name: card.name ?? "", band, reason: checked.refused, version: checked.version ?? null };
                    this.leftOut.push(held);
                    const name = UndergroundFile.names(held, (key, values) => platform.i18n.format(key, values)).full;
                    platform.notify?.warn?.(platform.i18n.format("FILRODENSWMB.UI.UndergroundLeftOutNotify", { map: `“${name}”` }));
                }
                continue;
            }
            const file = checked.file;
            const map = new UndergroundMap(this.#app, { file, mapId: card.id });
            this.maps.push(map);
        }
        // The masks once the Surface map's frame is read (the store's read above is awaited first).
        // A map made again from the surface (its file in B2a2's shape) waits for the digest the
        // Surface map gives, taken once the Surface map is read (Sub B2b1)
        for (const map of [...this.maps]) {
            if (!map.hasRecords && !(await this.#digestReady(generation))) continue;
            const made = await map.load();
            if (this.#loads.gone(generation)) return;
            // Each in the layer switcher as soon as it is made, not when the last is
            if (made) this.#app.undergroundChanged?.();
        }
        this.#app.undergroundChanged?.();
    }

    /** How long an opening waits for the Surface map's digest before leaving a map unmade, in ms. */
    static #DIGEST_WAIT_MS = 120000;

    /**
     * Waits for the digest the Surface map gives (the Geology map takes it as the world opens),
     * for a map to be made from. False when the opening was overtaken or none came in time.
     */
    async #digestReady(generation) {
        const geology = this.#app.geology;
        for (let waited = 0; waited < UndergroundMaps.#DIGEST_WAIT_MS; waited += 250) {
            if (this.#loads.gone(generation)) return false;
            await geology?.ready?.();
            if (geology?.surface) return true;
            await new Promise((resolve) => setTimeout(resolve, 250));
        }
        return false;
    }

    /** Waits for the opening and any map being made, so a save writes them as they are. */
    async ready() {
        await this.#loads.done;
        while (this.maps.some((map) => map.busy)) await new Promise((resolve) => setTimeout(resolve, 20));
    }

    /** The lowest number no Underground map of the world has (kept when others are added or removed; plan §4). */
    nextNumber() {
        const taken = new Set(this.bands.map((map) => map.number));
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
        const deepest = this.bands.reduce((low, map) => (!low || map.band.bottom > low.bottom ? map.band : low), null);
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
        return WorldRecord.freeBands(this.bands.filter((map) => map.id !== exceptId).map((map) => map.band));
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
        // A left-out map's band is taken too (FA2), named by its card's name or number
        const other = this.bands.find((map) => map.id !== exceptId && WorldRecord.bandsOverlap(checked, map.band));
        if (!other) return null;
        return { reason: "overlap", map: this.find(other.id) ?? { names: UndergroundFile.names(this.leftOutMap(other.id), (key, values) => platform.i18n.format(key, values)) } };
    }

    /** The world's seed (the Surface map's), whichever map is in view: the Aerial map has its own (MapSettings). */
    get #worldSeed() {
        return (this.#app.worldState ?? this.#app.uiState).mapSeed;
    }

    /** A new Underground map's settings in this world (UndergroundFile.defaultsFor), which a double-click returns Map setup's sliders to. */
    defaults() {
        const app = this.#app;
        const { latTop, latBottom, world } = app.uiState ?? {};
        return UndergroundFile.defaultsFor(Frame.of({ mapWidth: app.mapWidth, mapHeight: app.mapHeight, world: world ?? null, params: { latTop, latBottom } }));
    }

    /**
     * Adds an Underground map (Add a map…): numbered, named if given, with its band, its network
     * made from the digest the Surface map gives now, its caverns sized to the world
     * (UndergroundFile.defaultsFor) but for any settings given. Marks nothing saved: the next save
     * writes it.
     * @param {{name?: string, band: {top: number, bottom: number}, settings?: object}} options
     * @returns {Promise<UndergroundMap|null>} The map, or null when it can't be made.
     */
    async add({ name = "", band, settings = {} }) {
        const number = this.nextNumber();
        if (!number || this.bandRefusal(band)) return null;
        await this.#app.geology?.ready?.();
        const surface = this.#app.geology?.surface;
        if (!surface) return null;
        const file = UndergroundFile.create({ number, name, seed: UndergroundFile.seedFor(this.#worldSeed, number), band, settings: { ...this.defaults(), ...settings } });
        if (!file) return null;
        const map = new UndergroundMap(this.#app, { file });
        if (!map.makeable || !(await map.make(surface))) return null;
        this.maps.push(map);
        return map;
    }

    /**
     * Make the Underground map again… once the user has said yes (FA2): a left-out map made anew
     * from the surface as it is now, with its card's number, name and band and none of its own
     * edits, under its saved id, so the next save writes it over the old file.
     * @param {string} mapId - Its saved id.
     * @returns {Promise<UndergroundMap|null>} The map, or null when it can't be made.
     */
    async remake(mapId) {
        const held = this.leftOutMap(mapId);
        if (!held) return null;
        await this.#app.geology?.ready?.();
        const surface = this.#app.geology?.surface;
        if (!surface) return null;
        const file = UndergroundFile.create({ number: held.number, name: held.name, seed: UndergroundFile.seedFor(this.#worldSeed, held.number), band: held.band, settings: this.defaults() });
        if (!file) return null;
        const map = new UndergroundMap(this.#app, { file, mapId });
        if (!map.makeable || !(await map.make(surface))) return null;
        this.leftOut = this.leftOut.filter((each) => each !== held);
        this.maps.push(map);
        return map;
    }

    /**
     * Removes one (Remove…, once confirmed): gone from the open world now, and from the store at
     * the next save (closing without saving keeps it). Can't be undone. A map left out (FA4b, §8
     * question 6) is removed by its saved id the same way, its file never read.
     * @param {string} id
     * @returns {UndergroundMap|object|null} The map removed (a left-out one's entry in leftOut).
     */
    remove(id) {
        const held = this.find(id) ? null : this.leftOutMap(id);
        if (held) {
            this.leftOut = this.leftOut.filter((each) => each !== held);
            this.removed.push(held.mapId);
            return held;
        }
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
     * The files a regional world cut from this one takes (Sub B2b1): each map's records, carried. Its
     * caverns are root-world records, so those whose outline meets the crop are taken whole (the
     * crop draws them in finer detail through their fracture); its tunnels are traced again on the
     * crop's own band mesh (made from the map's seed in the crop's frame), each along its drawn line
     * with its meander at the crop's zoom, so a carried tunnel keeps its winding (Y6), a tunnel
     * leaving the crop cut at its edge as roads are. No digest named, so it is never out of date by
     * the regional world's own surface (plan §3, question 6).
     * @param {object} crop - The regional map's data: its size, world (zoom and origin) and latitudes.
     * @returns {object[]}
     */
    filesForCut(crop) {
        return this.ordered.filter((map) => map.exists).map((map) => map.fileForCut(crop));
    }
}
