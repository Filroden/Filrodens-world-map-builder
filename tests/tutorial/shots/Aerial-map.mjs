// The Aerial map page: the layered world's Aerial map in Map setup.
import { MAP, showMap } from "./_common.mjs";

export default [
    {
        slug: "aerial-map-overview",
        start: MAP.layered,
        caption: "An Aerial map, with its islands, their towns and the air lanes between them.",
        action: [...showMap("Aerial map"), { do: "tool", tool: "scene" }, { do: "camera", view: "fit" }],
        screenshot: { region: "studio" },
    },
];
