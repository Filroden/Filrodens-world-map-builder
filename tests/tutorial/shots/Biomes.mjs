// The Biomes page: painting on the map, the world's biomes with the tutorial's Moorland in the
// inspector, and the rule editor.
import { MAP, tableRow, worldTool } from "./_common.mjs";

export default [
    {
        slug: "biomes-panel",
        start: MAP.terrain,
        caption: "Painting biomes: the biome chosen on the bar, and the Painted biomes list.",
        action: [
            { do: "tool", tool: "biomes" },
            { do: "click", target: { role: "button", name: "Start painting" } },
            { do: "set", field: 'select[name="brushBiome"]', value: "Moorland" },
        ],
        screenshot: { region: "studio" },
    },
    {
        slug: "biomes-world",
        start: MAP.terrain,
        caption: "World › Biomes, with the tutorial's Moorland in the inspector.",
        action: [...worldTool("worldBiomes"), { do: "click", target: tableRow("Moorland") }],
        screenshot: { region: "studio" },
    },
    {
        slug: "biomes-rule-editor",
        start: MAP.terrain,
        caption: "The Biome rule editor, with Moorland's rule.",
        action: [...worldTool("worldBiomes"), { do: "click", target: '[data-region="context"] [data-action="openBiomeRuleEditor"]' }, { do: "waitForDialog" }],
        settle: false,
        screenshot: { region: "dialog", pad: 8 },
        after: [{ do: "dialog", button: "cancel" }],
    },
];
