import { MAP_TYPES, MAX_UNDERGROUND, WorldRecord } from "../../../kernel/worlds/WorldRecord.js";
import { Worlds } from "../../../kernel/worlds/Worlds.js";
import { platform } from "../../../platform/index.js";
import { UndergroundFile } from "./UndergroundFile.js";

/**
 * A world's Underground maps leaving and arriving with its world (Sub B2a2): in a world file
 * (Export JSON and Import) and in a backup (Back up all and Restore). Each travels as its file
 * alone, its network inside it (there is no blob to carry). On arrival each file is read with every
 * check UndergroundFile makes; one that can't be read, that repeats a number or whose band overlaps
 * one already kept, is left out.
 */
export class UndergroundTransfer {
    /**
     * A saved world's Underground maps as they leave: their files, by depth.
     * @param {object|null} world
     * @returns {Promise<object[]>}
     */
    static async gather(world) {
        const files = [];
        for (const card of WorldRecord.orderedMaps(world).filter((map) => map.type === MAP_TYPES.UNDERGROUND)) {
            const file = UndergroundFile.read(await platform.store.loadMapData(card.id));
            if (file) files.push(file);
        }
        return files;
    }

    /**
     * The files that can be kept of those arriving: each read, the first of a number kept, and none
     * whose band overlaps one kept before it (MAX_UNDERGROUND at most).
     * @param {*} raws
     * @returns {object[]}
     */
    static checked(raws) {
        const kept = [];
        for (const raw of Array.isArray(raws) ? raws.slice(0, MAX_UNDERGROUND) : []) {
            const file = UndergroundFile.read(raw);
            if (!file || kept.some((other) => other.number === file.number || WorldRecord.bandsOverlap(other.band, file.band))) continue;
            kept.push(file);
        }
        return kept;
    }

    /**
     * Gives a world that has just arrived the Underground maps it came with (see checked).
     * @param {string} worldId
     * @param {*} raws
     * @returns {Promise<number>} How many were kept.
     */
    static async attach(worldId, raws) {
        const files = UndergroundTransfer.checked(raws);
        if (!files.length) return 0;
        const world = await Worlds.get(worldId);
        if (!world || world.maps?.some((map) => map.type === MAP_TYPES.UNDERGROUND)) return 0;
        const { i18n } = platform;
        const format = (key, values) => i18n.format(key, values);
        const saved = await Worlds.save({
            world,
            name: world.name,
            settings: world.settings,
            settingsChanged: false,
            maps: files.map((file) => ({
                id: null,
                type: MAP_TYPES.UNDERGROUND,
                data: UndergroundFile.write(file),
                changed: true,
                card: { number: file.number, band: file.band, ...(file.name ? { name: file.name } : {}), ...(file.madeFrom ? { madeFrom: file.madeFrom } : {}) },
                page: { name: UndergroundFile.names(file, format).full, html: "" },
            })),
        });
        return saved ? files.length : 0;
    }
}
