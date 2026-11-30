// Where a culture lives and how readily it mines, and Peoples and realms' Underground section
// (U-surface's U1; GeneratorSettings): absent values give today's, so a map or culture saved
// before reads as it did; Underground settlements follows the cultures until set, Mines is on;
// the Generate panel's settings keep the section only once it is set; which cultures each part
// of a run would take. Read by no run yet (U2), so the run's own settings are unchanged.
import assert from "node:assert/strict";
import { test } from "node:test";

const { FILRODENSWMB } = await import("../../src/config.js");
const { culturesBelow, culturesByRun, dwellingOf, miningAffinityOf, miningWordOf, panelSettings, panelUnderground, resolveSettings, resolveUnderground } = await import("../../src/studios/world/generator/GeneratorSettings.js");

const surface = { id: "a", name: "Valefolk" };
const both = { id: "b", name: "Hillfolk", dwelling: "both", miningAffinity: 0.3 };
const below = { id: "c", name: "Stonefolk", dwelling: "underground", miningAffinity: 0.8 };

test("a culture's Dwelling is surface when missing or unknown, and its mining affinity neutral, kept within -1 to 1", () => {
    assert.equal(dwellingOf(surface), "surface");
    assert.equal(dwellingOf({ dwelling: "sky" }), "surface");
    assert.equal(dwellingOf(both), "both");
    assert.equal(dwellingOf(below), "underground");
    assert.equal(miningAffinityOf(surface), 0);
    assert.equal(miningAffinityOf({ miningAffinity: 4 }), 1);
    assert.equal(miningAffinityOf({ miningAffinity: -4 }), -1);
    assert.equal(miningAffinityOf({ miningAffinity: "0.5" }), 0, "a number only");
    assert.deepEqual(FILRODENSWMB.GENERATOR.CULTURES.DWELLINGS, ["surface", "both", "underground"]);
});

test("mining affinity reads as five words, Neutral at 0 (board M1b)", () => {
    const words = [-1, -0.6, -0.5, -0.2, -0.1, 0, 0.1, 0.2, 0.5, 0.6, 1].map(miningWordOf);
    assert.deepEqual(words, ["Shuns", "Shuns", "Reluctant", "Reluctant", "Neutral", "Neutral", "Neutral", "Keen", "Keen", "Eager", "Eager"]);
});

test("Underground settlements follows the cultures until set; Mines is on until set", () => {
    assert.deepEqual(resolveUnderground(undefined, [surface]), { settlements: false, mines: true, setSettlements: false, setMines: false });
    assert.deepEqual(resolveUnderground(undefined, []), { settlements: false, mines: true, setSettlements: false, setMines: false }, "no cultures: the default culture lives on the surface");
    assert.equal(resolveUnderground(undefined, [surface, both]).settlements, true, "on once a culture lives below");
    assert.equal(resolveUnderground({ settlements: false }, [below]).settlements, false, "as set");
    assert.equal(resolveUnderground({ settlements: true }, [surface]).settlements, true, "as set, though no culture lives below");
    assert.deepEqual(resolveUnderground({ mines: false, settlements: "yes" }, [below]), { settlements: true, mines: false, setSettlements: false, setMines: true });
    assert.deepEqual(culturesBelow([surface, both, below]).map((culture) => culture.id), ["b", "c"]);
});

test("each part of a run takes its cultures; with settlements off, those living only below are unplaced", () => {
    const ids = (part) => part.map((culture) => culture.id);
    const on = culturesByRun([surface, both, below], { settlements: true });
    assert.deepEqual([ids(on.surface), ids(on.underground), ids(on.unplaced)], [["a", "b"], ["b", "c"], []]);
    const off = culturesByRun([surface, both, below], { settlements: false });
    assert.deepEqual([ids(off.surface), ids(off.underground), ids(off.unplaced)], [["a", "b"], [], ["c"]]);
});

test("the panel's settings keep the section only once set, so a map that never set it saves as before", () => {
    assert.ok(!("underground" in panelSettings()), "absent by default");
    assert.ok(!("underground" in panelSettings({ underground: { settlements: "on", mines: 1 } })), "only true or false is kept");
    assert.deepEqual(panelSettings({ underground: { mines: false, other: true } }).underground, { mines: false });
    assert.deepEqual(panelSettings(panelSettings({ underground: { settlements: true, mines: true } })).underground, { settlements: true, mines: true }, "stable");
    assert.equal(panelUnderground(null), null);
    // The run's own settings are as they were (U2 reads the section)
    const saved = { seed: "s", underground: { settlements: true }, cultures: [below] };
    assert.ok(!("underground" in resolveSettings(saved, "x")), "a run reads no Underground setting yet");
    assert.deepEqual(resolveSettings(saved, "x").cultures, [below]);
});
