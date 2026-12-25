// Reading a saved layer map's file as a world opens (LayerLoad.read; RFc, W2): a read that fails is
// answered as a file that can't be read, so the map is left out and kept, never taken for missing.
import assert from "node:assert/strict";
import { test } from "node:test";
import { installPlatform } from "../../src/platform/index.js";
import { AerialFile } from "../../src/studios/world/layers/AerialFile.js";
import { LayerLoad } from "../../src/studios/world/layers/LayerLoad.js";
import { UndergroundFile } from "../../src/studios/world/layers/UndergroundFile.js";

test("a file is handed to its check as read; a read that fails is unreadable, for every kind of layer map", async () => {
    installPlatform({ store: { loadMapData: async (id) => (id === "bad" ? Promise.reject(new Error("the read failed")) : { id }) } });
    assert.deepEqual(await LayerLoad.read("good", (data) => ({ file: data })), { file: { id: "good" } });
    for (const file of [AerialFile, UndergroundFile]) assert.deepEqual(await LayerLoad.read("bad", (data) => file.check(data)), { refused: "unreadable" });
});
