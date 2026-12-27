// The Worlds page: the list of saved worlds, with one open in the inspector. Its picture of a saved
// world's journal, from Foundry, joins it when it is supplied.
import { cutRegional, MAP } from "./_common.mjs";

export default [
    {
        slug: "worlds-panel",
        start: MAP.finished,
        caption: "Worlds, with a world open in the inspector.",
        action: [
            ...cutRegional([1040, 300], [1440, 740], "The Red Hills"),
            ...cutRegional([1420, 940], [1760, 1260], "Islemark"),
            { do: "tool", tool: "manage" },
            { do: "click", target: '.fwmb-card[data-action="selectWorld"]:has(:text-is("Tutorial world"))' },
        ],
        screenshot: { region: "studio" },
    },
];
