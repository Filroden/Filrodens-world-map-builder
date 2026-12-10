// Every measure is worked out in the world's own unit (the Units track; Ken, 2026-12-10: "nothing
// reports a value not worked out in the user's own unit"). Measure writes them and RangeMeasure
// makes the controls; this holds the rest of the code to that: no string writes a unit of its own
// after a figure, no code writes one, and only World setup and saving read the unit's name raw.
import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("../..", import.meta.url));
const EN = JSON.parse(readFileSync(join(ROOT, "languages/en.json"), "utf8"));

/** Every file under a folder with one of the extensions, its path from the root with forward slashes. */
function files(path, extensions) {
    return readdirSync(join(ROOT, path), { recursive: true })
        .map((name) => join(ROOT, path, name))
        .filter((name) => statSync(name).isFile() && extensions.some((extension) => name.endsWith(extension)))
        .map((name) => ({ path: relative(ROOT, name).replaceAll("\\", "/"), text: readFileSync(name, "utf8") }));
}

/**
 * Strings that name a real unit on purpose: real-world comparisons (France's density), what an
 * older map once drew, and the unit's own size in kilometres.
 */
const REAL_UNITS = new Set(["FILRODENSWMB.UI.GenerateDensityHint", "FILRODENSWMB.UI.TerrainUpdateRiverWidths", "FILRODENSWMB.JOURNAL.WorldUnitValue", "FILRODENSWMB.UI.MapUnitKmHint"]);

test("no string writes a unit of its own after a figure: the unit is the world's, passed in", () => {
    const unit = /(\{\w+\}|\d)\s?(km|m|km²|m²|metres|meters|kilometres|kilometers)\b|per km|a km²/;
    const found = Object.entries(EN)
        .filter(([key, text]) => !REAL_UNITS.has(key) && unit.test(text))
        .map(([key, text]) => `${key}: ${text}`);
    assert.deepEqual(found, []);
});

test("no code writes a unit after a figure: Measure does", () => {
    const sources = files("src", [".js"]).filter((file) => !file.path.startsWith("src/kernel/data/Measure.js") && !file.path.startsWith("src/vendor/"));
    // A template literal ending a figure with a unit ("${km} km"); an error for developers aside
    const written = /\$\{[^}]+\}\s?(km|m|km²|m²)[`"'\s]/;
    const found = sources.flatMap((file) =>
        file.text
            .split("\n")
            .map((line, index) => ({ line: line.trim(), index }))
            .filter(({ line }) => !line.startsWith("//") && !line.startsWith("*") && !/Error\(/.test(line) && written.test(line))
            .map(({ line, index }) => `${file.path}:${index + 1}: ${line.slice(0, 120)}`),
    );
    assert.deepEqual(found, []);
});

test("only World setup and saving read the unit's name raw; everything else reads the world's unit", () => {
    const allowed = new Set(["src/kernel/data/MapUnit.js", "src/studios/world/app/MapSerializer.js", "src/studios/world/app/MapStudio.js"]);
    const found = files("src", [".js"])
        .filter((file) => !allowed.has(file.path) && /\bcleanUnit\(/.test(file.text))
        .map((file) => file.path);
    assert.deepEqual(found, []);
    // MapStudio reads it raw for the name's own field only
    const studio = readFileSync(join(ROOT, "src/studios/world/app/MapStudio.js"), "utf8");
    assert.equal(studio.match(/\bcleanUnit\(/g).length, 2, "World setup's field and its context");
});

test("a slider whose setting is a measure steps in the world's unit (the shared range partial's measure)", () => {
    const templates = files("templates", [".hbs"]);
    const text = (path) => templates.find((file) => file.path === path).text;
    for (const [path, name] of [
        ["templates/world/tools-terrain.hbs", "seaLevel"],
        ["templates/world/tools-terrain.hbs", "contourInterval"],
        ["templates/world/tools-features.hbs", "springAltOffset"],
        ["templates/world/parts/inspector-level.hbs", "levelWatersPx"],
    ]) {
        const line = text(path)
            .split("\n")
            .find((each) => each.includes(`name="${name}"`));
        assert.match(line, /measure=/, `${name} in ${path}`);
    }
    assert.match(text("templates/world/tools-undergroundSetup.hbs"), /measure=this\.measure/);
    assert.match(text("templates/world/parts/inspector-culture.hbs"), /format="measure"/);
    assert.doesNotMatch(templates.map((file) => file.text).join("\n"), /displayScale=/, "the old display factor is gone");
});
