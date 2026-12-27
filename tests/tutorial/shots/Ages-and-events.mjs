// The Ages and events page: the tutorial's two ages, the present open in the inspector.
import { MAP, tableRow, worldTool } from "./_common.mjs";

export default [
    {
        slug: "ages-and-events-list",
        start: MAP.generated,
        caption: "Two ages: an early medieval age of peace, then the present, troubled, with the Hillfolk invading.",
        action: [...worldTool("worldAges"), { do: "click", target: tableRow("Age 2: the present") }],
        screenshot: { region: "studio" },
    },
];
