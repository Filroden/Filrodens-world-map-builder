// The stylesheets both hosts load (RF1): Foundry loads module.json's "styles", the web page its own
// <link> tags, and the two must be the same sheets in the same order, so the studio looks the same
// in both. The web page loads its own web/web-base.css first (the page's frame, which Foundry
// provides itself). Every sheet in styles/ is loaded, the fonts first.
//
// And the studio's own sheet stays one a reader can find their way in (the RF review): each selector
// is written once, so its rule is all there is to it; the contents at its head list its headings; and
// it styles no class the studio doesn't use.
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { cssRules, selectorClasses } from "../support/css-rules.mjs";
import { FONTS_SHEET, ICONS_SHEET, STUDIO_SHEET, THEME_SHEET, moduleStylesheets, stylesheet } from "../support/stylesheets.mjs";

const ROOT = fileURLToPath(new URL("../..", import.meta.url));

/** The stylesheets a page links, in order. */
function linkedStylesheets(html) {
    return [...html.matchAll(/<link\b[^>]*\brel="stylesheet"[^>]*>/g)].map(([tag]) => /\bhref="([^"]+)"/.exec(tag)?.[1]);
}

test("module.json and the web page load the same stylesheets in the same order", () => {
    const web = linkedStylesheets(readFileSync(`${ROOT}web/index.html`, "utf8"));
    assert.equal(web[0], "web/web-base.css", "the web page's own sheet first");
    assert.deepEqual(web.slice(1), moduleStylesheets());
});

test("every sheet in styles/ is loaded, the fonts first and the studio's last", () => {
    const sheets = moduleStylesheets();
    const inFolder = readdirSync(`${ROOT}styles`, { recursive: true })
        .map((name) => `styles/${String(name).replaceAll("\\", "/")}`)
        .filter((name) => name.endsWith(".css"));
    assert.deepEqual([...sheets].sort(), inFolder.sort());
    assert.deepEqual(sheets, [FONTS_SHEET, THEME_SHEET, ICONS_SHEET, STUDIO_SHEET]);
});

test("the stylesheet check finds what it looks for", () => {
    assert.deepEqual(linkedStylesheets('<link rel="icon" href="a.svg" /><link rel="stylesheet" href="x.css" /><link href="y.css" rel="stylesheet">'), ["x.css", "y.css"]);
});

/** The selectors a sheet writes twice (the same list, in any order, inside the same at-rules), with their lines. */
function writtenTwice(css) {
    const lines = new Map();
    for (const rule of cssRules(css)) {
        const key = `${rule.within ? `${rule.within} ` : ""}${[...rule.selectors].sort().join(", ")}`;
        lines.set(key, [...(lines.get(key) ?? []), rule.line]);
    }
    return [...lines].filter(([, at]) => at.length > 1).map(([key, at]) => `${key} (lines ${at.join(", ")})`);
}

test("no selector is written twice: a second rule further down quietly changes the first", () => {
    for (const sheet of [ICONS_SHEET, STUDIO_SHEET]) assert.deepEqual(writtenTwice(stylesheet(sheet)), [], sheet);
    assert.deepEqual(writtenTwice(".a, .b { color: red }\n@media print { .a { color: red } }\n.b,\n.a { margin: 0 }"), [".a, .b (lines 1, 3)"], "found, whatever its order");
});

test("the studio's sheet opens with its contents, the same headings in the same order as below", () => {
    const css = stylesheet(STUDIO_SHEET).replace(/\r\n/g, "\n");
    const end = css.indexOf("*/");
    const [, contents] = css.slice(0, end).split("\n   Contents\n");
    assert.ok(contents, "a contents list in the first comment");
    const listed = [...contents.matchAll(/^( {5}| {7})(\S.*)$/gm)].map(([, indent, name]) => `${indent.length === 5 ? "part" : "section"}: ${name}`);
    const headings = [...css.slice(end).matchAll(/^\/\* =+\n {3}--- (.+?) ---$|^\/\* --- (.+?) ---/gm)].map(([, part, section]) => (part ? `part: ${part}` : `section: ${section}`));
    assert.ok(headings.length > 50, "read");
    assert.deepEqual(listed, headings);
});

/** Classes the studio's sheet names that a host sets, not the studio: Foundry's window and themes, and its link buttons. */
const HOSTS = new Set(["button", "header-control", "theme-dark", "window-content", "window-header", "window-icon", "window-resize-handle", "window-title"]);

test("the studio's sheet styles no class the studio doesn't use", () => {
    const parts = [readFileSync(`${ROOT}main.js`, "utf8")];
    for (const folder of ["src", "templates", "web"]) {
        for (const entry of readdirSync(join(ROOT, folder), { withFileTypes: true, recursive: true })) {
            if (entry.isFile() && /\.(js|hbs|html)$/.test(entry.name)) parts.push(readFileSync(join(entry.parentPath ?? entry.path, entry.name), "utf8"));
        }
    }
    const text = parts.join("\n");
    const words = new Set(text.match(/fwmb[\w-]*/g));
    // The start of a name whose end is worked out (fwmb-state-mark--{{kind}}): any end may follow
    const starts = [...new Set([...text.matchAll(/(fwmb-[\w-]*-)(?=\{\{[^#/]|\$\{)/g)].map(([, start]) => start))];
    const unused = new Map();
    for (const rule of cssRules(stylesheet(STUDIO_SHEET))) {
        for (const name of rule.selectors.flatMap(selectorClasses)) {
            if (HOSTS.has(name) || words.has(name) || starts.some((start) => name.startsWith(start))) continue;
            if (!unused.has(name)) unused.set(name, rule.line);
        }
    }
    assert.deepEqual([...unused].map(([name, line]) => `${name} (line ${line})`), [], "styled, with no use in src/, templates/ or web/");
});
