/**
 * When to suggest a backup of every world (WS; Ken, 2026-12-22): at the first save when nothing was
 * ever backed up, then after SAVES saves, or DAYS days with at least one. Not now starts the count
 * again. A quiet offer, never a warning.
 */

const REMINDER = "reminder";
export const SAVES = 5;
export const DAYS = 5;
const DAY_MS = 86400000;

/** Whether a reminder is due, from its record. */
export function isDue({ backedUpAt = null, saves = 0, putOff = null } = {}, now) {
    const since = saves - (putOff?.saves ?? 0);
    if (since <= 0) return false;
    const from = putOff?.at ?? backedUpAt;
    if (!from) return true;
    return since >= SAVES || now.getTime() - Date.parse(from) >= DAYS * DAY_MS;
}

/**
 * @param {object} options
 * @param {object} options.records - v5's records (see store.js).
 * @param {() => Date} [options.now]
 */
export function createReminder({ records, now = () => new Date() }) {
    const read = async () => (await records.keep.get(REMINDER)) ?? { id: REMINDER, backedUpAt: null, saves: 0, putOff: null };
    const write = (changes) => read().then((record) => records.keep.put({ ...record, ...changes }));
    return {
        /** @returns {Promise<{due: boolean, backedUpAt: string|null, saves: number}>} */
        async describe() {
            const record = await read();
            return { due: isDue(record, now()), backedUpAt: record.backedUpAt, saves: record.saves };
        },
        async saved() {
            await write({ saves: (await read()).saves + 1 });
        },
        backedUp: (at = now().toISOString()) => write({ backedUpAt: at, saves: 0, putOff: null }),
        notNow: async () => write({ putOff: { at: now().toISOString(), saves: (await read()).saves } }),
    };
}
