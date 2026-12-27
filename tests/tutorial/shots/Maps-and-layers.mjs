// The Maps and layers page: the World overview of a world with every kind of map, and Update all.
import { MAP, worldTool } from "./_common.mjs";

/** Adds a map of a kind with the Add a map dialogue's own band. */
const addMap = (kind) => [
    { do: "click", target: ".fwmb-layers > .fwmb-layer--add" },
    { do: "waitForDialog" },
    { do: "set", field: `dialog[open].fwmb-add-map-dialog input[value="${kind}"]`, value: true },
    { do: "click", target: 'dialog[open].fwmb-add-map-dialog [data-overlay-action="add"]' },
    { do: "settle" },
];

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
