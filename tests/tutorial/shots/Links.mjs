// The Links page: the Links tool on an Underground map, with a cave mouth chosen.
import { MAP, addMap } from "./_common.mjs";

export default [
    {
        slug: "links-panel",
        start: MAP.finished,
        caption: "Links on an Underground map, with a cave mouth in the inspector.",
        action: [...addMap("underground"), { do: "tool", tool: "links" }, { do: "click", target: '.fwmb-list-item[data-type="link"]' }],
        screenshot: { region: "studio" },
    },
];
