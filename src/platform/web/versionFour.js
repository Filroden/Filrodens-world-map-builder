/**
 * Version 4's saved maps, brought into v5's own database (WS). v4 keeps its maps in `fwmb-maps` at
 * version 1, and a browser refuses to open a database at a lower version than it holds, so v5 never
 * raises that database's version, writes to it or deletes it: going back to v4 finds every map as
 * it was. v5's worlds are in a database of their own (see store.js), and this copies v4's into it
 * once.
 *
 * It runs only while no other tab holds v4's database (versionFourFree), since a tab still open
 * could change a map after it was copied. It can be cut short anywhere: each record is written
 * whole or not at all, the copy's state (`keep`'s COPY_ID) names each one written with its
 * fingerprint, and the studio does not open until every one is in.
 */

/** v4's database. Every v4 release keeps it at version 1, and v5 leaves it as it finds it. */
export const VERSION_FOUR = "fwmb-maps";

/** The stores copied, where they exist: v4 has `maps`; v5's development versions kept all three there. */
const STORES = ["maps", "worlds", "settlements"];

/** The copy's state, in v5's `keep` store: `{ id, finishedAt, copied: { "<store>/<id>": fingerprint } }`. */
export const COPY_ID = "version-four";

/** v4's database opened as it is, at whatever version it has; null when this browser has none. */
function openAsItIs(factory) {
    return new Promise((resolve, reject) => {
        const request = factory.open(VERSION_FOUR);
        let absent = false;
        request.onupgradeneeded = () => {
            // Only a database that does not exist asks for this: abandoned, so none is left behind
            absent = true;
            request.transaction.abort();
        };
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => (absent ? resolve(null) : reject(request.error));
    });
}

/**
 * Waits until no tab holds v4's database. It asks to open it one version up, which a browser grants
 * only once every other connection is closed (telling each with `versionchange`), and abandons the
 * upgrade as soon as it is granted, which leaves the database as it was. v4.3 answers nothing, so
 * the request waits, and goes through by itself when that tab closes.
 *
 * @param {IDBFactory} factory
 * @param {object} [options]
 * @param {() => void} [options.onBlocked] - Another tab holds it: say so.
 * @returns {Promise<boolean>} False when this browser has no v4 database.
 */
export async function versionFourFree(factory, { onBlocked = () => {} } = {}) {
    const db = await openAsItIs(factory);
    if (!db) return false;
    const { version } = db;
    db.close();
    return new Promise((resolve, reject) => {
        const request = factory.open(VERSION_FOUR, version + 1);
        let granted = false;
        request.onblocked = () => onBlocked();
        request.onupgradeneeded = () => {
            granted = true;
            request.transaction.abort();
        };
        request.onsuccess = () => {
            request.result.close();
            resolve(true);
        };
        request.onerror = () => (granted ? resolve(true) : reject(request.error));
    });
}

/**
 * v4's records, by store, to read only.
 *
 * @param {IDBFactory} factory
 * @param {new (db: IDBDatabase, store: string) => object} Records - IndexedDbRecords.
 * @returns {Promise<{stores: Object<string, {ids: Function, get: Function}>, close: () => void}|null>}
 */
export async function readVersionFour(factory, Records) {
    const db = await openAsItIs(factory);
    if (!db) return null;
    // Never in the way of a tab that asks for it
    db.onversionchange = () => db.close();
    const stores = Object.fromEntries(STORES.filter((name) => db.objectStoreNames.contains(name)).map((name) => [name, new Records(db, name)]));
    return { stores, close: () => db.close() };
}

/** Two 32-bit halves of a hash (cyrb53's), fed a character code at a time. */
const HASH_SEEDS = [0xdeadbeef, 0x41c6ce57];
const HASH_FACTORS = [2654435761, 1597334677];
const HEX = 16;
const HEX_LENGTH = 8;
/** Marks where a part ends, so two records split differently differ (no character code is negative). */
const END = -1;

/** What a record holds, in a few characters: the same for the same content, whatever wrote it. */
export function fingerprint(record) {
    let [a, b] = HASH_SEEDS;
    const add = (code) => {
        a = Math.imul(a ^ code, HASH_FACTORS[0]);
        b = Math.imul(b ^ code, HASH_FACTORS[1]);
    };
    const addText = (text) => {
        for (let i = 0; i < text.length; i++) add(text.charCodeAt(i));
        add(END);
    };
    const visit = (value) => {
        if (value instanceof ArrayBuffer) visit(new Uint8Array(value));
        else if (ArrayBuffer.isView(value)) {
            // Its bytes as they are: a big map's rasters written out as text would fill the memory
            for (const byte of new Uint8Array(value.buffer, value.byteOffset, value.byteLength)) add(byte);
            add(END);
        } else if (value && typeof value === "object") {
            for (const [key, part] of Object.entries(value)) {
                addText(key);
                visit(part);
            }
            add(END);
        } else addText(`${typeof value} ${value}`);
    };
    visit(record);
    return [a, b].map((half) => (half >>> 0).toString(HEX).padStart(HEX_LENGTH, "0")).join("");
}

/** The copy's state, or an empty one. */
async function stateOf(records) {
    return (await records.keep.get(COPY_ID)) ?? { id: COPY_ID, finishedAt: null, copied: {} };
}

/** v5's records for one of v4's stores. */
const targetOf = (records, store) => (store === "maps" ? records : records[store]);

/** Whether v4's maps have been copied (or there were none to copy). */
export async function isCopied(records) {
    return !!(await stateOf(records)).finishedAt;
}

/**
 * Copies every v4 record that is not in yet, unchanged, then marks the copy finished.
 *
 * @param {object} options
 * @param {Object<string, object>} options.stores - v4's records by store (none when it has no database).
 * @param {object} options.records - v5's records (see store.js).
 * @param {(done: number, count: number) => void} [options.onProgress]
 * @param {() => Date} [options.now]
 * @returns {Promise<number>} How many records v4 had.
 */
export async function copyVersionFour({ stores, records, onProgress = () => {}, now = () => new Date() }) {
    const state = await stateOf(records);
    const wanted = [];
    for (const [store, source] of Object.entries(stores)) for (const id of await source.ids()) wanted.push({ store, source, id });
    for (const [index, { store, source, id }] of wanted.entries()) {
        onProgress(index + 1, wanted.length);
        const record = await source.get(id);
        if (!record) continue;
        const key = `${store}/${id}`;
        const mark = fingerprint(record);
        // In already, and as v4 still has it: it may have been changed since a copy cut short
        if (state.copied[key] === mark) continue;
        await targetOf(records, store).put(record);
        state.copied[key] = mark;
        await records.keep.put(state);
    }
    state.finishedAt = now().toISOString();
    await records.keep.put(state);
    return wanted.length;
}

/**
 * The maps saved in v4 since they were copied: after v5's release was taken back for a while, say.
 * v4 (its bridge release on) notes when it last saved, and only a note later than the copy has its
 * records read. Each map new or changed since is offered once; one deleted here and unchanged there
 * is not.
 *
 * @param {object} options
 * @param {object} options.records - v5's records.
 * @param {() => Promise<{stores: object, close: () => void}|null>} options.open - Opens v4's records.
 * @param {() => number|null} options.savedAt - When v4 last saved (milliseconds), or null.
 * @param {() => Date} [options.now]
 */
export function createLaterMaps({ records, open, savedAt, now = () => new Date() }) {
    /** This visit's answer, read once. */
    let found = null;

    async function look() {
        const state = await stateOf(records);
        const time = savedAt();
        if (!state.finishedAt || time === null || time <= Date.parse(state.finishedAt)) return [];
        const source = await open();
        try {
            const maps = source?.stores.maps;
            const later = [];
            for (const id of maps ? await maps.ids() : []) {
                const record = await maps.get(id);
                if (record && state.copied[`maps/${id}`] !== fingerprint(record)) later.push(id);
            }
            return later;
        } finally {
            source?.close();
        }
    }

    return {
        /** The ids of the maps to offer, none where v4 has not saved since. */
        ids() {
            found ??= look().catch((error) => {
                console.warn("FWMB | Version 4's maps could not be read again:", error);
                return [];
            });
            return found;
        },

        /**
         * Hands each of them to `bring`, a map before those cut from it, noting each as it is in, so
         * one that fails is offered again and none arrives twice.
         * @param {(record: object) => Promise<void>} bring
         * @returns {Promise<{done: number, failed: number}>}
         */
        async each(bring) {
            const ids = new Set(await this.ids());
            const source = await open();
            const result = { done: 0, failed: 0 };
            const startedAt = now().toISOString();
            try {
                const waiting = [];
                const before = await stateOf(records);
                for (const id of ids) {
                    const record = await source?.stores.maps?.get(id);
                    // Not one another tab has brought in since this one looked
                    if (record && before.copied[`maps/${id}`] !== fingerprint(record)) waiting.push(record);
                }
                while (waiting.length) {
                    const left = new Set(waiting.map((record) => record.id));
                    const next = Math.max(0, waiting.findIndex((record) => !left.has(record.mapData?.parentId) || record.mapData.parentId === record.id));
                    const [record] = waiting.splice(next, 1);
                    try {
                        await bring(record);
                        const state = await stateOf(records);
                        state.copied[`maps/${record.id}`] = fingerprint(record);
                        await records.keep.put(state);
                        result.done += 1;
                    } catch (error) {
                        console.error(`FWMB | Copying ${record.name} from version 4 failed:`, error);
                        result.failed += 1;
                    }
                }
                if (!result.failed) await records.keep.put({ ...(await stateOf(records)), finishedAt: startedAt });
            } finally {
                source?.close();
                found = null;
            }
            return result;
        },
    };
}
