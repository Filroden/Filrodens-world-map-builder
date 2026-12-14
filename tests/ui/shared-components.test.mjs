// The shared components FA5a fixed once for every place that draws them (the design system's
// cards, decision 74): a row's delete is the Subtle row delete, never the danger button; a row
// keeps a slot for an action it doesn't have, so icons line up down a list; every inspector kind
// names its icon, drawn in the header in the swatch's place; Remove map… sits apart at the foot;
// Update all's groups are headed as the notice block's are; the Run section's head carries no
// marks; and an Explore panel says Explore once.
import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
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
const i18n = { localize: (key) => key.replace("FILRODENSWMB.UI.", ""), format: (key) => key.replace("FILRODENSWMB.UI.", ""), lang: "en" };
const handlebars = Handlebars.create();
registerHelpers(handlebars, i18n);
const templates = createWebTemplates({ handlebars, prefix: "modules/filrodens-world-map-builder/templates/", fetchText: async (path) => readFileSync(join(ROOT, "templates", path), "utf8") });
await templates.load(["shell/parts/inspector-foot.hbs", "world/parts/list-rows-label.hbs", "world/parts/inspector-world-map.hbs", "world/dialogs/update-all.hbs", "shell/parts/notice-block.hbs", "shell/parts/notice-item.hbs"]);
installPlatform({ i18n, templates, notify: { info: () => {}, warn: () => {}, error: () => {} }, utils: { ...platform.utils } });

const { Inspector } = await import("../../src/studios/world/app/Inspector.js");

const PREFIX = "modules/filrodens-world-map-builder/templates/";
const render = async (path, context) => {
    const box = document.createElement("div");
    box.innerHTML = await platform.templates.render(`${PREFIX}${path}`, context);
    return box;
};

/** Every file under a folder whose name ends with one of the extensions. */
function filesIn(folder, extensions) {
    return readdirSync(folder).flatMap((name) => {
        const path = join(folder, name);
        if (statSync(path).isDirectory()) return filesIn(path, extensions);
        return extensions.some((extension) => name.endsWith(extension)) ? [path] : [];
    });
}

test("a row's delete is the Subtle row delete in every template, never the danger button", () => {
    const wrong = filesIn(join(ROOT, "templates"), [".hbs"]).filter((path) => readFileSync(path, "utf8").includes("fwmb-btn--square fwmb-btn--danger-quiet"));
    assert.deepEqual(wrong.map((path) => relative(ROOT, path)), [], "a square delete in a row takes fwmb-btn--row-delete (FA5a, Ken's call 1)");
    const css = readFileSync(join(ROOT, "styles", "filrodens-world-map-builder.css"), "utf8");
    assert.match(css, /\.fwmb-btn\.fwmb-btn--row-delete:is\(:hover, :focus-visible\)[^{]*\{[^}]*--fwmb-color-danger/, "the danger colour only on hover and focus");
});

test("a list row keeps a slot for an action it doesn't have, so the icons line up", async () => {
    const rows = [{ id: "a", name: "Alone", standalone: true }, { id: "b", name: "A feature's", standalone: false }];
    const box = await render("world/parts/list-rows-label.hbs", { rows });
    const [alone, feature] = box.querySelectorAll("[data-list-item]");
    assert.equal(alone.querySelector(".fwmb-actions").children.length, feature.querySelector(".fwmb-actions").children.length, "the same number of action places on every row");
    assert.ok(alone.querySelector(".fwmb-btn--row-delete"));
    assert.ok(feature.querySelector(".fwmb-actions > .fwmb-slot[aria-hidden='true']"), "the delete's place kept");
});

test("every inspector kind names its icon, drawn in the header in the swatch's place", () => {
    const sources = filesIn(join(ROOT, "src", "studios"), [".js"]);
    const kinds = sources.flatMap((path) => {
        const text = readFileSync(path, "utf8").replace(/\r\n/g, "\n");
        // A kind is the object holding a header(…) for the inspector: its icon declared in it
        return [...text.matchAll(/\n(\s*)id: "([\w-]+)",\n([\s\S]*?)\n\1header: /g)].map((match) => ({ file: relative(ROOT, path), id: match[2], body: match[3] }));
    });
    assert.ok(kinds.length >= 25, `the inspector's kinds found (${kinds.length})`);
    const missing = kinds.filter((kind) => !/(^|\n)\s*icon: /.test(kind.body)).map((kind) => `${kind.file}: ${kind.id}`);
    assert.deepEqual(missing, [], "each kind's icon (FA5a, Ken's call 4)");

    assert.equal(Inspector.iconOf(null, { icon: "place" }), "place");
    assert.equal(Inspector.iconOf(null, { icon: (_app, map) => map.icon }, { icon: "strata" }), "strata", "a kind's icon may follow its object (a world's map by its type)");
    assert.equal(Inspector.iconOf(null, {}), null);
});

test("Remove map… is the one danger act, apart at the inspector's foot", async () => {
    const { WorldMapCard } = await import("../../src/studios/world/app/WorldOverview.js");
    const box = await render("world/parts/inspector-world-map.hbs", Inspector.contextOf({}, { ...WorldMapCard, context: () => ({ map: { id: "m", name: "Geology map", remove: true, removeHint: "" } }) }, null));
    const foot = box.querySelector(".fwmb-foot-danger");
    assert.ok(foot, "the danger act in its own foot");
    assert.equal(foot.parentElement, box, "apart from the card's own groups");
    assert.ok(foot.querySelector(".fwmb-btn--danger-quiet"));
    assert.equal(foot.textContent.trim(), "RemoveMap");
});

test("Update all's groups are headed as the notice block's, each with its icon", async () => {
    const item = { id: "s", key: "needs", stateIcon: "warning-mark", icon: "landscape", name: "Surface map", chips: [] };
    const box = await render("world/dialogs/update-all.hbs", { run: [{ item, line: "Generate", step: 1 }], older: [{ item, line: "Generate", tick: { name: "older", value: "s" } }], could: [], apart: [] });
    const heads = [...box.querySelectorAll(".fwmb-notice-head")];
    assert.equal(heads.length, 2);
    assert.ok(heads.every((head) => head.querySelector(".fwmb-icon")), "each head with its icon (FA5a, 1.24)");
    assert.equal(box.querySelectorAll(".fwmb-subhead").length, 0);
    assert.ok(box.querySelector(".fwmb-notice-item .fwmb-notice-why"), "the row's line drawn as the item's reason");
});

test("a notice item's act stays at the end when the block is narrow, and a reason keeps to a reading width", () => {
    const css = readFileSync(join(ROOT, "styles", "filrodens-world-map-builder.css"), "utf8").replace(/\r\n/g, "\n");
    assert.match(css, /\.fwmb-notice-act \{\n\s*grid-column: 2;\n\s*grid-row: auto;\n\s*justify-self: end;/, "Go at the end, as every act is (3.18, 6.5)");
    assert.match(css, /\.fwmb \.fwmb-notice-why \{[^}]*max-width: 70ch;/);
});

test("the Run section's head carries no marks, and an Explore panel's head says Explore once", () => {
    const generate = readFileSync(join(ROOT, "templates", "world", "tools-generate.hbs"), "utf8");
    assert.doesNotMatch(generate, /id="generateRun"[^}]*marks=/, "the block inside says the run's state (2.10, Ken's call 5)");
    for (const file of ["src/studios/world/app/MapStudio.js", "src/studios/local/app/LocalController.js"]) {
        const text = readFileSync(join(ROOT, file), "utf8");
        assert.match(text, /meta: entry\?\.mode === "explore" \? "" : meta/, `${file}: the tag stands in the stage's place (5.14, Ken's call 3)`);
    }
});
