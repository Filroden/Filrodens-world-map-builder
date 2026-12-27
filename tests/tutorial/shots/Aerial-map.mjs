// The Aerial map page: an Aerial map added to the tutorial's world and settled.
import { MAP, addMap, generateMap, livesIn } from "./_common.mjs";

export default [
    {
        slug: "aerial-map-overview",
        start: MAP.finished,
        caption: "An Aerial map, with its islands, their towns and the air lanes between them.",
        action: [...livesIn("Hillfolk", "sky"), ...addMap("aerial"), ...generateMap, { do: "tool", tool: "scene" }, { do: "camera", view: "fit" }],
        screenshot: { region: "studio" },
    },
];
