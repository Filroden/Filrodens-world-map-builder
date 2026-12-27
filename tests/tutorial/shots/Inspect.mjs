// The Inspect page: a point held beside a city of the tutorial's world.
import { MAP } from "./_common.mjs";

/** Witham, a capital. */
const CITY = [699, 572];

export default [
    {
        slug: "inspect-held",
        start: MAP.layered,
        caption: "A point held at Witham, with everything there in the panel.",
        action: [{ do: "tool", tool: "inspect" }, { do: "frame", rect: [450, 400, 950, 750] }, { do: "mapClick", at: CITY }],
        screenshot: { region: "studio" },
    },
];
