/**
 * The one table of marks a map or a world can carry (FA2, 7.1; the design system's StateMarks
 * card), read by MapMarks (the layer switcher, the overview and its inspector, Peoples and realms'
 * Run heading), WorldsPanel (Worlds' cards and a world's maps) and SettlementMaps (a settlement
 * map's card), so a mark reads the same wherever it shows.
 *
 * Each mark has its kind (its look: `stale` and `older` the warning's colour, `held` the accent,
 * `unsaved` quiet), its icon, its words (`label`), its words on a world's card where they must name
 * the map (`world`), a tooltip where it has one, and whether it is of the **needs-doing** kind
 * (`needsDoing`): something made from something else has fallen behind it, and acting puts it
 * right. Generate all reads that flag for what it counts (FA3 decides which it acts on). What could
 * be done but nothing requires (a first run) is never a mark: it is said quietly (see
 * MapMarks.couldBeDone).
 *
 * Pure data: no imports, so any part of the studio can read it.
 */
const mark = (fields) => Object.freeze({ needsDoing: true, ...fields });

export const MARKS = Object.freeze({
    // What the run read has changed since (RunInputs.stale): the map's own edits included
    runEdited: mark({ kind: "stale", icon: "warning-mark", label: "FILRODENSWMB.UI.MarkOutOfDate" }),
    // Made by an older generator, whose rules it keeps until it is generated again (GeneratorRevision;
    // a Geology map's rules stamp, a settlement map's engine revision)
    older: mark({ kind: "older", icon: "history", label: "FILRODENSWMB.UI.MarkOlderGenerator" }),
    // The Geology map: the Surface map has moved on since it was made (see GeologyMap)
    geologyStale: mark({ kind: "stale", icon: "warning-mark", label: "FILRODENSWMB.UI.MarkOutOfDate", world: "FILRODENSWMB.UI.MarkGeologyOutOfDate" }),
    // An Underground map: the same, by the digest its caverns were made from (see UndergroundMap)
    undergroundStale: mark({ kind: "stale", icon: "warning-mark", label: "FILRODENSWMB.UI.MarkOutOfDate", world: "FILRODENSWMB.UI.MarkUndergroundOutOfDate" }),
    // A held regional world whose parent changed what it shows (S0 step 5), the same words everywhere
    regionalStale: mark({ kind: "stale", icon: "sync", label: "FILRODENSWMB.UI.MarkRegionalOutOfDate" }),
    // A settlement map whose pin or the world round it changed since it was kept (OutOfDate)
    settlementStale: mark({ kind: "stale", icon: "warning-mark", label: "FILRODENSWMB.UI.MarkOutOfDate" }),
    // A settlement map whose pin is gone
    pinGone: mark({ kind: "stale", icon: "warning-mark", label: "FILRODENSWMB.UI.MarkPinGone" }),
    // A layer map whose saved file can't be read here (FA2): left out, kept as it is until the user chooses
    leftOut: mark({ kind: "stale", icon: "warning-mark", label: "FILRODENSWMB.UI.MarkLeftOut" }),
    // A held regional world (its parent's to change)
    held: mark({ kind: "held", icon: "lock", label: "FILRODENSWMB.UI.MarkRegionalWorld", needsDoing: false }),
    // Open for editing in another tab or window (WL): Worlds' own, from the host's locks
    elsewhere: mark({ kind: "held", icon: "open-in-new", label: "FILRODENSWMB.UI.MarkOpenElsewhere", tooltip: "FILRODENSWMB.UI.MarkOpenElsewhereHint", needsDoing: false }),
    // A settlement map changed since the world was saved (FA2, 7.3): a fact, quiet, never counted
    unsaved: mark({ kind: "unsaved", icon: "save", label: "FILRODENSWMB.UI.MarkUnsaved", tooltip: "FILRODENSWMB.UI.SettlementMapUnsavedHint", needsDoing: false }),
});
