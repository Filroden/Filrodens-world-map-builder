import { zipSync } from "../../../vendor/fflate/fflate.js";

/**
 * An export of several parts of one map (L-under c; decision 78): a settlement map's levels, and
 * in Layers 2 a world's maps. The export dialogue lists the parts with a box each, all ticked,
 * when there are two or more; every part ticked is drawn on the same area at the same scale, each
 * its own image named `<file name> - <part>`, and two or more are saved as one zip (both hosts
 * download through the same link, so one rule holds; l-under-plan.md §4, 6).
 *
 * Pure: the zip is made with the vendored fflate, stored rather than compressed again (the images
 * are compressed already).
 */
export const ExportParts = Object.freeze({
    /**
     * The parts ticked, in their order.
     * @param {Array<{id: string}>} parts
     * @param {Set<string>} on
     * @returns {string[]}
     */
    ticked(parts, on) {
        return (parts ?? []).map((part) => part.id).filter((id) => on.has(id));
    },

    /**
     * A part ticked or not: the parts ticked after it, never none (the last one stays ticked).
     * @param {Set<string>} on
     * @param {string} id
     * @param {boolean} checked
     * @returns {Set<string>}
     */
    toggle(on, id, checked) {
        const next = new Set(on);
        if (checked) next.add(id);
        else if (next.size > 1) next.delete(id);
        return next;
    },

    /**
     * A part's file name: the file name chosen and the part's name, "fwmb_karak-dum_town-view_1x -
     * Upper hall.png", without the characters a file name can't hold.
     * @param {string} base
     * @param {string} part
     * @param {string} extension
     */
    fileName(base, part, extension) {
        const name = `${base} - ${String(part ?? "").trim()}`.replace(/[\\/:*?"<>|]+/g, "_");
        return `${name}.${extension}`;
    },

    /**
     * The files as one zip, each by its name (a name met twice is numbered, so none is lost).
     * @param {Array<{name: string, bytes: Uint8Array}>} files
     * @returns {Uint8Array}
     */
    zip(files) {
        const entries = {};
        for (const { name, bytes } of files) {
            let unique = name;
            for (let n = 2; unique in entries; n++) unique = name.replace(/(\.[^.]+)?$/, (ext) => ` (${n})${ext}`);
            entries[unique] = [bytes, { level: 0 }];
        }
        return zipSync(entries, { level: 0, mtime: new Date(2000, 0, 1) });
    },
});
