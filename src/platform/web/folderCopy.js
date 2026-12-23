/**
 * A copy of every world kept in a folder the user chooses (WS), where the browser can write to one
 * (Chrome and Edge on a computer). The folder holds one file, Back up all's, written again in the
 * background after each change, with the one before it beside it.
 *
 * Its safety, in order: the browser writes to a temporary file and swaps it in only when it is
 * whole; the current file is copied to the previous one before it is replaced; a copy still owed
 * is noted with the worlds, so one cut short by the page closing is written at the next opening;
 * nothing is written when there are no worlds; and a backup already in a folder when it is chosen
 * is kept under a name of its own, since it may be all that is left of worlds this browser lost.
 */

export const CURRENT = "World Map Builder backup.zip";
export const PREVIOUS = "World Map Builder backup (previous).zip";

/** Its records, in v5's `keep` store: the folder and its last copy, and the change still to copy. */
const FOLDER = "folder";
const OWED = "folder-owed";
/** The lock one tab writes under (WorldLocks' `exclusive`). */
const TASK = "folder-copy";
/** Changes this close together are one copy: a save or an import tells of several, in ms. */
const GATHER_MS = 1500;
const DATE_LENGTH = 10;
const WRITABLE = Object.freeze({ mode: "readwrite" });

/** Why a copy failed, by the browser's name for it. */
const REASONS = Object.freeze({ QuotaExceededError: "full", NotFoundError: "gone", NotAllowedError: "paused", SecurityError: "paused" });

/** A failure with a reason of ours (`tooLong`, `tooLarge`). */
class CopyRefusal extends Error {
    constructor(reason, detail) {
        super(`${reason}: ${detail ?? ""}`);
        this.reason = reason;
        this.detail = detail ?? null;
    }
}

/** A file in the folder, or null when it has none of that name. */
async function fileIn(folder, name) {
    try {
        return await (await folder.getFileHandle(name)).getFile();
    } catch (error) {
        if (error?.name === "NotFoundError") return null;
        throw error;
    }
}

/** Writes a whole file, or leaves the one there as it was. */
async function write(folder, name, content) {
    const handle = await folder.getFileHandle(name, { create: true });
    const stream = await handle.createWritable();
    try {
        await stream.write(content);
        await stream.close();
    } catch (error) {
        await stream.abort?.().catch(() => {});
        throw error;
    }
}

/** A backup already in a folder just chosen, kept under a dated name no later copy writes over. */
async function setAside(folder, date) {
    const found = await fileIn(folder, CURRENT);
    if (!found?.size) return;
    const base = `World Map Builder backup (kept ${date.toISOString().slice(0, DATE_LENGTH)}`;
    let name = `${base}).zip`;
    for (let number = 2; await fileIn(folder, name); number++) name = `${base}, ${number}).zip`;
    await write(folder, name, found);
}

/**
 * @param {object} options
 * @param {object} options.records - v5's records (see store.js).
 * @param {{exclusive: Function}} options.locks
 * @param {(() => Promise<FileSystemDirectoryHandle>)|null} options.pick - Asks for a folder; null
 *     where the browser cannot.
 * @param {(copiedAt: string) => Promise<void>} [options.onCopied]
 * @param {() => Date} [options.now]
 * @param {(ms: number) => Promise<void>} [options.wait]
 */
export function createFolderCopy({ records, locks, pick, onCopied = async () => {}, now = () => new Date(), wait = (ms) => new Promise((done) => setTimeout(done, ms)) }) {
    const listeners = new Set();
    /** Makes the backup: `{ bytes }`, `{ refused, detail }`, or null with nothing to back up. */
    let pack = null;
    let writing = false;
    /** The loop under way, which takes in changes made meanwhile. */
    let running = null;
    /** Why the last try failed in this visit: { reason, detail }. */
    let failure = null;
    /** Whether the user has said no in this visit: not asked again until they ask for it. */
    let refused = false;

    const tell = () => {
        for (const listener of listeners) listener();
    };
    const folderOf = async () => (await records.keep.get(FOLDER)) ?? null;
    const permissionOf = async (handle) => (handle.queryPermission ? handle.queryPermission(WRITABLE) : "granted");

    /** One copy, with every other tab's kept waiting. */
    async function copyOnce() {
        const kept = await folderOf();
        const owed = await records.keep.get(OWED);
        if (!kept || !owed || !pack) return false;
        if ((await permissionOf(kept.handle)) !== "granted") return false;
        writing = true;
        tell();
        try {
            const packed = await pack();
            if (packed?.refused) throw new CopyRefusal(packed.refused, packed.detail);
            if (packed) {
                const last = await fileIn(kept.handle, CURRENT);
                if (last?.size) await write(kept.handle, PREVIOUS, last);
                await write(kept.handle, CURRENT, packed.bytes);
            }
            // Stopped, or another folder chosen, meanwhile
            const still = await folderOf();
            if (still?.chosenAt === kept.chosenAt && packed) {
                const copiedAt = now().toISOString();
                await records.keep.put({ ...still, copiedAt });
                await onCopied(copiedAt);
            }
            failure = null;
            // A change made while it was written is copied next
            const latest = await records.keep.get(OWED);
            if (latest?.token === owed.token) {
                await records.keep.delete(OWED);
                return false;
            }
            return true;
        } catch (error) {
            console.warn("FWMB | The copy in the folder could not be written:", error);
            failure = { reason: error.reason ?? REASONS[error?.name] ?? "other", detail: error.detail ?? null };
            return false;
        } finally {
            writing = false;
            tell();
        }
    }

    /** Copies until nothing is owed. A failure waits for the next change, or to be asked again. */
    function run() {
        running ??= (async () => {
            try {
                do await wait(GATHER_MS);
                while (await locks.exclusive(TASK, copyOnce));
            } finally {
                running = null;
            }
        })().catch((error) => console.warn("FWMB | The copy in the folder could not be written:", error));
        return running;
    }

    async function owe() {
        await records.keep.put({ id: OWED, token: `${now().getTime()}-${Math.random()}` });
        const under = running;
        await run();
        // Noted just as the loop under way was ending
        if (under && !running && (await records.keep.get(OWED)) && !failure) await run();
    }

    return {
        available: !!pick,

        /** Whether a copy is being written now, which closing the page would cut short. */
        get writing() {
            return writing;
        },

        /** How the backup is made (the studio's; see `pack` above). */
        set pack(make) {
            pack = make;
        },

        /** Calls back whenever what describe() says may have changed. */
        onChange(callback) {
            listeners.add(callback);
            return () => listeners.delete(callback);
        },

        /**
         * @returns {Promise<{state: "none"|"working"|"writing"|"paused"|"gone"|"failed", name: string|null, copiedAt: string|null, reason: string|null, detail: string|null}>}
         */
        async describe() {
            const kept = pick ? await folderOf() : null;
            const about = { name: kept?.name ?? null, copiedAt: kept?.copiedAt ?? null, reason: failure?.reason ?? null, detail: failure?.detail ?? null };
            if (!kept) return { ...about, state: "none" };
            if (writing) return { ...about, state: "writing" };
            if ((await permissionOf(kept.handle)) !== "granted") return { ...about, state: "paused" };
            if (!failure || failure.reason === "paused") return { ...about, state: "working" };
            return { ...about, state: failure.reason === "gone" ? "gone" : "failed" };
        },

        /**
         * Asks for a folder, and copies every world to it.
         * @returns {Promise<boolean>} False when the user chose none.
         */
        async choose() {
            let handle;
            try {
                handle = await pick();
            } catch (error) {
                if (error?.name === "AbortError") return false;
                throw error;
            }
            await setAside(handle, now());
            failure = null;
            refused = false;
            await records.keep.put({ id: FOLDER, handle, name: handle.name, chosenAt: now().toISOString(), copiedAt: null });
            tell();
            owe();
            return true;
        },

        /** Forgets the folder and leaves its files. */
        async stop() {
            await records.keep.delete(FOLDER);
            await records.keep.delete(OWED);
            failure = null;
            tell();
        },

        /**
         * Asks the browser for the folder again where it has forgotten the permission: called as a
         * button is pressed, which it needs. A no is kept for the visit unless `again`.
         */
        async ask({ again = false } = {}) {
            const kept = pick ? await folderOf() : null;
            if (!kept || (refused && !again) || (await permissionOf(kept.handle)) === "granted") return;
            try {
                refused = (await kept.handle.requestPermission(WRITABLE)) !== "granted";
            } catch (error) {
                // Not from a press: the next one asks
                console.info("FWMB | The folder can't be asked for now:", error?.message);
                return;
            }
            tell();
            if (!refused) await this.resume();
        },

        /** A world was saved, made, renamed or deleted: copied in the background. */
        async changed() {
            if (pick && (await folderOf())) await owe();
        },

        /** Writes a copy still owed: at the page's opening, once allowed again, or to try again. */
        async resume() {
            if (!pick || !(await folderOf()) || !(await records.keep.get(OWED))) return;
            failure = null;
            await run();
        },
    };
}
