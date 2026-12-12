// Map setup on an Underground map (Sub B2b1b; plan §3b.4): the Underground map card keeps what
// remakes its caverns (its badge "remakes its caverns"); the Terrain card, holding Cavern fracture,
// Water level and Lakes, each a range row with its hint and its double-click default, its badge
// "instant" in its quieter look, is the Caverns tool's since Sub B2b2 (Ken, 2026-12-05: as the
// Surface map's Terrain tool holds its instant settings, so Map setup keeps what remakes the map). Then every card on the Geology and Underground maps'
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
await templates.load(["shell/parts/section.hbs", "shell/parts/shared-range.hbs", "world/parts/map-stack.hbs", "world/parts/map-status.hbs", "shell/parts/seed-field.hbs", "world/tools-undergroundSetup.hbs", "world/tools-undergroundCaverns.hbs"]);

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
        remake: { off: true, tooltip: "", refusal: null },
        status: { ok: true, ids: { made: "undergroundMadeFrom", holds: "undergroundHolds" }, made: [], holds: [] },
    },
});

/** The Caverns tool's panel context (see CavernTool.panel), the fields this test reads. */
const caverns = (readOnly = false) => ({
    undergroundCaverns: {
        id: "underground-1",
        readOnly,
        terrain: [
            row("fracture", "FILRODENSWMB.UI.UndergroundFracture", "FILRODENSWMB.UI.UndergroundFractureHint"),
            row("waterLevel", "FILRODENSWMB.UI.UndergroundWaterLevel", "FILRODENSWMB.UI.UndergroundWaterLevelHint"),
            row("lakes", "FILRODENSWMB.UI.UndergroundLakesSetting", "FILRODENSWMB.UI.UndergroundLakesSettingHint"),
        ],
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

test("the Terrain card: the Caverns tool's first card, Cavern fracture, Water level and Lakes as range rows, applied at once (instant); none of them in Map setup", async () => {
    assert.deepEqual(TERRAIN_SETTINGS, ["fracture", "waterLevel", "lakes"]);
    assert.deepEqual([SETTING_DEFAULTS.fracture, SETTING_DEFAULTS.waterLevel, SETTING_DEFAULTS.lakes], [0.5, 0.2, 0.5], "Medium, and Ken's water (2026-12-05)");
    const html = await templates.render(`${PREFIX}world/tools-undergroundCaverns.hbs`, caverns());
    assert.deepEqual(cards(html)[0], { id: "undergroundTerrain", badge: "FILRODENSWMB.UI.BadgeInstant", instant: true });
    const terrain = html.slice(html.indexOf('data-section="undergroundTerrain"'), html.indexOf('data-section="cavernsThisMap"'));
    for (const key of TERRAIN_SETTINGS) {
        assert.match(terrain, new RegExp(`name="underground\\.${key}"`), `${key} in the Terrain card`);
        assert.match(terrain, new RegExp(`data-default="${SETTING_DEFAULTS[key]}"`), `${key}: double-click to its default`);
    }
    const setup = await templates.render(`${PREFIX}world/tools-undergroundSetup.hbs`, context());
    assert.doesNotMatch(setup, /name="underground\.(fracture|waterLevel|lakes)"/, "Map setup keeps what remakes the caverns");
    assert.match(setup, /name="underground\.spacingKm"/);
    // Read only (view only, a regional world): the rows shown but not moved
    const readOnly = await templates.render(`${PREFIX}world/tools-undergroundCaverns.hbs`, caverns(true));
    const disabled = readOnly.slice(readOnly.indexOf('data-section="undergroundTerrain"'), readOnly.indexOf('data-section="cavernsThisMap"'));
    assert.equal((disabled.match(/<input type="range"[^>]*disabled/g) ?? []).length, 3);
});

test("every card on the Geology and Underground maps' panels: a badge saying what a change costs where its fields change something, none where it only reports", () => {
    // Plan §3b.4: each card listed with its badge (the progress doc lists them for Ken)
    const expected = {
        "world/tools-geologySetup.hbs": { geologyRock: null, geologyDeposits: null },
        "world/tools-geologyRock.hbs": { geologyPainted: null, geologyPlaced: null, geologyChanged: null, geologyLegend: null },
        "world/tools-undergroundSetup.hbs": { undergroundMap: "FILRODENSWMB.UI.UndergroundSectionBadge" },
        "world/tools-undergroundCaverns.hbs": { undergroundTerrain: "FILRODENSWMB.UI.BadgeInstant", cavernsThisMap: null, cavernsEditing: null },
    };
    for (const [path, badges] of Object.entries(expected)) {
        const source = read(join("templates", path));
        const found = Object.fromEntries([...source.matchAll(/section\.hbs" id="(\w+)"([^}]*)\}\}/g)].map(([, id, rest]) => [id, rest.match(/badge="([^"]+)"/)?.[1] ?? null]));
        assert.deepEqual(found, badges, path);
    }
    // Made from and Holds, every layer map's status (FA4c, 5.1): reports only, no badge
    const status = read(join("templates", "world/parts/map-status.hbs"));
    assert.equal((status.match(/section\.hbs" id=status\.ids\.(made|holds) title="[^"]+"\}\}/g) ?? []).length, 2);
    const strings = JSON.parse(read("languages/en.json"));
    assert.equal(strings["FILRODENSWMB.UI.UndergroundSectionBadge"], "remakes its caverns");
    assert.equal(strings["FILRODENSWMB.UI.BadgeInstant"], "instant");
});
