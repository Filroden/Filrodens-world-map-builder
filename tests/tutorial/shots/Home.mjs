// The Home page: the whole studio on the finished tutorial map, the maps of one world
// side by side (put together from a picture of each), and the tutorial's world and its
// regional world exported as PNGs (which the README shows too).
import { exportPng, MAP, openSettlement, regionRow, showMap } from "./_common.mjs";

/** Land with caverns below it and islands above, the same on every map of the world. */
const PLACE = [480, 215, 980, 685];
const place = (map) => ({ action: [...showMap(map), { do: "frame", rect: PLACE }, { do: "settle" }], map: PLACE });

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
        start: MAP.layered,
        caption: "The same place on a world's maps: the surface, the rock, the caverns below and the islands above. The last is one of its towns.",
        sideBySide: [
            { name: "Surface", ...place("Surface map") },
            { name: "Geology", ...place("Geology map") },
            { name: "Underground", ...place("Underground") },
            { name: "Aerial", ...place("Aerial map") },
            { name: "Settlement", action: openSettlement("Cleomerling"), wide: true },
        ],
    },
    {
        slug: "home-world-map",
        start: MAP.tutorialWorld,
        caption: "The tutorial's world, P0JBVA.",
        action: exportPng("fwmb-home-world.png"),
        exported: "fwmb-home-world.png",
    },
    {
        slug: "home-regional-map",
        start: MAP.tutorialRegion,
        caption: "The Red Hills, a regional world cut from the tutorial's world.",
        action: exportPng("fwmb-home-regional.png"),
        exported: "fwmb-home-regional.png",
    },
];
