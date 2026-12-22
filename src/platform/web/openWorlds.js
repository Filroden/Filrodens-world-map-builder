/**
 * Opens the worlds saved in this browser as the page starts, before any studio does (WS): v5's own
 * database, with v4's maps copied into it the first time (see versionFour.js).
 *
 * What stands in the way is said on a page in the studio's place (see startPage.js), never met by
 * an empty studio, which would look as if the worlds were lost. Only a browser that refuses
 * storage altogether opens the studio on memory, as it always has.
 */
import { IndexedDbRecords, MemoryRecords } from "./store.js";
import { copyVersionFour, isCopied, readVersionFour, versionFourFree } from "./versionFour.js";

/** The lock one tab holds while it copies (WorldLocks' `exclusive`). */
const COPY_TASK = "v4-copy";

/** How long a start waits for another tab's copy before saying so, in milliseconds. */
const WAIT_MS = 400;

const isFull = (error) => error?.name === "QuotaExceededError";

/**
 * @param {object} options
 * @param {IDBFactory|null} options.factory
 * @param {{exclusive: (name: string, fn: Function) => Promise}} options.locks
 * @param {{show: (kind: string, data?: object) => void, ask: (kind: string) => Promise<string>, clear: () => void}} options.page
 * @param {(records: object) => Promise<void>} options.backUp - Saves v4's maps to a file.
 * @returns {Promise<{records: object, persistent: boolean}>}
 */
export async function openWorlds({ factory, locks, page, backUp }) {
    let records;
    try {
        records = await IndexedDbRecords.open(factory, { onBlocked: () => page.show("older") });
    } catch (error) {
        // Saved by a later version than this one: its worlds are here, only not for this page to read
        if (error?.name === "VersionError") for (;;) await page.ask("laterData");
        console.warn(`FWMB | Saved maps cannot be kept in this browser (${error?.message ?? error}); they will last until the page is closed.`);
        page.clear();
        return { records: new MemoryRecords(), persistent: false };
    }
    while (!(await isCopied(records))) {
        try {
            await copyOnce({ factory, locks, page, records });
        } catch (error) {
            console.error("FWMB | Version 4's maps could not be copied:", error);
            const kind = isFull(error) ? "noRoom" : "copyFailed";
            while ((await page.ask(kind)) === "backUp") await saveFile({ factory, backUp });
        }
    }
    page.clear();
    return { records, persistent: true };
}

/** One try at the copy, alone among this browser's tabs. */
async function copyOnce({ factory, locks, page, records }) {
    const waiting = setTimeout(() => page.show("copying"), WAIT_MS);
    try {
        await locks.exclusive(COPY_TASK, async () => {
            // Another tab may have done it while this one waited
            if (await isCopied(records)) return;
            const found = await versionFourFree(factory, {
                onBlocked: () => {
                    clearTimeout(waiting);
                    page.show("waiting");
                },
            });
            const source = found ? await readVersionFour(factory, IndexedDbRecords) : null;
            // The count replaces the wait's message, which would blank it if it came after
            const onProgress = (index, count) => {
                clearTimeout(waiting);
                page.show("copying", { index, count });
            };
            try {
                await copyVersionFour({ stores: source?.stores ?? {}, records, onProgress });
            } finally {
                source?.close();
            }
        });
    } finally {
        clearTimeout(waiting);
    }
}

/** v4's maps saved to a file, as they are in its own database. */
async function saveFile({ factory, backUp }) {
    const source = await readVersionFour(factory, IndexedDbRecords);
    try {
        if (source?.stores.maps) await backUp(source.stores.maps);
    } catch (error) {
        console.error("FWMB | Version 4's maps could not be backed up:", error);
    } finally {
        source?.close();
    }
}
