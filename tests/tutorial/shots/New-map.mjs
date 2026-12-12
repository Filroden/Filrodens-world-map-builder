// The New map page: the panel on a new map (Advanced (tectonics), the default), drawing land masks
// on a Guided map, a land mask's own coast settings, and the regional map crop.
import { MAP } from "./_common.mjs";

export default [
    {
        slug: "new-map-panel",
        start: null,
        caption: "New map on a new Advanced (tectonics) map, with the Generation section open.",
        screenshot: { region: "studio" },
    },
    {
        slug: "new-map-land-masks",
        start: MAP.masks,
        caption: "Drawing land masks on the tutorial's Guided map: Draw and Land chosen on the bar, and the Land masks list.",
        action: [
            { do: "tool", tool: "scene" },
            { do: "click", target: { role: "button", name: "Start drawing" } },
            { do: "mode", action: "setMaskMode", mode: "draw" },
            { do: "set", field: 'select[name="sceneMode"]', value: "addMask" },
            { do: "camera", view: "fit" },
        ],
        screenshot: { region: "studio" },
    },
    {
        slug: "new-map-coast-settings",
        start: MAP.masks,
        caption: "The continent's land mask in the inspector, with its own Coastal fracture and Coastal plains ticked in the Coast section.",
        action: [
            { do: "tool", tool: "scene" },
            { do: "click", target: '.fwmb-list-item[data-type="landMask"]' },
            { do: "click", target: 'dialog.fwmb-inspector[open] input[name="maskCoastlineFractureOwn"]' },
            { do: "settle" },
            { do: "click", target: 'dialog.fwmb-inspector[open] input[name="maskCoastalPlainOwn"]' },
            { do: "settle" },
        ],
        screenshot: { region: "inspector" },
    },
    {
        slug: "new-map-regional-crop",
        start: MAP.finished,
        caption: "Crop mode: the crop round the Red Hills, and the Regional map section with its size, zoom and latitudes.",
        action: [
            { do: "tool", tool: "scene" },
            { do: "openSection", section: "regionalMap" },
            { do: "set", field: 'input[name="regionalTargetWidth"]', value: 1600 },
            { do: "mode", action: "setSceneMode", mode: "crop" },
            { do: "drag", from: [1040, 300], to: [1440, 740] },
        ],
        screenshot: { region: "studio" },
    },
];
