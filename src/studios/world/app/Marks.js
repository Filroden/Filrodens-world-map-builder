/**
 * The one table of marks a map or a world can carry (FA2, 7.1; decision 69; the design system's
 * StateMarks card), read by the notice block (MapNotices: an item's chips), MapMarks (the layer
 * switcher, the overview's cards, Peoples and realms' Run heading), WorldsPanel (Worlds' cards) and
 * SettlementMaps (the settlement maps' table), so a mark reads the same wherever it shows.
 *
 * Keyed by the state it says (the runs' states; see MapRuns). Each mark has its kind (its look:
 * `stale`, `older`, `unopened` and `pin-gone` the warning's colour, each its own icon; `quiet` for
 * what could be done, no icon; `held` the accent; `unsaved` quiet), its icon, its words (`label`,
 * the state's short words, the same on every map: never "Geology map out of date"), a tooltip where
 * it has one, and whether it is of the **needs-doing** kind (`needsDoing`): something made from
 * something else has fallen behind it, or can't be used, and the user's act puts it right. Those are
 * counted; what could be done (No run yet, Older terrain) never is.
 *
 * Pure data: no imports, so any part of the studio can read it.
 */
const mark = (fields) => Object.freeze({ needsDoing: true, ...fields });

export const MARKS = Object.freeze({
    // What the map was made from has changed since (a run's inputs, RunInputs; a Geology or Underground
    // map's surface digest; a settlement map's pin and the world round it)
    stale: mark({ kind: "stale", icon: "warning-mark", label: "FILRODENSWMB.UI.MarkOutOfDate" }),
    // A held regional world whose parent changed what it shows (S0 step 5): the same words, its own icon
    regionalStale: mark({ kind: "stale", icon: "sync", label: "FILRODENSWMB.UI.MarkOutOfDate" }),
    // Made by older rules, which it keeps until it is made again (GeneratorRevision; a Geology map's
    // rules stamp, a settlement map's engine revision)
    older: mark({ kind: "older", icon: "history", label: "FILRODENSWMB.UI.MarkOlderRules" }),
    // A layer map whose saved file can't be read here (FA2): kept as it is until the user chooses.
    // A map that can't be opened (left out): its own icon
    leftOut: mark({ kind: "unopened", icon: "broken-image", label: "FILRODENSWMB.UI.MarkLeftOut" }),
    // A settlement map whose pin is gone: its own icon
    pinGone: mark({ kind: "pin-gone", icon: "location-off", label: "FILRODENSWMB.UI.MarkPinGone" }),
    // Could be done, quietly (never counted): a map with no run yet, and older terrain rules on offer
    noRun: mark({ kind: "quiet", icon: null, label: "FILRODENSWMB.UI.MarkNoRun", needsDoing: false }),
    terrain: mark({ kind: "quiet", icon: null, label: "FILRODENSWMB.UI.MarkOlderTerrain", needsDoing: false }),
    // A held regional world (its parent's to change)
    held: mark({ kind: "held", icon: "lock", label: "FILRODENSWMB.UI.MarkRegionalWorld", needsDoing: false }),
    // Open for editing in another tab or window (WL): Worlds' own, from the host's locks
    elsewhere: mark({ kind: "held", icon: "open-in-new", label: "FILRODENSWMB.UI.MarkOpenElsewhere", tooltip: "FILRODENSWMB.UI.MarkOpenElsewhereHint", needsDoing: false }),
    // A settlement map changed since the world was saved (FA2, 7.3): a fact, quiet, never counted
    unsaved: mark({ kind: "unsaved", icon: "save", label: "FILRODENSWMB.UI.MarkUnsaved", tooltip: "FILRODENSWMB.UI.SettlementMapUnsavedHint", needsDoing: false }),
});

/** The needs-doing states in the order an item says them (decision 69: the most pressing first). */
export const NEEDS_ORDER = Object.freeze(["leftOut", "pinGone", "regionalStale", "stale", "older"]);
