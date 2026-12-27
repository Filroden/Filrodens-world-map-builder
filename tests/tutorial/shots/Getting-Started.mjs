// The Getting Started page: the studio on a new world, its Surface map's Map setup open.
export default [
    {
        slug: "getting-started-studio",
        start: null,
        action: [
            { do: "click", target: '[data-action="newWorld"]' },
            { do: "settle" },
            { do: "click", target: { role: "button", name: "Create world" } },
            { do: "settle" },
            { do: "click", target: '[data-action="makeSurfaceMap"], [data-region="context"] button:has-text("Make the Surface map")' },
            { do: "settle" },
            { do: "set", field: 'input[name="terrainSeed"]', value: "P0JBVA" },
            { do: "click", target: '[data-action="makeSurfaceMap"]' },
            { do: "settle" },
            { do: "tool", tool: "terrain" },
        ],
        caption: "The studio on a new map. Next, at the foot of the panel, leads to the next tool.",
        screenshot: { region: "studio" },
    },
];
