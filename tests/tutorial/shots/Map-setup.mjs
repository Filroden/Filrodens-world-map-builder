// The Map setup page: the panel on the tutorial's Guided map, drawing its land masks, and a land
// mask's own coast.
import { INSPECTOR, MAP } from "./_common.mjs";

export default [
    {
        slug: "map-setup-panel",
        start: MAP.masks,
        caption: "Map setup on a Guided map: its terrain engine and seed, and its land masks.",
        action: [{ do: "tool", tool: "scene" }, { do: "openSection", section: "terrainChoice" }],
        screenshot: { region: "studio" },
    },
    {
        slug: "map-setup-land-masks",
        start: MAP.masks,
        caption: "Drawing land masks on the tutorial's Guided map.",
        action: [
            { do: "tool", tool: "scene" },
            { do: "mode", action: "setMaskMode", mode: "draw" },
            { do: "set", field: 'select[name="sceneMode"]', value: "addMask" },
            { do: "camera", view: "fit" },
        ],
        screenshot: { region: "studio" },
    },
    {
        slug: "map-setup-coast",
        start: MAP.masks,
        caption: "The continent's land mask in the inspector, with a coast of its own.",
        action: [
            { do: "tool", tool: "scene" },
            { do: "click", target: '.fwmb-list-item[data-type="landMask"]' },
            { do: "click", target: `${INSPECTOR} input[name="maskCoastlineFractureOwn"]` },
            { do: "settle" },
            { do: "click", target: `${INSPECTOR} input[name="maskCoastalPlainOwn"]` },
            { do: "settle" },
        ],
        screenshot: { region: "inspector" },
    },
];
