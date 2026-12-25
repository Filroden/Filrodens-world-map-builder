import { MAP_TYPES, WorldRecord } from "../../../kernel/worlds/WorldRecord.js";
import { platform } from "../../../platform/index.js";
import { AerialFile } from "./AerialFile.js";
import { AerialMap } from "./AerialMap.js";
import { Frame } from "./Frame.js";
import { Islands } from "./Islands.js";
import { LayerLoad } from "./LayerLoad.js";

/**
 * The open world's Aerial map (Layers 4), as the studio holds it (`app.aerial`): one per world at
 * most (plan §3a), the saved one removed since the world was last saved, which that save deletes,
 * and one whose file can't be read, left out and kept as it is in the store (FA2), as the
 * Underground maps' holder keeps theirs (UndergroundMaps).
 *
 * **Opening a world** reads its file beside the Surface map's opening; its terrain is made the
 * first time it is shown (MapStudio#showTerrainMap), so nothing of it waits on the Surface map.
 */
export class AerialMaps {
    /** @param {object} app - The studio (MapStudio). */
    constructor(app) {
        this.#app = app;
        this.reset();
    }

    #app;
    #loads = new LayerLoad();

    /** Forgets everything: no world, or another world, is open. */
    reset() {
        this.#loads.reset();
        /** The world's Aerial map, or null. */
        this.map = null;
        /** The saved id of one removed since the last save, or null. */
        this.removedId = null;
        /** One whose saved file can't be read (FA2): `{mapId, name, band, reason, version}`, or null. */
        this.leftOut = null;
    }

    /** The saved ids removed since the last save (MapKinds, `removed`). */
    get removed() {
        return this.removedId ? [this.removedId] : [];
    }

    /** It, made, or null. */
    get made() {
        return this.map?.exists ? this.map : null;
    }

    /** It by its id in the open world (its saved id, or its type before its first save), or null. */
    find(id) {
        const map = this.map;
        return map && id && (map.id === id || map.mapId === id || id === MAP_TYPES.AERIAL) ? map : null;
    }

    /** Whether it has changes a save must write, or was removed. */
    get changed() {
        return !!this.removedId || !!this.map?.changed;
    }

    /**
     * Opens a saved world's Aerial map: its file read. One whose file can't be read is left out
     * (kept as it is in the store until the world is next saved, which keeps every map it doesn't
     * hand over).
     * @param {object|null} world
     * @returns {Promise<void>}
     */
    open(world) {
        this.reset();
        return this.#loads.start((generation) => this.#load(world, generation));
    }

    async #load(world, generation) {
        const card = WorldRecord.orderedMaps(world).find((map) => map.type === MAP_TYPES.AERIAL);
        if (!card) return;
        const checked = await LayerLoad.read(card.id, (data) => AerialFile.check(data));
        if (this.#loads.gone(generation)) return;
        if (!checked.file) {
            console.warn("FWMB | The Aerial map's file can't be read, so it is left out and kept as it is.");
            this.leftOut = { mapId: card.id, name: card.name ?? "", band: WorldRecord.skyBand(card.sky), reason: checked.refused, version: checked.version ?? null };
            platform.notify?.warn?.(platform.i18n.format("FILRODENSWMB.UI.AerialLeftOutNotify", { map: `“${AerialFile.names(this.leftOut, (key, values) => platform.i18n.format(key, values)).full}”` }));
            return;
        }
        this.map = new AerialMap(this.#app, { file: checked.file, mapId: card.id });
        this.#app.aerialChanged?.();
    }

    /** Waits for the opening and for it being made, so a save writes it as it is. */
    async ready() {
        await this.#loads.done;
        while (this.map?.busy) await new Promise((resolve) => setTimeout(resolve, 20));
    }

    /**
     * Why an Aerial map can't be added, or null when it can: the world has one (made or left out),
     * is regional (its sky is carried from its parent, 4b), or has no Surface map to make it from.
     * @returns {"exists"|"regional"|"surface"|null}
     */
    addRefusal() {
        if (this.map || this.leftOut) return "exists";
        if (this.#app.uiState?.world?.zoom > 1 || this.#app.uiState?.isRegional) return "regional";
        if (!this.#app.surfaceMade) return "surface";
        return null;
    }

    /** The band Add a map… offers: above the Surface map's highest ground (Ken's answer 4). */
    nextBand() {
        return AerialMap.bandFor(this.#app.geology?.surface?.record ?? null);
    }

    /**
     * Adds the Aerial map (Add a map…): named if given, with its band, its own settings the Surface
     * map's (AerialMap.ownFor), its islands made from its defaults and the digest the Surface map
     * gives now. Marks nothing saved: the next save writes it.
     * @param {{name?: string, band?: {base: number, top: number}}} options
     * @returns {Promise<AerialMap|null>}
     */
    async add({ name = "", band = null } = {}) {
        if (this.addRefusal()) return null;
        await this.#app.geology?.ready?.();
        const surface = this.#app.geology?.surface;
        if (!surface) return null;
        return this.#made(null, { name, band: band ?? this.nextBand() }, surface);
    }

    /**
     * Make the Aerial map again… once the user has said yes (FA2): a left-out map made anew from the
     * surface as it is now, with its card's name and band and none of its own edits, under its saved
     * id, so the next save writes it over the old file.
     */
    async remake(mapId) {
        const held = this.leftOut;
        if (!held || held.mapId !== mapId) return null;
        await this.#app.geology?.ready?.();
        const surface = this.#app.geology?.surface;
        if (!surface) return null;
        const map = this.#made(mapId, { name: held.name, band: held.band ?? this.nextBand() }, surface);
        if (map) this.leftOut = null;
        return map;
    }

    #made(mapId, { name, band }, surface) {
        const world = this.#app.worldState ?? this.#app.uiState;
        const seed = AerialFile.seedFor(world.mapSeed);
        const frame = Frame.of({ mapWidth: this.#app.mapWidth, mapHeight: this.#app.mapHeight, world: world.world ?? null });
        const file = AerialFile.create({ name, seed, band, own: AerialMap.ownFor(world, seed), settings: Islands.defaultsFor(frame) });
        if (!file) return null;
        const map = new AerialMap(this.#app, { file, mapId });
        if (!map.make(surface)) return null;
        this.map = map;
        return map;
    }

    /**
     * Removes it (Remove map…, once confirmed): gone from the open world now, and from the store at
     * the next save (closing without saving keeps it). Can't be undone. One left out is removed by
     * its saved id the same way, its file never read.
     * @param {string} id
     * @returns {AerialMap|object|null} What was removed.
     */
    remove(id) {
        if (this.leftOut && this.leftOut.mapId === id) {
            const held = this.leftOut;
            this.leftOut = null;
            this.removedId = held.mapId;
            return held;
        }
        const map = this.find(id);
        if (!map) return null;
        this.map = null;
        if (map.mapId) this.removedId = map.mapId;
        return map;
    }

    /** After a save: the one removed is gone from the store too. */
    saved() {
        this.removedId = null;
    }
}
