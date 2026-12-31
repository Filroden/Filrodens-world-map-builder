// The information bar on the Aerial map: beside its own rows it tells the thematic view, History and
// Travel what is under the pointer, as the Surface map does, so Travel gives its times there and
// back and draws the way to the pointer; and tells them of nothing off the map.
import "../mesh/foundry-stubs.mjs";
import assert from "node:assert/strict";
import { test } from "node:test";
import { HistoryView } from "../../src/studios/world/app/HistoryView.js";
import { ThematicView } from "../../src/studios/world/app/ThematicView.js";
import { TravelView } from "../../src/studios/world/app/TravelView.js";
import { SURFACE_KIND } from "../../src/studios/world/app/SurfaceKind.js";
import { AERIAL_KIND } from "../../src/studios/world/layers/AerialKind.js";

test("the Aerial map's bar tells Travel, History and the thematic view of the pointer, as the Surface map's does", () => {
    const views = { thematic: ThematicView, history: HistoryView, travel: TravelView };
    const kept = Object.fromEntries(Object.entries(views).map(([name, view]) => [name, view.readout]));
    let told = [];
    for (const [name, view] of Object.entries(views)) view.readout = (_app, x, y) => told.push([name, x, y]);
    const tell = (kind, app, x, y) => {
        told = [];
        kind.readout.also(app, x, y);
        return told;
    };
    try {
        const app = { currentElevationData: new Float32Array(1) };
        assert.deepEqual(tell(AERIAL_KIND, app, 3, 4), [["thematic", 3, 4], ["history", 3, 4], ["travel", 3, 4]]);
        for (const [given, x, y] of [[app, 3, 4], [app, null, null], [{}, 3, 4]]) assert.deepEqual(tell(AERIAL_KIND, given, x, y), tell(SURFACE_KIND, given, x, y));
    } finally {
        for (const [name, view] of Object.entries(views)) view.readout = kept[name];
    }
});
