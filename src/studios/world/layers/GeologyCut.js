import { StrokeHistory } from "../tools/StrokeHistory.js";
import { GeologyFile } from "./GeologyFile.js";

/**
 * A regional world's Geology map at the cut: what the user did to the parent's Geology map inside
 * the crop, moved into the regional world's pixels.
 *
 * - **Painted rock:** the strokes that reach the crop, cropped and scaled as the Surface map's brush
 *   strokes are (StrokeHistory.translate), so the regional world paints the same ground, finer.
 * - **Deposits placed by hand** inside the crop, moved; those outside it stay behind.
 * - **Generated deposits named, hidden or removed** inside the crop, by id: a generated deposit's id
 *   is its cell on the root world's grid (see Geology.deposits), so the regional world makes the
 *   same deposit there and the edit finds it. One whose place the parent no longer knows (its rock
 *   painted over since) stays behind.
 *
 * The regional world's rock itself is made from its own Surface map's digest when it is first
 * opened (see GeologyMap), with these edits over it, so the cut writes its Geology map's file
 * alone, with no digest yet (`madeFrom` null).
 *
 * The same edits are the parent's Geology part of the crop's fingerprint (see CropFingerprint): an
 * edit inside the crop marks a held regional world Out of date, one outside it does not.
 */
export class GeologyCut {
    /**
     * The parent's Geology edits inside a crop, in the regional world's pixels, or null when there
     * are none (or the parent has no Geology map).
     * @param {object} geology - The parent's Geology map (GeologyMap).
     * @param {{cropBox: {x: number, y: number, width: number, height: number}, zoomScale: number, targetWidth: number, targetHeight: number}} plan
     * @returns {{strokes: object[], deposits: {hand: object[], removed: string[], edits: Object<string, object>}}|null}
     */
    static of(geology, { cropBox, zoomScale, targetWidth, targetHeight }) {
        if (!geology?.exists || !cropBox || !(zoomScale > 0)) return null;
        const file = geology.file;
        const strokes = StrokeHistory.translate(file.strokes ?? [], cropBox, zoomScale, targetWidth, targetHeight);
        const move = (deposit) => ({ x: (deposit.x - cropBox.x) * zoomScale, y: (deposit.y - cropBox.y) * zoomScale });
        const inside = ({ x, y }) => x >= 0 && y >= 0 && x < targetWidth && y < targetHeight;
        const hand = [];
        for (const deposit of file.deposits?.hand ?? []) {
            const at = move(deposit);
            if (inside(at)) hand.push({ ...deposit, ...at });
        }
        // A generated deposit's edit goes where the deposit lies inside the crop
        const here = (id) => {
            const deposit = geology.generatedDeposit(id);
            return !!deposit && inside(move(deposit));
        };
        const removed = (file.deposits?.removed ?? []).filter(here);
        const edits = Object.fromEntries(Object.entries(file.deposits?.edits ?? {}).filter(([id]) => here(id)));
        if (!strokes.length && !hand.length && !removed.length && !Object.keys(edits).length) return null;
        return { strokes, deposits: { hand, removed, edits } };
    }

    /**
     * The regional world's Geology map's file, carrying the edits (see of), checked as every file
     * written is; not made yet, so it names no digest.
     * @param {object|null} carried - What `of` gave.
     * @param {string} seed - The regional world's seed (its Surface map's).
     * @returns {object}
     */
    static file(carried, seed) {
        const file = GeologyFile.create({ madeFrom: null, seed });
        if (!carried) return file;
        return GeologyFile.write({ ...file, strokes: carried.strokes, deposits: carried.deposits });
    }
}
