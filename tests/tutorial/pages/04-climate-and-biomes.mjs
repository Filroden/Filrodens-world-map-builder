// Tutorial page 4: climate and biomes. Reads the climate at a point, adds a custom biome
// (Moorland) with a rule that places it on cool, dry uplands, and paints it on the ridge raised on
// page 3. The climate settings stay at their defaults, which are P0JBVA's.

/** Three short strokes along the crest of the ridge raised on page 3, painted with moorland. */
const DABS = [
    [
        [1546, 1044],
        [1550, 1056],
        [1554, 1066],
    ],
    [
        [1560, 1088],
        [1563, 1098],
        [1565, 1108],
    ],
    [
        [1566, 1128],
        [1566, 1138],
        [1565, 1148],
    ],
];

/** The island and its sea, for the close-up. */
const ISLAND = [1400, 920, 1720, 1280];

/** A point in the dry north-east of the continent, read in the information bar. */
const UPLAND_POINT = [1000, 420];

/** The rule editor's handle for one edge of an axis of the first custom rule. */
function handle(axis, edge) {
    return `#fwmb-rule-custom-rows .fwmb-rule-axis:has(.fwmb-rule-axis-label:text-is("${axis}")) .fwmb-rule-handle >> nth=${edge}`;
}

export default {
    number: 4,
    chapter: 1,
    slug: "climate-and-biomes",
    title: "Climate and biomes",
    start: "03-shaping-the-land",
    goal: "See how the biomes are worked out from the climate, add a biome of your own with a rule for where it grows, and paint it by hand.",
    intro: `The module works out a biome for every point of the map from four things: its height, how wet it is, how warm it is, and the latitude. Moisture follows the prevailing winds, so mountains cast rain shadows; temperature falls with latitude and with height. The **Climate** tool sets the climate these come from, **World › Biomes** lists the world's biomes and lets you add your own, and the **Biomes** tool paints them on the map.`,
    narration: "Next, biomes: how they're worked out, how to add one of our own with a rule so it appears automatically, and how to paint it by hand where it wouldn't normally appear.",

    steps: [
        {
            id: "climate",
            title: "Open Climate",
            instruction: "On the Surface map, click **Climate** on the rail, the third tool in the **Shape** group. **Temperature** and **Moisture** hold the settings the biomes are worked out from: how warm and how wet the whole world is, the season, how fast it cools with height and when water freezes. The tutorial's world keeps them as they are.",
            action: { do: "tool", tool: "climate", label: "Climate" },
            screenshot: { name: "climate", region: "studio" },
            caption: "The Climate tool, with its Temperature and Moisture sections.",
            narration: "Open the Climate tool, the third on the rail. This is where you set how warm and how wet the world is. We'll keep these settings as they are.",
            pause: 3,
        },
        {
            id: "read",
            title: "Read the climate",
            instruction: "Point at the land in the north-east of the continent. The information bar at the top left of the map shows the point's height above sea level (the **datum**), its **Moist**ure and **Temp**erature, each as a percentage, and the **Biome** they give: here, high, very dry, warm ground, so desert. Move around to see how they change: the land is cooler further north and higher up, and drier in the lee of hills.",
            action: { do: "hover", at: UPLAND_POINT, label: "Point at the north-east of the continent." },
            screenshot: { name: "read", region: { selector: ".fwmb-canvas-readout" }, pointer: UPLAND_POINT, pad: 6 },
            caption: "The information bar reads the point under the pointer.",
            narration: "Hover your mouse over the map. The information bar reads that point and shows you its elevation, moisture, temperature and biome.",
        },
        {
            id: "world-biomes",
            title: "Open the world's biomes",
            instruction: "Biomes are shared by every map in the world, so they are listed with the world's settings. Choose **World** in the layer switcher, then **Biomes** on the rail. The table lists each biome with its colour, where it can lie, and the numbers that say how its land is farmed and crossed.",
            action: [
                { do: "click", target: ".fwmb-layers > .fwmb-layer--world", label: "World in the layer switcher" },
                { do: "tool", tool: "worldBiomes", label: "Biomes" },
            ],
            screenshot: { name: "world-biomes", region: "studio" },
            caption: "World › Biomes: the biomes every map in the world shares.",
            narration: "Biomes are shared by every map in the world, so you'll find them with the world's settings. Choose World in the layer switcher, then Biomes on the rail.",
            pause: 3,
        },
        {
            id: "add-biome",
            title: "Add a biome of your own",
            instruction: "Click **Add a biome** at the top of the **Surface biomes** table. The new biome opens in the inspector on the right: change its **Name** to `Moorland` and press Enter, and set its **Colour** to `#8c7a8a` (a heather mauve). Leave **Placement** at **Land only** and **Behaves like** at **The biome beneath**. It has no rules yet, so it only appears where you paint it.",
            action: [
                { do: "click", target: '[data-region="context"] [data-action="addCustomBiome"]', label: "Add a biome" },
                { do: "set", field: 'dialog.fwmb-inspector[open] input[name="biomeName"]', value: "Moorland", commit: "Enter", label: "Name" },
                { do: "set", field: 'dialog.fwmb-inspector[open] input[name="biomeColor"]', value: "#8c7a8a", label: "Colour" },
                { do: "expect", check: (studio) => (studio.uiState.customBiomes ?? []).some((biome) => biome.name === "Moorland" && biome.color.join() === "140,122,138") || "no heather-coloured Moorland biome", within: 30000 },
            ],
            screenshot: { name: "custom-biome", region: "inspector" },
            caption: "Moorland in the inspector.",
            note: "**Behaves like** says how towns and travellers treat the land. **The biome beneath** treats moorland as whatever the climate would give there. **Own numbers** gives it numbers of its own instead.",
            narration: "Click Add a biome, at the top of the Surface biomes table. It opens in the inspector: call it Moorland and give it a heather colour. It has no rules yet, so it only appears where we paint it.",
        },
        {
            id: "rule",
            title: "Give it a rule",
            instruction: `Click **Rule editor…** above the table, then **+ Add rule** on Moorland's row. A rule has three tracks: **Elevation**, as a height above or below sea level, and **Moisture** and **Temperature**, from 0 to 1 (the information bar's 58% is 0.58 here). The biome appears wherever a point falls inside all three ranges. Click **Upland** under the **Elevation** track, then drag the right-hand handle of **Moisture** to 0.45 and the right-hand handle of **Temperature** to 0.50: moorland grows on cool, fairly dry uplands.`,
            action: [
                { do: "click", target: '[data-region="context"] [data-action="openBiomeRuleEditor"]', label: "Rule editor…" },
                { do: "waitForDialog" },
                { do: "click", target: { role: "button", name: "+ Add rule" }, label: "+ Add rule" },
                { do: "click", target: "#fwmb-rule-custom-rows .fwmb-rule-zone-chip >> text=Upland", label: "Upland" },
                { do: "slide", handle: handle("Moisture", 1), to: 0.45, label: "Drag Moisture's right-hand handle to 0.45." },
                { do: "slide", handle: handle("Temperature", 1), to: 0.5, label: "Drag Temperature's right-hand handle to 0.50." },
                {
                    do: "expect",
                    check: () => {
                        const chips = [...document.querySelectorAll("#fwmb-rule-custom-rows .fwmb-rule-chip")].map((chip) => chip.textContent.trim());
                        return chips.join(" | ") === "1.6 to 3.3 km | 0.00 to 0.45 | 0.00 to 0.50" || `the rule's ranges are ${chips.join(" | ")}`;
                    },
                },
            ],
            settle: false,
            screenshot: { name: "rule", region: "dialog", pad: 8 },
            caption: "Moorland's rule: uplands, moisture up to 0.45, temperature up to 0.50.",
            note: "Rules run from the top: the first whose ranges all match a point wins, and the built-in biomes, listed below yours, catch every point no rule matches.",
            narration: "Open the Rule editor and add a rule for Moorland. Choose the Upland band for elevation, then drag moisture and temperature down to cool, fairly dry ground.",
            pause: 4,
        },
        {
            id: "accept",
            title: "Accept",
            instruction: "Click **Accept**. The biomes are worked out again. Choose **Surface map** in the layer switcher, then **Biomes** on its rail, the fourth tool: moorland now covers the cool, dry uplands in the north of the continent.",
            action: [
                { do: "dialog", button: "Accept" },
                { do: "settle" },
                { do: "click", target: '.fwmb-layers .fwmb-layer[aria-label^="Surface map"]', label: "Surface map in the layer switcher" },
                { do: "tool", tool: "biomes", label: "Biomes" },
            ],
            screenshot: { name: "moorland", region: { map: [400, 0, 1500, 800] }, mapOnly: true },
            caption: "Moorland on the northern uplands.",
            narration: "Click Accept, then go back to the Surface map and open its Biomes tool, the fourth on the rail. Moorland now grows across the cool uplands.",
            pause: 4,
        },
        {
            id: "paint",
            title: "Paint moorland",
            instruction: "Now paint it where the rule does not reach. Click **Start painting**, choose **Moorland** in **Select biome** on the bar, and set **Size** to `10` px. Zoom in on the island to the east and paint a few short strokes along the top of the ridge you raised on page 3.",
            action: [
                { do: "click", target: { role: "button", name: "Start painting" }, label: "Start painting" },
                { do: "set", field: 'select[name="brushBiome"]', value: "Moorland", label: "Select biome" },
                { do: "set", field: 'input[name="brushSize"]', value: 10, label: "Size" },
                { do: "zoom", at: [1560, 1100], notches: 10, label: "Scroll over the island to zoom in on it." },
                ...DABS.map((path) => ({ do: "brush", path, label: "Paint a short stroke along the ridge's crest." })),
            ],
            screenshot: { name: "painted", region: { map: ISLAND }, mapOnly: true },
            caption: "Moorland painted on the crest of the island's ridge.",
            note: "The biome brush paints its whole circle at once and only where a biome's placement allows: a land biome only on land. **Erase** on the bar takes a painted biome away again.",
            narration: "Next we'll paint the biome by hand. Click Start painting and choose Moorland from the bar. Paint a few short strokes along the top of the ridge on the eastern island.",
            camera: { zoom: 3, centre: [1560, 1100] },
            pause: 4,
        },
        {
            id: "stop",
            title: "Stop painting",
            instruction: "Click **Stop painting**, then **Save world**.",
            action: [
                { do: "click", target: { role: "button", name: "Stop painting" }, label: "Stop painting" },
                { do: "click", target: '[data-action="saveMap"]', label: "Save world" },
                { do: "expect", check: (studio) => !studio.isDirty || "the world was not saved", within: 60000 },
            ],
            narration: "Stop painting and save. Next, we're going to add some rivers.",
        },
    ],

    whatYouSee: "Mauve moorland on the cool, dry uplands in the north of the continent, and along the ridge of the island to the east. The rest of the map's biomes are as they were.",
    foundry: "Everything on this page is the same in Foundry.",
    onYourOwn: `Settle the climate before you add your own biomes: **Global temperature** and **Global moisture** move every biome at once, and a custom biome's rule is matched against them. Use **Preview rule coverage**, in the **Biomes** tool, to see where your map still falls back on the built-in biomes. See [[Biomes]] for the rule editor in full.`,
    related: ["Climate", "Biomes", "Terrain"],
};
