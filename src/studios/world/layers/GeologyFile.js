import { Sanitize } from "../../../kernel/data/Sanitize.js";
import { GEOLOGY_VERSION, KINDS } from "./Geology.js";
import { GeologyKeys } from "./GeologyKeys.js";
import { PaintStrokes } from "../tools/PaintStrokes.js";
import { isPaintable } from "./RockStrokes.js";

/**
 * The Geology map's saved file. Only what can't be made again is saved: the digest it was made from
 * (by hash; the digest itself is a blob kept with the map), the seed it was made with, and what the
 * user did to it (painted rock and deposit edits). Its rock and generated deposits are made again
 * from the digest whenever it is opened, so they never need saving.
 *
 *     {
 *       version: 1,
 *       rules,                         // the Geology rules' version it was made with (GEOLOGY_VERSION); 1 when absent
 *       madeFrom,                    // the digest's hash (32 hex), or null before it is made
 *       madeAt,                        // when it was made from that digest (an ISO date), or null
 *       seed,                          // the Surface map's seed it was made with
 *       strokes: [],                   // painted rock, in order (see RockStrokes): {rock, size, points};
 *                                      // rock a class's name, a custom type's key ("c17") or null (Erase)
 *       deposits: {
 *         hand: [],                    // hand-placed: {id, x, y, kind, richness, rock?, name?, visibility?, description?};
 *                                      // kind a built-in kind or a custom type's key, rock as a stroke's
 *         removed: [],                 // generated ones removed, by id
 *         edits: {},                   // generated ones changed, by id: {name?, visibility?, description?}
 *       },
 *     }
 *
 * A file saved before strokes were kept has `paint: null` in their place, and no edits: it reads
 * with none.
 *
 * **Versions** (FA2): a file of this version or an older one is read; one saved by a newer version
 * of the module is refused (see check), so the map is left out and its file kept as it is, never
 * written over. Its `rules` stamp says which Geology rules made its rock: an older stamp is marked
 * Older generator (see GeologyMap.older), a newer one refused as a newer file is.
 *
 * The Surface map's file is MapSerializer's alone; this file is read and written only here. Reading
 * one checks every field, since files come from saved worlds, backups and imported world files: a
 * field that is not what it should be is dropped (a deposit), emptied (a list) or set to its
 * default, never trusted.
 */

export const GEOLOGY_FILE_VERSION = 1;
/** The most hand-placed deposits a map keeps, and the most generated ones it records as removed or changed. */
export const MAX_HAND_DEPOSITS = 5000;
export const MAX_REMOVED_DEPOSITS = 50000;
export const MAX_DEPOSIT_EDITS = 50000;
/** The most strokes a map keeps, the most points one stroke keeps, and the most points in all (the shared brush's; see PaintStrokes). */
export { MAX_POINTS, MAX_STROKE_POINTS, MAX_STROKES } from "../tools/PaintStrokes.js";
/** A deposit's visibility (as a pin's): everyone, the GM only, or hidden; everyone when absent. */
export const DEPOSIT_VISIBILITIES = Object.freeze(["all", "gm", "none"]);
/** The longest seed and deposit name kept, and the longest date. */
const MAX_TEXT = 200;
const MAX_DATE = 40;
/** A blob's hash (see Blobs): 32 hex. */
const HASH = /^[0-9a-f]{32}$/;
/** A generated deposit's id: its grid cell in the root world (see Geology.deposits). */
const GENERATED_ID = /^d-?\d{1,9}_-?\d{1,9}$/;
/** A hand-placed deposit's id. */
const HAND_ID = /^[A-Za-z0-9_-]{1,64}$/;
/** The largest map coordinate a deposit or stroke point can have (well past the largest map). */
const MAX_COORDINATE = 1e6;
/** Deposit positions and stroke points are kept to two decimal places, richness and stroke sizes to three. */
const POSITION_PLACES = 2;
const RICHNESS_PLACES = 3;

export class GeologyFile {
    /**
     * A new Geology map's file.
     * @param {object} fields
     * @param {string|null} fields.madeFrom
     * @param {string} fields.seed
     * @param {string|null} [fields.madeAt]
     * @returns {object}
     */
    static create({ madeFrom, seed, madeAt = null }) {
        return { version: GEOLOGY_FILE_VERSION, rules: GEOLOGY_VERSION, madeFrom: HASH.test(madeFrom ?? "") ? madeFrom : null, madeAt: GeologyFile.#date(madeAt), seed: GeologyFile.#text(seed) ?? "", strokes: [], deposits: { hand: [], removed: [], edits: {} } };
    }

    /**
     * A saved or imported file, checked (see the class comment), or null when it is not a Geology
     * map's file this version can read (a newer one, or not one at all).
     * @param {*} raw
     * @returns {object|null}
     */
    static read(raw) {
        return GeologyFile.check(raw).file ?? null;
    }

    /**
     * A saved or imported file checked, saying why it can't be read when it can't: saved by a newer
     * version of the module (its file version, or its rules' stamp, newer than this one's), or not
     * a Geology map's file at all.
     * @param {*} raw
     * @returns {{file: object}|{refused: "newer", version: number}|{refused: "unreadable"}}
     */
    static check(raw) {
        if (!raw || typeof raw !== "object" || Array.isArray(raw)) return { refused: "unreadable" };
        if (!Number.isInteger(raw.version) || raw.version < 1) return { refused: "unreadable" };
        if (raw.version > GEOLOGY_FILE_VERSION) return { refused: "newer", version: raw.version };
        // Its rules' stamp (FA2), 1 when absent (a file saved before the stamp)
        const rules = raw.rules === undefined ? 1 : raw.rules;
        if (!Number.isInteger(rules) || rules < 1) return { refused: "unreadable" };
        if (rules > GEOLOGY_VERSION) return { refused: "newer", version: rules };
        const deposits = raw.deposits && typeof raw.deposits === "object" && !Array.isArray(raw.deposits) ? raw.deposits : {};
        const file = {
            version: GEOLOGY_FILE_VERSION,
            rules,
            madeFrom: HASH.test(raw.madeFrom ?? "") ? raw.madeFrom : null,
            madeAt: GeologyFile.#date(raw.madeAt),
            seed: GeologyFile.#text(raw.seed) ?? "",
            strokes: GeologyFile.#strokes(raw.strokes),
            deposits: { hand: GeologyFile.#handDeposits(deposits.hand), removed: GeologyFile.#removed(deposits.removed), edits: GeologyFile.#edits(deposits.edits) },
        };
        return { file };
    }

    /**
     * The file as it is written: a copy of the checked file. One that isn't a Geology map's file
     * throws, never writing a blank map over the user's (as UndergroundFile.write; FA2, 13.6).
     * @param {object} file
     * @returns {object}
     */
    static write(file) {
        const checked = GeologyFile.read(file);
        if (!checked) throw new Error("not a Geology map's file");
        return structuredClone(checked);
    }

    /** Hand-placed deposits, each checked; those that are not deposits are dropped, and ids kept once. */
    static #handDeposits(list) {
        if (!Array.isArray(list)) return [];
        const seen = new Set();
        const out = [];
        for (const raw of list.slice(0, MAX_HAND_DEPOSITS)) {
            const deposit = GeologyFile.#deposit(raw);
            if (!deposit || seen.has(deposit.id)) continue;
            seen.add(deposit.id);
            out.push(deposit);
        }
        return out;
    }

    /** One hand-placed deposit, or null. */
    static #deposit(raw) {
        if (!raw || typeof raw !== "object" || !HAND_ID.test(raw.id ?? "")) return null;
        const { x, y, richness } = raw;
        const inRange = (n) => Number.isFinite(n) && n >= 0 && n <= MAX_COORDINATE;
        if (!inRange(x) || !inRange(y) || !(KINDS.includes(raw.kind) || GeologyKeys.isCustomDepositKey(raw.kind))) return null;
        const deposit = { id: raw.id, x: +x.toFixed(POSITION_PLACES), y: +y.toFixed(POSITION_PLACES), kind: raw.kind, richness: Number.isFinite(richness) ? +Math.min(1, Math.max(0, richness)).toFixed(RICHNESS_PLACES) : 0.5 };
        if (isPaintable(raw.rock)) deposit.rock = raw.rock;
        return Object.assign(deposit, GeologyFile.#userFields(raw));
    }

    /**
     * What the user gave a deposit, placed or generated: its name, its visibility (left out when it
     * is everyone's) and its description, each kept only when it is what it should be.
     */
    static #userFields(raw) {
        const fields = {};
        const name = GeologyFile.#text(raw?.name, "name");
        if (name) fields.name = name;
        if (DEPOSIT_VISIBILITIES.includes(raw?.visibility) && raw.visibility !== "all") fields.visibility = raw.visibility;
        const description = typeof raw?.description === "string" ? raw.description.slice(0, Sanitize.textLimit("description")) : "";
        if (description.trim()) fields.description = description;
        return fields;
    }

    /** Generated deposits' edits, by id; an edit that changes nothing is dropped. */
    static #edits(raw) {
        if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
        const out = {};
        let count = 0;
        for (const [id, value] of Object.entries(raw)) {
            if (count >= MAX_DEPOSIT_EDITS) break;
            if (!GENERATED_ID.test(id) || !value || typeof value !== "object") continue;
            const fields = GeologyFile.#userFields(value);
            if (!Object.keys(fields).length) continue;
            out[id] = fields;
            count++;
        }
        return out;
    }

    /** Painted rock's strokes, each checked (see PaintStrokes.read): a rock it may paint, or null to erase. */
    static #strokes(list) {
        return PaintStrokes.read(list, "rock", isPaintable);
    }

    /** Generated deposits' ids the user removed, each once. */
    static #removed(list) {
        if (!Array.isArray(list)) return [];
        return [...new Set(list.filter((id) => typeof id === "string" && GENERATED_ID.test(id)))].slice(0, MAX_REMOVED_DEPOSITS);
    }

    /** An ISO date, or null. */
    static #date(value) {
        return typeof value === "string" && value.length <= MAX_DATE && Number.isFinite(Date.parse(value)) ? value : null;
    }

    /** A trimmed string within its kind's limit (MAX_TEXT for a seed), or null. */
    static #text(value, kind = null) {
        const limit = kind ? Sanitize.textLimit(kind) : MAX_TEXT;
        return typeof value === "string" && value.trim() ? value.trim().slice(0, limit) : null;
    }
}
