import { Blobs } from "../../../kernel/data/Blobs.js";
import { MAP_TYPES } from "../../../kernel/worlds/WorldRecord.js";
import { Worlds } from "../../../kernel/worlds/Worlds.js";
import { platform } from "../../../platform/index.js";
import { Digest } from "./Digest.js";
import { GeologyFile } from "./GeologyFile.js";
import { LayerFile } from "./LayerFile.js";

/**
 * A world's Geology map leaving and arriving with its world: in a world file (Export JSON and
 * Import) and in a backup (Back up all and Restore), in the shape every layer map's transfer has
 * (FA4b; see MapKinds, `transfer`). It travels as its file and the digest blob it was made from; on
 * arrival the blob is checked against the hash the file names, and unpacked, so a damaged or
 * altered digest is never kept. A world that arrives without one it can trust gets a Geology map
 * made from its Surface map when it is next opened, as an older world does.
 *
 * A Geology map left out (FA2: its file saved by a newer version, or one that can't be read) is
 * carried untouched (§8 question 5): its stored file with its card, and its digest when it has one,
 * kept on arrival as it came, so it is left out there as it was here.
 */
export class GeologyTransfer {
    /**
     * A saved world's Geology map as it leaves: its file and its digest's bytes, or, left out, its
     * stored file and card carried; none when the world has none (or its digest is missing).
     * @param {object|null} world
     * @returns {Promise<Array<{file: object, card?: object, carried?: boolean, blobs: Array<{hash: string, bytes: Uint8Array}>}>>}
     */
    static async gather(world) {
        const mapId = Worlds.mapOf(world, MAP_TYPES.GEOLOGY);
        if (!mapId) return [];
        const raw = await platform.store.loadMapData(mapId);
        const checked = GeologyFile.check(raw);
        if (!checked.file) {
            if (raw === null || raw === undefined) return [];
            const card = LayerFile.card((world.maps ?? []).find((map) => map.id === mapId));
            const hash = card.madeFrom;
            const bytes = hash ? await platform.store.loadMapBlob(mapId, hash) : null;
            return [{ file: raw, card, carried: true, blobs: bytes ? [{ hash, bytes }] : [] }];
        }
        const file = checked.file;
        if (!file.madeFrom) return [];
        const bytes = await platform.store.loadMapBlob(mapId, file.madeFrom);
        return bytes ? [{ file, blobs: [{ hash: file.madeFrom, bytes }] }] : [];
    }

    /**
     * Gives a world that has just arrived the Geology map it came with, once its file reads and its
     * digest is whole (its bytes are the content its hash names, and a digest this version reads);
     * or, carried, its stored file and card as they came (with its digest when that is whole).
     * @param {string} worldId
     * @param {Array<{file: *, card?: *, carried?: boolean}>} entries - At most one is read.
     * @param {{blobBytes?: function(string): (Uint8Array|null), page?: function(string): Promise<object>}} [options] -
     *     The bytes of a blob the arrival carries, by hash; the map's journal page by its title (see MapPages.bare).
     * @returns {Promise<boolean>} Whether it was kept.
     */
    static async attach(worldId, entries, { blobBytes = () => null, page = null } = {}) {
        const entry = Array.isArray(entries) ? entries[0] : null;
        if (!entry) return false;
        const world = await Worlds.get(worldId);
        if (!world || Worlds.mapOf(world, MAP_TYPES.GEOLOGY)) return false;
        const title = platform.i18n.localize("FILRODENSWMB.UI.LayerGeologyFull");
        const named = { title, page: (await page?.(title)) ?? { name: title, html: "" } };
        const file = GeologyFile.read(entry.file);
        if (!file) return GeologyTransfer.#keepCarried(world, entry, blobBytes, named);
        const bytes = file.madeFrom ? blobBytes(file.madeFrom) : null;
        if (!file.madeFrom || !(bytes instanceof Uint8Array)) return false;
        const record = await Blobs.unpack(bytes, file.madeFrom);
        if (!record || !Digest.unpack(record)) return false;
        const saved = await Worlds.save({
            world,
            name: world.name,
            settings: world.settings,
            settingsChanged: false,
            // The world's datum is the one its digest measures from
            datum: record.datum,
            maps: [{ id: null, type: MAP_TYPES.GEOLOGY, ...named, data: GeologyFile.write(file), changed: true, card: { madeFrom: file.madeFrom }, blobs: [{ hash: file.madeFrom, bytes }] }],
        });
        return !!saved;
    }

    /** A carried Geology map kept as it came (see LayerFile.carried), its digest with it when whole. */
    static async #keepCarried(world, entry, blobBytes, named) {
        const kept = LayerFile.carried(entry);
        if (!kept) return false;
        const hash = kept.card.madeFrom;
        const bytes = hash ? blobBytes(hash) : null;
        const whole = bytes instanceof Uint8Array && !!(await Blobs.unpack(bytes, hash));
        const saved = await Worlds.save({
            world,
            name: world.name,
            settings: world.settings,
            settingsChanged: false,
            maps: [{ id: null, type: MAP_TYPES.GEOLOGY, ...named, data: kept.file, changed: true, card: kept.card, blobs: whole ? [{ hash, bytes }] : [] }],
        });
        return !!saved;
    }
}
