// The Links tool's clicks and keys (FA4c §10, 5 and 6; see LinkTool): Select chooses a link with
// editing off and view only; Ctrl+click on a link removes it in Place and Move with editing on
// unless view only, and chooses as a click does in Select (Select never removes: Ken's FA4c tests, A); Escape never lets go of the chosen link. The link under the pointer and the
// removal are stood in for (the links themselves are tested in tests/layers/links.test.mjs).
import assert from "node:assert/strict";
import { test } from "node:test";

const { installPlatform, platform } = await import("../../src/platform/index.js");
installPlatform({ ...platform, i18n: { localize: (key) => key, format: (key) => key, lang: "en" } });
const { LinkTool } = await import("../../src/studios/world/app/LinkTool.js");

/** A stand-in studio, the link "mouth" at (100, 100), and what the tool did. */
function studio({ edit = false, mode = "select", viewOnly = false } = {}) {
    const did = { chosen: [], removed: [] };
    const app = { document: {}, viewOnly, activeTool: LinkTool.ID, uiState: { isEditMode: edit, linkMode: mode } };
    LinkTool.linkAt = (_app, x, y) => (Math.hypot(x - 100, y - 100) < 10 ? { id: "mouth" } : null);
    LinkTool.choose = (_app, id) => did.chosen.push(id);
    LinkTool.remove = (_app, id) => did.removed.push(id);
    return { app, did, tool: LinkTool.tool(app) };
}

test("Select chooses a link with editing off, and view only; a click away lets go", () => {
    for (const viewOnly of [false, true]) {
        const { did, tool } = studio({ viewOnly });
        tool.down(100, 100, {});
        tool.up(100, 100, {});
        tool.down(300, 300, {});
        tool.up(300, 300, {});
        assert.deepEqual(did.chosen, ["mouth", null]);
        assert.deepEqual(did.removed, []);
    }
});

test("Ctrl+click on a link removes it in Place and Move with editing on, never with view only; Ctrl+click away removes nothing", () => {
    for (const [edit, mode] of [[true, "place"], [true, "move"]]) {
        const { did, tool } = studio({ edit, mode });
        tool.down(100, 100, { ctrlKey: true });
        tool.up(100, 100, { ctrlKey: true });
        tool.down(300, 300, { ctrlKey: true });
        tool.up(300, 300, { ctrlKey: true });
        assert.deepEqual(did.removed, ["mouth"], `${mode}${edit ? "" : " with editing off"}`);
        assert.deepEqual(did.chosen, [], "Ctrl+click never chooses");
    }
    const { did, tool } = studio({ edit: true, viewOnly: true });
    tool.down(100, 100, { ctrlKey: true });
    assert.deepEqual(did.removed, []);
});

test("Select never removes a link: Ctrl+click chooses, as a click does, and Delete does nothing (Ken's FA4c tests, A)", () => {
    for (const edit of [false, true]) {
        const { app, did, tool } = studio({ edit });
        tool.down(100, 100, { ctrlKey: true });
        tool.up(100, 100, { ctrlKey: true });
        assert.deepEqual(did.removed, []);
        assert.deepEqual(did.chosen, ["mouth"]);
        assert.equal(LinkTool.handleKey(app, { key: "Delete" }), false);
    }
});

test("Escape never lets go of the chosen link (FA4c §10, 5)", () => {
    const { app } = studio({ edit: true });
    assert.equal(LinkTool.handleKey(app, { key: "Escape" }), false);
});
