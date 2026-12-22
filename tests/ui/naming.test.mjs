// How the studio names its acts (FA5c, decision 75; Ken's answers in fa5c-plan §10): no lone
// Delete, Remove or Clear anywhere; every delete named for its thing's kind ("Delete pin") from one
// table (DeleteWords), at the inspector's one foot, on a row's delete icon (its tooltip and its
// accessible name alike) and on the confirm dialogue's button; every inspector's actions and its
// danger act on the one foot partial; every confirmation naming its action.
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { DeleteWords } from "../../src/studios/world/app/DeleteWords.js";

const ROOT = fileURLToPath(new URL("../..", import.meta.url));
const EN = JSON.parse(readFileSync(join(ROOT, "languages/en.json"), "utf8"));

/** Every file under a folder with one of the extensions, as { path, text }. */
function files(folder, extensions) {
    const full = join(ROOT, folder);
    return readdirSync(full, { recursive: true })
        .filter((name) => extensions.some((extension) => name.endsWith(extension)))
        .map((name) => ({ path: relative(ROOT, join(full, name)).replaceAll("\\", "/"), text: readFileSync(join(full, name), "utf8") }));
}

const TEMPLATES = files("templates", [".hbs"]);
const SOURCES = files("src", [".js"]);
const LONE = new Set(["Delete", "Remove", "Clear", "Delete…", "Remove…", "Clear…"]);
const FOOT = "modules/filrodens-world-map-builder/templates/shell/parts/inspector-foot.hbs";

test("no string is a lone Delete, Remove or Clear: each names what it acts on", () => {
    const lone = Object.entries(EN).filter(([, text]) => LONE.has(text.trim())).map(([key]) => key);
    assert.deepEqual(lone, []);
});

test("every delete's words are in en.json, and each names its thing", () => {
    for (const [thing, key] of Object.entries(DeleteWords)) {
        assert.ok(key in EN, `${thing}: ${key} in en.json`);
        assert.match(EN[key], /^(Delete|Remove) \S/, `${thing}: "${EN[key]}" names its thing`);
    }
});

test("every inspector's actions and its danger act are on the one foot", () => {
    const inspectors = TEMPLATES.filter((file) => /\/inspector-[^/]+\.hbs$/.test(file.path) && !file.path.endsWith("inspector-foot.hbs"));
    assert.ok(inspectors.length >= 25, `the inspector templates found (${inspectors.length})`);
    const own = inspectors.filter((file) => /fwmb-inspector-actions|fwmb-foot-danger|fwmb-inspector-delete/.test(file.text)).map((file) => file.path);
    assert.deepEqual(own, [], "a foot written in its own template");
    // A foot with a danger act takes its words from the kind (the context's deleteLabel)
    for (const file of inspectors) {
        for (const match of file.text.matchAll(new RegExp(`\\{\\{#?> "${FOOT}"([^}]*)\\}\\}`, "g"))) {
            const danger = /footDanger=(\S+)/.exec(match[1]);
            if (danger) assert.equal(danger[1], "deleteLabel", `${file.path}: the danger act named by its kind`);
        }
    }
});

test("each inspector kind's delete words come from DeleteWords", () => {
    const labels = SOURCES.flatMap((file) => [...file.text.matchAll(/^\s*deleteLabel: (.+),$/gm)].map((match) => ({ path: file.path, value: match[1] })));
    assert.ok(labels.length >= 18, `the kinds' delete words found (${labels.length})`);
    const loose = labels.filter((label) => !/DeleteWords\.\w+/.test(label.value)).map((label) => `${label.path}: ${label.value}`);
    assert.deepEqual(loose, []);
    for (const label of labels) {
        for (const [, thing] of label.value.matchAll(/DeleteWords\.(\w+)/g)) assert.ok(thing in DeleteWords, `${label.path}: DeleteWords.${thing}`);
    }
});

test("a row's delete icon says the same in its tooltip and its accessible name, naming its thing", () => {
    const rows = TEMPLATES.flatMap((file) => [...file.text.matchAll(/<button[^>]*fwmb-btn--row-delete[^>]*>/g)].map((match) => ({ path: file.path, tag: match[0] })));
    assert.ok(rows.length >= 8, `the row deletes found (${rows.length})`);
    for (const { path, tag } of rows) {
        // Its words: a key, or the row's own (a list's kinds); the accessible name may add the row's name
        const aria = /aria-label="\{\{localize ('[^']+'|this\.\w+)[^}]*\}\}/.exec(tag)?.[1];
        const tooltip = /data-tooltip="\{\{localize ('[^']+'|this\.\w+)[^}]*\}\}/.exec(tag)?.[1];
        assert.ok(aria && tooltip, `${path}: a tooltip and an accessible name (${tag.slice(0, 160)})`);
        assert.equal(aria, tooltip, `${path}: the same words`);
        if (aria.startsWith("'")) assert.ok(!LONE.has(EN[aria.slice(1, -1)]), `${path}: ${aria} names its thing`);
    }
    // The lists' own deletes read as their kind's inspector does
    const word = (action) => TEMPLATES.map((file) => new RegExp(`data-action="${action}"[^>]*aria-label="\\{\\{localize '([^']+)'`).exec(file.text)?.[1]).find(Boolean);
    assert.equal(word("deletePin"), DeleteWords.pin);
    assert.equal(word("deleteRoute"), DeleteWords.route);
    assert.equal(word("deleteLabel"), DeleteWords.label);
    assert.equal(word("deleteRiver"), DeleteWords.river);
    assert.equal(word("deleteFault"), DeleteWords.fault);
    assert.equal(word("deleteDecoration"), DeleteWords.decoration);
    assert.equal(word("deleteLandMask"), DeleteWords.landMask);
    assert.equal(word("geologyRemoveDeposit"), DeleteWords.deposit);
    assert.equal(word("deleteLink"), DeleteWords.link);
});

test("every confirmation names its action: no confirm dialogue without its button's words", () => {
    const calls = SOURCES.flatMap((file) =>
        [...file.text.matchAll(/_confirmDialog\(/g)]
            .filter((match) => !/static async _confirmDialog\($/.test(file.text.slice(Math.max(0, match.index - 20), match.index + 15)))
            .map((match) => {
                // The call's arguments, to its closing bracket
                let depth = 0;
                let end = match.index + match[0].length - 1;
                for (; end < file.text.length; end++) {
                    if (file.text[end] === "(") depth++;
                    else if (file.text[end] === ")" && --depth === 0) break;
                }
                return { path: file.path, call: file.text.slice(match.index, end + 1) };
            }),
    );
    assert.ok(calls.length >= 8, `the confirm dialogues found (${calls.length})`);
    const unnamed = calls.filter(({ call }) => !/confirmLabel/.test(call)).map(({ path, call }) => `${path}: ${call.slice(0, 100)}`);
    assert.deepEqual(unnamed, []);
    const lone = SOURCES.filter((file) => /confirmLabel: (platform\.)?i18n\.localize\("FILRODENSWMB\.UI\.(Delete|ActionRemove|ActionClear)"\)/.test(file.text)).map((file) => file.path);
    assert.deepEqual(lone, [], "a confirm button that is a lone act");
});

test("the bar's brush size slider runs over PAINT_BRUSH's sizes", async () => {
    const { PAINT_BRUSH } = await import("../../src/studios/world/tools/PaintStrokes.js");
    const source = readFileSync(join(ROOT, "templates/world/parts/toolbar-shared-brush-size.hbs"), "utf8");
    assert.match(source, new RegExp(`\\bmin=${PAINT_BRUSH.MIN_SIZE}\\b`), "its min");
    assert.match(source, new RegExp(`\\bmax=${PAINT_BRUSH.MAX_SIZE}\\b`), "its max");
});

// A count of things never 1 where it is shown, or one with its own key for 1 under another name
// (TravelDay, SetLevelMeta, WorldMapsOne, ExportScenePage; Many for more than one culture; ExportPartsOne, for one level of several)
const COUNT_NEVER_ONE = new Set([
    "UI.TravelDays", "UI.TravelHours", "UI.CultureHomelandsFull", "UI.SetLevelsMeta", "UI.UndergroundSettlementsOnMany", "UI.UndergroundSettlementsOffMany",
    "UI.WorldMapsCount", "UI.CompassPointsValue", "UI.InfillAgainMessage", "UI.ExportTiles", "UI.ExportDrawingTiles", "UI.ExportScenePages",
    "UI.ExportPartsZip", "UI.ExportPartsEach", "UI.ExportScenesDone",
]);

test("a count of things has its one form (FA5c: “1 tunnel”, never “1 tunnels” or “tunnel(s)”)", () => {
    const missing = Object.entries(EN)
        .filter(([key, text]) => /\{count\} [a-z]+s\b/.test(text) && !key.endsWith("One") && !(`${key}One` in EN) && !COUNT_NEVER_ONE.has(key.replace("FILRODENSWMB.", "")))
        .map(([key]) => key);
    assert.deepEqual(missing, [], "add a …One key and show it through Measure.counted");
    assert.deepEqual(Object.entries(EN).filter(([, text]) => /\w\(s\)/.test(text)).map(([key]) => key), [], "no “(s)”");
});

test("figures over 999 are written with a separator, names in curly quotes, apostrophes curly, and no dash asides", () => {
    const strings = Object.entries(EN);
    assert.deepEqual(strings.filter(([, text]) => /(?<![\d,.{])\d{4,}(?![\d,])/.test(text)).map(([key]) => key), [], "“1,000”, not “1000”");
    assert.deepEqual(strings.filter(([, text]) => /"/.test(text)).map(([key]) => key), [], "“{name}”, not \"{name}\"");
    // Apostrophes are curly, in en-gb too (FA5c, Ken: standardised rather than carried)
    for (const [file, words] of [["en.json", EN], ["en-gb.json", JSON.parse(readFileSync(join(ROOT, "languages/en-gb.json"), "utf8"))]]) {
        assert.deepEqual(Object.entries(words).filter(([, text]) => text.includes("'")).map(([key]) => key), [], `${file}: ’, never '`);
    }
    assert.deepEqual(strings.filter(([, text]) => / [-–—] |—/.test(text)).map(([key]) => key), [], "no dash asides");
});

test("no sentence is written twice under two keys (FA5c, FA1 15.3): a map type or tool shares the one key", () => {
    const seen = new Map();
    const twice = [];
    for (const [key, text] of Object.entries(EN)) {
        if (text.split(/\s+/).length < 5) continue;
        if (seen.has(text)) twice.push(`${seen.get(text)} and ${key}: ${text}`);
        else seen.set(text, key);
    }
    assert.deepEqual(twice, []);
});

