// The Peoples and realms page: the panel after a run, Name all's dialogue, and Fill in on a
// regional world.
import { DIALOG, MAP } from "./_common.mjs";

export default [
    {
        slug: "peoples-and-realms-overview",
        start: MAP.generated,
        caption: "The tutorial's world map after a run, with its realms, roads and towns.",
        action: [{ do: "tool", tool: "generate" }],
        screenshot: { region: "studio" },
    },
    {
        slug: "peoples-and-realms-name-all",
        start: MAP.generated,
        caption: "The Name all dialogue, with the number of items it will name.",
        action: [
            { do: "openSection", section: "generateNames" },
            { do: "click", target: '[data-region="context"] [data-action="nameAll"]' },
            { do: "waitForDialog" },
            // A generated map's names are all generated, so they are ticked to show what it would name
            { do: "set", field: 'dialog.fwmb-overlay-modal[open] input[name="nameAllSource"][value="generated"]', value: true },
        ],
        settle: false,
        screenshot: { region: "dialog", pad: 8 },
        after: [{ do: "dialog", button: "cancel" }],
    },
    {
        slug: "peoples-and-realms-fill-in",
        start: MAP.regional,
        caption: "A regional world after Fill in, with villages, market towns and lanes between the towns it inherited.",
        action: [{ do: "tool", tool: "generate" }, { do: "openSection", section: "generateInfill" }, { do: "click", target: '[data-region="context"] [data-action="fillIn"]' }, { do: "click", target: `${DIALOG} button:has-text("Fill in again")` }, { do: "settle" }],
        screenshot: { region: "studio" },
    },
];
