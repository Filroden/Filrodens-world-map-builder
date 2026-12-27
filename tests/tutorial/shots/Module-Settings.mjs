// The Module Settings page: the Appearance menu.
import { MAP } from "./_common.mjs";

export default [
    {
        slug: "module-settings-appearance",
        start: MAP.finished,
        caption: "Appearance, opened from the rail, with Mode set to Dark and Hue to Blue.",
        action: [{ do: "click", target: '.fwmb-rail-btn[data-action="toggleAppearance"]' }],
        settle: false,
        // The menu closes when focus leaves it, so the screenshot keeps it
        screenshot: { region: "studio", keepFocus: true, pointer: "keep" },
    },
];
