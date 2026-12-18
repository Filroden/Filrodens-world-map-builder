import { MAP_TYPES, WorldRecord } from "../../../kernel/worlds/WorldRecord.js";
import { Worlds } from "../../../kernel/worlds/Worlds.js";
import { platform } from "../../../platform/index.js";
import { AerialFile } from "./AerialFile.js";
import { LayerFile } from "./LayerFile.js";

/**
 * A world's Aerial map leaving and arriving with its world (Layers 4): in a world file (Export JSON
 * and Import) and in a backup (Back up all and Restore), in the shape every layer map's transfer has
 * (FA4b; see MapKinds, `transfer`). It travels as its file alone (no blob: its climate beneath is in
 * it). On arrival its file is read with every check AerialFile makes; one that can't be read is
 * carried as it came, so it is left out there as it was here (FA2).
 */
export class AerialTransfer {
    /**
     * A saved world's Aerial map as it leaves: its file, or, left out, its stored file and card carried.
     * @param {object|null} world
     * @returns {Promise<Array<{file: object, card?: object, carried?: boolean, blobs: Array}>>}
     */
    static async gather(world) {
        const card = WorldRecord.orderedMaps(world).find((map) => map.type === MAP_TYPES.AERIAL);
        if (!card) return [];
        const raw = await platform.store.loadMapData(card.id);
        const checked = AerialFile.check(raw);
        // As it is written (its climate's bytes as text), so it leaves as JSON whole (Ken's 4b tests: a typed array went out as an object of numbers)
        if (checked.file) return [{ file: AerialFile.write(checked.file), blobs: [] }];
        return raw === null || raw === undefined ? [] : [{ file: raw, card: LayerFile.card(card), carried: true, blobs: [] }];
    }

    /**
     * Gives a world that has just arrived the Aerial map it came with: the first entry, read, or
     * carried as it came with its card; none where the world already holds one.
     * @param {string} worldId
     * @param {*} entries
     * @param {{page?: function(string): Promise<object>}} [options]
     * @returns {Promise<number>} How many were kept (0 or 1).
     */
    static async attach(worldId, entries, { page = null } = {}) {
        const entry = Array.isArray(entries) ? entries[0] : null;
        if (!entry) return 0;
        const world = await Worlds.get(worldId);
        if (!world || world.maps?.some((map) => map.type === MAP_TYPES.AERIAL)) return 0;
        const file = AerialFile.read(entry.file);
        const carried = file ? null : LayerFile.carried(entry);
        if (!file && !carried) return 0;
        const format = (key, values) => platform.i18n.format(key, values);
        const card = file ? AerialTransfer.card(file) : carried.card;
        const title = AerialFile.names(file ?? card, format).full;
        const saved = await Worlds.save({
            world,
            name: world.name,
            settings: world.settings,
            settingsChanged: false,
            maps: [{ id: null, type: MAP_TYPES.AERIAL, title, data: file ? AerialFile.write(file) : carried.file, changed: true, card, page: (await page?.(title)) ?? { name: title, html: "" } }],
        });
        return saved ? 1 : 0;
    }

    /** Its card in a world's record: its band, its name and the digest it was made from. */
    static card(file) {
        return { sky: file.band, ...(file.name ? { name: file.name } : {}), ...(file.madeFrom ? { madeFrom: file.madeFrom } : {}) };
    }
}
