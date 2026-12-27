// Which world and map the tool panel shows (RFc, W6; the close): MapStateManager.getMapParameters reads the panel's
// fields only when the panel is stamped with the opening the studio holds now, so a panel drawn
// from the world before, however late, never gives this one its values.
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { basename, join } from "node:path";
import { fileURLToPath } from "node:url";
import { after, test } from "node:test";
import { Window } from "happy-dom";

const window = new Window({ url: "http://localhost/" });
Object.assign(globalThis, { window, document: window.document });
after(() => window.happyDOM.close());

const { MapStateManager } = await import("../../src/studios/world/app/MapStateManager.js");

const { MapSerializer } = await import("../../src/studios/world/app/MapSerializer.js");
const { MapSettings } = await import("../../src/studios/world/app/MapSettings.js");

/** A studio's root with a panel stamped `stamp`, its octaves 7, and the map's own relief slider beside it. */
function studio(stamp, panelOf) {
    const root = document.createElement("div");
    root.innerHTML = `<form class="fwmb-context-panel" data-panel-of="${stamp}"><input type="number" name="octaves" value="7"></form><div class="fwmb-map"><input type="number" name="reliefEmphasis" value="3"></div>`;
    return { root, uiState: { octaves: 2, reliefEmphasis: 1 }, customBiomeColors: {}, ...(panelOf === undefined ? {} : { panelOf }) };
}

/** What the state holds once the panel has been read. */
function read(app) {
    try {
        MapStateManager.getMapParameters(app);
    } catch {
        // Deriving the full parameters needs a whole state; only the read matters here
    }
    return [app.uiState.octaves, app.uiState.reliefEmphasis];
}

test("the open world's own panel is read", () => {
    assert.deepEqual(read(studio("w2:5", "w2:5")), [7, 3]);
});

test("another world's panel, the same world's from an earlier opening, and one drawn without a stamp are not; the map's own controls still are", () => {
    for (const stamp of ["w1:4", "w2:4", ""]) assert.deepEqual(read(studio(stamp, "w2:5")), [2, 3], `stamped "${stamp}"`);
});

test("no panel is read while a world is being opened, whatever it is stamped with", () => {
    for (const stamp of ["w1:4", ""]) assert.deepEqual(read(studio(stamp, null)), [2, 3]);
});

test("the same world's panel drawn from another of its maps is not read", () => {
    assert.deepEqual(read(studio("w2:5:aerial", "w2:5:surface")), [2, 3]);
    assert.deepEqual(read(studio("w2:5:surface", "w2:5:surface")), [7, 3]);
});

/** The templates' files under a folder. */
const templates = (folder) => readdirSync(folder, { recursive: true, withFileTypes: true }).filter((entry) => entry.name.endsWith(".hbs")).map((entry) => join(entry.parentPath, entry.name));

test("a field named after a saved setting is drawn in the panel alone, whose stamp says which map it shows, but for the 3D view's slider, set as each map comes into view", () => {
    const root = fileURLToPath(new URL("../../templates/", import.meta.url));
    const saved = new Set([...MapSerializer.SAVED_SETTINGS, ...MapSettings.OWN]);
    const outside = [];
    for (const path of templates(root)) {
        // The panel's own templates: one per tool
        if (/^tools-/.test(basename(path))) continue;
        for (const [, name] of readFileSync(path, "utf8").matchAll(/\bname="([^"{]+)"/g)) if (saved.has(name)) outside.push(`${basename(path)}: ${name}`);
    }
    assert.deepEqual(outside, ["map.hbs: reliefEmphasis"], "a field outside the panel is read into whichever map is in view: name it apart from the setting, or set it as the map changes");
});

test("the panel's template writes the stamp on its root", () => {
    const template = readFileSync(new URL("../../templates/shell/context.hbs", import.meta.url), "utf8");
    assert.match(template, /<form data-panel-of="\{\{panelOf\}\}"/);
});
