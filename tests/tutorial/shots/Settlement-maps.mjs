// The Settlement maps page: a river town of the layered world drawn from its pin, the versions to
// choose from, its households, and a hold below ground on one of its levels.
import { SETTLEMENTS, versionsOf } from "../lib/worlds.mjs";
import { MAP, openSettlement, showMap } from "./_common.mjs";

const TOWN = SETTLEMENTS["Surface map"];
const HOLD = SETTLEMENTS.Underground;

export default [
    {
        slug: "settlement-maps-overview",
        start: MAP.layered,
        caption: "A settlement map of Cleomerling, with its Map setup.",
        action: openSettlement(TOWN),
        screenshot: { region: "studio" },
    },
    {
        slug: "settlement-maps-households",
        start: MAP.layered,
        caption: "Households and supply for Cleomerling.",
        action: [{ do: "tool", tool: "households" }],
        screenshot: { region: "studio" },
    },
    {
        slug: "settlement-maps-levels",
        start: MAP.layered,
        caption: "An underground hold on one of its levels, with the level switcher.",
        action: [...openSettlement(HOLD), { do: "tool", tool: "mapSetup" }, { do: "click", target: '.fwmb-level[data-local="setLevel"] >> nth=1' }, { do: "settle" }],
        screenshot: { region: "studio" },
    },
    {
        slug: "settlement-maps-versions",
        start: MAP.finished,
        caption: "Four versions of the same town to choose from.",
        action: [...showMap("Surface map"), ...versionsOf(TOWN)],
        screenshot: { region: "studio" },
    },
];
