// Which world the tool panel shows (RFc, W6): MapStateManager.getMapParameters reads the panel's
// fields only when the panel is stamped with the opening the studio holds now, so a panel drawn
// from the world before, however late, never gives this one its values.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { after, test } from "node:test";
import { Window } from "happy-dom";

const window = new Window({ url: "http://localhost/" });
Object.assign(globalThis, { window, document: window.document });
after(() => window.happyDOM.close());

const { MapStateManager } = await import("../../src/studios/world/app/MapStateManager.js");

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

test("the panel's template writes the stamp on its root", () => {
    const template = readFileSync(new URL("../../templates/shell/context.hbs", import.meta.url), "utf8");
    assert.match(template, /<form data-panel-of="\{\{panelOf\}\}"/);
});
