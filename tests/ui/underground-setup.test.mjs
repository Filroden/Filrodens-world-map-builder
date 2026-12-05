// Map setup on an Underground map (Sub B2b1b; plan §3b.4): the Underground map card keeps what
// remakes its caverns (its badge "remakes its caverns"), and a Terrain card below it holds Cavern
// fracture, Water level and Lakes, each a range row with its hint and its double-click default, the
// card's badge "instant" in its quieter look. Then every card on the Geology and Underground maps'
// panels: a card whose fields change something carries the badge of what a change costs; a card
// that only reports or lists carries none, as on the Surface map.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import Handlebars from "handlebars";
import { installPlatform, platform } from "../../src/platform/index.js";

const i18n = { localize: (key) => key, format: (key) => key, lang: "en" };
installPlatform({ ...platform, i18n });
const { createWebTemplates, registerHelpers } = await import("../../src/platform/web/templates.js");
const { SETTING_DEFAULTS, SETTING_LIMITS, TERRAIN_SETTINGS } = await import("../../src/studios/world/layers/UndergroundFile.js");

const ROOT = fileURLToPath(new URL("../..", import.meta.url));
const read = (path) => readFileSync(join(ROOT, path), "utf8");
const PREFIX = "modules/filrodens-world-map-builder/templates/";

const handlebars = Handlebars.create();
registerHelpers(handlebars, i18n);
const templates = createWebTemplates({ handlebars, prefix: PREFIX, fetchText: async (path) => read(join("templates", path)) });
await templates.load(["shell/parts/section.hbs", "shell/parts/shared-range.hbs", "world/parts/map-stack.hbs", "world/tools-undergroundSetup.hbs"]);

/** A range row as UndergroundPanel's context gives one. */
const row = (key, label, hint) => ({ key, name: `underground.${key}`, value: SETTING_DEFAULTS[key], ...SETTING_LIMITS[key], label, hint, resetTo: String(SETTING_DEFAULTS[key]) });

/** Map setup's context for a made map (see UndergroundPanel.context), the fields this test reads. */
const context = (readOnly = false) => ({
    undergroundSetup: {
        id: "underground-1",
        readOnly,
        name: "",
        placeholder: "Underground 1",
        seed: "P0JBVA-1",
        gauge: { maps: [], slots: [] },
        settings: [row("spacingKm", "FILRODENSWMB.UI.UndergroundSpacing", "FILRODENSWMB.UI.UndergroundSpacingHint")],
        terrain: [
            row("fracture", "FILRODENSWMB.UI.UndergroundFracture", "FILRODENSWMB.UI.UndergroundFractureHint"),
            row("waterLevel", "FILRODENSWMB.UI.UndergroundWaterLevel", "FILRODENSWMB.UI.UndergroundWaterLevelHint"),
            row("lakes", "FILRODENSWMB.UI.UndergroundLakesSetting", "FILRODENSWMB.UI.UndergroundLakesSettingHint"),
        ],
        remake: { off: true, tooltip: "", refusal: null },
        madeFrom: [],
        holds: [],
    },
});

/** Each card (section.hbs) a page draws: its id, and its badge with its look. */
function cards(html) {
    return [...html.matchAll(/<details class="fwmb-section[^"]*" data-section="([^"]+)"[\s\S]*?<summary>([\s\S]*?)<\/summary>/g)].map(([, id, summary]) => {
        const badge = summary.match(/<span class="fwmb-badge( fwmb-badge--instant)?">([^<]*)<\/span>/);
        return { id, badge: badge?.[2] ?? null, instant: !!badge?.[1] };
    });
}

test("the Terrain card: below the Underground map card, Cavern fracture, Water level and Lakes as range rows, applied at once (instant)", async () => {
    assert.deepEqual(TERRAIN_SETTINGS, ["fracture", "waterLevel", "lakes"]);
    assert.deepEqual([SETTING_DEFAULTS.fracture, SETTING_DEFAULTS.waterLevel, SETTING_DEFAULTS.lakes], [0.5, 0.2, 0.5], "Medium, and Ken's water (2026-12-05)");
    const html = await templates.render(`${PREFIX}world/tools-undergroundSetup.hbs`, context());
    const drawn = cards(html);
    assert.deepEqual(drawn.slice(0, 2), [
        { id: "undergroundMap", badge: "FILRODENSWMB.UI.UndergroundSectionBadge", instant: false },
        { id: "undergroundTerrain", badge: "FILRODENSWMB.UI.BadgeInstant", instant: true },
    ]);
    const terrain = html.slice(html.indexOf('data-section="undergroundTerrain"'), html.indexOf('data-section="undergroundMadeFrom"'));
    for (const key of TERRAIN_SETTINGS) {
        assert.match(terrain, new RegExp(`name="underground\\.${key}"`), `${key} in the Terrain card`);
        assert.match(terrain, new RegExp(`data-default="${SETTING_DEFAULTS[key]}"`), `${key}: double-click to its default`);
    }
    const remakes = html.slice(html.indexOf('data-section="undergroundMap"'), html.indexOf('data-section="undergroundTerrain"'));
    assert.doesNotMatch(remakes, /name="underground\.(fracture|waterLevel|lakes)"/, "none of them in the card that remakes the caverns");
    assert.match(remakes, /name="underground\.spacingKm"/);
    // Read only (view only, a regional world): the rows shown but not moved
    const readOnly = await templates.render(`${PREFIX}world/tools-undergroundSetup.hbs`, context(true));
    const disabled = readOnly.slice(readOnly.indexOf('data-section="undergroundTerrain"'), readOnly.indexOf('data-section="undergroundMadeFrom"'));
    assert.equal((disabled.match(/<input type="range"[^>]*disabled/g) ?? []).length, 3);
});

test("every card on the Geology and Underground maps' panels: a badge saying what a change costs where its fields change something, none where it only reports", () => {
    // Plan §3b.4: each card listed with its badge (the progress doc lists them for Ken)
    const expected = {
        "world/tools-geologySetup.hbs": { geologyMadeFrom: null, geologyRock: null, geologyDeposits: null },
        "world/tools-geologyRock.hbs": { geologyPainted: null, geologyPlaced: null, geologyChanged: null, geologyLegend: null },
        "world/tools-undergroundSetup.hbs": { undergroundMap: "FILRODENSWMB.UI.UndergroundSectionBadge", undergroundTerrain: "FILRODENSWMB.UI.BadgeInstant", undergroundMadeFrom: null, undergroundHolds: null },
    };
    for (const [path, badges] of Object.entries(expected)) {
        const source = read(join("templates", path));
        const found = Object.fromEntries([...source.matchAll(/section\.hbs" id="(\w+)"([^}]*)\}\}/g)].map(([, id, rest]) => [id, rest.match(/badge="([^"]+)"/)?.[1] ?? null]));
        assert.deepEqual(found, badges, path);
    }
    const strings = JSON.parse(read("languages/en.json"));
    assert.equal(strings["FILRODENSWMB.UI.UndergroundSectionBadge"], "remakes its caverns");
    assert.equal(strings["FILRODENSWMB.UI.BadgeInstant"], "instant");
});
