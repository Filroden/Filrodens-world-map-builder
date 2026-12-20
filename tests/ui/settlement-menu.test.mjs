// The world bar's Settlement maps menu (L-under b, Ken's tests): the world's settlement maps grouped
// under the map each is made from, where they come from more than one, the map's name as written;
// a search hides a map's heading with its last row. The grouping itself (SettlementMaps.menuContext)
// is checked in a browser (design/checks/l-under/b-check.mjs).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { after, test } from "node:test";
import { fileURLToPath } from "node:url";
import Handlebars from "handlebars";
import { Window } from "happy-dom";
import { STUDIO_SHEET, stylesheet } from "../support/stylesheets.mjs";

const ROOT = fileURLToPath(new URL("../..", import.meta.url));
const window = new Window({ url: "http://localhost/" });
Object.assign(globalThis, { window, document: window.document });
after(() => window.happyDOM.close());
const document = window.document;

const { installPlatform, platform } = await import("../../src/platform/index.js");
const { createWebTemplates, registerHelpers } = await import("../../src/platform/web/templates.js");
const i18n = { localize: (key) => key.replace("FILRODENSWMB.UI.", ""), format: (key, data) => `${key.replace("FILRODENSWMB.UI.", "")} ${Object.values(data).join(",")}`, lang: "en" };
const handlebars = Handlebars.create();
registerHelpers(handlebars, i18n);
const PREFIX = "modules/filrodens-world-map-builder/templates/";
const templates = createWebTemplates({ handlebars, prefix: PREFIX, fetchText: async (path) => readFileSync(join(ROOT, "templates", path), "utf8") });
await templates.load(["world/parts/map-stack.hbs", "shell/worldbar.hbs"]);
installPlatform({ i18n, templates });
const { SettlementMaps } = await import("../../src/studios/world/app/SettlementMaps.js");

const row = (id, name) => ({ id, name, meta: "Town", marks: [], current: false, search: name.toLowerCase() });
const render = async (groups) => {
    const box = document.createElement("div");
    const rows = groups.flatMap((group) => group.rows);
    box.innerHTML = await platform.templates.render(`${PREFIX}shell/worldbar.hbs`, { worldBar: { name: "Aethoria", fold: "0", layers: [], current: {}, saved: true, settlements: { enabled: true, label: "Settlement maps", count: rows.length, rows, groups } } });
    document.body.replaceChildren(box);
    return box.querySelector(".fwmb-settlement-menu");
};

test("the menu groups its settlement maps under each map's name, as written, where there is more than one map", async () => {
    const menu = await render([
        { heading: "Surface map", rows: [row("a", "Castford"), row("b", "Lastspell")] },
        { heading: "the Deeps", rows: [row("c", "Snaven")] },
    ]);
    const groups = [...menu.querySelectorAll("[data-settlement-group]")];
    assert.deepEqual(groups.map((group) => [group.querySelector(".fwmb-menu-heading--map")?.textContent, [...group.querySelectorAll("[data-settlement-row]")].map((button) => button.dataset.settlementId)]), [["Surface map", ["a", "b"]], ["the Deeps", ["c"]]]);
    assert.equal(groups[1].getAttribute("aria-label"), "the Deeps", "each group named for screen readers");
    // The map's name keeps its case: not the menu head's capitals
    assert.match(stylesheet(STUDIO_SHEET), /\.fwmb-menu-heading\.fwmb-menu-heading--map \{[^}]*text-transform: none;/);
    // It scrolls within its frame: a rule that outranks the open popover's overflow: visible
    // (.fwmb-dropdown-menu[popover]), which let a long list run past its background (Ken's tests)
    assert.match(stylesheet(STUDIO_SHEET), /\.fwmb-worldbar \.fwmb-dropdown-menu\.fwmb-settlement-menu \{[^}]*overflow-y: auto;/);

    // A search hides a map's heading once none of its rows is shown
    const search = menu.querySelector("[data-settlement-search]");
    search.value = "snav";
    assert.equal(SettlementMaps.filter({ target: search }), true);
    assert.deepEqual(groups.map((group) => group.hidden), [true, false]);
    search.value = "";
    SettlementMaps.filter({ target: search });
    assert.deepEqual(groups.map((group) => group.hidden), [false, false]);
});

test("one map: no heading", async () => {
    const menu = await render([{ heading: null, rows: [row("a", "Castford")] }]);
    assert.equal(menu.querySelectorAll(".fwmb-menu-heading--map").length, 0);
    assert.equal(menu.querySelectorAll("[data-settlement-row]").length, 1);
});
