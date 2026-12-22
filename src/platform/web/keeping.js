/**
 * How the web host looks after the worlds saved in the browser (the platform's `keeping` service,
 * see ../index.js; WS): the maps version 4 saved after they were copied (see versionFour.js).
 */
import { IndexedDbRecords } from "./store.js";
import { createLaterMaps, readVersionFour } from "./versionFour.js";

/** When version 4 last saved: its bridge release writes it at every save (an ISO date). */
const SAVED_AT = "fwmb.v4SavedAt";

/** That note as milliseconds, or null: none, unreadable, or storage refused. */
function versionFourSavedAt(storage) {
    try {
        const time = Date.parse(String(storage?.getItem(SAVED_AT) ?? "").replaceAll('"', ""));
        return Number.isFinite(time) ? time : null;
    } catch {
        return null;
    }
}

/**
 * @param {object} records - v5's records (see store.js).
 * @param {object} [options]
 * @param {IDBFactory|null} [options.factory]
 * @param {Storage|null} [options.storage]
 */
export function createWebKeeping(records, { factory = globalThis.indexedDB ?? null, storage = globalThis.localStorage ?? null } = {}) {
    return {
        available: true,
        later: createLaterMaps({ records, open: async () => (factory ? readVersionFour(factory, IndexedDbRecords) : null), savedAt: () => versionFourSavedAt(storage) }),
    };
}
