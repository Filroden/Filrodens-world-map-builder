// The studio's life cycle as its host sees it (canClose, destroy), and the Foundry window that
// hosts it: the window closes only once the studio agrees. Drawing the studio needs a browser and
// is covered by the studio smoke check.
import assert from "node:assert/strict";
import { test } from "node:test";

const { installPlatform, platform } = await import("../../src/platform/index.js");
const foundryServices = { ...platform };
// Enough of a host for the studio to be built (its state) without Foundry
installPlatform({
    i18n: { localize: (key) => key, format: (key) => key, lang: "en" },
    utils: {
        ...platform.utils,
        randomID: () => Math.random().toString(36).slice(2, 18),
        deepClone: (value) => structuredClone(value),
        debounce: (fn) => fn,
        mergeObject: (target, source) => Object.assign(target, source),
    },
});

const { MapStudio } = await import("../../src/studios/world/app/MapStudio.js");

/** A studio whose unsaved-changes question answers `choice`, counting how often it is asked. */
function studioAnswering(choice) {
    const asked = { count: 0 };
    installPlatform({
        dialogs: {
            ...foundryServices.dialogs,
            choose: async () => {
                asked.count++;
                return choice;
            },
        },
    });
    return { studio: new MapStudio(), asked };
}

test("a studio with no unsaved changes may close, once", async () => {
    const studio = new MapStudio();
    assert.equal(await studio.canClose(), true);
    assert.equal(await studio.canClose(), false, "a second request while closing is refused");
});

test("unsaved changes are asked about; Cancel keeps the studio open and asks again next time", async () => {
    const { studio, asked } = studioAnswering("cancel");
    studio.markDirty();
    assert.equal(await studio.canClose(), false);
    assert.equal(await studio.canClose(), false);
    assert.equal(asked.count, 2);
});

test("the host's title shows the saved map and its id, and (unsaved) while there are unsaved changes", () => {
    const strings = { "FILRODENSWMB.UI.ControlTitle": "FWMB", "FILRODENSWMB.UI.WindowTitleMap": "{title}: {name} ({id})", "FILRODENSWMB.UI.WindowTitleUnsaved": "{title} (unsaved)" };
    const titles = [];
    installPlatform({
        i18n: { localize: (key) => strings[key], format: (key, data) => strings[key].replace(/\{(\w+)\}/g, (_, name) => data[name]), lang: "en" },
        frame: { idLength: 4, setTitle: (text) => titles.push(text) },
    });
    const studio = new MapStudio();
    assert.deepEqual(titles, [], "nothing is shown before the studio is mounted");
    studio.root = { querySelector: () => null };

    studio.markDirty();
    studio.markDirty();
    studio.currentSaveName = "Harbour";
    studio.currentSaveId = "abcdefgh";
    studio.isDirty = false;
    studio.currentSaveName = "Old Harbour";
    studio.currentSaveId = null;
    assert.deepEqual(
        titles,
        ["FWMB (unsaved)", "FWMB (unsaved)", "FWMB: Harbour (abcd) (unsaved)", "FWMB: Harbour (abcd)", "FWMB: Old Harbour (abcd)", "FWMB"],
        "shown again on each change (marking an unsaved map again is not one), with the id cut to the host's length",
    );
});

test("a renamed, saved-as or newly opened map's name reaches the canvas, so a cartouche showing it follows", () => {
    installPlatform({ frame: { idLength: 4, setTitle: () => {} } });
    const studio = new MapStudio();
    const names = [];
    studio.canvasEngine = { setMapName: (name) => names.push(name) };
    studio.currentSaveName = "Harbour";
    studio.currentSaveName = "Harbour";
    studio.currentSaveName = "Old Harbour";
    studio.currentSaveName = null;
    assert.deepEqual(names, ["Harbour", "Old Harbour", null], "each change once");
});

test("destroy lets go of the root", () => {
    const studio = new MapStudio();
    studio.root = { querySelector: () => null };
    studio.destroy();
    assert.equal(studio.root, null);
});

test("the Foundry window closes only when the studio agrees, and destroys it first", async () => {
    const closed = [];
    class ApplicationV2 {
        constructor(options) {
            this.options = options;
        }
        async close() {
            closed.push("window");
            return this;
        }
    }
    globalThis.window ??= { innerWidth: 1000, innerHeight: 800 };
    globalThis.foundry = { applications: { api: { ApplicationV2, HandlebarsApplicationMixin: (base) => base } }, utils: { mergeObject: (target, source) => Object.assign(target, source) } };
    const { StudioWindow } = await import("../../src/platform/foundry/StudioWindow.js");

    const frame = new StudioWindow();
    let answer = false;
    frame.shell = { canClose: async () => answer, destroy: () => closed.push("studio") };

    await frame.close();
    assert.deepEqual(closed, [], "kept open when the studio says no");

    answer = true;
    await frame.close();
    assert.deepEqual(closed, ["studio", "window"]);
    assert.equal(frame.options.position.width, 700, "opens at most of the browser window's width");
});

test("a change to the drawn features marks a run out of date by its fingerprint when it keeps one, so undo can clear it; an older run takes the lasting flag", () => {
    const studio = new MapStudio();
    const travelBefore = studio.travelInputs ?? 0;
    studio.modelRun = { run: "r", inputs: { routes: "a", seats: "b", regions: "c", rivers: "d", features: "e" } };
    studio.uiState.generatorStale = false;
    studio.requestTerrainUpdate(null, () => {});
    assert.equal(studio.uiState.generatorStale, false, "the fingerprint shows it instead");
    assert.equal(studio.travelInputs, travelBefore + 1, "Travel's network is rebuilt either way");
    studio.modelRun = { run: "r", inputs: { routes: "a", seats: "b", regions: "c", rivers: "d" } };
    studio.requestTerrainUpdate(null, () => {});
    assert.equal(studio.uiState.generatorStale, true, "a run without the features' fingerprint");
});

test("a world with no Surface map works nothing out: its settings can change before its first map", async () => {
    const studio = new MapStudio();
    studio.renderTimer = { begin: () => assert.fail("a refresh ran"), end: () => null, record: () => {} };
    // Its frame is another size than the studio's buffers, which are made with the map
    studio.mapWidth += 400;
    assert.equal(studio.surfaceMade, false);
    await studio.generateClimate();
    await studio.generateFeatures();
    await studio.generateTerrain();
    assert.equal(studio.refreshing, false);
});

test("Make the Surface map again… says a Guided map's land masks are kept when it stays Guided, and any other map's lost", async () => {
    const asked = [];
    installPlatform({
        i18n: { localize: (key) => key, format: (key) => key, lang: "en" },
        dialogs: {
            ...foundryServices.dialogs,
            choose: async ({ content }) => {
                asked.push(content.match(/MakeMapAgain\w+/g));
                return "cancel";
            },
        },
    });
    const studio = new MapStudio();
    studio.drawingUnavailable = false;
    studio.surfaceMade = true;
    for (const engine of ["guided", "advanced"]) {
        studio.uiState.generationEngine = engine;
        assert.equal(await studio._onMakeSurfaceMap(null, null), false, "Cancel makes nothing");
    }
    assert.deepEqual(asked, [["MakeMapAgainLostGuided", "MakeMapAgainKeptGuided"], ["MakeMapAgainLost", "MakeMapAgainKept"]]);
});

test("where the browser can't draw maps (no WebGL), opening a world or making its Surface map says so, once, and does nothing else", async () => {
    const titles = [];
    installPlatform({
        i18n: { localize: (key) => key, format: (key) => key, lang: "en" },
        dialogs: {
            ...foundryServices.dialogs,
            choose: async ({ title }) => {
                titles.push(title);
                return "close";
            },
        },
    });
    const studio = new MapStudio();
    assert.equal(studio.drawingUnavailable, false, "a new studio has not yet tried to draw");
    studio.drawingUnavailable = true;
    // Unsaved changes would be asked about before an opening: refused first, they are not
    studio.markDirty();
    await studio.worldAction("load", "map-1", "A world");
    assert.deepEqual(titles, ["FILRODENSWMB.UI.NoDrawingTitle"], "opening a world shows the one notice, and nothing about unsaved changes");
    assert.equal(studio.processingTasks || 0, 0, "the processing overlay never started");
    assert.equal(studio.surfaceMade, false);
    assert.equal(await studio._onMakeSurfaceMap(null, null), false, "Make Surface map is refused");
    assert.deepEqual(titles, ["FILRODENSWMB.UI.NoDrawingTitle", "FILRODENSWMB.UI.NoDrawingTitle"]);
    assert.equal(studio.surfaceMade, false);
});
