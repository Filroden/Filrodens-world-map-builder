// The inspector (src/studios/world/app/Inspector.js) with its region and route kinds (RegionEditor,
// RouteEditor), drawn from the real templates in a happy-dom document: changes apply at once, one
// undo step each, and only when something changed; a text field applies on Enter or when left,
// never per keystroke; a style picked fills its fields, a styled field changed makes the object
// Custom, and Save as… makes a style and connects the object to it; the inspector follows undo and
// closes when its object goes or the tool changes.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { after, beforeEach, test } from "node:test";
import { fileURLToPath } from "node:url";
import Handlebars from "handlebars";
import { Window } from "happy-dom";

const ROOT = fileURLToPath(new URL("../..", import.meta.url));
const window = new Window({ url: "http://localhost/" });
// The page's globals as a browser has them, for idiomorph (see studio-view.test.mjs)
for (const name of Object.getOwnPropertyNames(window)) {
    if (/^[A-Z]/.test(name) && !(name in globalThis)) globalThis[name] = window[name];
}
Object.assign(globalThis, { window, document: window.document });
after(() => window.happyDOM.close());
const document = window.document;

const { installPlatform, platform } = await import("../../src/platform/index.js");
const { createWebTemplates, registerHelpers } = await import("../../src/platform/web/templates.js");
const { Overlay } = await import("../../src/shell/Overlay.js");

const i18n = { localize: (key) => key, format: (key, data) => `${key} ${JSON.stringify(data)}`, lang: "en" };
const handlebars = Handlebars.create();
registerHelpers(handlebars, i18n);
const templates = createWebTemplates({ handlebars, prefix: "modules/filrodens-world-map-builder/templates/", fetchText: async (path) => readFileSync(join(ROOT, "templates", path), "utf8") });
await templates.load(["shell/parts/inspector-foot.hbs", "shell/parts/notice-block.hbs", "shell/parts/notice-item.hbs", "shell/parts/section.hbs", "shell/parts/shared-range.hbs", "world/parts/style-picker.hbs", "world/parts/font-picker.hbs", "world/parts/face-fields.hbs", "world/parts/label-fields.hbs", "world/parts/inspector-generated.hbs", "world/parts/inspector-pin.hbs", "world/parts/inspector-settlement.hbs", "world/parts/inspector-settlement-map.hbs", "world/parts/inspector-cultures.hbs", "world/parts/inspector-label.hbs", "world/parts/inspector-region.hbs", "world/parts/inspector-route.hbs", "world/parts/inspector-river.hbs", "world/parts/inspector-fault.hbs", "world/parts/inspector-decoration.hbs", "world/parts/inspector-land-mask.hbs", "world/parts/inspector-level.hbs", "world/parts/inspector-set.hbs", "world/parts/inspector-biome.hbs", "world/parts/inspector-world-map.hbs"]);

/** What the next prompt (Save as…'s name) answers. */
const answers = { prompt: null };
let host = null;
let nextId = 0;
installPlatform({
    i18n,
    notify: { info: () => {}, warn: () => {}, error: () => {} },
    utils: { ...platform.utils, randomID: () => `n${++nextId}`, deepClone: (value) => structuredClone(value), mergeObject: (target, source) => Object.assign(target, source), escapeHtml: (text) => handlebars.escapeExpression(text) },
    templates,
    fonts: { list: () => ["Signika", "Noto Serif", "EB Garamond"] },
    settings: { get: () => [] },
    assets: { url: (path) => path, path: (path) => path },
    dialogs: {
        confirm: async () => true,
        prompt: async () => answers.prompt,
        choose: async () => null,
        dismiss: ({ placement } = {}) => host && Overlay.dismissAll(host, placement),
        attach: () => () => {},
    },
});

const { FILRODENSWMB } = await import("../../src/config.js");
const { Inspector } = await import("../../src/studios/world/app/Inspector.js");
const { RegionEditor } = await import("../../src/studios/world/app/RegionEditor.js");
const { RouteEditor } = await import("../../src/studios/world/app/RouteEditor.js");
const { RouteTool } = await import("../../src/studios/world/app/RouteTool.js");
const { MapStateManager } = await import("../../src/studios/world/app/MapStateManager.js");
const { PinEditor } = await import("../../src/studios/world/app/PinEditor.js");
const { LabelEditor } = await import("../../src/studios/world/app/LabelEditor.js");
const { PickTool } = await import("../../src/studios/world/app/PickTool.js");
const { MaskTool } = await import("../../src/studios/world/app/MaskTool.js");
const { DecorationEditor, FaultEditor, LandMaskEditor, RiverEditor } = await import("../../src/studios/world/app/FeatureEditors.js");
const { LayerSetEditor, LevelEditor } = await import("../../src/studios/world/app/LayerEditors.js");
const { BiomeEditor } = await import("../../src/studios/world/app/BiomeEditor.js");
const { WorldMapCard } = await import("../../src/studios/world/app/WorldOverview.js");
const { isKept } = await import("../../src/studios/world/app/Regeneration.js");
const { RunSources } = await import("../../src/studios/world/app/RunSources.js");
const { VectorHistory } = await import("../../src/studios/world/app/VectorHistory.js");
const { addRegion, createLayerSet, createLevel } = await import("../../src/studios/world/mesh/Schema.js");
const { allLevels } = await import("../../src/studios/world/mesh/LayerTree.js");
const { cellsInRect, smallSession } = await import("../mesh/helpers.mjs");

beforeEach(() => {
    answers.prompt = null;
    document.body.innerHTML = "";
});

/** A studio stand-in with one level (West and East painted) and the Routes tool's settings. */
async function studio() {
    const realms = createLevel({ id: "realms", name: "Realms", opacity: 1 });
    addRegion(realms, { id: "west", name: "West", quickStyle: "custom" });
    addRegion(realms, { id: "east", name: "East", quickStyle: "custom" });
    const layerSets = [createLayerSet({ id: "political", name: "Political", levels: [realms] })];
    const session = await smallSession(layerSets);
    session.layer("realms").paint(cellsInRect(session.mesh, 100, 0, 250, 300), realms.regions[0].key);
    session.layer("realms").paint(cellsInRect(session.mesh, 250, 0, 400, 300), realms.regions[1].key);
    host = document.body.appendChild(document.createElement("div"));
    const app = {
        root: host,
        layerSets,
        meshSession: session,
        activeTool: "infrastructure",
        activeLayerSetId: "political",
        activeLevelId: "realms",
        activeRegionId: null,
        activeRouteId: null,
        tectonicFaults: [{ id: "spine", name: "Spine", type: "range", style: "fold", thickness: 120, strength: 0.6, color: "#aa0000", points: [{ x: 120, y: 200 }, { x: 260, y: 200 }] }],
        manualRivers: [{ id: "silver", name: "Silver", width: 4, points: [{ x: 100, y: 60 }, { x: 300, y: 60 }] }],
        landMasks: [{ id: "isle", name: "Isle", operation: "add", points: [{ x: 300, y: 300 }, { x: 380, y: 300 }, { x: 380, y: 380 }, { x: 300, y: 380 }] }],
        terrainUpdates: 0,
        requestTerrainUpdate() {
            this.terrainUpdates++;
        },
        mapPins: [{ id: "keep", name: "Old Keep", x: 150, y: 100, icon: "castle", scale: 1, color: "#ffffff", pinStyle: null, label: { quickStyle: "custom" } }],
        mapRoutes: [],
        mapLabels: [{ id: "sea", name: "Grey Sea", x: 50, y: 150, rotation: 0, quickStyle: "custom", fontFamily: "Noto Serif", fontSize: 1, fillColor: "#ffffff", maxChars: 0, justify: "left", visibility: "all" }],
        mapDecorations: [{ id: "rose", name: "Rose", src: "rose.webp", x: 40, y: 40, scale: 1, rotation: 0, opacity: 1 }],
        _expandedSections: new Set(),
        _collapsedSections: new Set(),
        uiState: {
            isEditMode: true,
            activeInfraMode: "route",
            routeToolMode: "draw",
            routeDetail: 1,
            routeColor: "#ff0000",
            routeThickness: 2,
            routeStyle: "solid",
            routeOutline: true,
            routeSmoothing: false,
            routeMode: "terrain",
            routeTransport: "road",
            activeRouteQuickStyle: "custom",
            customRouteStyles: [{ id: "trade", name: "Trade", color: "#00ff00", thickness: 3.5, style: "dashed", outline: false, smoothing: true }],
            customPinStyles: [{ id: "city", name: "City", icon: "star", scale: 2, color: "#ffcc00", label: { fontSize: 1.5, visibility: "all", quickStyle: "realm" }, detailLevel: 3 }],
            customRegionStyles: [{ id: "kingdom", name: "Kingdom", fillColor: "#aa3322", fillStyle: "diagonal" }],
            customLabelStyles: [{ id: "realm", name: "Realm", fontFamily: "Noto Serif", fontSize: 2, fillColor: "#112233", maxChars: 12, justify: "center", bold: false, italic: true }],
            customBiomes: [],
            labelFontFamily: "Signika",
            labelFontSize: 1,
            labelFillColor: "#ffffff",
            labelMaxChars: 0,
            labelJustify: "left",
        },
        get regionLevels() {
            return allLevels(this.layerSets);
        },
        pinHistory: [],
        pinRedoStack: [],
        globalHistoryLedger: [],
        globalRedoLedger: [],
        rendered: [],
        _repaintVectors() {},
        markDirty() {},
        view: { render: (regions) => app.rendered.push(...regions) },
        canvasEngine: { stage: { scale: { x: 1 } }, app: {}, routeOverlays: { setDraft() {}, setHandles() {} }, zoomToFeature() {} },
    };
    return { app, session };
}

/** Places a road across the land by clicks in Draw mode, finished with Enter. */
function placeRoad(app) {
    const tool = RouteTool.tool(app);
    const press = { shiftKey: false, ctrlKey: false, altKey: false, metaKey: false };
    for (const [x, y] of [[150, 50], [250, 150], [350, 250]]) {
        tool.down(x, y, press);
        tool.up(x, y, press);
    }
    RouteTool.handleKey(app, { key: "Enter" });
    return app.mapRoutes.at(-1);
}

/** The open inspector's form and a field of it by name. */
const form = (app) => app.root.querySelector("dialog.fwmb-inspector .fwmb-overlay-body");
const field = (app, name) => form(app).elements[name];

/** Sets a field's value (or checkbox) and commits it, as the reader would. */
async function commit(app, name, value) {
    const input = field(app, name);
    if (input.type === "checkbox") input.checked = value;
    else input.value = value;
    input.dispatchEvent(new window.Event("change", { bubbles: true }));
    await settle();
}

/** Picks a radio button of a group by its value and commits it, as the reader would. */
async function choose(app, name, value) {
    const radio = form(app).querySelector(`input[type="radio"][name="${name}"][value="${value}"]`);
    radio.checked = true;
    radio.dispatchEvent(new window.Event("change", { bubbles: true }));
    await settle();
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
const steps = (app) => app.pinHistory.length;

test("a region opens with its fields, its name and level in the header, and becomes the one painted", async () => {
    const { app } = await studio();
    assert.equal(await RegionEditor.open(app, "realms", "west"), true);
    const dialog = app.root.querySelector("dialog.fwmb-inspector");
    assert.ok(dialog.classList.contains("fwmb-overlay-docked"));
    assert.equal(dialog.querySelector(".fwmb-overlay-header h2").textContent, "West");
    assert.match(dialog.querySelector(".fwmb-overlay-header .fwmb-kind").textContent, /Realms/);
    assert.equal(field(app, "regionName").value, "West");
    assert.equal(app.activeRegionId, "west");
    assert.equal(dialog.querySelector(".fwmb-overlay-footer").hidden, true, "no Save or Cancel");
});

test("a field applies when committed, as one undo step, and only when it changed something", async () => {
    const { app } = await studio();
    await RegionEditor.open(app, "realms", "west");
    const region = app.regionLevels[0].regions[0];

    await commit(app, "regionVisibility", "gm");
    assert.equal(region.visibility, "gm");
    assert.equal(steps(app), 1);

    // The same value committed again (Enter, then leaving the field) records nothing
    await commit(app, "regionVisibility", "gm");
    assert.equal(steps(app), 1);

    VectorHistory.step(app, true);
    await Inspector.refresh(app);
    assert.equal(app.regionLevels[0].regions[0].visibility ?? "all", "all");
    assert.equal(field(app, "regionVisibility").value, "all", "the inspector follows the undo");
});

test("a text field applies on Enter or when left, never per keystroke, and renames the header", async () => {
    const { app } = await studio();
    await RegionEditor.open(app, "realms", "west");
    const name = field(app, "regionName");
    name.value = "Westmarch";
    name.dispatchEvent(new window.Event("input", { bubbles: true }));
    assert.equal(app.regionLevels[0].regions[0].name, "West", "typing changes nothing");
    assert.equal(steps(app), 0);

    name.dispatchEvent(new window.KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    await settle();
    assert.equal(app.regionLevels[0].regions[0].name, "Westmarch");
    assert.equal(steps(app), 1);
    assert.equal(app.root.querySelector(".fwmb-inspector .fwmb-overlay-header h2").textContent, "Westmarch");

    // Leaving the field afterwards commits the same value: nothing more
    name.dispatchEvent(new window.Event("change", { bubbles: true }));
    await settle();
    assert.equal(steps(app), 1);
});

test("picking a style fills its fields, and a styled field changed makes the object Custom", async () => {
    const { app } = await studio();
    await RegionEditor.open(app, "realms", "west");
    const region = app.regionLevels[0].regions[0];

    await commit(app, "regionQuickStyle", "kingdom");
    assert.deepEqual([region.quickStyle, region.fillColor, region.fillStyle], ["kingdom", "#aa3322", "diagonal"]);
    assert.equal(field(app, "regionFillStyle").value, "diagonal", "the style's fields show at once");
    assert.ok(form(app).querySelector(".fwmb-badge--style")?.textContent.includes("Kingdom"));

    await commit(app, "regionFillStyle", "solid");
    assert.equal(region.quickStyle, "custom");
    assert.equal(field(app, "regionQuickStyle").value, "custom");
    assert.equal(steps(app), 2);
});

test("the label's style works the same way, inside the label section", async () => {
    const { app } = await studio();
    await RegionEditor.open(app, "realms", "west");
    const region = app.regionLevels[0].regions[0];
    await commit(app, "labelQuickStyle", "realm");
    assert.deepEqual([region.label.quickStyle, region.label.fontFamily, region.label.fontSize, region.label.justify], ["realm", "Noto Serif", 2, "center"]);
    await commit(app, "labelFillColor", "#ffffff");
    assert.equal(region.label.quickStyle, "custom");
    assert.equal(region.label.fontFamily, "Noto Serif", "the rest of the label stays as the style left it");
});

test("Save as… makes a style from the object's fields and connects the object to it", async () => {
    const { app } = await studio();
    await RegionEditor.open(app, "realms", "west");
    await commit(app, "regionFillColor", "#336699");
    answers.prompt = "Sea kingdom";
    form(app).querySelector('[data-inspector-action="saveStyle"][data-style-type="Region"]').click();
    await settle();
    await settle();
    const style = app.uiState.customRegionStyles.at(-1);
    assert.deepEqual([style.name, style.fillColor, style.fillStyle], ["Sea kingdom", "#336699", "solid"]);
    assert.equal(app.regionLevels[0].regions[0].quickStyle, style.id);
    assert.equal(field(app, "regionQuickStyle").value, style.id);

    // No name given: nothing is made
    const count = app.uiState.customRegionStyles.length;
    answers.prompt = null;
    form(app).querySelector('[data-inspector-action="saveStyle"][data-style-type="Region"]').click();
    await settle();
    assert.equal(app.uiState.customRegionStyles.length, count);
});

test("clearing No fill gives the region back the colour it had, not black", async () => {
    const { app } = await studio();
    await RegionEditor.open(app, "realms", "west");
    const region = () => app.regionLevels[0].regions[0];
    await commit(app, "regionFillColor", "#336699");

    await commit(app, "regionFillTransparent", true);
    assert.equal(region().fillColor, "transparent");
    assert.equal(field(app, "regionFillColor").value, "#336699", "the colour box keeps showing the colour while No fill is ticked");

    await commit(app, "regionFillTransparent", false);
    assert.equal(region().fillColor, "#336699", "the colour comes back");
});

test("a region with No fill and no colour seen this session shows its preset, never black", async () => {
    const { app } = await studio();
    app.regionLevels[0].regions[1].fillColor = "transparent";
    await RegionEditor.open(app, "realms", "east");
    const value = field(app, "regionFillColor").value;
    assert.notEqual(value, "#000000");
    assert.ok(FILRODENSWMB.REGIONS.PRESETS.map((colour) => colour.toLowerCase()).includes(value.toLowerCase()), "the region's preset colour");
});

test("the inspector closes when its object goes, and when anything else is docked (a tool switch)", async () => {
    const { app } = await studio();
    await RegionEditor.open(app, "realms", "west");
    form(app).querySelector('[data-inspector-action="delete"]').click();
    await settle();
    await settle();
    await settle();
    assert.equal(app.regionLevels[0].regions.some((region) => region.id === "west"), false);
    assert.equal(Inspector.current(app), null);
    assert.equal(app.root.querySelector("dialog.fwmb-inspector"), null);

    await RegionEditor.open(app, "realms", "east");
    platform.dialogs.dismiss({ placement: "docked" });
    await settle();
    assert.equal(Inspector.current(app), null);
});

test("opening another object replaces the one shown", async () => {
    const { app } = await studio();
    await RegionEditor.open(app, "realms", "west");
    await RegionEditor.open(app, "realms", "east");
    assert.equal(app.root.querySelectorAll("dialog.fwmb-inspector").length, 1);
    assert.ok(Inspector.shows(app, "region", "east"));
});

test("a route's line fields apply one step each; its Trace detail is the bar's setting, not the route's", async () => {
    const { app } = await studio();
    const route = placeRoad(app);
    const before = steps(app);
    await RouteEditor.open(app, route.id);
    assert.equal(field(app, "routeName").value, route.name);

    await commit(app, "routeThickness", "4");
    assert.equal(route.thickness, 4);
    assert.equal(steps(app), before + 1);

    await commit(app, "routeQuickStyle", "trade");
    assert.deepEqual([route.quickStyle, route.color, route.thickness, route.style, route.outline, route.smoothing], ["trade", "#00ff00", 3.5, "dashed", false, true]);
    await commit(app, "routeOutline", true);
    assert.equal(route.quickStyle, "custom");
    assert.equal(steps(app), before + 3);

    await commit(app, "routeDetail", "4");
    assert.equal(app.uiState.routeDetail, 4);
    assert.equal(steps(app), before + 3, "the Trace detail is not an undo step");
});

test("Simplify and Re-path are one undo step each", async () => {
    const { app } = await studio();
    const route = placeRoad(app);
    await RouteEditor.open(app, route.id);
    const before = steps(app);
    form(app).querySelector('[data-inspector-action="repath"]').click();
    await settle();
    form(app).querySelector('[data-inspector-action="simplify"]').click();
    await settle();
    assert.equal(steps(app), before + 2);
});

test("a pin's style writes its look and label onto it; a colour or icon chosen by hand leaves the style", async () => {
    const { app } = await studio();
    const pin = app.mapPins[0];
    await PinEditor.open(app, "keep");
    assert.equal(field(app, "pinName").value, "Old Keep");

    await commit(app, "pinStyle", "city");
    assert.deepEqual([pin.pinStyle, pin.icon, pin.scale, pin.color, pin.label.fontSize, pin.label.quickStyle, pin.label.fontFamily], ["city", "star", 2, "#ffcc00", 1.5, "realm", "Noto Serif"]);
    assert.ok(form(app).querySelector('[data-icon="star"][aria-selected="true"]'), "the style's icon is the one shown chosen");

    await commit(app, "pinColor", "#00ff00");
    assert.equal(pin.pinStyle, null);
    await commit(app, "pinStyle", "city");
    form(app).querySelector('[data-inspector-action="pickIcon"][data-icon="castle"]').click();
    await settle();
    await settle();
    assert.deepEqual([pin.icon, pin.pinStyle], ["castle", null]);
    assert.equal(steps(app), 4);
});

test("Save as… makes a pin style of the pin's look and label size, and the pin follows it", async () => {
    const { app } = await studio();
    const pin = app.mapPins[0];
    await PinEditor.open(app, "keep");
    answers.prompt = "Keep";
    form(app).querySelector('[data-inspector-action="saveStyle"][data-style-type="Pin"]').click();
    await settle();
    await settle();
    const style = app.uiState.customPinStyles.at(-1);
    assert.deepEqual([style.name, style.icon, style.scale, style.color], ["Keep", "castle", 1, "#ffffff"]);
    assert.equal(pin.pinStyle, style.id);
});

test("a standalone label's text, face and style apply one step each; Bold and Italic are label fields", async () => {
    const { app } = await studio();
    const label = app.mapLabels[0];
    await LabelEditor.open(app, { type: "custom", id: "sea" });
    assert.equal(field(app, "labelName").value, "Grey Sea");
    assert.equal(field(app, "labelBold").checked, true, "a label without Bold is drawn bold, as labels always were");

    await commit(app, "labelItalic", true);
    assert.equal(label.italic, true);
    await commit(app, "labelBold", false);
    assert.equal(label.bold, false);
    await commit(app, "labelQuickStyle", "realm");
    assert.deepEqual([label.quickStyle, label.fontSize, label.bold, label.italic, label.justify], ["realm", 2, false, true, "center"]);
    await commit(app, "labelBold", true);
    assert.equal(label.quickStyle, "custom", "Bold is styled, so changing it leaves the style");
    assert.equal(steps(app), 4);
    assert.ok(form(app).querySelector('[data-inspector-action="delete"]'), "a standalone label can be deleted here");
});

test("the font picker groups the fonts, each named in its own face", async () => {
    const { app } = await studio();
    await LabelEditor.open(app, { type: "custom", id: "sea" });
    const picker = field(app, "labelFontFamily");
    const groups = [...picker.querySelectorAll("optgroup")].map((group) => group.label);
    assert.deepEqual(groups, ["FILRODENSWMB.UI.FontCategoryBook", "FILRODENSWMB.UI.FontCategoryWide", "FILRODENSWMB.UI.FontCategoryOther"]);
    assert.match(picker.querySelector('option[value="EB Garamond"]').getAttribute("style"), /font-family: "EB Garamond"/);
    assert.equal(picker.value, "Noto Serif");
});

test("an owned label shows its owner, links to it and has no Delete; its fields are the owner's label", async () => {
    const { app } = await studio();
    const pin = app.mapPins[0];
    await LabelEditor.open(app, { type: "pin", id: "keep" });
    assert.ok(form(app).querySelector(".fwmb-inspector-owner").textContent.includes("Old Keep"));
    assert.equal(form(app).querySelector('[data-inspector-action="delete"]'), null);
    await commit(app, "labelVisibility", "gm");
    assert.equal(pin.label.visibility, "gm");

    app._onChangeTool = (_event, target) => (app.activeTool = target.dataset.tool);
    app.activeTool = "labels";
    form(app).querySelector('[data-inspector-action="goToOwner"]').click();
    await settle();
    await settle();
    assert.equal(app.activeTool, "infrastructure");
    assert.ok(Inspector.shows(app, "pin", "keep"));
});

test("a pin's label fields apply to the pin's label, one step each", async () => {
    const { app } = await studio();
    const pin = app.mapPins[0];
    await PinEditor.open(app, "keep");
    await commit(app, "labelFontSize", "2.5");
    await commit(app, "labelItalic", true);
    await commit(app, "labelFillColor", "#123456");
    await commit(app, "labelFontFamily", "EB Garamond");
    assert.deepEqual([pin.label.fontSize, pin.label.italic, pin.label.fillColor, pin.label.fontFamily], [2.5, true, "#123456", "EB Garamond"]);
    assert.equal(steps(app), 4);
});

test("a double-click returns a slider to its default and applies it, before the studio's own reset runs", async () => {
    const { app } = await studio();
    const pin = app.mapPins[0];
    await PinEditor.open(app, "keep");
    await commit(app, "labelFontSize", "3");
    const slider = field(app, "labelFontSize");
    assert.equal(slider.dataset.default, "1", "the slider's default is its value when the inspector opened");
    // The studio's handler (StudioView) listens further up and would reset the slider later in the event
    let resetLater = null;
    app.root.addEventListener("dblclick", (event) => (resetLater = event.target.value));
    slider.dispatchEvent(new window.MouseEvent("dblclick", { bubbles: true }));
    assert.equal(pin.label.fontSize, 1, "applied at once, from the reset value");
    assert.equal(resetLater, "1", "already reset when the studio's handler sees it");
    assert.equal(form(app).querySelector('input[name="labelFontSize"]').closest(".fwmb-range").querySelector("output").value, "1", "the value shown follows");
    assert.equal(steps(app), 2);
});

/** The canvas's items for PickTool: a pin and a label, each with its reach. */
function pickable(app) {
    const items = [
        { entityType: "pin", entityId: "keep", x: 150, y: 100, radius: 10, target: app.mapPins?.find((pin) => pin.id === "keep") ?? { id: "keep", icon: "city" } },
        { entityType: "label", entityId: "sea", parentType: "custom", x: 50, y: 150, radius: 20 },
        { entityType: "label", entityId: "keep", parentType: "pin", x: 170, y: 80, radius: 10 },
    ];
    app.canvasEngine.hitTest = (x, y, type) => items.find((item) => item.entityType === type && Math.hypot(item.x - x, item.y - y) <= item.radius) ?? null;
}

test("pins and labels have Select (the default) and Place; Select picks without editing, Place edits", () => {
    const { app } = { app: { activeTool: "labels", uiState: { activeInfraMode: "pin" } } };
    assert.equal(PickTool.mode(app), "select");
    assert.deepEqual(PickTool.toolbarModes(app).map((entry) => [entry.value, entry.active, entry.icon]), [["select", true, "select"], ["place", false, "add-location-alt"]], "Place has one icon on every tool (FA5c)");
    assert.equal(PickTool.setMode(app, "place"), true);
    assert.equal(PickTool.mode(app), "place");
    assert.equal(PickTool.tool(app), null, "Place leaves the map to placing and moving");
    app.activeTool = "infrastructure";
    assert.equal(PickTool.mode(app), "select", "each tool keeps its own mode");
    app.uiState.activeInfraMode = "route";
    assert.equal(PickTool.which(app), null, "Route mode has its own Select (RouteTool)");
    assert.equal(PickTool.setMode(app, "place"), false);
    app.activeTool = "infrastructure";
    app.uiState.activeInfraMode = "pin";
    PickTool.settleForEditing(app);
    assert.equal(PickTool.mode(app), "place", "editing starts in Place");
});

test("in Select, a click on a pin or label opens it, a click away closes it; Escape never does; Ctrl+click never removes a pin there", async () => {
    const { app } = await studio();
    pickable(app);
    app.activeTool = "infrastructure";
    app.uiState.activeInfraMode = "pin";
    app.uiState.isEditMode = false;
    const tool = PickTool.tool(app);
    tool.down(152, 98);
    await settle();
    await settle();
    assert.ok(Inspector.shows(app, "pin", "keep"));
    tool.down(400, 400);
    assert.equal(Inspector.current(app), null);
    assert.equal(steps(app), 0, "picking changes nothing");

    app.activeTool = "labels";
    tool.doubleClick(170, 80);
    await settle();
    await settle();
    assert.deepEqual(Inspector.current(app)?.ref, { type: "pin", id: "keep", layerId: null }, "a pin's label opens as the pin's label");
    assert.ok(form(app).querySelector('[data-inspector-action="goToOwner"]'));
    assert.equal(PickTool.handleKey, undefined, "Escape is no Select mode's key (FA4c §10, 5)");

    // Ctrl+click on a pin in Select opens it as a click does: Select never removes (Ken's FA4c tests, A); Place's Ctrl+click does
    app.activeTool = "infrastructure";
    app.uiState.activeInfraMode = "pin";
    const removed = [];
    app.canvasEngine.onInfraDeleteNode = (target) => removed.push(target.id);
    tool.down(152, 98);
    await settle();
    await settle();
    assert.ok(Inspector.shows(app, "pin", "keep"));
    Inspector.close(app);
    tool.down(152, 98, { ctrlKey: true });
    await settle();
    await settle();
    assert.deepEqual(removed, [], "never removed in Select");
    assert.ok(Inspector.shows(app, "pin", "keep"), "Ctrl+click opens it, as a click does");
    // Labels have no Ctrl+click of their own in Select
    app.activeTool = "labels";
    tool.down(170, 80, { ctrlKey: true });
    assert.deepEqual(removed, []);
});

test("a river's name and width apply one step each; only a new width carves the terrain again", async () => {
    const { app } = await studio();
    const river = app.manualRivers[0];
    await RiverEditor.open(app, "silver");
    await commit(app, "riverName", "Silverrun");
    assert.equal(app.terrainUpdates, 0);
    await commit(app, "riverWidth", "8");
    assert.deepEqual([river.name, river.width, app.terrainUpdates, steps(app)], ["Silverrun", 8, 1, 2]);
});

test("a fault's type shows that type's settings at their defaults, drops the old ones, and shapes the terrain", async () => {
    const { app } = await studio();
    const fault = app.tectonicFaults[0];
    app.uiState.terrainVersion = FILRODENSWMB.TERRAIN_VERSION.CURRENT;
    await FaultEditor.open(app, "spine");
    assert.ok(field(app, "faultStyle"), "a range shows its style");
    await commit(app, "faultDesc", "The old mountains");
    assert.equal(app.terrainUpdates, 0, "a description is only words");
    await commit(app, "faultType", "hotspot");
    assert.equal(fault.type, "hotspot");
    assert.equal(fault.style, undefined, "the range's style goes");
    assert.ok(fault.spacing > 0, "a hotspot's settings start at their defaults");
    assert.ok(field(app, "spacing") && !field(app, "faultStyle"), "the inspector shows the new type's settings");
    await commit(app, "spacing", "2");
    assert.deepEqual([fault.spacing, app.terrainUpdates, steps(app)], [2, 2, 3]);
});

test("a decoration's look applies one step each; a land mask's type shapes the land again", async () => {
    const { app } = await studio();
    await DecorationEditor.open(app, "rose");
    await commit(app, "decorationOpacity", "0.5");
    await commit(app, "decorationVisibility", "gm");
    assert.deepEqual([app.mapDecorations[0].opacity, app.mapDecorations[0].visibility, app.mapDecorations[0].scale], [0.5, "gm", 1]);

    await LandMaskEditor.open(app, "isle");
    await commit(app, "maskName", "Isle of Mist");
    assert.equal(app.terrainUpdates, 0);
    await commit(app, "maskOperation", "subtract");
    assert.deepEqual([app.landMasks[0].name, app.landMasks[0].operation, app.terrainUpdates, steps(app)], ["Isle of Mist", "subtract", 1, 4]);
});

test("Add decoration's Compass rose adds a rose with its defaults near the bottom right, as one undo step, and opens it", async () => {
    const { app } = await studio();
    Object.assign(app, { mapWidth: 1000, mapHeight: 800 });
    const id = await DecorationEditor.add(app, "compass");
    const rose = app.mapDecorations.at(-1);
    assert.equal(rose.id, id);
    assert.deepEqual([rose.kind, rose.design, rose.size, rose.points, rose.letters, rose.backing, rose.halo, rose.upright], ["compass", "classic", 72, 8, "cardinal", true, true, false]);
    assert.equal(rose.name, "FILRODENSWMB.UI.DecorationKindCompass");
    assert.ok(rose.x > 500 && rose.x < 1000 && rose.y > 400 && rose.y < 800, "near the bottom right corner");
    assert.ok(!("src" in rose));
    assert.equal(steps(app), 1);
    assert.ok(Inspector.shows(app, "decoration", id));
    VectorHistory.step(app, true);
    assert.equal(app.mapDecorations.length, 1, "undo takes it away");
});

test("a compass rose's own fields apply one step each: a design brings its own shape and font, a scheme sets every colour at once, and a family without bold disables Bold", async () => {
    const { app } = await studio();
    Object.assign(app, { mapWidth: 1000, mapHeight: 800 });
    // A host that also offers Marcellus SC, a family with no bold face
    const list = platform.fonts.list;
    platform.fonts.list = () => [...list(), "Marcellus SC"];
    const id = await DecorationEditor.add(app, "compass");
    const rose = () => app.mapDecorations.find((decoration) => decoration.id === id);
    const form_ = form(app);
    assert.equal(form_.querySelectorAll(".fwmb-design-thumb").length, 3, "a thumbnail of each design");
    // The thumbnails hold numbers and checked colours only
    for (const shape of form_.querySelectorAll(".fwmb-design-thumb circle, .fwmb-design-thumb path")) {
        for (const attribute of shape.attributes) {
            if (attribute.name === "d") assert.match(attribute.value, /^[MLCQZ0-9 .-]*$/);
            else if (["fill", "stroke"].includes(attribute.name)) assert.match(attribute.value, /^(#[0-9a-f]{6}|none)$/i);
            else if (attribute.name === "stroke-linejoin") assert.match(attribute.value, /^(round|miter)$/);
            else assert.match(attribute.value, /^-?[0-9.]+$/, attribute.name);
        }
    }
    let before = steps(app);

    await choose(app, "compassDesign", "mariner");
    assert.deepEqual([rose().design, rose().points, rose().north, rose().degreeRing, rose().fontFamily, rose().bold], ["mariner", 32, "fleur", true, "IM Fell English", false]);
    assert.equal(steps(app), before + 1, "one step");

    await commit(app, "compassPoints", "16");
    await commit(app, "compassRings", "1");
    await commit(app, "compassLetters", "all");
    await commit(app, "compassUpright", true);
    await commit(app, "compassLetterSize", "0.3");
    assert.deepEqual([rose().points, rose().rings, rose().letters, rose().upright, rose().letterSize], [16, 1, "all", true, 0.3]);
    assert.equal(steps(app), before + 6);

    before = steps(app);
    await commit(app, "compassScheme", "slate");
    const slate = FILRODENSWMB.DECORATIONS.SCHEMES.slate;
    assert.deepEqual(rose().colors, { light: slate.light, dark: slate.dark, line: slate.line, accent: slate.accent, letter: slate.letter, backing: slate.backing });
    assert.equal(steps(app), before + 1, "a scheme is one step");
    assert.equal(field(app, "compassScheme").value, "", "the scheme menu is ready for another choice");
    await commit(app, "compassColorAccent", "#123456");
    assert.equal(rose().colors.accent, "#123456");
    await commit(app, "compassColorAccent", "#123456");
    assert.equal(steps(app), before + 2, "the same colour again is no step");

    await commit(app, "compassFont", "Marcellus SC");
    assert.equal(rose().fontFamily, "Marcellus SC");
    assert.equal(field(app, "compassBold").disabled, true, "a family without bold disables Bold");

    await choose(app, "compassDesign", "arrow");
    assert.ok(!field(app, "compassPoints") && !field(app, "compassDegreeRing"), "the north arrow has no points or degree ring");
    assert.ok(!field(app, "compassColorAccent"), "nor an accent colour");
    VectorHistory.step(app, true);
    assert.equal(rose().design, "mariner", "undo brings the design back");
    platform.fonts.list = list;
});

test("Add decoration's Cartouche adds a plaque at the top centre showing the map's name; its fields apply one step each, and a title too long to fit is reported", async () => {
    const { app } = await studio();
    Object.assign(app, { mapWidth: 1000, mapHeight: 800 });
    const id = await DecorationEditor.add(app, "cartouche");
    const panel = () => app.mapDecorations.find((decoration) => decoration.id === id);
    assert.deepEqual([panel().kind, panel().design, panel().size, panel().titleSource, panel().fontFamily, panel().subtitleFontFamily, panel().subtitleItalic], ["cartouche", "plaque", 28, "map", "Cinzel", "EB Garamond", true]);
    assert.equal(panel().x, 500, "centred");
    assert.ok(panel().y < 400, "near the top");
    assert.equal(steps(app), 1);
    assert.ok(Inspector.shows(app, "decoration", id));
    assert.equal(form(app).querySelectorAll(".fwmb-design-thumb--wide").length, 3, "a thumbnail of each design");
    assert.ok(!field(app, "cartoucheTitle"), "no title field while it shows the map's name");
    assert.ok(!field(app, "cartoucheSubtitleSize"), "no subtitle settings without a subtitle");
    assert.ok(!field(app, "cartoucheColorShade"), "only the ribbon has a shade");
    let before = steps(app);

    await choose(app, "cartoucheDesign", "ribbon");
    assert.deepEqual([panel().design, panel().fontFamily, panel().bold], ["ribbon", "IM Fell English", false], "a design brings its own face");
    assert.ok(field(app, "cartoucheColorShade"), "the ribbon's tails have a shade");
    assert.ok(!field(app, "cartoucheColorAccent"), "and it has no accent");

    await commit(app, "cartoucheTitleSource", "custom");
    await commit(app, "cartoucheTitle", "  The Kingdom of <b>Islemark</b>  ");
    assert.equal(panel().title, "The Kingdom of <b>Islemark</b>", "plain text, trimmed");
    await commit(app, "cartoucheSubtitle", "Drawn in the third age");
    assert.ok(field(app, "cartoucheSubtitleSize") && field(app, "cartoucheSubtitleItalic"), "a subtitle brings its settings");
    await commit(app, "cartoucheSubtitleItalic", false);
    await commit(app, "cartoucheCapitals", true);
    await commit(app, "cartoucheMaxWidth", "0.6");
    assert.deepEqual([panel().subtitle, panel().subtitleItalic, panel().capitals, panel().maxWidth], ["Drawn in the third age", false, true, 0.6]);
    assert.equal(steps(app), before + 7);

    before = steps(app);
    await commit(app, "cartoucheScheme", "crimson");
    const crimson = FILRODENSWMB.DECORATIONS.SCHEMES.crimson;
    assert.deepEqual(panel().colors, { fill: crimson.fill, line: crimson.line, accent: crimson.accent, shade: crimson.shade, text: crimson.text });
    assert.equal(steps(app), before + 1, "a scheme is one step");
    await commit(app, "cartoucheColorText", "#123456");
    assert.equal(panel().colors.text, "#123456");

    assert.ok(!form(app).querySelector(".fwmb-hint--warning"));
    app.canvasEngine = { ...app.canvasEngine, isOverflowing: (which) => which === id };
    await commit(app, "cartoucheMaxWidth", "0.1");
    assert.ok(form(app).querySelector(".fwmb-hint--warning"), "a title that does not fit is reported");
    VectorHistory.step(app, true);
    assert.equal(panel().maxWidth, 0.6, "undo brings the width back");
});

test("a land mask on a guided map has its own coast settings: each follows the map until ticked, Sharp edge once one is, and Coast only shapes no land", async () => {
    const { app } = await studio();
    Object.assign(app.uiState, { generationEngine: "guided", terrainVersion: 3, coastlineFracture: 0.2, coastalPlain: 0.05, shelfRange: 0.15 });
    const mask = app.landMasks[0];
    await LandMaskEditor.open(app, "isle");
    const section = form(app).querySelector('[data-section="inspectorMaskCoast"]');
    assert.ok(section?.open, "the Coast section, open");
    assert.equal(field(app, "maskCoastlineFractureOwn").checked, false);
    assert.equal(field(app, "maskCoastlineFracture"), undefined, "no slider while the setting follows the map");
    assert.match(section.textContent, /FILRODENSWMB.UI.LandMaskMapValue/);
    assert.equal(field(app, "maskSharpEdge").disabled, true, "Sharp edge waits for a setting");

    await commit(app, "maskCoastlineFractureOwn", true);
    assert.deepEqual([mask.coastlineFracture, app.terrainUpdates, steps(app)], [0.2, 1, 1], "ticked, it starts from the map's value");
    const slider = field(app, "maskCoastlineFracture");
    assert.ok(slider, "and its slider appears");
    slider.dataset.value = "0.6";
    await commit(app, "maskCoastlineFracture", String(Math.sqrt(0.6)));
    await commit(app, "maskSharpEdge", true);
    await commit(app, "maskCoastalPlainOwn", true);
    assert.deepEqual([mask.coastlineFracture, mask.sharpEdge, mask.coastalPlain, mask.shelfRange, app.terrainUpdates], [0.6, true, 0.05, undefined, 4]);

    await commit(app, "maskCoastalPlainOwn", false);
    assert.equal("coastalPlain" in mask, false, "unticked, the setting is left out of the mask");
    await commit(app, "maskOperation", "subtract");
    assert.equal(form(app).querySelector('[data-section="inspectorMaskCoast"]'), null, "an Ocean mask has no Coast section");
    assert.deepEqual([mask.coastlineFracture, mask.sharpEdge], [0.6, true], "but keeps its settings");
    await commit(app, "maskOperation", "settings");
    assert.equal(mask.operation, "settings");
    assert.match(app.root.querySelector("dialog.fwmb-inspector .fwmb-overlay-header").textContent, /FILRODENSWMB.UI.InspectorSubtitleLandMask/);
    assert.equal(field(app, "maskCoastlineFractureOwn").checked, true, "a Coast only mask shows them again");
    const coastSection = form(app).querySelector('[data-section="inspectorMaskCoast"]');
    assert.match(coastSection.textContent, /LandMaskCoastHintCoastOnly/, "where unticked settings are left to what lies beneath");
    assert.match(coastSection.textContent, /LandMaskBeneathValue/);
    assert.doesNotMatch(coastSection.textContent, /LandMaskMapValue/);
    await commit(app, "maskName", "Rugged coast");
    assert.equal(app.terrainUpdates, 7, "renaming does not shape the land again");
    assert.deepEqual([app.uiState.coastlineFracture, app.uiState.coastalPlain, app.uiState.shelfRange], [0.2, 0.05, 0.15], "the map's own settings are untouched");
    // The studio writes any field named after one of the map's settings into them: no field of the inspector may share a name with one
    const mapSettings = Object.keys(MapStateManager.buildDefaultUiState(400, 300));
    const clashes = [...form(app).elements].map((element) => element.name).filter((name) => name && mapSettings.includes(name));
    assert.deepEqual(clashes, []);
});

test("a set and a level open as the active ones; their fields apply one step each, and Copy style fills a level's borders", async () => {
    const { app } = await studio();
    const other = createLevel({ id: "duchies", name: "Duchies", style: { lineColor: "#123456", lineThickness: 3, lineStyle: "dotted" } });
    app.layerSets[0].levels.push(other);
    const set = app.layerSets[0];
    await LayerSetEditor.open(app, "political");
    assert.equal(app.activeLayerSetId, "political");
    await commit(app, "setOpacity", "0.4");
    await commit(app, "setWaterTint", false);
    assert.deepEqual([set.opacity, set.waterTint, steps(app)], [0.4, false, 2]);

    const realms = set.levels[0];
    await LevelEditor.open(app, "realms");
    assert.equal(app.activeLevelId, "realms");
    await commit(app, "levelName", "Kingdoms");
    await commit(app, "levelCopyStyle", "duchies");
    assert.deepEqual([realms.name, realms.style.lineColor, realms.style.lineThickness, realms.style.lineStyle], ["Kingdoms", "#123456", 3, "dotted"]);
    assert.equal(field(app, "levelCopyStyle").value, "", "Copy style is a one-off, not a setting");
    assert.equal(steps(app), 4);
});

test("Select on rivers and faults and decorations picks what is under the pointer; a land mask, with the Scene tool's own Select", async () => {
    const { app } = await studio();
    pickable(app);
    app.canvasEngine.hitTest = (x, y, type) => (type === "decoration" && Math.hypot(x - 40, y - 40) < 20 ? { entityType: "decoration", entityId: "rose" } : null);
    app.activeTool = "features";
    app.uiState.activeFeatureMode = "select";
    const tool = PickTool.tool(app);
    tool.down(200, 63);
    await settle();
    assert.ok(Inspector.shows(app, "river", "silver"), "a click near the river picks it");
    tool.down(200, 204);
    await settle();
    assert.ok(Inspector.shows(app, "fault", "spine"));
    tool.down(200, 140);
    await settle();
    assert.ok(Inspector.shows(app, "fault", "spine"), "a click in a fault's area of effect picks it");
    tool.down(30, 330);
    await settle();
    assert.equal(Inspector.current(app), null, "a click away closes it");

    // A Guided map's land masks are MaskTool's since FA4c: its Select chooses them, editing off too
    app.activeTool = "scene";
    app.uiState.generationEngine = "guided";
    app.uiState.maskMode = "select";
    app._repaintVectors = () => {};
    assert.equal(PickTool.tool(app), null, "land masks have a pointer of their own");
    MaskTool.tool(app).down(340, 340, {});
    await settle();
    assert.ok(Inspector.shows(app, "landMask", "isle"), "a click inside a land mask picks it");
    assert.equal(app.activeLandMaskId, "isle", "and chooses it");

    app.activeTool = "cartography";
    app.uiState.cartographyMode = "select";
    tool.down(45, 42);
    await settle();
    assert.ok(Inspector.shows(app, "decoration", "rose"));
    app.uiState.cartographyMode = "move";
    assert.equal(PickTool.tool(app), null, "Move leaves decorations to be dragged");
    assert.equal(steps(app), 0, "picking changes nothing");
});

test("the lists learn which object the inspector shows, a label by its owner's type", async () => {
    const { app } = await studio();
    assert.deepEqual(Inspector.inspected(app), {});
    await PinEditor.open(app, "keep");
    assert.deepEqual(Inspector.inspected(app), { pin: "keep" });
    await LabelEditor.open(app, { type: "pin", id: "keep" });
    assert.deepEqual(Inspector.inspected(app), { labelpin: "keep" });
    assert.ok(app.rendered.includes("context"), "the panel is drawn again to mark the row");
    Inspector.close(app);
    await settle();
    assert.deepEqual(Inspector.inspected(app), {});
});

// ------------------------------------------------------------------ generated items made the reader's own (4e)

/** One step back, and the open inspector drawn again from the restored state. */
async function undo(app) {
    VectorHistory.step(app, true);
    Inspector.refresh(app);
    await settle();
}

const made = () => ({ run: "run", kind: "town", tier: "town", sourceId: 0, population: 100, culture: null, edited: false, locked: false });

test("a generated item is marked edited by its name, look or shape, never by its label or visibility; undo unmarks it", async () => {
    const { app } = await studio();
    const pin = app.mapPins[0];
    pin.generated = made();
    await PinEditor.open(app, "keep");
    await commit(app, "pinVisibility", "gm");
    await commit(app, "labelFontSize", "2.5");
    assert.equal(pin.generated.edited, false, "visibility and label are not edits");
    await commit(app, "pinName", "New Keep");
    assert.equal(pin.generated.edited, true);
    await undo(app);
    const restored = app.mapPins.find((each) => each.id === pin.id);
    assert.equal(restored.generated.edited, false, "undo takes the mark with the name");

    await commit(app, "pinScale", "1.5");
    assert.equal(app.mapPins.find((each) => each.id === pin.id).generated.edited, true, "a look change");

    const region = app.regionLevels[0].regions[0];
    region.generated = { ...made(), kind: "realm" };
    await RegionEditor.open(app, "realms", region.id);
    await commit(app, "regionVisibility", "gm");
    assert.equal(region.generated.edited, false);
    await commit(app, "regionDesc", "Old lands");
    assert.equal(region.generated.edited, true);

    const route = placeRoad(app);
    route.generated = { ...made(), kind: "route" };
    await RouteEditor.open(app, route.id);
    form(app).querySelector('[data-inspector-action="repath"]').click();
    await settle();
    assert.equal(route.generated.edited, true, "a re-path is a shape change");
});

test("Lock, in the Generated section, keeps an item on Generate again; one undo step", async () => {
    const { app } = await studio();
    const pin = app.mapPins[0];
    pin.generated = made();
    await PinEditor.open(app, "keep");
    const lock = form(app).querySelector('[data-inspector-action="lock"]');
    assert.ok(lock, "a generated pin has Lock");
    const before = steps(app);
    lock.click();
    await settle();
    assert.equal(pin.generated.locked, true);
    assert.equal(steps(app), before + 1);
    assert.equal(form(app).querySelector('[data-inspector-action="lock"]').checked, true);
    assert.match(form(app).textContent, /GeneratedKeptLocked/);
    await undo(app);
    assert.equal(app.mapPins.find((each) => each.id === pin.id).generated.locked, false);
    assert.equal(form(app).querySelector('[data-inspector-action="lock"]').checked, false, "the box follows the pin, not the click");
});

// ------------------------------------------------------------------ entered figures (UC phase 1)

const header = (app) => app.root.querySelector("dialog.fwmb-inspector .fwmb-overlay-header");

test("the Settlement card enters a pin's population: one undo step, the Entered mark, Clear entered figures", async () => {
    const { app } = await studio();
    const pin = app.mapPins[0];
    pin.modelled = { ...made(), population: 3200 };
    await PinEditor.open(app, "keep");
    const population = field(app, "pinPopulation");
    assert.ok(population, "a pin with no style takes a population");
    assert.equal(population.value, "");
    assert.match(population.placeholder, /InspectorPopulationMade.*3,200/, "the run's figure as the placeholder");
    assert.equal(header(app).querySelector(".fwmb-overlay-mark"), null);
    const before = steps(app);
    await commit(app, "pinPopulation", "40000");
    assert.deepEqual(pin.userFigures, { population: 40000 });
    assert.equal(steps(app), before + 1, "one undo step");
    assert.ok(header(app).querySelector(".fwmb-state-mark--entered"), "the header carries the Entered mark");
    assert.ok(form(app).querySelector(".fwmb-settlement .fwmb-state-mark--entered"), "so does the card");
    assert.match(form(app).textContent, /GeneratedSupport/, "the run's figure is what the land and trade support");
    await commit(app, "pinPopulation", "40000");
    assert.equal(steps(app), before + 1, "the same figure again changes nothing");
    await commit(app, "pinPopulation", "not a number");
    assert.equal(steps(app), before + 2, "a field that is no number clears the figure");
    assert.equal(pin.userFigures, undefined);
    await undo(app);
    assert.equal(app.mapPins[0].userFigures.population, 40000, "undo brings it back");
    form(app).querySelector('[data-inspector-action="clearFigures"]').click();
    await settle();
    assert.equal(app.mapPins[0].userFigures, undefined, "Clear entered figures hands it back");
    assert.equal(header(app).querySelector(".fwmb-overlay-mark"), null, "and the mark goes");
    assert.deepEqual(app.mapPins[0].modelled.population, 3200, "the run's figures are left as they are");
});

test("an entered population keeps a generated pin: Lock ticked and held until the figure is cleared", async () => {
    const { app } = await studio();
    const pin = app.mapPins[0];
    pin.generated = made();
    await PinEditor.open(app, "keep");
    assert.equal(isKept(pin), false);
    await commit(app, "pinPopulation", "9000");
    assert.equal(isKept(app.mapPins[0]), true, "Generate again keeps it");
    const box = form(app).querySelector(".fwmb-checkbox-label input[disabled]");
    assert.ok(box && box.checked, "Lock is ticked and held");
    assert.equal(form(app).querySelector('[data-inspector-action="lock"]'), null);
    assert.match(form(app).textContent, /GeneratedKeptEntered/);
    assert.equal(app.mapPins[0].generated.locked, false, "the pin's own Lock is left as it was");
    form(app).querySelector('[data-inspector-action="clearFigures"]').click();
    await settle();
    assert.ok(form(app).querySelector('[data-inspector-action="lock"]'), "Lock is the reader's again");
    assert.equal(isKept(app.mapPins[0]), false);
});

test("a figure below a town's size is a village's; a castle's or a ruin's pin takes none", async () => {
    const { app } = await studio();
    await PinEditor.open(app, "keep");
    await commit(app, "pinPopulation", "600");
    assert.match(form(app).textContent, /InspectorPopulationVillageHint/);
    app.uiState.customPinStyles.push({ id: "fort", name: "Fort", tier: "castle", icon: "castle", scale: 1, color: "#ffffff", label: { fontSize: 1, visibility: "all", quickStyle: "realm" }, detailLevel: 3 });
    app.mapPins[0].pinStyle = "fort";
    await Inspector.refresh(app);
    assert.equal(field(app, "pinPopulation"), undefined, "no Settlement card on a castle");
});

test("seats carry an entered population; a pin with none, or a castle's, carries no figure", () => {
    const style = (id, tier) => ({ id, name: id, tier });
    const app = {
        uiState: { customPinStyles: [style("town", "town"), style("fort", "castle"), style("hamlet", "village")] },
        meshSession: { mesh: { parentOf: [0, 1, 2, 3], width: 4 }, cellAt: (x) => x, aggregates: { land: [1, 1, 1, 1] } },
        mapPins: [
            { id: "a", pinStyle: "town", x: 0, y: 0 },
            { id: "b", pinStyle: "town", x: 1, y: 0, userFigures: { population: 5000 } },
            { id: "c", pinStyle: "fort", x: 2, y: 0, userFigures: { population: 5000 } },
            { id: "d", pinStyle: "hamlet", x: 3, y: 0, userFigures: { population: 2500 } },
            { id: "e", pinStyle: "hamlet", x: 3, y: 0, userFigures: { population: 400 } },
            { id: "f", pinStyle: "hamlet", x: 3, y: 0 },
        ],
    };
    const seats = Object.fromEntries(RunSources.seats(app).map((seat) => [seat.pin, seat]));
    assert.ok(!("target" in seats.a), "no figure, no target: the seats (and the run's fingerprint) of a map without entered figures are as they were");
    assert.equal(seats.b.target, 5000);
    assert.ok(!("target" in seats.c), "a castle carries none");
    assert.equal(seats.d.kind, "entered", "a village style with a town's figure is a seat of its own");
    assert.equal(seats.d.target, 2500);
    assert.equal(seats.e, undefined, "a village's figure builds no town");
    assert.equal(seats.f, undefined);
});

// ------------------------------------------------------------------ custom biomes

/** The studio with a custom biome, Moor, behaving like Taiga, and counts of what a change redraws. */
async function biomeStudio(biome = {}) {
    const { app } = await studio();
    app.uiState.customBiomes = [{ id: 14, name: "Moor", code: null, color: [90, 80, 70], placement: "land", behavesLike: "TAIGA", rules: [], ...biome }];
    app.uiState.brushBiome = 14;
    app.repaints = 0;
    app.stale = 0;
    app._repaintCanvas = () => app.repaints++;
    app.markGeneratorStale = () => app.stale++;
    return app;
}

test("a custom biome opens in the inspector; each field applies at once (the world's, so no undo step), repainting the map and redrawing the bar", async () => {
    const app = await biomeStudio();
    await BiomeEditor.open(app, 14);
    assert.deepEqual(Inspector.inspected(app), { biome: 14 }, "its row is marked");
    assert.equal(field(app, "biomeName").value, "Moor");

    await commit(app, "biomeColor", "#123456");
    assert.deepEqual(app.uiState.customBiomes[0].color, [0x12, 0x34, 0x56]);
    assert.equal(steps(app), 0, "the biomes are the world's: Revert changes, not undo (S0 step 4)");
    assert.equal(app.repaints, 1, "the map is repainted in the biome's new colour");
    assert.ok(app.rendered.includes("editToolbar"), "the bar's biome choices are drawn again");
    assert.equal(app.stale, 0, "Generate does not read a biome's colour");

    const repaints = app.repaints;
    await commit(app, "biomeColor", "#123456");
    assert.equal(app.repaints, repaints, "the same value again changes nothing");

    await commit(app, "biomePlacement", "landUnderwater");
    assert.equal(app.uiState.customBiomes[0].placement, "landUnderwater");
    assert.equal(steps(app), 0);
});

test("Own numbers: hidden until ticked, its sliders starting from Behaves like; ticking and changing them is what Generate reads", async () => {
    const app = await biomeStudio();
    await BiomeEditor.open(app, 14);
    const numbers = form(app).querySelector("[data-biome-numbers]");
    assert.equal(numbers.hidden, true);
    const taiga = FILRODENSWMB.GENERATOR.BIOMES.TAIGA;
    assert.equal(Number(field(app, "biomeProperty.travel").value), taiga.travel, "the sliders hold Behaves like's numbers");
    assert.equal(field(app, "biomeProperty.travel").type, "range", "each property a slider, kept within its range");
    assert.equal(Number(field(app, "biomeProperty.travel").max), FILRODENSWMB.GENERATOR.BIOME_PROPERTIES.find((property) => property.key === "travel").max);

    await commit(app, "biomeBehavesLike", "TROPICAL_RAINFOREST");
    assert.equal(app.stale, 1, "Behaves like is read by Generate");
    assert.equal(Number(field(app, "biomeProperty.travel").value), FILRODENSWMB.GENERATOR.BIOMES.TROPICAL_RAINFOREST.travel, "until ticked, the sliders follow Behaves like");

    await commit(app, "biomeOwnNumbers", true);
    const rainforest = FILRODENSWMB.GENERATOR.BIOMES.TROPICAL_RAINFOREST;
    assert.deepEqual(app.uiState.customBiomes[0].properties, { farming: rainforest.farming, cover: rainforest.cover, travel: rainforest.travel, raiders: rainforest.raiders });
    assert.equal(form(app).querySelector("[data-biome-numbers]").hidden, false);
    assert.equal(app.stale, 2);

    await commit(app, "biomeProperty.farming", "0");
    assert.equal(app.uiState.customBiomes[0].properties.farming, 0);
    assert.equal(app.stale, 3);

    await commit(app, "biomeOwnNumbers", false);
    assert.equal(app.uiState.customBiomes[0].properties, null, "cleared: none of its own");
    assert.equal(app.stale, 4);
    assert.equal(steps(app), 0, "none an undo step: the biomes are the world's");
});

test("Add makes a custom biome and opens it; Delete asks, removes it, closes the inspector and leaves the bar on Grassland", async () => {
    const app = await biomeStudio();
    const id = await BiomeEditor.add(app);
    assert.equal(id, 15);
    assert.equal(app.uiState.customBiomes.at(-1).name, "FILRODENSWMB.UI.NewCustomBiomeName {\"number\":2}");
    assert.ok(Inspector.shows(app, "biome", 15));
    assert.ok(app.rendered.includes("editToolbar"), "the bar's biome choices list it at once");
    assert.equal(steps(app), 0);

    await BiomeEditor.open(app, 14);
    form(app).querySelector('[data-inspector-action="delete"]').click();
    await settle();
    await settle();
    assert.deepEqual(app.uiState.customBiomes.map((biome) => biome.id), [15]);
    assert.equal(Inspector.current(app), null);
    assert.equal(app.uiState.brushBiome, FILRODENSWMB.BIOME_IDS.GRASSLAND);
    assert.equal(app.stale, 1, "it behaved like Taiga, so a run made with it is out of date");
    VectorHistory.step(app, true);
    assert.deepEqual(app.uiState.customBiomes.map((biome) => biome.id), [15], "undo leaves the world's biomes alone");
});

test("while a culture's climate is chosen biomes, a custom biome's placement and its deletion mark a run out of date", async () => {
    const app = await biomeStudio({ behavesLike: null });
    await BiomeEditor.open(app, 14);
    await commit(app, "biomePlacement", "landUnderwater");
    assert.equal(app.stale, 0, "no culture reads where biomes show");
    app.uiState.cultures = [{ id: "c1", name: "Moorfolk", habitat: { climate: "biomes", biomes: [14] } }];
    await commit(app, "biomePlacement", "land");
    assert.equal(app.stale, 1, "where it may show is where the culture's climate comes from");
    await commit(app, "biomeColor", "#654321");
    assert.equal(app.stale, 1, "its colour is not");
    form(app).querySelector('[data-inspector-action="delete"]').click();
    await settle();
    await settle();
    assert.equal(app.stale, 2, "its land shows the biome beneath now");
});

// ------------------------------------------------------------------ random names

const { RandomNames } = await import("../../src/studios/world/app/RandomNames.js");
const { RegionPanel } = await import("../../src/studios/world/app/RegionPanel.js");
const { RegionLists } = await import("../../src/studios/world/app/RegionLists.js");
const { placeName } = await import("../../src/kernel/names/PlaceNames.js");

/** Presses an inspector button by its action. */
async function press(app, action) {
    form(app).querySelector(`[data-inspector-action="${action}"]`).click();
    await settle();
    await settle();
}

test("Random name gives a new name each press, one undo step each, and undo puts back the name and where it came from", async () => {
    const { app } = await studio();
    app.uiState.mapSeed = "P0JBVA";
    await RegionEditor.open(app, "realms", "west");
    const region = () => app.regionLevels[0].regions.find((each) => each.id === "west");

    await press(app, "randomName");
    const first = region().name;
    assert.notEqual(first, "West");
    assert.deepEqual([region().nameSource, region().nameRoll, steps(app)], ["random", 0, 1]);
    assert.equal(first, placeName({ mapSeed: "P0JBVA", itemId: "west", roll: 0, nameBase: FILRODENSWMB.GENERATOR.DEFAULT_NAME_BASE }), "the map's Name style with no run, from the item's own stream");
    assert.equal(field(app, "regionName").value, first, "the field shows it at once");

    await press(app, "randomName");
    assert.notEqual(region().name, first, "each press rerolls");
    assert.deepEqual([region().nameSource, region().nameRoll, steps(app)], ["random", 1, 2]);

    await undo(app);
    assert.deepEqual([region().name, region().nameSource, region().nameRoll], [first, "random", 0]);
    await undo(app);
    assert.equal(region().name, "West");
    assert.ok(!("nameSource" in region()) && !("nameRoll" in region()), "the region is as it was");
});

test("a name typed in the inspector or a list's row is recorded as typed; a new item starts as default", async () => {
    const { app } = await studio();
    app.uiState.mapSeed = "seed";
    const pin = app.mapPins[0];
    await PinEditor.open(app, "keep");
    await press(app, "randomName");
    assert.equal(pin.nameSource, "random");
    await commit(app, "pinName", "Hightower");
    assert.equal(pin.nameSource, "typed");
    assert.ok(!("nameRoll" in pin), "a typed name has no roll");
    await undo(app);
    assert.equal(app.mapPins[0].nameSource, "random", "undo puts back the source with the name");

    RegionPanel.rename(app, "region:east", "Eastmarch");
    assert.equal(app.regionLevels[0].regions[1].nameSource, "typed");

    // A region named in its row: the name offered is a default one, a name of the reader's typed
    await RegionLists.startNaming(app, "region", { levelId: "realms" });
    const offered = app.regionNaming.value;
    await RegionLists.confirm(app, offered);
    assert.equal(app.regionLevels[0].regions.at(-1).nameSource, "default");
    await RegionLists.startNaming(app, "region", { levelId: "realms" });
    await RegionLists.confirm(app, "Marchlands");
    assert.equal(app.regionLevels[0].regions.at(-1).nameSource, "typed");

    const road = placeRoad(app);
    assert.equal(road.nameSource, "default");
});

test("Name all names the kinds and names ticked, with names not used in their group, never a typed name; one undo step", async () => {
    const { app } = await studio();
    app.uiState.mapSeed = "seed";
    const level = app.regionLevels[0];
    // West and East: older hand-made names (typed). Then a default name, an unnamed region, a
    // random one, a generated one and a generated one the reader edited
    addRegion(level, { id: "dflt", name: "FILRODENSWMB.UI.NewRegionName 2" });
    addRegion(level, { id: "none", name: "" });
    addRegion(level, { id: "rand", name: "Oldname", nameSource: "random", nameRoll: 3 });
    addRegion(level, { id: "made", name: "Ashford", generated: made() });
    addRegion(level, { id: "kept", name: "Brookby", generated: { ...made(), edited: true } });
    addRegion(level, { id: "mine", name: "Mine", nameSource: "typed" });
    app.mapPins.push({ id: "town", name: "Ashby", x: 200, y: 100, icon: "map_pin", generated: made() }, { id: "src", name: "River Source", type: "spring", x: 1, y: 1 });
    app.mapRoutes.push({ id: "road", name: "", transport: "road", waypoints: [], legs: [], generated: made() }, { id: "lane", name: "FILRODENSWMB.UI.NewRouteName 3", transport: "road", waypoints: [], legs: [] });

    const count = (kinds, sources) => RandomNames.nameAllCount(app, { kinds, sources });
    assert.equal(count(["region"], ["unnamed", "random"]), 2);
    assert.equal(count(["region"], ["unnamed", "random", "default"]), 3);
    assert.equal(count(["region"], ["unnamed", "random", "default", "generated"]), 4);
    assert.equal(count(["pin", "route"], ["unnamed", "default", "generated"]), 3, "the town, the generated road and Route 3; never a river source");
    assert.equal(count(["region", "pin", "route"], ["typed"]), 0, "a typed name is never offered");

    assert.equal(RandomNames.nameAll(app, { kinds: ["region", "route"], sources: ["unnamed", "random", "default"] }), 5);
    const byId = Object.fromEntries(app.regionLevels[0].regions.map((region) => [region.id, region]));
    assert.equal(steps(app), 1);
    for (const id of ["dflt", "none", "rand"]) assert.equal(byId[id].nameSource, "random", `${id} is named`);
    assert.ok(byId.rand.nameRoll >= 4, "a random name is rerolled");
    assert.deepEqual([byId.west.name, byId.east.name, byId.made.name, byId.kept.name, byId.mine.name], ["West", "East", "Ashford", "Brookby", "Mine"], "the rest are kept");
    assert.equal(app.mapPins.find((pin) => pin.id === "town").name, "Ashby", "pins were not ticked");
    assert.ok(app.mapRoutes.every((route) => route.nameSource === "random" && route.name));
    assert.equal(app.mapRoutes[0].generated.edited, false, "a random name leaves a generated item for Generate again");
    const names = app.regionLevels[0].regions.map((region) => region.name);
    assert.equal(new Set(names).size, names.length, "no name used twice in the level");

    await undo(app);
    assert.deepEqual(app.regionLevels[0].regions.map((region) => region.name), ["West", "East", "FILRODENSWMB.UI.NewRegionName 2", "", "Oldname", "Ashford", "Brookby", "Mine"]);
    assert.equal(app.mapRoutes[0].name, "");
    assert.equal(RandomNames.sourceOf(byId.made), "generated");
    assert.equal(RandomNames.sourceOf(byId.kept), "kept");
});

test("Random name on a generated item does not mark it edited, so Generate again still replaces it; typing does", async () => {
    const { app } = await studio();
    app.uiState.mapSeed = "seed";
    const pin = app.mapPins[0];
    pin.generated = made();
    await PinEditor.open(app, "keep");
    await press(app, "randomName");
    assert.equal(pin.nameSource, "random");
    assert.equal(pin.generated.edited, false);
    await commit(app, "pinName", "Hightower");
    assert.equal(pin.generated.edited, true);
    assert.ok(!form(app).querySelector('[name="namingContext"]'), "no naming context to choose");
});

test("a random name is in the Name style its culture has now, not the one the run recorded", async () => {
    const { encodeModelRun } = await import("../../src/studios/world/generator/ModelRun.js");
    const { resolveSettings } = await import("../../src/studios/world/generator/GeneratorSettings.js");
    const { app, session } = await studio();
    const mesh = session.mesh;
    const count = mesh.modelCount;
    const column = (fill) => new Float64Array(count).fill(fill);
    // Every model cell held by the run's first culture, recorded in English
    const run = encodeModelRun({
        modelCells: { capacity: column(0), population: column(100), landArea: column(1), security: column(1), cleared: column(0), water: column(0), realm: column(-1), duchy: column(-1), county: column(-1), culture: column(0), shareStart: Int32Array.from({ length: count + 1 }, (_, index) => index), shareCulture: new Int32Array(count), shareValue: new Float32Array(count).fill(1) },
        settings: resolveSettings({}, "SEED"),
        cellCount: count,
        cultures: [{ id: "cultureAAAAAAAAA", name: "Folk", nameBase: "English", homelands: [0] }],
        stats: {},
    }, "runAAAAAAAAAAAAA");
    app.modelRun = JSON.parse(JSON.stringify(run));
    app.uiState.mapSeed = "seed";
    app.uiState.generatorSettings = { nameBase: "Nordic" };
    const pin = { id: "plain", name: "Plain", x: 200, y: 150, icon: "map_pin", pinStyle: null };
    const expect = (nameBase) => placeName({ mapSeed: "seed", itemId: "plain", roll: 2, nameBase });
    const suggested = () => RandomNames.suggest(app, "pin", pin, {}, { roll: 2 });

    app.uiState.cultures = [{ id: "cultureAAAAAAAAA", name: "Folk", nameBase: "Elven" }];
    assert.equal(suggested(), expect("Elven"), "the culture's Name style as it is now");
    app.uiState.cultures = [{ id: "cultureAAAAAAAAA", name: "Folk", nameBase: "Arabic" }];
    assert.equal(suggested(), expect("Arabic"), "and again after it changes, with no Generate again");
    app.uiState.cultures = [];
    assert.equal(suggested(), expect("English"), "a culture since deleted keeps the run's record");
});

test("a moved pin label offers Place automatically, in the pin's and the label's inspector: one undo step, its look kept; a standalone label never", async () => {
    const { app } = await studio();
    const pin = app.mapPins[0];
    await PinEditor.open(app, "keep");
    assert.equal(form(app).querySelector('[data-inspector-action="placeLabel"]'), null, "a label the map places offers nothing");
    pin.label = { ...pin.label, x: 120, y: 80, rotation: 15 };
    Inspector.refresh(app);
    await settle();
    assert.match(form(app).textContent, /InspectorLabelMoved/);
    await press(app, "placeLabel");
    assert.ok(!("x" in pin.label) && !("y" in pin.label), "its own position gone");
    assert.equal(pin.label.rotation, 15, "its turn kept");
    await undo(app);
    const restored = () => app.mapPins.find((each) => each.id === "keep");
    assert.deepEqual([restored().label.x, restored().label.y], [120, 80], "one undo step");

    await LabelEditor.open(app, { type: "pin", id: "keep" });
    await press(app, "placeLabel");
    assert.ok(!("x" in restored().label), "from the label's own inspector too");

    await LabelEditor.open(app, { type: "custom", id: "sea" });
    assert.equal(form(app).querySelector('[data-inspector-action="placeLabel"]'), null, "a standalone label's position is its own");
});

test("a custom river's label: hidden for a river drawn before, shown as one undo step, its look its own; Random name, Place automatically, and its label's own inspector", async () => {
    const { app } = await studio();
    const river = () => app.manualRivers.find((each) => each.id === "silver");
    await RiverEditor.open(app, "silver");
    assert.equal(field(app, "labelVisibility").value, "none", "a river drawn before rivers had labels has its name hidden");
    await commit(app, "labelVisibility", "all");
    assert.equal(river().label.visibility, "all");
    assert.equal(app.terrainUpdates, 0, "a label carves nothing");
    await commit(app, "labelFontSize", "2.5");
    assert.equal(river().label.fontSize, 2.5);
    assert.equal(steps(app), 2);
    await undo(app);
    assert.notEqual(river().label?.fontSize, 2.5, "one undo step each");

    const named = river().name;
    await press(app, "randomName");
    assert.notEqual(river().name, named, "Random name");
    assert.equal(river().nameSource, "random");

    river().label = { ...river().label, x: 40, y: 50 };
    Inspector.refresh(app);
    await settle();
    await press(app, "placeLabel");
    assert.ok(!("x" in river().label), "Place automatically");

    await LabelEditor.open(app, { type: "river", id: "silver" });
    assert.ok(form(app).querySelector(".fwmb-inspector-owner").textContent.includes(river().name), "the label's own inspector names its river");
    await commit(app, "labelVisibility", "gm");
    assert.equal(river().label.visibility, "gm");
});

// ------------------------------------------------------------------ UC phase 2: region cultures

const { RegionCultureCard, rebalance } = await import("../../src/studios/world/app/RegionCultureCard.js");
const { RunInputs } = await import("../../src/studios/world/app/RunInputs.js");

/** The studio with its set Political (the one a run builds round) and three world cultures. */
async function cultureStudio() {
    const made = await studio();
    made.app.layerSets[0].kind = "political";
    made.app.uiState.cultures = [
        { id: "hill", name: "Hillfolk", color: "#a0522d" },
        { id: "west", name: "Westmen", color: "#3b6fb6" },
        { id: "south", name: "Southrons", color: "#d9a520" },
    ];
    return made;
}
const card = (app) => app.root.querySelector("dialog.fwmb-inspector .fwmb-region-cultures");
const cards = (app) => [...card(app).querySelectorAll(".fwmb-culture-card")];
async function pressCulture(app, action, culture) {
    card(app).querySelector(`[data-inspector-action="${action}"][data-culture="${culture}"]`).click();
    await settle();
    await settle();
}

test("the Cultures card adds a region's cultures one undo step each: one rules alone, a second splits the shares", async () => {
    const { app } = await cultureStudio();
    await RegionEditor.open(app, "realms", "west");
    const region = app.layerSets[0].levels[0].regions[0];
    assert.equal(cards(app).length, 0, "none yet");
    assert.equal(card(app).querySelectorAll('[data-inspector-action="addCulture"]').length, 3, "Add culture… lists the world's cultures");
    const before = steps(app);
    await pressCulture(app, "addCulture", "west");
    assert.deepEqual(region.cultures, [{ culture: "west", share: null }]);
    assert.equal(steps(app), before + 1, "one undo step");
    assert.ok(cards(app)[0].classList.contains("fwmb-culture-card--rules"), "the top card rules a realm");
    assert.ok(cards(app)[0].querySelector(".fwmb-badge--rules"));
    assert.equal(card(app).querySelector("[data-reorder-handle]"), null, "no handle for one");
    assert.equal(card(app).querySelector('input[type="number"]'), null, "and no share");
    await pressCulture(app, "addCulture", "hill");
    assert.deepEqual(region.cultures, [{ culture: "west", share: 50 }, { culture: "hill", share: 50 }]);
    assert.equal(card(app).querySelectorAll("[data-reorder-handle]").length, 2, "handles for two");
    assert.equal(card(app).querySelectorAll('[data-inspector-action="addCulture"]').length, 1, "only the culture not chosen is offered");
    assert.ok(isKept({ generated: { run: "r" }, cultures: region.cultures }), "a generated region given cultures is kept");
});

test("raising a share takes from Unassigned, then from the bottom card up; lowering one leaves the rest Unassigned", async () => {
    assert.deepEqual(rebalance([50, 50], 0, 70), [70, 30]);
    assert.deepEqual(rebalance([70, 30], 0, 40), [40, 30], "the rest Unassigned");
    assert.deepEqual(rebalance([40, 30], 1, 50), [40, 50], "from Unassigned first");
    assert.deepEqual(rebalance([40, 50], 1, 80), [20, 80], "then from the others");
    assert.deepEqual(rebalance([20, 30, 50], 0, 80), [80, 20, 0], "the bottom card gives first");
    assert.deepEqual(rebalance([20, 30, 50], 0, 120), [100, 0, 0], "held to 100");
    assert.deepEqual(rebalance([20, 30], 0, Number.NaN), [20, 30], "a field emptied changes nothing");

    const { app } = await cultureStudio();
    const region = app.layerSets[0].levels[0].regions[0];
    region.cultures = [{ culture: "west", share: 50 }, { culture: "hill", share: 50 }];
    await RegionEditor.open(app, "realms", "west");
    const before = steps(app);
    await commit(app, "regionCultureShare:west", "40");
    assert.deepEqual(region.cultures, [{ culture: "west", share: 40 }, { culture: "hill", share: 50 }]);
    assert.equal(steps(app), before + 1);
    const unassigned = card(app).querySelector(".fwmb-culture-card--unassigned");
    assert.ok(unassigned, "an Unassigned row");
    assert.equal(cards(app).at(-1), unassigned, "always the last");
    assert.equal(unassigned.querySelector(".fwmb-culture-card-readout").textContent, "10");
    await commit(app, "regionCultureShare:hill", "60");
    assert.deepEqual(region.cultures.map((entry) => entry.share), [40, 60], "from Unassigned");
    assert.equal(card(app).querySelector(".fwmb-culture-card--unassigned"), null, "none left");
});

test("removing a culture leaves its share Unassigned, one left has none; a card moved to the top rules", async () => {
    const { app } = await cultureStudio();
    const region = app.layerSets[0].levels[0].regions[0];
    region.cultures = [{ culture: "west", share: 50 }, { culture: "hill", share: 30 }, { culture: "south", share: 20 }];
    await RegionEditor.open(app, "realms", "west");
    RegionEditor.moveCulture(app, "south", 0);
    await settle();
    assert.deepEqual(region.cultures.map((entry) => entry.culture), ["south", "west", "hill"]);
    assert.ok(cards(app)[0].classList.contains("fwmb-culture-card--rules") && cards(app)[0].dataset.id === "south", "the top card rules");
    await pressCulture(app, "removeCulture", "west");
    assert.deepEqual(region.cultures, [{ culture: "south", share: 20 }, { culture: "hill", share: 30 }]);
    assert.ok(card(app).querySelector(".fwmb-culture-card--unassigned"));
    await pressCulture(app, "removeCulture", "hill");
    assert.deepEqual(region.cultures, [{ culture: "south", share: null }]);
    await pressCulture(app, "removeCulture", "south");
    assert.equal(region.cultures, undefined, "none: the field goes");
    await undo(app);
    assert.deepEqual(app.layerSets[0].levels[0].regions[0].cultures, [{ culture: "south", share: null }], "undo brings it back");
});

test("a culture deleted from the world reads Deleted culture until removed; outside the Political set the card says why", async () => {
    const { app } = await cultureStudio();
    const region = app.layerSets[0].levels[0].regions[0];
    region.cultures = [{ culture: "west", share: 70 }, { culture: "gone", share: 30 }];
    await RegionEditor.open(app, "realms", "west");
    assert.ok(cards(app)[1].classList.contains("fwmb-culture-card--gone"));
    assert.match(cards(app)[1].textContent, /RegionCultureDeleted/);

    app.layerSets[0].kind = "custom";
    await Inspector.refresh(app);
    assert.equal(cards(app).length, 0);
    assert.match(card(app).textContent, /RegionCulturesOutside/);
});

test("region cultures are what the run's fingerprint reads, and change it only when given", async () => {
    const { app } = await cultureStudio();
    const region = app.layerSets[0].levels[0].regions[0];
    const none = RunInputs.of(app).cultures;
    assert.deepEqual(RunSources.regionCultures(app), []);
    region.cultures = [{ culture: "west", share: null }];
    assert.deepEqual(RunSources.regionCultures(app), [[0, region.key, [{ culture: "west", share: null }]]]);
    assert.notEqual(RunInputs.of(app).cultures, none, "a change marks the run out of date");
    delete region.cultures;
    assert.equal(RunInputs.of(app).cultures, none);
});

test("a run saved before region cultures is never marked out of date for them", () => {
    const app = { modelRun: { inputs: { routes: "a", seats: "b", regions: "c" } }, layerSets: [], mapPins: [], mapRoutes: [], uiState: {} };
    assert.ok(!RunInputs.changed(app).includes("cultures"));
    assert.ok(RegionCultureCard.isShareField("regionCultureShare:west") && !RegionCultureCard.isShareField("regionName"));
});

test("a tunnel reads as a tunnel, not as the road it would fall back to (FA5b, the audit's note on sc 63)", async () => {
    const { app } = await studio();
    const route = placeRoad(app);
    route.transport = "tunnel";
    await RouteEditor.open(app, route.id);
    assert.equal(form(app).querySelector(".fwmb-route-transport").textContent.trim(), "FILRODENSWMB.UI.TransportTunnel");
    assert.match(app.root.querySelector(".fwmb-inspector .fwmb-overlay-header").textContent, /TransportTunnel/, "and in its header");
});

test("the notice block's act in the inspector runs the studio's own, as on the overview", async () => {
    const { app } = await studio();
    const acted = [];
    app.view.act = (_event, target) => acted.push([target.dataset.action, target.dataset.mapId]);
    const item = { id: "deep", key: "leftOut", stateIcon: "warning-mark", icon: "underground", name: "The Deeps", chips: [], reason: "Saved by a newer version", act: { label: "Make it again…", action: "remakeUnderground", data: [{ name: "map-id", value: "deep" }] } };
    const kind = {
        ...WorldMapCard,
        find: () => ({ id: "deep", icon: "underground", name: "The Deeps" }),
        header: () => ({ title: "The Deeps", subtitle: "", swatch: null }),
        context: (_app, map) => ({ map: { ...map, marks: [] }, notices: { needs: { maps: [item] } } }),
        deleteLabel: undefined,
    };
    await Inspector.open(app, kind, { id: "deep" });
    const button = form(app).querySelector('[data-notice-block] [data-action="remakeUnderground"]');
    assert.ok(button, "its act is offered");
    button.click();
    assert.deepEqual(acted, [["remakeUnderground", "deep"]]);
});

test("a double-click on a slider shown on a curve or in another unit, not moved, leaves its value as it was", async () => {
    const { app } = await studio();
    Object.assign(app, { mapHeight: 1000, mapWidth: 1000 });
    Object.assign(app.uiState, { latTop: 60, latBottom: -60 });
    await LevelEditor.open(app, "realms");
    const slider = field(app, "levelWatersPx");
    const was = { stored: slider.dataset.value, position: slider.value, level: app.regionLevels[0].watersPx };
    assert.notEqual(was.stored, was.position, "a slider whose position is not its value");
    slider.dispatchEvent(new window.MouseEvent("dblclick", { bubbles: true }));
    await settle();
    assert.deepEqual({ stored: slider.dataset.value, position: slider.value, level: app.regionLevels[0].watersPx }, was);
});
