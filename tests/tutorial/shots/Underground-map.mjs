// The Underground map page: the layered world's Underground map in Map setup, and one of its
// caverns in the inspector.
import { MAP, showMap } from "./_common.mjs";

export default [
    {
        slug: "underground-map-overview",
        start: MAP.layered,
        caption: "An Underground map, with its caverns, tunnels and dark lakes, and the people who live there.",
        action: [...showMap("Underground"), { do: "tool", tool: "undergroundSetup" }, { do: "camera", view: "fit" }],
        screenshot: { region: "studio" },
    },
    {
        slug: "underground-map-cavern",
        start: MAP.layered,
        caption: "A cavern chosen with the Caverns tool, with its water and floor in the inspector.",
        // The point must lie in a cavern: its place follows from the map's seed, so check it when played
        action: [...showMap("Underground"), { do: "tool", tool: "undergroundCaverns" }, { do: "mode", action: "setCavernMode", mode: "select" }, { do: "mapClick", at: [1000, 600] }],
        screenshot: { region: "studio" },
    },
];
