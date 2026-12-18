import { platform } from "../../../platform/index.js";
import { RunInputs } from "./RunInputs.js";
import { MARKS } from "./Marks.js";
import { RunRevisions } from "./RunRevisions.js";

/**
 * A map's marks (S0 step 6, "marks everywhere"): one function from a map's state to its marks,
 * so the layer switcher's Surface segment, the overview's Surface map card and its inspector card,
 * and Peoples and realms' Run heading agree. Worlds' cards keep `WorldRecord.marks`, the world's half.
 */
export const MapMarks = Object.freeze({
    /**
     * The marks for a map's state, most pressing first. A map with no run has none for it (No run
     * yet is said quietly, by the notice block's Could be done; see MapNotices). Pure.
     * @param {{hasRun?: boolean, runEdited?: boolean, older?: boolean, regionalStale?: boolean, geologyStale?: boolean, geologyOlder?: boolean, undergroundStale?: boolean, leftOut?: boolean}} state
     * @returns {Array<{kind: string, icon: string, label: string}>} labels as localisation keys
     */
    of(state) {
        const marks = [];
        if (state.leftOut) marks.push(MARKS.leftOut);
        if (state.regionalStale) marks.push(MARKS.regionalStale);
        if (state.geologyStale) marks.push(MARKS.stale);
        // A Geology map made by older rules (its stamp; FA2), whatever its run
        if (state.geologyOlder) marks.push(MARKS.older);
        if (state.undergroundStale) marks.push(MARKS.stale);
        if (state.hasRun) {
            if (state.runEdited) marks.push(MARKS.stale);
            if (state.older) marks.push(MARKS.older);
        }
        return marks;
    },

    /** The open Surface map's state, as `of` reads it. */
    state(app, { regionalStale = false } = {}) {
        const hasRun = !!app.modelRun || !!app.uiState?.parentRun;
        return {
            hasRun,
            runEdited: hasRun && RunInputs.stale(app),
            older: hasRun && RunRevisions.isOlder("surface", app, app.uiState),
            regionalStale,
        };
    },

    /**
     * One of the open world's maps' marks, by its id (Sub B2a1; see MapStudio.worldMaps), so the
     * layer switcher and the overview mark each map they list: the Geology map Out of date when the
     * surface has moved on, a map of the Surface map's kind by its run (see state). None for an id
     * that names none of the world's maps.
     * @param {object} app
     * @param {string} id
     * @param {{regionalStale?: boolean}} [options] - Whether the world is a held regional world Out of date.
     * @returns {Array<{kind: string, icon: string, label: string}>}
     */
    forMap(app, id, { regionalStale = false } = {}) {
        const map = app.worldMap?.(id) ?? null;
        if (!map) return [];
        if (map.type === "geology") return this.geology(app);
        // An Underground map (its digest and, from B3b, its run) or the Aerial map (4b): by its
        // kind's run as the notice block reads it (MapRuns), so the switcher, the overview and the
        // notices agree (Ken's 4b tests: Warmth and a new island marked only Peoples and realms)
        if (map.type === "underground" || map.type === "aerial") {
            const run = app.definition?.runFor?.(map.type)?.maps?.(app)?.find((each) => each.id === id || each.id === map.id) ?? null;
            if (!run) return this.of({ undergroundStale: !!map.map?.stale });
            return this.of({ leftOut: run.state === "leftOut", undergroundStale: run.state === "stale" || !!map.map?.stale, hasRun: true, older: run.state === "older" || !!run.also?.includes("older") });
        }
        // The run read is the Surface map's, whichever map is in view (an Underground map's document may be; Sub B2b1)
        const read = () => this.state(app, { regionalStale });
        return this.of(app.onSurface ? app.onSurface(read) : read());
    },

    /** Marks with their labels localised, for a template. */
    named(marks) {
        return marks.map((mark) => ({ ...mark, label: platform.i18n.localize(mark.label) }));
    },

    /**
     * The open Geology map's marks: Out of date, Older rules, or Can’t be opened (FA2).
     * @param {object} app
     */
    geology(app) {
        const geology = app.geology;
        return this.of({ leftOut: !!geology?.leftOut, geologyStale: !!geology?.stale, geologyOlder: !!geology?.older });
    },

    /** The one table of kinds (Marks.js). */
    MARKS,
});
