// The Export page: the panel, the Export image dialogue, and from Foundry (supplied) the scene
// dialogue, the scenes it makes and the Geology map's page in their journal.
import { MAP } from "./_common.mjs";

export default [
    {
        slug: "export-panel",
        start: MAP.regional,
        caption: "Export on the web, with its Image section. In Foundry the panel also has Foundry scene.",
        action: [{ do: "tool", tool: "export" }],
        screenshot: { region: "panel" },
    },
    {
        slug: "export-image-dialogue",
        start: MAP.regional,
        caption: "Export image, with its area, the recommended scale and the reason for it, and each format's size.",
        action: [
            { do: "click", target: '[data-region="context"] [data-action="exportPng"]' },
            { do: "waitForDialog" },
            {
                do: "expect",
                check: () => {
                    const sizes = [...document.querySelectorAll("dialog.fwmb-export[open] .fwmb-format-size")];
                    return sizes.length > 0 && sizes.every((size) => /\d/.test(size.textContent));
                },
                message: "every format's size was worked out",
                within: 60000,
            },
        ],
        settle: false,
        screenshot: { region: "dialog", pad: 8 },
        after: [{ do: "dialog", button: "cancel" }],
    },
    { slug: "export-scene-dialogue", provided: true, caption: "Export to scene in Foundry, with all four of a world's maps ticked." },
    { slug: "export-scenes-sidebar", provided: true, caption: "The scenes one export made, in Foundry's Scenes sidebar." },
    { slug: "export-geology-journal", provided: true, caption: "The Geology map's picture in the scene's journal, with Show Players in the page's menu." },
];
