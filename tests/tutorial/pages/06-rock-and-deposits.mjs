// Tutorial page 6: rock and deposits. Brings the Geology map up to date with the finished land,
// reads it, paints granite along the ridge raised on page 3 and places a deposit of gems in it.

/** The rift drawn on page 5, whose floor is volcanic rock, and a point in it to read. */
const SOUTH = [620, 1340, 1300, 1600];
const RIFT_POINT = [880, 1500];

/** Along the ridge raised on page 3, north to south. */
const RIDGE = [
    [1542, 1034],
    [1552, 1058],
    [1560, 1082],
    [1566, 1106],
    [1568, 1130],
    [1564, 1154],
];

/** The gems, in the middle of the painted granite. */
const LODE = [1564, 1098];

/** The island and its sea, for the close-ups. */
const ISLAND = [1400, 920, 1720, 1280];

const PANEL = '[data-region="context"]';
const INSPECTOR = "dialog.fwmb-inspector[open]";

export default {
    number: 6,
    chapter: 1,
    slug: "rock-and-deposits",
    title: "Rock and deposits",
    start: "05-rivers-and-faults",
    goal: "Bring the Geology map up to date with your finished land, see what lies beneath it, and add rock and a deposit of your own.",
    intro: "The **Geology map** shows the rock at the surface of the world, and the ore, stone, gems and salt in it. It is worth a look before you add any peoples: they dig their mines where there is something to find, and carve underground towns where the rock suits them.",
    narration: "Every world has a Geology map, showing its rock and what can be dug out of it. It matters later on, because your peoples will put their mines where there's something worth digging for.",

    steps: [
        {
            id: "refresh",
            title: "Bring it up to date",
            instruction: "Choose **Geology map** in the layer switcher. It has no rock yet, only a faint view of the Surface map: it was made on page 1, when the world was all ocean, and it stays as it was made until you refresh it. That is why it is marked **Out of date**. In **Map setup**, click **Refresh from surface…**, then **Refresh from surface** in the dialogue. Its rock and deposits are made from the land as it is now.",
            action: [
                { do: "click", target: '.fwmb-layers .fwmb-layer[aria-label^="Geology map"]', label: "Geology map in the layer switcher" },
                { do: "tool", tool: "geologySetup", label: "Map setup" },
                { do: "click", target: { role: "button", name: "Refresh from surface…" }, label: "Refresh from surface…" },
                { do: "dialog", button: "Refresh from surface" },
                { do: "settle" },
                { do: "camera", view: "fit" },
            ],
            screenshot: { name: "map", region: "studio" },
            caption: "The Geology map, up to date with the land.",
            note: "Only the Geology map needed this. Rivers, climate and biomes follow the land by themselves.",
            narration: "Choose the Geology map in the layer switcher. There's no rock on it yet, because it was made back at the start, when our world was all ocean. That's what its orange mark is telling us. Click Refresh from surface, and confirm. Now it has rock to match the land we've made.",
            pause: 4,
        },
        {
            id: "read",
            title: "Read the rock",
            instruction: "Each colour is a kind of rock, and the panel says how much of the land each covers. The symbols are deposits, with most in the mountains. Zoom in on the south of the continent: the red-brown band is volcanic rock, brought up by the rift you drew. Point at it, and the information bar names the rock.",
            action: [
                { do: "zoom", at: [960, 1470], notches: 6, label: "Zoom in on the south of the continent." },
                { do: "hover", at: RIFT_POINT, label: "Point at the volcanic rock along the rift." },
            ],
            screenshot: { name: "rift", region: { map: SOUTH }, mapOnly: true },
            caption: "Volcanic rock along the rift.",
            narration: "Each colour is a kind of rock, and the symbols are deposits of ore, stone, gems and salt. Zoom in on the south, and you'll see a band of volcanic rock, brought up by the rift we drew. The module works all this out from the land.",
            pause: 4,
        },
        {
            id: "paint",
            title: "Paint granite",
            instruction: "You can change the rock by hand. Click **Rock and deposits** on the rail, then choose **Paint** on the bar. Set **Size** to `30` px and **Rock** to **Granite**. Click **Reset view**, zoom in on the island to the east, and drag along the ridge you raised on page 3.",
            action: [
                { do: "tool", tool: "geologyRock", label: "Rock and deposits" },
                { do: "mode", action: "setGeologyMode", mode: "paint", label: "Paint" },
                { do: "set", field: '[data-region="editToolbar"] input[name="brushSize"]', value: 30, label: "Size" },
                { do: "set", field: '[data-region="editToolbar"] select[name="geologyRock"]', value: "granite", valueLabel: "Granite", label: "Rock" },
                { do: "camera", view: "fit" },
                { do: "zoom", at: [1560, 1100], notches: 10, label: "Scroll over the island to zoom in on it." },
                { do: "brush", path: RIDGE, label: "Drag along the ridge to paint granite." },
            ],
            screenshot: { name: "granite", region: { map: ISLAND }, mapOnly: true },
            caption: "Granite painted along the island's ridge.",
            note: "**Erase** puts back the rock the module made. What you paint is kept when the map is refreshed.",
            narration: "You can change the rock yourself. Open Rock and deposits, choose Paint, and pick granite. Then zoom in on the island to the east, and drag along the ridge we raised earlier.",
            camera: { zoom: 3, centre: [1560, 1100] },
            pause: 4,
        },
        {
            id: "deposit",
            title: "Place a deposit",
            instruction: "Choose **Place** on the bar and **Gems** in **Deposit type**, then click in the middle of the granite. The deposit opens in the inspector: type `Heartstone lode` in **Name**, press Enter, and drag **Richness** to the right, to `0.9`. Click **Focus view** to bring the deposit back to the middle of the map, now that the inspector has narrowed it.",
            action: [
                { do: "mode", action: "setGeologyMode", mode: "place", label: "Place" },
                { do: "set", field: '[data-region="editToolbar"] select[name="geologyDeposit"]', value: "gems", valueLabel: "Gems", label: "Deposit type" },
                { do: "mapClick", at: LODE, label: "Click in the middle of the granite." },
                { do: "set", field: `${INSPECTOR} input[name="depositName"]`, value: "Heartstone lode", commit: "Enter", label: "Name" },
                { do: "set", field: `${INSPECTOR} input[name="depositRichness"]`, value: 0.9, label: "Richness" },
                { do: "click", target: `${INSPECTOR} >> text="Focus view"`, label: "Focus view" },
                { do: "settle" },
                { do: "expect", check: (_studio, panel) => document.querySelector(panel).innerText.includes("Heartstone lode") || "the deposit is not listed", args: PANEL, within: 10000 },
            ],
            screenshot: { name: "deposit", region: "studio" },
            caption: "Heartstone lode, a rich deposit of gems, in the inspector.",
            note: "You can also open, name, hide or remove any deposit the module made: choose **Select** on the bar and click it.",
            narration: "Now for something worth finding. Choose Place, set the type to Gems, and click in the middle of the granite. Name it Heartstone lode, and make it rich. Focus view brings it back to the middle of the map.",
            pause: 4,
        },
        {
            id: "save",
            title: "Stop and save",
            instruction: "Choose **Select** on the bar, close the inspector, click **Reset view**, and click **Save world**.",
            action: [
                { do: "mode", action: "setGeologyMode", mode: "select", label: "Select" },
                { do: "click", target: `${INSPECTOR} .fwmb-overlay-close`, label: "Close on the inspector" },
                { do: "camera", view: "fit" },
                { do: "click", target: '[data-action="saveMap"]', label: "Save world" },
                { do: "expect", check: (studio) => !studio.isDirty || "the world was not saved", within: 60000 },
            ],
            narration: "Close the inspector and save the world. Next, we're going to go deeper, and make a world below.",
        },
    ],

    whatYouSee: "The Geology map no longer has an orange mark. There is volcanic rock along the rift in the south, and a line of granite down the island to the east, with a rich deposit of gems in the middle of it.",
    foundry: "Everything on this page is the same in Foundry, except that the Geology map doesn't become a scene of its own when you export.",
    onYourOwn: "Leave the rock alone unless you have a reason to change it: what the module makes already suits your land. Change it for a story, such as the only silver mine in the kingdom, and do it before you add your peoples. **World › Rocks and deposits** lets you add kinds of your own, such as mithril or dragon bone. See [[Geology]].",
    related: ["Geology", "Maps and layers", "Peoples and realms"],
};
