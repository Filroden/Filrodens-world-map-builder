// The Home page: the whole studio on the finished tutorial map, the maps of one world
// side by side (put together from its maps' exports), and the tutorial's world map and
// regional map exported as PNGs (which the README shows too).
import { exportPng, MAP, regionRow } from "./_common.mjs";

export default [
    {
        slug: "home-studio",
        start: MAP.finished,
        caption: "The studio on a finished map: Regions open, with the realm Islemark in the inspector.",
        action: [
            { do: "tool", tool: "regions" },
            { do: "click", target: regionRow("set", "Political") },
            { do: "click", target: regionRow("region", "Islemark") },
            { do: "camera", view: "fit" },
        ],
        screenshot: { region: "studio" },
    },
    {
        slug: "home-world-maps",
        start: MAP.finished,
        caption: "One place on a world's maps: the surface, the rock, the caverns below, the islands above, and a town.",
        action: exportPng("fwmb-home-world-maps.png"),
        exported: "fwmb-home-world-maps.png",
    },
    {
        slug: "home-world-map",
        start: MAP.finished,
        caption: "The tutorial's world map, P0JBVA.",
        action: exportPng("fwmb-home-world.png"),
        exported: "fwmb-home-world.png",
    },
    {
        slug: "home-regional-map",
        start: MAP.regional,
        caption: "The tutorial's regional map of the Red Hills.",
        action: exportPng("fwmb-home-regional.png"),
        exported: "fwmb-home-regional.png",
    },
];
