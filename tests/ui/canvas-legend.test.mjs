// The thematic legend over the canvas (FA4d, 11.6): one look (CanvasLegend, in the shell) and one
// place, the canvas's top start, on every map with thematic views: the World studio's thematic
// legends under its information bar, and a settlement map's household views' legend in a box of its
// own where the information bar would be (moved from the top end). And the settlement Report's
// legend registered by the Local studio (11.12), on the World studio's map types' shape.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { after, test } from "node:test";
import { fileURLToPath } from "node:url";
import { Window } from "happy-dom";

const ROOT = fileURLToPath(new URL("../..", import.meta.url));
const window = new Window({ url: "http://localhost/" });
const document = window.document;
Object.assign(globalThis, { window, document });
after(() => window.happyDOM.close());

const { installPlatform } = await import("../../src/platform/index.js");
installPlatform({ i18n: { localize: (key) => key, format: (key, data) => `${key} ${JSON.stringify(data)}`, lang: "en" } });

const { CanvasLegend } = await import("../../src/shell/CanvasLegend.js");
const { HouseholdsView } = await import("../../src/studios/local/app/HouseholdsView.js");
const { LocalStudio } = await import("../../src/studios/local/LocalStudio.js");
const { WORLD_DEFINITION } = await import("../../src/studios/world/definition.js");

test("a legend is its title, a chip while out of date, its fold button and its body, folded to its title", () => {
    const body = document.createElement("div");
    const legend = CanvasLegend.section(document, { id: "rainfall", title: "Rainfall", fold: { action: "toggleThematicLegend", data: { thematicLegendId: "rainfall" } }, chip: { kind: "warning", icon: "history", label: "Out of date" }, body, note: "A note", data: { thematicLegend: "rainfall" } });
    assert.equal(legend.className, "fwmb-legend");
    assert.equal(legend.dataset.legend, "rainfall");
    assert.equal(legend.dataset.thematicLegend, "rainfall");
    const head = legend.querySelector(".fwmb-title");
    assert.deepEqual([...head.children].map((child) => child.className), ["", "fwmb-state-mark fwmb-state-mark--warning", "fwmb-toggle"]);
    const toggle = head.querySelector(".fwmb-toggle");
    assert.deepEqual([toggle.dataset.action, toggle.dataset.thematicLegendId, toggle.getAttribute("aria-expanded")], ["toggleThematicLegend", "rainfall", "true"]);
    assert.equal(legend.children[1], body);
    assert.equal(legend.querySelector(".fwmb-legend-note").textContent, "A note");
    const folded = CanvasLegend.section(document, { id: "x", title: "X", folded: true, fold: () => {}, body: [] });
    assert.ok(folded.classList.contains("fwmb-is-folded"));
    assert.equal(folded.querySelector(".fwmb-toggle").getAttribute("aria-expanded"), "false");
    assert.equal(folded.querySelector(".fwmb-toggle").getAttribute("aria-label"), "FILRODENSWMB.UI.ThematicLegendShow");
});

test("a key of swatches: each its colour and name, its own data, the unit under them", () => {
    const key = CanvasLegend.swatches(document, [{ colour: "#ff0000", label: "Red", data: { thematicClass: "2" } }, { colour: "#00ff00", label: "Green" }], "Peoples");
    const items = [...key.querySelectorAll(".fwmb-classes > span")];
    assert.deepEqual(items.map((item) => [item.textContent, item.querySelector("i").style.getPropertyValue("--swatch")]), [["Red", "#ff0000"], ["Green", "#00ff00"]]);
    assert.equal(items[0].dataset.thematicClass, "2");
    assert.equal(key.querySelector(".fwmb-ramp-unit").textContent, "Peoples");
});

test("a settlement map's household legend sits at the canvas's top start in the one look, folds, and goes with None", () => {
    const surface = document.createElement("div");
    document.body.append(surface);
    const view = new HouseholdsView(surface, { canvas: () => null, kept: { households: { totals: {} }, homes: { points: new Float32Array(), offsets: new Uint32Array() } }, place: { name: "Ashby", kind: "town", walled: false, cave: false } });
    view.showLegend("people");
    const box = surface.querySelector(":scope > .fwmb-legends");
    assert.ok(box.classList.contains("fwmb-legends--own"), "a box of its own where the information bar would be");
    assert.ok(box.classList.contains("fwmb-map-overlay"));
    const legend = box.querySelector(":scope > .fwmb-legend");
    assert.equal(legend.dataset.legend, "people");
    assert.equal(legend.querySelector(".fwmb-title span").textContent, "FILRODENSWMB.UI.SettlementView.people");
    assert.ok(legend.querySelectorAll(".fwmb-classes > span").length >= 2);
    legend.querySelector(".fwmb-toggle").click();
    assert.ok(box.querySelector(".fwmb-legend").classList.contains("fwmb-is-folded"), "folded by its button");
    view.showLegend("wealth");
    assert.equal(box.querySelectorAll(".fwmb-legend").length, 1, "one legend at a time");
    assert.ok(!box.querySelector(".fwmb-legend").classList.contains("fwmb-is-folded"), "folded by view");
    view.showLegend(null);
    assert.equal(box.children.length, 0, "None: the box empty (and hidden by the stylesheet)");
    view.destroy();
    surface.remove();
});

test("both views hand the one legend their keys: neither builds a legend's head itself", () => {
    for (const file of ["src/studios/world/app/ThematicView.js", "src/studios/local/app/HouseholdsView.js"]) {
        const code = readFileSync(join(ROOT, file), "utf8");
        assert.match(code, /CanvasLegend\.section\(/, file);
        assert.doesNotMatch(code, /"fwmb-legend"|fwmb-toggle|fwmb-settlement-legend/, `${file} builds no legend head of its own`);
    }
    const css = readFileSync(join(ROOT, "styles/filrodens-world-map-builder.css"), "utf8");
    assert.doesNotMatch(css, /\.fwmb-settlement-legend|\.fwmb-canvas-readout \.fwmb-(legend\b|classes|ramp|terms)/, "the legend's look is the legends' box's, wherever it is");
});

test("the Local studio registers its Report's legend (11.12) on the World studio's shape: the household view's key, none without one", () => {
    const legend = LocalStudio.definition.legendFor("settlement");
    assert.ok(legend, "registered");
    assert.equal(typeof WORLD_DEFINITION.legendFor("surface").open, typeof legend.open);
    const t = { lang: "en", localize: (key) => key, format: (key) => key };
    const described = legend.open({ view: "people", households: { totals: {} }, words: t }).describe();
    assert.equal(described.sections.length, 1);
    assert.equal(described.sections[0].title, "FILRODENSWMB.UI.SettlementView.people");
    assert.ok(described.sections[0].entries.every((entry) => entry.kind === "swatch" && entry.colour && entry.label));
    assert.deepEqual(legend.open({ view: null, households: { totals: {} }, words: t }).describe().sections, [], "no household view, no key");
});

test("a settlement map's canvas (FA5b): the house's line is read out, not drawn (call 18); the legends fill by column, the state mark in the overlays' colours; the card sheet no wider than 30rem", () => {
    const code = readFileSync(join(ROOT, "src/studios/local/app/HouseholdsView.js"), "utf8");
    assert.match(code, /"fwmb-household-readout fwmb-visually-hidden"/);
    const css = readFileSync(join(ROOT, "styles/filrodens-world-map-builder.css"), "utf8");
    assert.doesNotMatch(css, /\.fwmb-household-readout\s*\{/, "no pill of its own");
    assert.match(css, /\.fwmb-legends \.fwmb-classes \{[^}]*columns: 2/, "by column");
    assert.match(css, /\.fwmb-legends \.fwmb-state-mark[^{]*\{[^}]*background: transparent/);
    assert.match(css, /\.fwmb-household-card--sheet \{[^}]*width: min\(30rem/);
    assert.doesNotMatch(css, /\.fwmb-studio\.fwmb-is-settlement \.fwmb-map-hint/, "the hint shows on a settlement map too (call 23)");
});
