import { GeneratorRevision } from "../generator/GeneratorRevision.js";
import { platform } from "../../../platform/index.js";
import { RunInputs } from "./RunInputs.js";

/**
 * The marks a map can carry (the design system's StateMarks card), as they show: one set everywhere.
 * Every mark is of the needs-doing kind: something made from something else has fallen behind it,
 * and acting puts it right, so each keeps the warning's colour and is counted by Generate all.
 * What could be done but nothing requires (a first run) is never a mark: it is said quietly, as a
 * fact, where it applies (see couldBeDone).
 */
const MARKS = Object.freeze({
    // What the run read has changed since (RunInputs.stale): the map's own edits included
    runEdited: Object.freeze({ kind: "stale", icon: "warning-mark", label: "FILRODENSWMB.UI.MarkOutOfDate" }),
    // Made by an older generator, whose rules it keeps until it is generated again (GeneratorRevision)
    older: Object.freeze({ kind: "older", icon: "history", label: "FILRODENSWMB.UI.MarkOlderGenerator" }),
    // The Geology map: the Surface map has moved on since it was made (see GeologyMap)
    geologyStale: Object.freeze({ kind: "stale", icon: "warning-mark", label: "FILRODENSWMB.UI.MarkOutOfDate" }),
    // An Underground map: the same, by the digest its caverns were made from (see UndergroundMap)
    undergroundStale: Object.freeze({ kind: "stale", icon: "warning-mark", label: "FILRODENSWMB.UI.MarkOutOfDate" }),
    // The world it belongs to: a held regional world whose parent changed what it shows (S0 step 5)
    regionalStale: Object.freeze({ kind: "stale", icon: "sync", label: "FILRODENSWMB.UI.MarkRegionalOutOfDate" }),
});

/**
 * A map's marks (S0 step 6, "marks everywhere"): one function from a map's state to its marks,
 * so the layer switcher's Surface segment, the overview's Surface map card and its inspector card,
 * and Peoples and realms' Run heading agree. Worlds' cards keep `WorldRecord.marks`, the world's half.
 */
export const MapMarks = Object.freeze({
    /**
     * The marks for a map's state, most pressing first. A map with no run has none for it (see
     * couldBeDone). Pure.
     * @param {{hasRun?: boolean, runEdited?: boolean, older?: boolean, regionalStale?: boolean, geologyStale?: boolean, undergroundStale?: boolean}} state
     * @returns {Array<{kind: string, icon: string, label: string}>} labels as localisation keys
     */
    of(state) {
        const marks = [];
        if (state.regionalStale) marks.push(MARKS.regionalStale);
        if (state.geologyStale) marks.push(MARKS.geologyStale);
        if (state.undergroundStale) marks.push(MARKS.undergroundStale);
        if (state.hasRun) {
            if (state.runEdited) marks.push(MARKS.runEdited);
            if (state.older) marks.push(MARKS.older);
        }
        return marks;
    },

    /**
     * What could be done on a map but nothing requires, in quiet words (never a mark, never counted):
     * a Surface map's first run. Null when there is nothing to offer (a held regional world reads
     * its parent's run).
     * @param {{hasRun?: boolean}} state
     * @param {{held?: boolean}} [options]
     * @returns {string|null} A localisation key.
     */
    couldBeDone(state, { held = false } = {}) {
        return !state.hasRun && !held ? "FILRODENSWMB.UI.NoRunYet" : null;
    },

    /** The open Surface map's state, as `of` reads it. */
    state(app, { regionalStale = false } = {}) {
        const hasRun = !!app.modelRun || !!app.uiState?.parentRun;
        return {
            hasRun,
            runEdited: hasRun && RunInputs.stale(app),
            older: hasRun && GeneratorRevision.isOlder(app.uiState),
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
        if (map.type === "geology") return this.of({ geologyStale: !!app.geology?.stale });
        // An Underground map (Sub B2a2): Out of date by its own digest; it has no run until B3
        if (map.type === "underground") return this.of({ undergroundStale: !!map.map?.stale });
        // The run read is the Surface map's, whichever map is in view (an Underground map's document may be; Sub B2b1)
        const read = () => this.state(app, { regionalStale });
        return this.of(app.onSurface ? app.onSurface(read) : read());
    },

    /** Marks with their labels localised, for a template. */
    named(marks) {
        return marks.map((mark) => ({ ...mark, label: platform.i18n.localize(mark.label) }));
    },

    /** The kinds, for tests. */
    MARKS,
});
