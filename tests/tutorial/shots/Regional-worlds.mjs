// The Regional worlds page: the crop of Cut regional world…
import { MAP, worldTool } from "./_common.mjs";

export default [
    {
        slug: "regional-worlds-crop",
        start: MAP.finished,
        caption: "Cutting a regional world: the crop round the Red Hills, with its size, zoom and latitudes.",
        action: [
            ...worldTool("worldCut"),
            { do: "set", field: 'input[name="regionalTargetWidth"]', value: 1600 },
            { do: "drag", from: [1040, 300], to: [1440, 740] },
        ],
        screenshot: { region: "studio" },
    },
];
