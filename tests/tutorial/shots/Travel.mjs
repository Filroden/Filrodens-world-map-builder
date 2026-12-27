// The Travel page: by fast mount from a town on the King's Road, on the regional map.
import { hideFills, MAP } from "./_common.mjs";

/** Kineley and the next city, Pickermouth, on the regional map (in its pixels). */
const KINELEY = [904, 1206];
const PICKERMOUTH = [731, 1493];

export default [
    {
        slug: "travel-overview",
        start: MAP.regional,
        caption: "Travel by fast mount from Kineley in 1-day bands, with the way to Pickermouth drawn to the pointer.",
        action: [
            { do: "tool", tool: "travel" },
            // Region fills tint the day bands, so they are switched off, as the Travel page advises
            ...hideFills,
            { do: "click", target: '[data-action="chooseTravelMode"][data-mode="mount"]' },
            { do: "set", field: 'select[name="travel.interval"]', value: "1" },
            { do: "mapClick", at: KINELEY },
            { do: "settle" },
            { do: "camera", view: "fit" },
            // The way to the pointer shows on Shift+Click
            { do: "mapClick", at: PICKERMOUTH, modifiers: ["Shift"] },
            { do: "hover", at: PICKERMOUTH },
        ],
        screenshot: { region: "studio", pointer: PICKERMOUTH },
    },
];
