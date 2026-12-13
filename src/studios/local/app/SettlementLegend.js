import { legendOf } from "./Households.js";

/**
 * What a settlement map's Report holds in its Legend box (FA4d, 11.12; decision 65): the Local
 * studio's `legend` registration, the same shape as the World studio's map types' (MapLegends).
 * Opened once for an export dialogue with the map as it is (its household view, households and
 * roof colours, and the words), it describes the key the image draws: the household view's, while
 * one is on. A settlement's key is the same for any area of it, so the area is not read.
 */
export const SETTLEMENT_LEGEND = Object.freeze({
    /**
     * @param {{view: string|null, households: object|null, colours: Object<string, string>, words: object}} map
     * @returns {{describe: function(object=): {sections: object[]}}}
     */
    open({ view, households, colours = {}, words }) {
        const key = view && households ? legendOf(words, view, households, colours) : null;
        const sections = key?.items?.length ? [{ title: key.title, entries: key.items.map((item) => ({ kind: "swatch", colour: item.colour, label: item.label })) }] : [];
        return { describe: () => ({ sections }) };
    },
});
