import { FILRODENSWMB } from "../../../config.js";
import { Sanitize } from "../../../kernel/data/Sanitize.js";
import { WorldRecord } from "../../../kernel/worlds/WorldRecord.js";
import { PaintStrokes } from "../tools/PaintStrokes.js";
import { clean, cleanContext, RULES } from "../data/MapRules.js";

/**
 * What every layer map's saved file holds alike (FA4b, FA1's 13.5): its file version, the digest it
 * was made from (`madeFrom`, a blob's hash), when (`madeAt`), the seed it was made with, and the
 * strokes the user painted on it. Each layer map's file (GeologyFile, UndergroundFile, the Aerial
 * map's at Layers 4) reads these here and only its own fields itself, so the version rule and the
 * header's checks are written once.
 *
 * Its Cartography (FA4d) is every layer map's too: its scale bar and border (`cartography`, the
 * Surface map's `params.cartography` fields) and its decorations (`decorations`, as the Surface map's
 * `mapDecorations`), each checked by the Surface map's rules (MapRules). A file saved before them
 * has neither: the map takes the Surface map's settings and no decorations (see MapCartography).
 *
 * **The version rule** (FA2): a file of this version or an older one is read; one saved by a newer
 * version of the module is refused as `newer` (its map left out and its file kept as it is); one
 * that isn't a file at all is refused as `unreadable`.
 */
export class LayerFile {
    /** The longest seed kept. */
    static MAX_SEED = 200;

    /** The most decorations a layer map keeps. */
    static MAX_DECORATIONS = 500;

    /**
     * Why a raw file can't be read by this version, or null when its version can be read.
     * @param {*} raw
     * @param {number} current - The file version this module writes.
     * @returns {{refused: "newer", version: number}|{refused: "unreadable"}|null}
     */
    static refusal(raw, current) {
        if (!raw || typeof raw !== "object" || Array.isArray(raw)) return { refused: "unreadable" };
        if (!Number.isInteger(raw.version) || raw.version < 1) return { refused: "unreadable" };
        if (raw.version > current) return { refused: "newer", version: raw.version };
        return null;
    }

    /**
     * The header every layer file shares, read safely: `madeFrom` a blob's hash or null, `madeAt` a
     * date or null, `seed` trimmed text within MAX_SEED (empty when there is none).
     * @param {object} raw
     * @returns {{madeFrom: string|null, madeAt: string|null, seed: string}}
     */
    static header(raw) {
        return { madeFrom: LayerFile.hash(raw?.madeFrom), madeAt: Sanitize.date(raw?.madeAt), seed: LayerFile.seed(raw?.seed) };
    }

    /**
     * A layer map's Cartography settings, checked by the Surface map's rules, or null when the file
     * has none (or none that can be read). The bar's old units are the Surface map's alone, so dropped.
     * @param {*} raw
     * @returns {object|null}
     */
    static cartography(raw) {
        if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
        const checked = clean(raw, RULES.cartography, cleanContext(() => null));
        if (!checked) return null;
        delete checked.scaleUnits;
        return Object.keys(checked).length ? checked : null;
    }

    /**
     * A layer map's decorations, each checked by the Surface map's rules; one without an id of its
     * own or a place on the map, or that isn't a decoration, is dropped, and an id is kept once.
     * @param {*} raw
     * @returns {object[]}
     */
    static decorations(raw) {
        if (!Array.isArray(raw)) return [];
        const seen = new Set();
        const out = [];
        for (const item of raw.slice(0, LayerFile.MAX_DECORATIONS)) {
            if (!item || typeof item !== "object" || Array.isArray(item)) continue;
            const checked = clean(item, RULES.decoration, cleanContext(() => null));
            if (!checked || !Sanitize.isId(checked.id) || seen.has(checked.id) || !Number.isFinite(checked.x) || !Number.isFinite(checked.y) || (!checked.src && !checked.kind)) continue;
            seen.add(checked.id);
            out.push(checked);
        }
        return out;
    }

    /**
     * A layer file's Cartography fields as it keeps them: `cartography` when it has settings and
     * `decorations` when it has any, each checked; neither for a file without (so a map that never
     * had them is written as it was).
     * @param {*} raw
     * @returns {{cartography?: object, decorations?: object[]}}
     */
    static cartographyOf(raw) {
        const fields = {};
        const cartography = LayerFile.cartography(raw?.cartography);
        if (cartography) fields.cartography = cartography;
        const decorations = LayerFile.decorations(raw?.decorations);
        if (decorations.length) fields.decorations = decorations;
        return fields;
    }

    /** A blob's hash, or null. */
    static hash(value) {
        return Sanitize.isHash(value) ? value : null;
    }

    /** A seed: trimmed text within MAX_SEED, or "" when there is none. */
    static seed(value) {
        return typeof value === "string" ? value.trim().slice(0, LayerFile.MAX_SEED) : "";
    }

    /**
     * The strokes painted on a layer map, each checked (see PaintStrokes.read): `key` names the
     * field a stroke paints ("rock", "biome"), `paints` whether a value may be painted (null erases).
     * @param {*} raw
     * @param {string} key
     * @param {function(*): boolean} paints
     * @returns {object[]}
     */
    static strokes(raw, key, paints) {
        return PaintStrokes.read(raw, key, paints);
    }

    // ------------------------------------------------------------------ a left-out map carried

    /**
     * A transfer entry as a backup's folder holds it (FA4b, §8 question 5): a map's file as it is,
     * or a left-out map's stored file with its card beside it, marked `carried`.
     * @param {{file: *, card?: object, carried?: boolean}} entry
     * @returns {*}
     */
    static pack(entry) {
        return entry.carried ? { carried: true, card: entry.card ?? {}, file: entry.file } : entry.file;
    }

    /**
     * A backup's content back as a transfer entry (see pack), unchecked.
     * @param {*} content
     * @returns {{file: *, card?: *, carried?: boolean}}
     */
    static unpack(content) {
        if (content && typeof content === "object" && !Array.isArray(content) && content.carried === true && "file" in content) return { file: content.file, card: content.card ?? null, carried: true };
        return { file: content };
    }

    /**
     * A carried map as it may be kept on arrival, or null: its file never read but kept as it came
     * (the import copied it safely, Sanitize.plainTree), any value but none (an unreadable file
     * may be any shape) within the size an import allows for one value; its card checked as any card (WorldRecord.mapCard), without the revision, save
     * time, states and offers its world held, which the arrival writes anew.
     * @param {{file: *, card?: *, carried?: boolean}} entry
     * @returns {{file: *, card: object}|null}
     */
    static carried(entry) {
        if (entry?.carried !== true) return null;
        const file = entry.file;
        if (file === null || file === undefined) return null;
        let size;
        try {
            size = JSON.stringify(file).length;
        } catch {
            return null;
        }
        if (size > FILRODENSWMB.LIMITS.IMPORT.STRING_LENGTH) return null;
        return { file, card: LayerFile.card(entry.card) };
    }

    /**
     * A left-out map's card as it travels (FA4b): checked as any card (WorldRecord.mapCard), without
     * the revision, save time, states and offers its world held, which an arrival writes anew.
     * @param {*} card
     * @returns {object}
     */
    static card(card) {
        const { revision: _revision, savedAt: _savedAt, states: _states, offers: _offers, ...kept } = WorldRecord.mapCard(card);
        return kept;
    }
}
