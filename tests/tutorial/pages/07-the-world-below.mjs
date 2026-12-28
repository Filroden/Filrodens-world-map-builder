// Tutorial page 7: the world below. Adds an Underground map, remakes its caverns larger and
// further apart, draws a hall beneath the deposit placed on page 6 and paints its floor.

/** The hall beneath Heartstone lode (page 6), clockwise from the north west. */
const HALL = [
    [1546, 1072],
    [1566, 1064],
    [1584, 1076],
    [1590, 1098],
    [1580, 1120],
    [1560, 1128],
    [1542, 1116],
    [1536, 1094],
];

/** An empty point beside the hall, to right-click and finish it. */
const FINISH_AT = [1610, 1145];

/** A strip across the middle of the hall, to paint. */
const FLOOR = [
    [1546, 1086],
    [1562, 1078],
    [1578, 1092],
    [1570, 1108],
    [1552, 1106],
];

/** Close-ups of a stretch of caverns in the north, and of the hall and its neighbours. */
const NORTH = [500, 100, 1300, 740];
const AROUND = [1450, 1000, 1680, 1175];

const DIALOG = "dialog.fwmb-overlay-modal[open]";
const PANEL = '[data-region="context"]';
const INSPECTOR = "dialog.fwmb-inspector[open]";

export default {
    number: 7,
    chapter: 1,
    slug: "the-world-below",
    title: "The world below",
    start: "06-rock-and-deposits",
    goal: "Add an Underground map to your world, make its caverns larger, and carve a hall of your own beneath the gems you placed.",
    intro: "An **Underground map** shows a band of rock beneath the Surface map, with its caverns, tunnels and dark lakes. It is made from the land above, so the two always line up. It is optional: skip this page if your world has nothing beneath it.",
    narration: "Is there a world beneath your world? If you'd like one, this is how to add it. If you don't need one, you can skip this part.",

    steps: [
        {
            id: "add",
            title: "Add an Underground map",
            instruction: "Click **+** at the end of the layer switcher. **Underground map** is already chosen. The diagram shows how deep its band of rock lies, from 0.5 to 2 km down. Leave it as it is, and click **Add map**.",
            action: [
                { do: "click", target: ".fwmb-layers > .fwmb-layer--add", label: "+ in the layer switcher" },
                { do: "waitForDialog" },
                { do: "click", target: `${DIALOG} label:has(input[name="kind"][value="underground"])`, label: "Underground map" },
            ],
            screenshot: { name: "add-map", region: "dialog" },
            caption: "Adding an Underground map, with its band in the diagram.",
            note: "A world can have up to 16 Underground maps, one below another.",
            narration: "Click the plus at the end of the layer switcher. Underground map is already chosen, and the diagram shows how deep it lies. Leave it as it is, and click Add map.",
            pause: 3,
        },
        {
            id: "caverns",
            title: "Look around",
            instruction: "The caverns are made at once, and the new map opens. The pale lines are tunnels, and the caverns lie along them. This is a large world, so they look small: scroll to zoom in, then click **Reset view**.",
            action: [
                { do: "click", target: `${DIALOG} [data-overlay-action="add"]`, label: "Add map" },
                { do: "settle" },
                { do: "camera", view: "fit" },
            ],
            screenshot: { name: "caverns", region: "studio" },
            caption: "The new Underground map, with its caverns and tunnels.",
            narration: "Here it is. The pale lines are tunnels, and the caverns lie along them. The land above shows faintly, so you always know where you are.",
            pause: 4,
        },
        {
            id: "remake",
            title: "Make the caverns larger",
            instruction: "In **Map setup**, set **Cavern spacing** to `200` km and **Cavern size** to `12` km. Click **Remake caverns…**, then **Remake caverns** in the dialogue. There are fewer caverns now, and each is large enough for a town.",
            action: [
                { do: "set", field: `${PANEL} input[name="underground.spacingKm"]`, value: 200, label: "Cavern spacing" },
                { do: "set", field: `${PANEL} input[name="underground.sizeKm"]`, value: 12, label: "Cavern size" },
                { do: "click", target: `${PANEL} [data-action="remakeCaverns"]`, label: "Remake caverns…" },
                { do: "dialog", button: "Remake caverns" },
                { do: "settle" },
            ],
            screenshot: { name: "larger", region: { map: NORTH }, mapOnly: true },
            caption: "Fewer, larger caverns in the north of the continent.",
            narration: "They're a little small for a world this size. Set the spacing to 200 kilometres, and the size to 12, then click Remake caverns. Now we have fewer caverns, with room for a town in each.",
            pause: 4,
        },
        {
            id: "draw",
            title: "Carve a hall",
            instruction: "Click **Caverns** on the rail, and choose **Draw** on the bar. Zoom in on the island in the east. Click points round the hall you want, beneath the ridge where you placed the gems, then right-click to finish. It opens in the inspector: type `Heartstone Hall` in **Name** and press Enter, set **Water** to **Dry**, and click **Focus view**.",
            action: [
                { do: "tool", tool: "undergroundCaverns", label: "Caverns" },
                { do: "mode", action: "setCavernMode", mode: "draw", label: "Draw" },
                { do: "zoom", at: [1564, 1098], notches: 10, label: "Scroll over the island to zoom in on it." },
                { do: "shape", points: HALL, finishAt: FINISH_AT, label: `Click round the outline of the hall (${HALL.length} points), then right-click to finish it.` },
                { do: "set", field: `${INSPECTOR} input[name="cavernName"]`, value: "Heartstone Hall", commit: "Enter", label: "Name" },
                { do: "set", field: `${INSPECTOR} select[name="cavernWater"]`, value: "dry", valueLabel: "Dry", label: "Water" },
                { do: "click", target: `${INSPECTOR} >> text="Focus view"`, label: "Focus view" },
                { do: "settle" },
            ],
            screenshot: { name: "hall", region: "studio" },
            caption: "Heartstone Hall, drawn by hand and set to stay dry.",
            note: "You can also draw a cavern in one stroke, by dragging round it. **Select** lets you reshape any cavern by its points, and **Water** can give it a dark lake instead.",
            narration: "You can carve caverns of your own too. Open the Caverns tool and choose Draw. We'll put a great hall right beneath the gems we placed. Click round its outline, and right-click to finish. Call it Heartstone Hall, and set its water to Dry.",
            pause: 4,
        },
        {
            id: "paint",
            title: "Paint its floor",
            instruction: "Click **Biomes** on the rail, then **Start painting**. Choose **Glowcap forest** in **Select biome** on the bar, and drag across the hall.",
            action: [
                { do: "tool", tool: "undergroundBiomes", label: "Biomes" },
                { do: "click", target: { role: "button", name: "Start painting" }, label: "Start painting" },
                { do: "set", field: '[data-region="editToolbar"] select[name="undergroundBrushBiome"]', value: "glowcapForest", valueLabel: "Glowcap forest", label: "Select biome" },
                { do: "brush", path: FLOOR, label: "Drag across the hall to paint its floor." },
            ],
            screenshot: { name: "glowcaps", region: { map: AROUND }, mapOnly: true },
            caption: "Glowcap forest across the floor of Heartstone Hall.",
            narration: "Now give it something to grow. Open Biomes, choose Glowcap forest, and paint it across the floor.",
            pause: 4,
        },
        {
            id: "save",
            title: "Stop and save",
            instruction: "Click **Stop painting** at the foot of the panel, click **Reset view**, and click **Save world**.",
            action: [
                { do: "click", target: { role: "button", name: "Stop painting" }, label: "Stop painting" },
                { do: "camera", view: "fit" },
                { do: "click", target: '[data-action="saveMap"]', label: "Save world" },
                { do: "expect", check: (studio) => !studio.isDirty || "the world was not saved", within: 60000 },
            ],
            narration: "Stop painting, and save the world. From the depths, we're going up into the sky.",
        },
    ],

    whatYouSee: "The layer switcher now holds **Underground 1** beside the Geology map. The map shows large caverns joined by tunnels, and Heartstone Hall on the island in the east, with its floor of glowcaps.",
    foundry: "Everything on this page is the same in Foundry. When you export, each Underground map can have a scene of its own.",
    onYourOwn: "Nobody lives here yet: you'll settle this map in the next chapter, with the peoples who live below. If you want your hall joined to the other caverns, draw its tunnels in **Routes and pins**. Try **Water level** in the **Caverns** tool to drown the deepest places. If you reshape the land later, this map is marked **Out of date**, and **Refresh from surface…** remakes it, keeping what you drew. See [[Underground map]].",
    related: ["Underground map", "Maps and layers", "Biomes"],
};
