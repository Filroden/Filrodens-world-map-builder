// The Inspect page: a point held beside a city of the tutorial's world.
import { MAP } from "./_common.mjs";

/** Viknesmar, a capital. */
const CITY = [699, 572];

export default [
    {
        slug: "inspect-held",
        start: MAP.finished,
        caption: "A point held at Viknesmar, with everything there in the inspector.",
        action: [{ do: "tool", tool: "inspect" }, { do: "frame", rect: [450, 400, 950, 750] }, { do: "mapClick", at: CITY }, { do: "hover", at: CITY }],
        screenshot: { region: "studio", pointer: CITY },
    },
];
