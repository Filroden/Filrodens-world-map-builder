import { GeologyTypes } from "./GeologyTypes.js";
import { DEPOSIT_VISIBILITIES, MAX_HAND_DEPOSITS } from "./GeologyFile.js";

/**
 * What the user does to the Geology map's deposits, as new deposit edits (the file's `deposits`:
 * `{hand, removed, edits}`) made from the old, which are never changed, so the Geology map's history
 * keeps each step's before and after as they are.
 *
 * - **A hand-placed deposit** is the user's in full: its type, richness, name, visibility and
 *   description, and Remove takes it off the map.
 * - **A generated deposit** keeps its type, richness and place from the surface. Its name,
 *   visibility and description are the user's, kept by its id (`edits`), so they stay with it
 *   through Refresh from surface. Remove keeps its id as removed, so a refresh never brings it
 *   back; Bring back takes it off that list, with what the user had given it.
 *
 * Pure but for the new deposit's id, which the caller gives.
 */

/** The richness a deposit placed by hand starts with, and its places kept. */
export const PLACED_RICHNESS = 0.5;
const RICHNESS_PLACES = 3;
const POSITION_PLACES = 2;

/** The fields the user may give a generated deposit. */
const USER_FIELDS = Object.freeze(["name", "visibility", "description"]);

/** The edits with nothing in them. */
export const NO_EDITS = Object.freeze({ hand: Object.freeze([]), removed: Object.freeze([]), edits: Object.freeze({}) });

/** A deposit's user fields as they are kept: a name and description only when not empty, a visibility only when not everyone's. */
function userFields(fields) {
    const out = {};
    const name = typeof fields.name === "string" ? fields.name.trim() : "";
    if (name) out.name = name;
    if (DEPOSIT_VISIBILITIES.includes(fields.visibility) && fields.visibility !== "all") out.visibility = fields.visibility;
    if (typeof fields.description === "string" && fields.description.trim()) out.description = fields.description;
    return out;
}

/** The edits with every list there (an older file's may lack `edits`). */
function whole(edits) {
    return { hand: edits?.hand ?? [], removed: edits?.removed ?? [], edits: edits?.edits ?? {} };
}

export class DepositEdits {
    /**
     * A deposit placed by hand.
     * @param {object} edits
     * @param {{id: string, x: number, y: number, kind: string, rock?: string|null, richness?: number}} placed
     * @returns {{edits: object, deposit: object}|null} Null when the type is not known, or the map holds the most deposits it keeps.
     */
    static place(edits, { id, x, y, kind, rock = null, richness = PLACED_RICHNESS }) {
        const current = whole(edits);
        if (!GeologyTypes.current.hasDeposit(kind) || current.hand.length >= MAX_HAND_DEPOSITS || !Number.isFinite(x) || !Number.isFinite(y)) return null;
        const deposit = { id, x: +x.toFixed(POSITION_PLACES), y: +y.toFixed(POSITION_PLACES), kind, richness: +Math.min(1, Math.max(0, richness)).toFixed(RICHNESS_PLACES) };
        if (rock) deposit.rock = rock;
        return { edits: { ...current, hand: [...current.hand, deposit] }, deposit };
    }

    /**
     * A deposit changed: a hand-placed one's type, richness and user fields; a generated one's
     * user fields only (its type and richness are the surface's, whatever the fields say).
     * @param {object} edits
     * @param {object} deposit - As shown (with `made`).
     * @param {{kind?: string, richness?: number, name?: string, visibility?: string, description?: string}} fields
     * @returns {object|null} The new edits, or null when nothing changed.
     */
    static change(edits, deposit, fields) {
        const current = whole(edits);
        if (deposit.made === "hand") {
            const index = current.hand.findIndex((entry) => entry.id === deposit.id);
            if (index < 0) return null;
            const old = current.hand[index];
            const next = { id: old.id, x: old.x, y: old.y, kind: GeologyTypes.current.hasDeposit(fields.kind) ? fields.kind : old.kind, richness: Number.isFinite(fields.richness) ? +Math.min(1, Math.max(0, fields.richness)).toFixed(RICHNESS_PLACES) : old.richness };
            if (old.rock) next.rock = old.rock;
            Object.assign(next, userFields({ ...old, ...fields }));
            if (JSON.stringify(next) === JSON.stringify(old)) return null;
            const hand = [...current.hand];
            hand[index] = next;
            return { ...current, hand };
        }
        const old = current.edits[deposit.id] ?? {};
        const next = userFields(Object.fromEntries(USER_FIELDS.map((name) => [name, name in fields ? fields[name] : old[name]])));
        if (JSON.stringify(next) === JSON.stringify(userFields(old))) return null;
        const changed = { ...current.edits };
        if (Object.keys(next).length) changed[deposit.id] = next;
        else delete changed[deposit.id];
        return { ...current, edits: changed };
    }

    /**
     * A deposit removed: a hand-placed one goes; a generated one is kept as removed (with whatever
     * the user gave it, for Bring back).
     * @returns {object|null} The new edits, or null when it was not there.
     */
    static remove(edits, deposit) {
        const current = whole(edits);
        if (deposit.made === "hand") {
            const hand = current.hand.filter((entry) => entry.id !== deposit.id);
            return hand.length === current.hand.length ? null : { ...current, hand };
        }
        if (current.removed.includes(deposit.id)) return null;
        return { ...current, removed: [...current.removed, deposit.id] };
    }

    /**
     * A generated deposit removed, brought back.
     * @returns {object|null} The new edits, or null when it was not removed.
     */
    static restore(edits, id) {
        const current = whole(edits);
        if (!current.removed.includes(id)) return null;
        return { ...current, removed: current.removed.filter((entry) => entry !== id) };
    }

    /**
     * The generated deposits the user changed or removed, for the panel's Changed deposits: each
     * with what it is (named, hidden, GM only, removed), from the deposits as made from the surface.
     * @param {object} edits
     * @param {object[]} generated - The generated deposits, with no edits.
     * @returns {{deposit: object, removed: boolean, fields: object}[]}
     */
    static changed(edits, generated) {
        const current = whole(edits);
        const byId = new Map((generated ?? []).map((deposit) => [deposit.id, deposit]));
        const ids = [...new Set([...Object.keys(current.edits), ...current.removed])];
        return ids
            .filter((id) => byId.has(id))
            .map((id) => ({ deposit: { ...byId.get(id), ...(current.edits[id] ?? {}) }, removed: current.removed.includes(id), fields: current.edits[id] ?? {} }));
    }
}
