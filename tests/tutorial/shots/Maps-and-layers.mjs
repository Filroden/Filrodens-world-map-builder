// The Maps and layers page: the World overview of a world with every kind of map, and Update all.
import { MAP, addMap, worldTool } from "./_common.mjs";

export default [
    {
        slug: "maps-and-layers-overview",
        start: MAP.finished,
        caption: "The World overview: what needs doing, the maps by height and depth, and a card for each map.",
        action: [...addMap("underground"), ...addMap("aerial"), ...worldTool("worldOverview")],
        screenshot: { region: "studio" },
    },
    {
        slug: "maps-and-layers-update-all",
        start: MAP.finished,
        caption: "Update all: the maps to be updated, in order, and Save world when it finishes.",
        action: [...worldTool("worldOverview"), { do: "click", target: '[data-region="context"] [data-action="updateAll"]' }, { do: "waitForDialog" }],
        settle: false,
        screenshot: { region: "dialog", pad: 8 },
        after: [{ do: "dialog", button: "cancel" }],
    },
];
