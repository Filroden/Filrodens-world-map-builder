// The Cultures page: the tutorial's two peoples, one open in the inspector.
import { MAP, tableRow, worldTool } from "./_common.mjs";

export default [
    {
        slug: "cultures-overview",
        start: MAP.generated,
        caption: "The Cultures page, with the Hillfolk in the inspector.",
        action: [...worldTool("worldCultures"), { do: "click", target: tableRow("Hillfolk") }],
        screenshot: { region: "studio" },
    },
];
