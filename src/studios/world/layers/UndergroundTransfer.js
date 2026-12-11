import { MAP_TYPES, MAX_UNDERGROUND, WorldRecord } from "../../../kernel/worlds/WorldRecord.js";
import { Worlds } from "../../../kernel/worlds/Worlds.js";
import { platform } from "../../../platform/index.js";
import { LayerFile } from "./LayerFile.js";
import { UndergroundFile } from "./UndergroundFile.js";

/**
 * A world's Underground maps leaving and arriving with its world (Sub B2a2): in a world file
 * (Export JSON and Import) and in a backup (Back up all and Restore), in the shape every layer map's
 * transfer has (FA4b; see MapKinds, `transfer`). Each travels as its file alone, its network inside
 * it (there is no blob to carry). On arrival each file is read with every check UndergroundFile
 * makes; one that can't be read, that repeats a number or whose band overlaps one already kept, is
 * left out.
 *
 * A map left out (FA2) is carried untouched (§8 question 5): its stored file with its card, kept on
 * arrival as it came while its card names a number and band no other map takes, so it is left out
 * there as it was here.
 */
export class UndergroundTransfer {
    /**
     * A saved world's Underground maps as they leave, by depth: each its file, or, left out, its
     * stored file and card carried.
     * @param {object|null} world
     * @returns {Promise<Array<{file: object, card?: object, carried?: boolean, blobs: Array}>>}
     */
    static async gather(world) {
        const entries = [];
        for (const card of WorldRecord.orderedMaps(world).filter((map) => map.type === MAP_TYPES.UNDERGROUND)) {
            const raw = await platform.store.loadMapData(card.id);
            const checked = UndergroundFile.check(raw);
            if (checked.file) entries.push({ file: checked.file, blobs: [] });
            else if (raw !== null && raw !== undefined) entries.push({ file: raw, card: LayerFile.card(card), carried: true, blobs: [] });
        }
        return entries;
    }

    /**
     * What can be kept of those arriving: each file read, or carried as it came (LayerFile.carried)
     * with a card naming its number and band; the first of a number kept, and none whose band
     * overlaps one kept before it (MAX_UNDERGROUND at most).
     * @param {*} entries
     * @returns {Array<{file: object, card: object, carried: boolean}>}
     */
    static checked(entries) {
        const kept = [];
        for (const entry of Array.isArray(entries) ? entries.slice(0, MAX_UNDERGROUND) : []) {
            const file = UndergroundFile.read(entry?.file);
            const carried = file ? null : LayerFile.carried(entry);
            const card = file ? { number: file.number, band: file.band, ...(file.name ? { name: file.name } : {}), ...(file.madeFrom ? { madeFrom: file.madeFrom } : {}) } : carried && carried.card.band && Number.isInteger(carried.card.number) ? carried.card : null;
            if (!card || kept.some((other) => other.card.number === card.number || WorldRecord.bandsOverlap(other.card.band, card.band))) continue;
            kept.push({ file: file ?? carried.file, card, carried: !file });
        }
        return kept;
    }

    /**
     * Gives a world that has just arrived the Underground maps it came with (see checked).
     * @param {string} worldId
     * @param {*} entries
     * @param {{page?: function(string): Promise<object>}} [options] - Each map's journal page by its title (see MapPages.bare).
     * @returns {Promise<number>} How many were kept.
     */
    static async attach(worldId, entries, { page = null } = {}) {
        const kept = UndergroundTransfer.checked(entries);
        if (!kept.length) return 0;
        const world = await Worlds.get(worldId);
        if (!world || world.maps?.some((map) => map.type === MAP_TYPES.UNDERGROUND)) return 0;
        const format = (key, values) => platform.i18n.format(key, values);
        const maps = [];
        for (const { file, card, carried } of kept) {
            const title = UndergroundFile.names(card, format).full;
            maps.push({ id: null, type: MAP_TYPES.UNDERGROUND, title, data: carried ? file : UndergroundFile.write(file), changed: true, card, page: (await page?.(title)) ?? { name: title, html: "" } });
        }
        const saved = await Worlds.save({ world, name: world.name, settings: world.settings, settingsChanged: false, maps });
        return saved ? kept.length : 0;
    }
}
