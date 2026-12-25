// The icons' sheet (styles/fwmb-icons.css): one rule per icon, sorted, each with its picture; every
// icon the studio names has a rule, and every rule is for an icon the studio names. An icon without a
// rule draws a solid square, and a rule nothing uses is only noticed by looking for it.
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { FILRODENSWMB } from "../../src/config.js";
import { cssRules } from "../support/css-rules.mjs";
import { ICONS_SHEET, STUDIO_SHEET, stylesheet } from "../support/stylesheets.mjs";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const FOLDERS = ["assets/icons", "assets/pinhead-icons"];

/** Pictures kept with no rule: Ken's to keep or delete (the RF review took out the rules nothing used). */
const KEPT_WITHOUT_RULE = [
    "assets/icons/grain.svg",
    "assets/icons/edit_off.svg",
    "assets/icons/file_open.svg",
    "assets/icons/filter_center_focus.svg",
    "assets/icons/format_color_reset.svg",
    "assets/icons/grid_3x3_off.svg",
    "assets/icons/hive.svg",
    "assets/icons/mode_create.svg",
    "assets/icons/subdirectory_arrow_right.svg",
    "assets/icons/upgrade.svg",
    "assets/icons/variable_remove.svg",
];

const rules = cssRules(stylesheet(ICONS_SHEET));
const names = rules.map((rule) => rule.selectors[0].replace(".fwmb-icon--", ""));
const pictures = rules.map((rule) => /^url\("\.\.\/([^"]+)"\)$/.exec(rule.declarations[0].value)?.[1]);

/** Every script, template and page of the studio, joined. */
function studioText() {
    const parts = [readFileSync(join(ROOT, "main.js"), "utf8")];
    for (const folder of ["src", "templates", "web"]) {
        for (const entry of readdirSync(join(ROOT, folder), { withFileTypes: true, recursive: true })) {
            if (entry.isFile() && /\.(js|hbs|html)$/.test(entry.name)) parts.push(readFileSync(join(entry.parentPath ?? entry.path, entry.name), "utf8"));
        }
    }
    return parts.join("\n");
}

test("the icons' sheet holds one rule per icon, sorted by name, and nothing else", () => {
    assert.ok(rules.length > 100, "read");
    for (const rule of rules) {
        assert.equal(rule.selectors.length, 1, `line ${rule.line}`);
        assert.match(rule.selectors[0], /^\.fwmb-icon--[\w-]+$/, `line ${rule.line}`);
        assert.equal(rule.within, "", `line ${rule.line}`);
        assert.deepEqual(rule.declarations.map((each) => each.property), ["--fwmb-mask"], `line ${rule.line}`);
    }
    assert.deepEqual(names, [...new Set(names)].sort(), "sorted, each name once");
    const elsewhere = cssRules(stylesheet(STUDIO_SHEET)).filter((rule) => rule.selectors.some((selector) => /^\.fwmb-icon--[\w-]+$/.test(selector)) && rule.declarations.some((each) => each.property === "--fwmb-mask"));
    assert.deepEqual(elsewhere.map((rule) => rule.line), [], "no icon's picture in the studio's sheet");
});

test("every icon's picture is there, and every picture has a rule or is listed as kept without one", () => {
    const missing = pictures.filter((path) => !path || !existsSync(join(ROOT, path)));
    assert.deepEqual(missing, []);
    const files = FOLDERS.flatMap((folder) => readdirSync(join(ROOT, folder)).filter((name) => name.endsWith(".svg")).map((name) => `${folder}/${name}`));
    assert.deepEqual(files.filter((file) => !pictures.includes(file)).sort(), [...KEPT_WITHOUT_RULE].sort());
});

test("every icon the studio names has a rule, and every rule's icon is named", () => {
    const text = studioText();
    const known = new Set(names);
    // A name in full in a class, or given as an icon (the templates and Overlay write the class from it)
    const named = new Set([...text.matchAll(/fwmb-icon--([a-z0-9_-]*[a-z0-9_])(?![\w-]|\{\{|\$\{)/g)].map(([, name]) => name));
    for (const [, name] of text.matchAll(/\b\w*[iI]con: ["']([a-z][a-z0-9_-]*)["']/g)) named.add(name);
    // The pins' own icons, named by their keys
    for (const key of Object.keys(FILRODENSWMB.INFRASTRUCTURE_ICONS)) named.add(key);
    // How an icon is drawn, not which: .fwmb-icon's own modifiers
    const modifiers = new Set(cssRules(stylesheet(STUDIO_SHEET)).flatMap((rule) => rule.selectors).flatMap((selector) => [...selector.matchAll(/\.fwmb-icon--([\w-]+)/g)].map(([, name]) => name)));
    assert.deepEqual([...named].filter((name) => !known.has(name) && !modifiers.has(name)).sort(), [], "named, with no rule");
    const words = new Set(text.match(/[a-z0-9_-]+/g));
    const unused = names.filter((name) => !named.has(name) && !words.has(`fwmb-icon--${name}`) && !new RegExp(`["'\`]${name}["'\`]`).test(text));
    assert.deepEqual(unused, [], "a rule for an icon nothing names");
});
