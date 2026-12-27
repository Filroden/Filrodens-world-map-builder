// The Geology page: the tutorial world's Geology map with Rock and deposits open.
import { MAP, showMap } from "./_common.mjs";

export default [
    {
        slug: "geology-map",
        start: MAP.layered,
        caption: "The Geology map, with its rock, its deposits and the Rock and deposits tool.",
        action: [...showMap("Geology map"), { do: "tool", tool: "geologyRock" }, { do: "camera", view: "fit" }],
        screenshot: { region: "studio" },
    },
];
