import { Blobs } from "../../../kernel/data/Blobs.js";
import { MAP_TYPES } from "../../../kernel/worlds/WorldRecord.js";
import { Worlds } from "../../../kernel/worlds/Worlds.js";
import { platform } from "../../../platform/index.js";
import { Digest } from "./Digest.js";
import { GeologyFile } from "./GeologyFile.js";

/**
 * A world's Geology map leaving and arriving with its world: in a world file (Export JSON and
 * Import) and in a backup (Back up all and Restore). It travels as its file and the digest blob it
 * was made from; on arrival the blob is checked against the hash the file names, and unpacked, so
 * a damaged or altered digest is never kept. A world that arrives without one it can trust gets a
 * Geology map made from its Surface map when it is next opened, as an older world does.
 */
export class GeologyTransfer {
    /**
     * A saved world's Geology map as it leaves: its file and its digest's bytes, or null when the
     * world has none (or it can't be read).
     * @param {object|null} world
     * @returns {Promise<{file: object, hash: string, bytes: Uint8Array}|null>}
     */
    static async gather(world) {
        const mapId = Worlds.mapOf(world, MAP_TYPES.GEOLOGY);
        if (!mapId) return null;
        const file = GeologyFile.read(await platform.store.loadMapData(mapId));
        if (!file?.madeFrom) return null;
        const bytes = await platform.store.loadMapBlob(mapId, file.madeFrom);
        return bytes ? { file, hash: file.madeFrom, bytes } : null;
    }

    /**
     * Gives a world that has just arrived the Geology map it came with, once its file reads and its
     * digest is whole (its bytes are the content its hash names, and a digest this version reads).
     * @param {string} worldId
     * @param {{file: *, bytes: Uint8Array|null}|null} arrived
     * @returns {Promise<boolean>} Whether it was kept.
     */
    static async attach(worldId, arrived) {
        const file = GeologyFile.read(arrived?.file);
        if (!file?.madeFrom || !(arrived.bytes instanceof Uint8Array)) return false;
        const record = await Blobs.unpack(arrived.bytes, file.madeFrom);
        if (!record || !Digest.unpack(record)) return false;
        const world = await Worlds.get(worldId);
        if (!world || Worlds.mapOf(world, MAP_TYPES.GEOLOGY)) return false;
        const saved = await Worlds.save({
            world,
            name: world.name,
            settings: world.settings,
            settingsChanged: false,
            // The world's datum is the one its digest measures from
            datum: record.datum,
            maps: [{ id: null, type: MAP_TYPES.GEOLOGY, data: GeologyFile.write(file), changed: true, card: { madeFrom: file.madeFrom }, blobs: [{ hash: file.madeFrom, bytes: arrived.bytes }], page: { name: platform.i18n.localize("FILRODENSWMB.UI.LayerGeologyFull"), html: "" } }],
        });
        return !!saved;
    }
}
