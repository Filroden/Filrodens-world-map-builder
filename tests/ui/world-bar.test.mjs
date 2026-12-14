// The world bar (templates/shell/worldbar.hbs, S0 step 3): its fold order, the parts that never
// fold, and the first-opening notice's text (FirstOpening). The bar's measuring and the modes are
// checked in a browser (the step's web checks).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import { STUDIO_SHEET, stylesheet } from "../support/stylesheets.mjs";
import { foldLevel } from "../../src/shell/BarFold.js";
import { WORLD_BAR_LEVELS } from "../../src/shell/WorldBarFold.js";
import { FirstOpening } from "../../src/studios/world/app/FirstOpening.js";

const ROOT = fileURLToPath(new URL("../..", import.meta.url));
const CSS = stylesheet(STUDIO_SHEET);
const TEMPLATE = readFileSync(`${ROOT}templates/shell/worldbar.hbs`, "utf8");
const EN = JSON.parse(readFileSync(`${ROOT}languages/en.json`, "utf8"));

test("the bar folds as little as it can: the first level that fits, the last when none does", () => {
    const widths = [1700, 1500, 1380, 1210, 1020, 900];
    assert.equal(WORLD_BAR_LEVELS, widths.length);
    assert.equal(foldLevel(widths, 1800), 0);
    assert.equal(foldLevel(widths, 1600), 1);
    assert.equal(foldLevel(widths, 1400), 2);
    assert.equal(foldLevel(widths, 1100), 4);
    assert.equal(foldLevel(widths, 700), 5);
});

test("each fold has its form in the stylesheet, and Save world never folds", () => {
    const foldRules = [...CSS.matchAll(/\.fwmb-worldbar(?::not\()?(?::is\()?\[data-fold[^{]*\{[^}]*\}/g)].map((match) => match[0]);
    assert.ok(foldRules.length >= 5, "the folds' rules");
    for (const rule of foldRules) {
        for (const never of [".fwmb-save"]) assert.ok(!rule.includes(never), `${never} is never folded: ${rule.slice(0, 80)}`);
    }
    // Open world and Save as into the menu from 1, short names from 2, Settlement maps gone from 3,
    // the layer menu from 4, the name shortened at 5
    assert.match(CSS, /\.fwmb-worldbar:not\(\[data-fold="0"\]\) \.fwmb-worldbar-files \{\s*display: none;/);
    assert.match(CSS, /\.fwmb-worldbar\[data-fold="0"\] \.fwmb-fold-menu \{\s*display: none;/);
    assert.match(CSS, /\.fwmb-worldbar:not\(\[data-fold="0"\], \[data-fold="1"\]\) \.fwmb-fold-short \{\s*display: inline;/);
    assert.match(CSS, /\.fwmb-worldbar:is\(\[data-fold="3"\], \[data-fold="4"\], \[data-fold="5"\]\) \.fwmb-worldbar-settlements \{\s*display: none;/);
    assert.match(CSS, /\.fwmb-worldbar:is\(\[data-fold="4"\], \[data-fold="5"\]\) \.fwmb-layers-menu \{\s*display: flex;/);
    assert.match(CSS, /\.fwmb-worldbar\[data-fold="5"\] \.fwmb-worldbar-menu \{\s*max-width:/);
    for (const part of ["fwmb-world-menu", "fwmb-save", "fwmb-worldbar-files", "fwmb-layers", "fwmb-layer--world", "fwmb-layers-menu", "fwmb-worldbar-settlements"]) assert.ok(TEMPLATE.includes(part), `the template draws ${part}`);
    // Create and Explore left the bar (S0 step 6, Ken, 2026-11-20): one rail holds both stages
    assert.ok(!TEMPLATE.includes("fwmb-mode-switch") && !TEMPLATE.includes("chooseMode"), "no mode switch");
    assert.ok(!TEMPLATE.includes("fwmb-worldbar-world"), "no World menu: the world's tools are the world's rail (World in the layer switcher)");
});

test("parts later tracks fill are drawn disabled, keeping their tooltips (aria-disabled, never disabled)", () => {
    assert.ok(!/\sdisabled[\s>]/.test(TEMPLATE), "no part is disabled outright, so its tooltip still shows");
    assert.match(EN["FILRODENSWMB.UI.NotBuiltYet"], /\{name\}/);
});

const i18n = { localize: (key) => EN[key] ?? key, format: (key, data) => (EN[key] ?? key).replace(/\{(\w+)\}/g, (_, name) => String(data[name])), lang: "en" };

test("a world made from a 4.3 map is told what changed", () => {
    const plain = FirstOpening.context({ held: false, migration: { from: "4.3", changed: [] } }, { source: null, link: "https://example.com" }, i18n);
    assert.deepEqual(plain.items, [EN["FILRODENSWMB.UI.FirstOpeningSurface"], EN["FILRODENSWMB.UI.FirstOpeningSettings"]]);
    assert.equal(plain.link, "https://example.com");
});

test("a held regional world is told where its settings come from, and what was taken or carried up", () => {
    const held = FirstOpening.context({ held: true, migration: { from: "4.3", changed: ["climate", "styles", "icons"], addedStyles: 2, addedBiomes: 1 } }, { source: "Aethoria", link: "" }, i18n);
    assert.equal(held.items.length, 4);
    assert.match(held.items[1], /held by “Aethoria”/);
    assert.match(held.items[2], /those of “Aethoria” are used now: Styles and icons and Climate|those of “Aethoria” are used now: Climate and Styles and icons/);
    assert.match(held.items[3], /2 styles and 1 custom biomes it had of its own were added to “Aethoria”/);
    const unchanged = FirstOpening.context({ held: true, migration: { from: "4.3", changed: [] } }, { source: "Aethoria", link: "" }, i18n);
    assert.equal(unchanged.items.length, 2);
});

test("with no world open the bar holds no switcher, no map stack and no settlement maps (FA5b, 1.14)", () => {
    const start = TEMPLATE.indexOf("{{#unless worldBar.noWorld}}");
    const end = TEMPLATE.indexOf("{{/unless}}", TEMPLATE.lastIndexOf("fwmb-worldbar-settlements"));
    assert.ok(start > 0 && end > start, "one block, closed after the settlement maps");
    const hidden = TEMPLATE.slice(start, end);
    for (const part of ['class="fwmb-layers"', "fwmb-worldbar-settlements", 'class="fwmb-sep"']) assert.ok(hidden.includes(part), `${part} is inside it`);
});
