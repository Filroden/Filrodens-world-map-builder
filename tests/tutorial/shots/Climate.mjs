// The Climate page: the panel beside the tutorial's map with its biomes.
import { MAP } from "./_common.mjs";

export default [
    {
        slug: "climate-panel",
        start: MAP.terrain,
        caption: "Climate, with its Temperature and Moisture settings.",
        action: [{ do: "tool", tool: "climate" }],
        screenshot: { region: "studio" },
    },
];
