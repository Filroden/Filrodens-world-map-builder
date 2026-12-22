import { LINK_LIMITS, WorldRecord } from "../../../kernel/worlds/WorldRecord.js";

/**
 * A world's links leaving and arriving with it, in a world file and in a backup (Ken, 2026-12-22):
 * every link as the record holds it (placed, moved or renamed, its A settlement at each end), and
 * the generated ones the reader deleted, so none is placed again.
 *
 * A link names its two maps by their ids, and every map is given a new id as it arrives. So a link
 * travels with each end named as a world file names its maps: the Surface map by its id there, a
 * layer map by that id and its part (its kind's `transfer.part`: an Underground map's number). The
 * arrived world's maps are named the same way, which gives each end its new id. An end on a map
 * that didn't arrive names nothing, and its link is left out (WorldRecord.validLinks).
 *
 * The map kinds are given (MapKinds.layers()), so nothing here knows a map type.
 */
export const LinkTransfer = Object.freeze({
    /**
     * Each map of a world as its links name it on the way: its id there, by its id in the world.
     * @param {object} world - A world record.
     * @param {string} surfaceId - The Surface map's id in the file or backup.
     * @param {Array<{type: string, transfer: object}>} kinds - The layer map kinds.
     * @returns {Map<string, string>}
     */
    names(world, surfaceId, kinds) {
        const maps = WorldRecord.orderedMaps(world);
        const names = new Map();
        const surface = WorldRecord.linkMaps(world).surface;
        if (surface) names.set(surface, surfaceId);
        for (const kind of kinds) {
            maps.filter((map) => map.type === kind.type && map.id).forEach((card, index) => names.set(card.id, `${surfaceId}-${kind.transfer.part({ card }, index)}`));
        }
        return names;
    },

    /**
     * A world's links and deleted links as they leave; an empty object when it has neither.
     * @param {object|null} world
     * @param {string} surfaceId
     * @param {Array<object>} kinds
     * @returns {{links?: object[], removedLinks?: string[]}}
     */
    gather(world, surfaceId, kinds) {
        const names = LinkTransfer.names(world, surfaceId, kinds);
        const links = (world?.links ?? []).filter((link) => names.has(link.upper) && names.has(link.lower)).map((link) => ({ ...link, upper: names.get(link.upper), lower: names.get(link.lower) }));
        const removedLinks = WorldRecord.removedLinks(world?.removedLinks);
        return { ...(links.length ? { links } : {}), ...(removedLinks.length ? { removedLinks } : {}) };
    },

    /**
     * What a file or a backup's world holds of links, as lists no longer than a world may keep; each
     * link is checked once its maps have arrived (arrive).
     * @param {*} raw - The file's world.
     * @returns {{links: Array<*>, removedLinks: string[]}}
     */
    read(raw) {
        return { links: Array.isArray(raw?.links) ? raw.links.slice(0, LINK_LIMITS.MAX) : [], removedLinks: WorldRecord.removedLinks(raw?.removedLinks) };
    },

    /**
     * The links of a world that has arrived, its maps all in place: each end under its map's new id,
     * each link checked against those maps (WorldRecord.validLinks).
     * @param {object} world - The arrived world's record.
     * @param {{links?: Array<*>, removedLinks?: string[]}} arriving - As read gives them.
     * @param {string} surfaceId - The Surface map's id in the file or backup.
     * @param {Array<object>} kinds
     * @returns {{links?: object[], removedLinks?: string[]}} Only what it has any of.
     */
    arrive(world, arriving, surfaceId, kinds) {
        const ids = new Map([...LinkTransfer.names(world, surfaceId, kinds)].map(([id, name]) => [name, id]));
        const given = LinkTransfer.read(arriving).links.filter((link) => link && typeof link === "object" && ids.has(link.upper) && ids.has(link.lower));
        const links = WorldRecord.validLinks(world, given.map((link) => ({ ...link, upper: ids.get(link.upper), lower: ids.get(link.lower) })));
        const removedLinks = WorldRecord.removedLinks(arriving?.removedLinks);
        return { ...(links.length ? { links } : {}), ...(removedLinks.length ? { removedLinks } : {}) };
    },
});
