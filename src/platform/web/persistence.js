/**
 * Asking the browser to keep the worlds until the user deletes them (WS), rather than clearing
 * them when it is short of space. Chrome, Edge and Safari decide by themselves; Firefox asks the
 * user. So it is asked for as a world is saved, never as the page opens.
 */

const PERSISTENCE = "persistence";
/** Asked again at most this often while the browser has not agreed, in ms. */
const AGAIN_MS = 604800000;

/**
 * @param {object} options
 * @param {object} options.records - v5's records (see store.js).
 * @param {StorageManager|null} [options.storage]
 * @param {Permissions|null} [options.permissions]
 * @param {() => Date} [options.now]
 */
export function createPersistence({ records, storage = globalThis.navigator?.storage ?? null, permissions = globalThis.navigator?.permissions ?? null, now = () => new Date() }) {
    const granted = async () => {
        try {
            return (await storage?.persisted?.()) === true;
        } catch {
            return false;
        }
    };
    const denied = async () => {
        try {
            return (await permissions?.query({ name: "persistent-storage" }))?.state === "denied";
        } catch {
            return false;
        }
    };
    return {
        granted,
        /** Asks, unless it is granted, was denied, or was asked for less than a week ago. */
        async ask() {
            if (!storage?.persist || (await granted())) return;
            const asked = await records.keep.get(PERSISTENCE);
            if (asked && now().getTime() - Date.parse(asked.askedAt) < AGAIN_MS) return;
            if (await denied()) return;
            await records.keep.put({ id: PERSISTENCE, askedAt: now().toISOString() });
            await storage.persist();
        },
    };
}
