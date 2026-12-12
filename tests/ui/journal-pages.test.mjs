// Every map's journal page in one shape (FA4b, §5 of its plan; JournalPage, MapPages): a title and
// lede, then Made, Holds, the map type's own sections and Links; the Surface map keeps every row its
// page had, the generator's working values last in Generator settings, a plain section (§10, 3);
// figures by Measure; the settlement map's page on the same partial; and each map's journal entry
// named "{world}: {map}" (§10, 4).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import Handlebars from "handlebars";
import { Window } from "happy-dom";

const ROOT = fileURLToPath(new URL("../..", import.meta.url));
const window = new Window({ url: "http://localhost/" });
Object.assign(globalThis, { window, document: window.document });
const document = window.document;

const { installPlatform, platform } = await import("../../src/platform/index.js");
const { createWebTemplates, registerHelpers } = await import("../../src/platform/web/templates.js");
// Each key read back without its prefix, a format with its values after it
const bare = (key) => key.replace(/^FILRODENSWMB\.(UI|JOURNAL)\./, "");
const i18n = { localize: (key) => bare(key), format: (key, data) => `${bare(key)} ${Object.values(data).join(",")}`, lang: "en" };
const handlebars = Handlebars.create();
registerHelpers(handlebars, i18n);
const templates = createWebTemplates({ handlebars, prefix: "modules/filrodens-world-map-builder/templates/", fetchText: async (path) => readFileSync(join(ROOT, "templates", path), "utf8") });
await templates.load(["shell/parts/journal-page.hbs"]);
installPlatform({ i18n, templates, notify: { info: () => {}, warn: () => {}, error: () => {} }, utils: { ...platform.utils } });

const { JournalPage } = await import("../../src/shell/JournalPage.js");
const { MapPages } = await import("../../src/studios/world/app/MapPages.js");
const { MapKinds } = await import("../../src/studios/world/app/MapKinds.js");
const { SurfacePage } = await import("../../src/studios/world/app/SurfacePage.js");
const { Worlds } = await import("../../src/kernel/worlds/Worlds.js");

/** A Standard map's data with its world's settings, as the save merges them. */
const standard = () => ({
    seed: "p0jbva",
    mapWidth: 1600,
    mapHeight: 1000,
    gridType: "hexR",
    gridSize: 50,
    generationEngine: "standard",
    terrainVersion: 4,
    params: {
        seaLevel: 0.2,
        globalTemp: 0.5,
        globalMoisture: 0.25,
        seasonOffset: 0,
        latTop: 60,
        latBottom: -10,
        riverDensity: 40,
        noise: { offsetX: 12.5, offsetY: -3, elevation: { scale: 0.004, octaves: 6, stretch: 1.2 }, moisture: { scale: 0.002, octaves: 4 }, temperature: { scale: 0.001, octaves: 3 } },
        hydrology: { springAltOffset: 0.1, springMoistMin: 0.3, riverWidthScale: 1, riverMeander: 0.5 },
        climate: { altCooling: 0.6, freezingThreshold: 0.1 },
        display: { contourInterval: 0.05, reliefShading: 0.4, seabedRelief: 0.3, biomeAlphaActive: 0.9, biomeAlphaInactive: 0.6, regionOpacity: 0.35, waterHue: 210, waterSaturation: 0.5, waterClarity: 0.7 },
        customColors: { forest: [10, 120, 30] },
    },
    customBiomes: [{ name: "Ashlands", color: [90, 80, 70], rules: {} }],
    mapPins: Array.from({ length: 1234 }, (_, index) => ({ id: `p${index}`, type: "town" })),
    mapRoutes: [{}, {}],
});

const labels = (section) => section.rows.map((row) => row[0].text);
const sectionOf = (page, title) => page.sections.find((section) => section.title === title);

test("the Surface page: Made, Holds, its own sections and Links, the generator's working values last", () => {
    const page = SurfacePage.of(standard(), { title: "Surface map", links: ["To Underground map 1"] });
    assert.equal(page.name, "Surface map");
    assert.equal(page.lede, "LedeSurface");
    assert.deepEqual(page.sections.map((section) => section.title), ["SectionMade", "SectionHolds", "SectionTopography", "SectionClimate", "SectionHydrology", "LinksOnThisMap", "SectionBiomePalette", "SectionGenerator"]);
    assert.deepEqual(labels(sectionOf(page, "SectionMade")), ["Seed", "Resolution", "Grid", "GenerationEngine"], "no zoom on a map that is not regional");
    assert.deepEqual(sectionOf(page, "SectionMade").rows[0][1], { text: "p0jbva", mono: true });
    // Figures by Measure: a count with the language's grouping
    assert.deepEqual(sectionOf(page, "SectionHolds").rows.find((row) => row[0].text === "FeaturePointsOfInterest")[1], { text: "1,234" });
    assert.deepEqual(sectionOf(page, "LinksOnThisMap").list, ["To Underground map 1"]);
    // The palette: three columns, each colour with its swatch
    const palette = sectionOf(page, "SectionBiomePalette");
    assert.deepEqual(palette.columns, ["BiomeClassification", "HexValue", "BiomePlacement"]);
    assert.deepEqual(palette.rows.map((row) => [row[0].text, row[1].swatch]), [["FILRODENSWMB.BIOMES.forest", "#0a781e"], ["Ashlands", "#5a5046"]]);
    // The working values only in Generator settings, and every row the page had kept (§10, 3)
    const generator = labels(sectionOf(page, "SectionGenerator"));
    assert.deepEqual(generator, ["NoiseOffset", "ElevScale", "ElevOctaves", "ElevStretch", "MoistScale", "MoistOctaves", "TempScale", "TempOctaves", "ContourInterval", "ReliefShading", "SeabedRelief", "AlphaActive", "AlphaInactive", "RegionOpacity", "WaterHue", "WaterSaturation", "WaterClarity"]);
    assert.equal(sectionOf(page, "SectionGenerator").rows.find((row) => row[0].text === "ElevScale")[1].text, "250", "a scale as its slider shows it");
    for (const section of page.sections.slice(0, -1)) for (const label of section.rows?.map((row) => row[0].text) ?? []) assert.ok(!generator.includes(label), `${label} only in Generator settings`);
    assert.deepEqual(labels(sectionOf(page, "SectionTopography")), ["SeaLevel"]);
    assert.deepEqual(labels(sectionOf(page, "SectionClimate")), ["TempBase", "MoistBase", "SeasonOffset", "Latitudes"]);
    assert.deepEqual(labels(sectionOf(page, "SectionHydrology")), ["RiverDensity", "SpringAltOffset", "SpringMoistMin", "RiverWidth", "RiverMeander", "AltCooling", "FreezingThreshold"]);
});

test("each engine's own rows, and an empty palette's line", () => {
    const advanced = SurfacePage.of({ ...standard(), generationEngine: "advanced", params: { ...standard().params, tectonicPlates: 12, coastlineFracture: 0.3, shelfRange: 0.2, continentalGrouping: 0.5 } }, { title: "Surface map" });
    assert.deepEqual(labels(sectionOf(advanced, "SectionTopography")).slice(0, 4), ["TectonicPlates", "CoastlineFracture", "ShelfRange", "ContinentalGrouping"]);
    assert.deepEqual(labels(sectionOf(advanced, "SectionGenerator")).slice(0, 2), ["SurfaceRoughness", "ErosionScale"]);
    assert.equal(sectionOf(advanced, "LinksOnThisMap"), undefined, "no links, no section");
    const flat = SurfacePage.of({ ...standard(), generationEngine: "flat", params: { ...standard().params, flatTexture: true } }, { title: "Surface map" });
    assert.deepEqual(labels(sectionOf(flat, "SectionTopography")), ["SeaLevel", "FlatTexture"]);
    const none = SurfacePage.of({ ...standard(), params: { ...standard().params, customColors: {} }, customBiomes: [] }, { title: "Surface map" });
    assert.deepEqual(sectionOf(none, "SectionBiomePalette").rows, []);
    assert.equal(sectionOf(none, "SectionBiomePalette").empty, "StandardPalette");
});

test("rendered in the one shape: tables, lists, swatches and the empty line; no collapsible element", async () => {
    const { name, html } = await JournalPage.render(SurfacePage.of(standard(), { title: "Surface map", links: ["To Underground map 1"] }));
    assert.equal(name, "Surface map");
    const box = document.createElement("div");
    box.innerHTML = html;
    assert.equal(box.querySelector(".fwmb-journal-summary > h2").textContent, "Surface map");
    assert.equal(box.querySelector(".fwmb-journal-summary > p").textContent, "LedeSurface");
    assert.equal(box.querySelectorAll("h3.fwmb-summary-title").length, 8);
    assert.equal(box.querySelectorAll("table.fwmb-summary-table").length, 7);
    assert.equal(box.querySelector("ul li").textContent, "To Underground map 1");
    assert.equal(box.querySelector("td.fwmb-mono").textContent.trim(), "p0jbva");
    assert.match(box.querySelector(".fwmb-summary-swatch").getAttribute("style"), /background-color: #0a781e/);
    assert.equal(box.querySelector("details, summary"), null);
    const empty = await JournalPage.render({ name: "x", title: "x", sections: [JournalPage.table("Biomes", [], { columns: ["A", "B", "C"], empty: "None" })] });
    box.innerHTML = empty.html;
    assert.equal(box.querySelector("td.fwmb-summary-empty").getAttribute("colspan"), "3");
    assert.equal(box.querySelector("td.fwmb-summary-empty").textContent, "None");
});

test("a layer map's page: the Geology map's made, its deposits, its rock and its deposits by kind; bare until made", async () => {
    const geology = { summary: { shares: { granite: 57.2, limestone: 0.4 }, kinds: { ore: 1500, gems: 2 }, deposits: 1502 }, file: { seed: "p0jbva", madeAt: "2026-12-01T10:00:00.000Z" } };
    const page = MapKinds.of("geology").page({}, geology);
    assert.deepEqual(page.sections.map((section) => section.title), ["SectionMade", "SectionHolds", "SectionRock", "SectionDeposits"]);
    assert.deepEqual(page.sections[0].rows.map((row) => row.map((cell) => cell.text)), [["Seed", "p0jbva"], ["MadeFrom", `MadeFromWhen ${new Date("2026-12-01T10:00:00.000Z").toLocaleString("en", { dateStyle: "medium", timeStyle: "short" })}`], ["GeologyFaults", "GeologyFaultsCount 0"]]);
    // Holds as its Map setup and its card read it (FA4c, 5.1): its kinds of rock and its deposits
    assert.deepEqual(page.sections[1].rows.map((row) => row.map((cell) => cell.text)), [["GeologyRockKinds", "2"], ["GeologyDeposits", "1,502"]]);
    assert.deepEqual(page.sections[2].rows.map((row) => row[1].text), ["MeasureShare 57", "MeasureShareUnder"], "shares by Measure, under 1% said so");
    assert.deepEqual(page.sections[3].rows.map((row) => row[1].text), ["1,500", "2"]);
    assert.equal(MapKinds.of("geology").page({}, { summary: null }), null, "none before it is made: its page is kept");
    const bareGeology = await MapPages.bare("Geology map", MapKinds.of("geology").lede());
    assert.match(bareGeology.html, /<h2>Geology map<\/h2>\s*<p>LedeGeology<\/p>/);
    assert.ok(!bareGeology.html.includes("<table"));
});

test("the settlement map's page on the same partial", async () => {
    const { LocalStudio } = await import("../../src/studios/local/LocalStudio.js");
    const { name, html } = await LocalStudio.page({ name: "Castford", seed: "abc", keptAt: "2026-12-02T09:00:00.000Z", input: { population: 2400, tier: "town" } });
    assert.equal(name, "Castford");
    const box = document.createElement("div");
    box.innerHTML = html;
    assert.equal(box.querySelector(".fwmb-journal-summary > h2").textContent, "Castford");
    assert.match(box.querySelector(".fwmb-journal-summary > p").textContent, /^SettlementLine .*2,400$/);
    assert.deepEqual([...box.querySelectorAll("td strong")].map((cell) => cell.textContent), ["Seed", "Kept"]);
});

test("a map's journal entry is named for its world and itself; a card's title by its kind", () => {
    assert.equal(Worlds.entryName("A New World", "Geology map"), "MapEntryName A New World,Geology map");
    assert.equal(Worlds.entryName("A New World", null), "A New World", "a map with no title: the world's name");
    assert.equal(MapKinds.titleOf({ type: "surface" }), "LayerSurfaceFull");
    assert.equal(MapKinds.titleOf({ type: "geology" }), "LayerGeologyFull");
    assert.match(MapKinds.titleOf({ type: "underground", number: 2, name: "the Deeps", band: { top: 1, bottom: 2 } }), /the Deeps/);
    assert.equal(MapKinds.titleOf({ type: "nope" }), null);
});
