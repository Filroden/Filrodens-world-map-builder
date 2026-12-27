// The Settlement maps page: a river city of the tutorial's world drawn from its pin, the versions
// to choose from, its households, and a carved hold below ground on one of its levels.
import { INSPECTOR, MAP, addMap, generateMap, listRow, livesIn } from "./_common.mjs";

/** Whether every version being drawn is done. */
const drawn = { do: "expect", check: () => !document.querySelector('[data-region="map"] progress, [data-region="map"] [role="progressbar"]'), message: "every version is drawn", within: 300000 };

/** Makes a settlement map from a pin's inspector, up to its four versions. */
const versionsOf = (pin) => [
    { do: "tool", tool: "infrastructure" },
    { do: "click", target: pin },
    { do: "click", target: `${INSPECTOR} [data-inspector-action="makeSettlementMap"]` },
    drawn,
];

/** Keeps the version chosen, and waits for its map. */
const keep = [{ do: "click", target: '[data-local="keep"]' }, { do: "settle" }];

export default [
    {
        slug: "settlement-maps-overview",
        start: MAP.finished,
        caption: "A settlement map of Viknesmar, with its Map setup.",
        action: [...versionsOf(listRow("pin", "Viknesmar")), ...keep],
        screenshot: { region: "studio" },
    },
    {
        slug: "settlement-maps-versions",
        start: MAP.finished,
        caption: "Four versions of the same town to choose from.",
        action: versionsOf(listRow("pin", "Viknesmar")),
        screenshot: { region: "studio" },
    },
    {
        slug: "settlement-maps-levels",
        start: MAP.finished,
        caption: "An underground hold on one of its levels, with the level switcher.",
        action: [
            ...livesIn("Hillfolk", "below"),
            ...addMap("underground"),
            ...generateMap,
            ...versionsOf('.fwmb-list-item[data-type="pin"]'),
            ...keep,
            { do: "click", target: '[data-local="setLevel"] >> nth=1' },
        ],
        screenshot: { region: "studio" },
    },
    {
        slug: "settlement-maps-households",
        start: MAP.finished,
        caption: "Households and supply for Viknesmar.",
        action: [...versionsOf(listRow("pin", "Viknesmar")), ...keep, { do: "click", target: '.fwmb-rail-btn[data-tool="households"]' }, drawn],
        screenshot: { region: "studio" },
    },
];
