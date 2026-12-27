// The Styles and icons page: the world's styles in their table, one open in the inspector.
import { MAP, tableRow, worldTool } from "./_common.mjs";

export default [
    {
        slug: "styles-and-icons-panel",
        start: MAP.places,
        caption: "Styles and icons: the world's pin and route styles, each with a preview and how many items use it.",
        action: [...worldTool("library"), { do: "click", target: tableRow("Main road") }],
        screenshot: { region: "studio" },
    },
];
