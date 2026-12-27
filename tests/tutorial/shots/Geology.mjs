// The Geology page: the tutorial world's Geology map with Rock and deposits open.
import { MAP } from "./_common.mjs";

export default [
    {
        slug: "geology-map",
        start: MAP.finished,
        caption: "The Geology map, with its rock, its deposits and the Rock and deposits tool.",
        action: [{ do: "click", target: '.fwmb-layers .fwmb-layer[aria-label*="Geology"]' }, { do: "settle" }, { do: "tool", tool: "geologyRock" }, { do: "camera", view: "fit" }],
        screenshot: { region: "studio" },
    },
];
