/**
 * How the web host looks after the worlds saved in the browser (the platform's `keeping` service,
 * see ../index.js; WS): the browser asked to keep them (persistence.js), a copy in a folder
 * (folderCopy.js), the backup reminder (reminder.js), and the maps version 4 saved after they were
 * copied (versionFour.js).
 */
import { createFolderCopy } from "./folderCopy.js";
import { createPersistence } from "./persistence.js";
import { createReminder } from "./reminder.js";
import { IndexedDbRecords } from "./store.js";
import { createLaterMaps, readVersionFour } from "./versionFour.js";

/** When version 4 last saved: its bridge release writes it at every save (an ISO date). */
const SAVED_AT = "fwmb.v4SavedAt";

/** What a tab tells the others that a backup would hold (see WorldAccess.tell). */
const CHANGES = new Set(["saved", "created", "renamed", "deleted"]);

/** Asks for a folder, where the browser can (the id reopens the last one chosen). */
const pickFolder = () => (typeof globalThis.showDirectoryPicker === "function" ? () => globalThis.showDirectoryPicker({ id: "fwmb-backup", mode: "readwrite" }) : null);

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
 * @param {object} [options.locks] - The world locks, whose news says when a world changed.
 */
export function createWebKeeping(records, { factory = globalThis.indexedDB ?? null, storage = globalThis.localStorage ?? null, locks = { exclusive: (_name, fn) => fn() } } = {}) {
    const reminder = createReminder({ records });
    // A copy in the folder is a backup: the reminder counts from it if the copies stop
    const folder = createFolderCopy({ records, locks, pick: pickFolder(), onCopied: (at) => reminder.backedUp(at) });
    locks.follow?.((news) => {
        if (CHANGES.has(news.kind)) folder.changed().catch((error) => console.warn("FWMB | The copy in the folder could not be written:", error));
    });
    return {
        available: true,
        persistence: createPersistence({ records }),
        reminder,
        folder,
        // Safari, and every browser on an iPhone or iPad: a site not visited for a week of use is cleared
        clearsUnvisited: /apple/i.test(globalThis.navigator?.vendor ?? ""),
        later: createLaterMaps({ records, open: async () => (factory ? readVersionFour(factory, IndexedDbRecords) : null), savedAt: () => versionFourSavedAt(storage) }),
    };
}
