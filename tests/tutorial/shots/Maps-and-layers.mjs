// The Maps and layers page: the World overview of a world with every kind of map, and Update all.
import { INSPECTOR, MAP, showMap, tableRow, worldTool } from "./_common.mjs";

/** The people below made denser, which marks the maps they live on Out of date. */
const NEEDS_DOING = [...worldTool("worldCultures"), { do: "click", target: tableRow("Deepfolk") }, { do: "set", field: `${INSPECTOR} input[name="cultureDensity"]`, value: 1.5 }, { do: "settle" }];

export default [
    {
        slug: "maps-and-layers-overview",
        start: MAP.layered,
        caption: "The World overview: what needs doing, the maps by height and depth, and a card for each map.",
        // The overview opened from the Aerial map first, which gives its card a picture; then from the Surface map
        action: [...showMap("Aerial map"), ...worldTool("worldOverview"), ...showMap("Surface map"), ...NEEDS_DOING, ...worldTool("worldOverview")],
        screenshot: { region: "studio" },
    },
    {
        slug: "maps-and-layers-update-all",
        start: MAP.layered,
        caption: "Update all: the maps to be updated, in order, and Save world when it finishes.",
        action: [{ do: "click", target: '[data-region="context"] [data-action="updateAll"]' }, { do: "waitForDialog" }],
        settle: false,
        screenshot: { region: "dialog", pad: 8 },
        after: [{ do: "dialog", button: "cancel" }],
    },
];
