// The World setup page: the world's frame, with its unit set to miles.
import { MAP, worldTool } from "./_common.mjs";

export default [
    {
        slug: "world-setup-panel",
        start: MAP.finished,
        caption: "World setup, with the unit set to miles and the smaller unit to yards.",
        action: [
            ...worldTool("worldSetup"),
            { do: "set", field: 'input[name="mapUnitName"]', value: "miles" },
            { do: "set", field: 'input[name="mapUnitKmField"]', value: 1.609 },
            { do: "set", field: 'input[name="mapSmallUnitName"]', value: "yards" },
            { do: "set", field: 'input[name="mapSmallUnitPerField"]', value: 1760 },
        ],
        screenshot: { region: "panel" },
    },
];
