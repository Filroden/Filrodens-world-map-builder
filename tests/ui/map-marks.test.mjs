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
    assert.equal(MapMarks.couldBeDone({ hasRun: false }), "FILRODENSWMB.UI.NoRunYet");
    assert.equal(MapMarks.couldBeDone({ hasRun: false }, { held: true }), null, "a held regional world reads its parent's run");
    assert.equal(MapMarks.couldBeDone({ hasRun: true }), null);
});

test("an out-of-date Geology map is marked as needing doing (Layers 1)", () => {
    assert.deepEqual(kinds({ geologyStale: true }), ["FILRODENSWMB.UI.MarkOutOfDate"]);
    assert.equal(MapMarks.of({ geologyStale: true })[0].kind, "stale");
});

test("a run edited since is Out of date, and one by an older generator is Older generator, Out of date first", () => {
    assert.deepEqual(kinds({ hasRun: true }), []);
    assert.deepEqual(kinds({ hasRun: true, runEdited: true }), ["FILRODENSWMB.UI.MarkOutOfDate"]);
    assert.deepEqual(kinds({ hasRun: true, older: true }), ["FILRODENSWMB.UI.MarkOlderGenerator"]);
    assert.deepEqual(kinds({ hasRun: true, runEdited: true, older: true }), ["FILRODENSWMB.UI.MarkOutOfDate", "FILRODENSWMB.UI.MarkOlderGenerator"]);
});

test("a held regional world out of date with its parent leads, whatever its run", () => {
    assert.deepEqual(kinds({ hasRun: true, runEdited: true, regionalStale: true }), ["FILRODENSWMB.UI.MarkRegionalOutOfDate", "FILRODENSWMB.UI.MarkOutOfDate"]);
    assert.deepEqual(kinds({ hasRun: false, regionalStale: true }), ["FILRODENSWMB.UI.MarkRegionalOutOfDate"]);
});

test("named marks carry their words; the marks themselves are frozen", () => {
    const [mark] = MapMarks.named(MapMarks.of({ hasRun: true, older: true }));
    assert.equal(mark.label, "[FILRODENSWMB.UI.MarkOlderGenerator]");
    assert.equal(mark.kind, "older");
    assert.ok(Object.isFrozen(MapMarks.MARKS.older));
});

test("one table of marks (FA2, 7.1): every mark has its kind, icon and words in en.json; only the facts are quiet", async () => {
    const { readFileSync } = await import("node:fs");
    const { MARKS } = await import("../../src/studios/world/app/Marks.js");
    const strings = JSON.parse(readFileSync(new URL("../../languages/en.json", import.meta.url), "utf8"));
    for (const [id, mark] of Object.entries(MARKS)) {
        assert.ok(["stale", "older", "held", "unsaved"].includes(mark.kind), `${id}'s kind`);
        assert.ok(mark.icon, `${id}'s icon`);
        for (const key of [mark.label, mark.world, mark.tooltip].filter(Boolean)) assert.ok(strings[key], `${key} is in en.json`);
    }
    assert.deepEqual(Object.keys(MARKS).filter((id) => !MARKS[id].needsDoing), ["held", "elsewhere", "unsaved"]);
    // A left-out map and an older Geology map, as the switcher and the overview read them
    assert.deepEqual(kinds({ leftOut: true }), ["FILRODENSWMB.UI.MarkLeftOut"]);
    assert.deepEqual(kinds({ geologyOlder: true }), ["FILRODENSWMB.UI.MarkOlderGenerator"]);
});
