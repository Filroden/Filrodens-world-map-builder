// The Map Canvas page: the overlays, the Show and Thematic views menus, and
// the 3D view.
import { hideFills, MAP, menuButton, showPart } from "./_common.mjs";

export default [
    {
        slug: "map-canvas-overlays",
        start: MAP.places,
        caption: "The map's overlays: the information bar, undo and redo, the hint for the Regions tool's Paint mode, and the map controls.",
        action: [
            { do: "tool", tool: "regions" },
            { do: "click", target: '.fwmb-set-row:has(:text-is("Lands"))' },
            { do: "click", target: '.fwmb-region-row:has(:text-is("The Red Hills"))' },
            { do: "mode", action: "setRegionMode", mode: "paint" },
            { do: "click", target: "dialog.fwmb-inspector[open] .fwmb-overlay-close" },
            { do: "camera", view: "fit" },
            { do: "hover", at: [1150, 500] },
        ],
        screenshot: { region: "map", pointer: [1150, 500] },
    },
    {
        slug: "map-canvas-controls",
        start: MAP.terrain,
        caption: "The map controls, with Show open, Terrain's menu beside it and Relief shading off.",
        action: [...showPart("terrain"), { do: "click", target: '[data-show-panel="terrain"] [data-terrain-layer="relief"]' }],
        settle: false,
        screenshot: { region: "map", keepFocus: true, pointer: "keep" },
    },
    {
        slug: "map-canvas-detail",
        start: MAP.generated,
        caption: "Show's Detail menu over a world map at Province: the five levels, Avoid overlaps and Symbol size.",
        action: showPart("detail"),
        settle: false,
        screenshot: { region: "map", keepFocus: true, pointer: "keep" },
        after: [{ do: "click", target: menuButton("Show") }],
    },
    {
        slug: "map-canvas-thematic",
        start: MAP.generated,
        caption: "Population, with the regions' fills off: the information bar reads the value under the pointer, and the legend marks it.",
        action: [
            ...hideFills,
            { do: "click", target: menuButton("Thematic views") },
            { do: "click", target: '[data-action="setThematicFill"][data-thematic-layer="population"]' },
            { do: "hover", at: [1250, 625] },
        ],
        screenshot: { region: "map", pointer: [1250, 625], keepFocus: true },
    },
    {
        slug: "map-canvas-3d-view",
        start: MAP.terrain,
        fresh: true,
        caption: "The 3D view of the tutorial's world, with Relief emphasis at the top and the hint at the bottom.",
        action: [
            { do: "tool", tool: "threeD" },
            { do: "settle" },
        ],
        screenshot: { region: "studio", pointer: "keep" },
    },
];
