// A map's marks (MapMarks, S0 step 6): one function from a map's state to its marks, read by the
// layer switcher's Surface segment, the overview's Surface map card and Peoples and realms' Run heading.
import assert from "node:assert/strict";
import { test } from "node:test";

const { installPlatform } = await import("../../src/platform/index.js");
installPlatform({ i18n: { localize: (key) => `[${key}]`, format: (key) => key, lang: "en" } });
const { MapMarks } = await import("../../src/studios/world/app/MapMarks.js");

const kinds = (state) => MapMarks.of(state).map((mark) => mark.label);

test("a map with no run has no mark: what could be done is said quietly, never as a mark (Layers 1)", () => {
    assert.deepEqual(kinds({ hasRun: false }), []);
    assert.deepEqual(kinds({ hasRun: false, runEdited: true, older: true }), [], "without a run there is nothing to be out of date or older");
    // What could be done (No run yet) is the notice block's quiet item (FA4a; see MapNotices), never a mark here
    assert.equal(MapMarks.couldBeDone, undefined);
});

test("an out-of-date Geology map is marked as needing doing (Layers 1)", () => {
    assert.deepEqual(kinds({ geologyStale: true }), ["FILRODENSWMB.UI.MarkOutOfDate"]);
    assert.equal(MapMarks.of({ geologyStale: true })[0].kind, "stale");
});

test("a run edited since is Out of date, and one by an older generator is Older rules, Out of date first", () => {
    assert.deepEqual(kinds({ hasRun: true }), []);
    assert.deepEqual(kinds({ hasRun: true, runEdited: true }), ["FILRODENSWMB.UI.MarkOutOfDate"]);
    assert.deepEqual(kinds({ hasRun: true, older: true }), ["FILRODENSWMB.UI.MarkOlderRules"]);
    assert.deepEqual(kinds({ hasRun: true, runEdited: true, older: true }), ["FILRODENSWMB.UI.MarkOutOfDate", "FILRODENSWMB.UI.MarkOlderRules"]);
});

test("a held regional world out of date with its parent leads, whatever its run", () => {
    // The same words as any Out of date (decision 69: a state's words are the same on every map), its own icon
    const icons = (state) => MapMarks.of(state).map((mark) => mark.icon);
    assert.deepEqual(kinds({ hasRun: true, runEdited: true, regionalStale: true }), ["FILRODENSWMB.UI.MarkOutOfDate", "FILRODENSWMB.UI.MarkOutOfDate"]);
    assert.deepEqual(icons({ hasRun: true, runEdited: true, regionalStale: true }), ["sync", "warning-mark"]);
    assert.deepEqual(kinds({ hasRun: false, regionalStale: true }), ["FILRODENSWMB.UI.MarkOutOfDate"]);
});

test("named marks carry their words; the marks themselves are frozen", () => {
    const [mark] = MapMarks.named(MapMarks.of({ hasRun: true, older: true }));
    assert.equal(mark.label, "[FILRODENSWMB.UI.MarkOlderRules]");
    assert.equal(mark.kind, "older");
    assert.ok(Object.isFrozen(MapMarks.MARKS.older));
});

test("one table of marks (FA2, 7.1; FA4a): every mark has its kind, icon and words in en.json; only the facts and what could be done are quiet", async () => {
    const { readFileSync } = await import("node:fs");
    const { MARKS } = await import("../../src/studios/world/app/Marks.js");
    const strings = JSON.parse(readFileSync(new URL("../../languages/en.json", import.meta.url), "utf8"));
    for (const [id, mark] of Object.entries(MARKS)) {
        assert.ok(["stale", "older", "unopened", "pin-gone", "quiet", "held", "unsaved"].includes(mark.kind), `${id}'s kind`);
        // A could-be-done chip has no icon (the StateMarks card); every other has one
        assert.equal(!!mark.icon, mark.kind !== "quiet", `${id}'s icon`);
        for (const key of [mark.label, mark.world, mark.tooltip].filter(Boolean)) assert.ok(strings[key], `${key} is in en.json`);
    }
    assert.deepEqual(Object.keys(MARKS).filter((id) => !MARKS[id].needsDoing), ["noRun", "terrain", "held", "elsewhere", "unsaved"]);
    // A left-out map and an older Geology map, as the switcher and the overview read them
    assert.deepEqual(kinds({ leftOut: true }), ["FILRODENSWMB.UI.MarkLeftOut"]);
    assert.deepEqual(kinds({ geologyOlder: true }), ["FILRODENSWMB.UI.MarkOlderRules"]);
});
