// Tutorial page 8: the world above. Adds the Aerial map, remakes its islands larger, warms them
// and draws an island by hand. The world's land, below and above, is finished here.

/** The island drawn by hand, in the open sky off the west coast, clockwise from the west. */
const ISLAND = [
    [240, 1330],
    [290, 1270],
    [370, 1265],
    [430, 1310],
    [420, 1380],
    [360, 1430],
    [280, 1410],
];

/** Off the top of the map, where a right-click finishes a mask. */
const FINISH_AT = [1000, -60];

/** The new island and the sky round it. */
const AROUND = [120, 1160, 620, 1520];

const DIALOG = "dialog.fwmb-overlay-modal[open]";
const PANEL = '[data-region="context"]';
const INSPECTOR = "dialog.fwmb-inspector[open]";

export default {
    number: 8,
    chapter: 1,
    slug: "the-world-above",
    title: "The world above",
    start: "07-the-world-below",
    goal: "Add an Aerial map of floating islands, make them larger and warmer, and draw an island of your own.",
    intro: "The **Aerial map** shows islands floating above the world, over a sea of cloud. They have hills, rivers and forests like any other land. Like the Underground map, it is optional.",
    narration: "And is there a world above your world? Let's add some floating islands. Once again, you can skip this part if you don't need them.",

    steps: [
        {
            id: "add",
            title: "Add the Aerial map",
            instruction: "Click **+** at the end of the layer switcher, choose **Aerial map**, and click **Add map**.",
            action: [
                { do: "click", target: ".fwmb-layers > .fwmb-layer--add", label: "+ in the layer switcher" },
                { do: "waitForDialog" },
                { do: "click", target: `${DIALOG} label:has(input[name="kind"][value="aerial"])`, label: "Aerial map" },
                { do: "click", target: `${DIALOG} [data-overlay-action="add"]`, label: "Add map" },
                { do: "settle" },
                { do: "camera", view: "fit" },
            ],
            screenshot: { name: "islands", region: "studio" },
            caption: "The new Aerial map, with the world below showing through the cloud.",
            note: "A world has one Aerial map, so **+** won't offer another.",
            narration: "Click the plus again. This time, choose Aerial map, and click Add map. There are our islands, floating over the clouds, with the world just visible below.",
            pause: 4,
        },
        {
            id: "remake",
            title: "Make the islands larger",
            instruction: "In **Map setup**, set **Island spacing** to `700` km and **Island size** to `120` km. Click **Remake islands…**, then **Remake islands** in the dialogue.",
            action: [
                { do: "set", field: `${PANEL} input[name="aerial.spacingKm"]`, value: 700, label: "Island spacing" },
                { do: "set", field: `${PANEL} input[name="aerial.sizeKm"]`, value: 120, label: "Island size" },
                { do: "click", target: { role: "button", name: "Remake islands…" }, label: "Remake islands…" },
                { do: "dialog", button: "Remake islands" },
                { do: "settle" },
            ],
            screenshot: { name: "larger", region: { map: [0, 0, 2000, 1600] }, mapOnly: true },
            caption: "Fewer, larger islands.",
            narration: "Let's have fewer islands, but larger ones. Set the spacing to 700 kilometres, and the size to 120, then click Remake islands.",
            pause: 4,
        },
        {
            id: "warmth",
            title: "Warm them up",
            instruction: "The islands take their climate from the land below, and are colder because they are so high. Drag **Warmth** to `0.25`: grass grows on the bare, cold heights. It works at once, so there is nothing to remake.",
            action: [
                { do: "set", field: `${PANEL} input[name="aerial.warmth"]`, value: 0.25, label: "Warmth" },
                { do: "settle" },
            ],
            screenshot: { name: "warmer", region: { map: [0, 0, 2000, 1600] }, mapOnly: true },
            caption: "The same islands, with Warmth raised.",
            narration: "It's cold up there, so the highest ground is bare. Raise Warmth to nought point two five, and grass grows there instead.",
            pause: 3,
        },
        {
            id: "draw",
            title: "Draw an island",
            instruction: "Each island is a land mask, like the ones you drew on page 2. Choose **Draw** on the bar, with **Makes** set to **Land**. Click points round an island in the open sky off the west coast, then right-click to finish. In the inspector, type `Highmere` in **Name** and press Enter.",
            action: [
                { do: "mode", action: "setMaskMode", mode: "draw", label: "Draw" },
                { do: "set", field: 'select[name="sceneMode"]', value: "addMask", valueLabel: "Land", label: "Makes" },
                { do: "shape", points: ISLAND, finishAt: FINISH_AT, fitAfterFirst: true, label: `Click round the outline of the island (${ISLAND.length} points), then right-click to finish it.` },
                { do: "set", field: `${INSPECTOR} input[name="maskName"]`, value: "Highmere", commit: "Enter", label: "Name" },
                { do: "settle" },
            ],
            screenshot: { name: "highmere", region: { map: AROUND }, mapOnly: true },
            caption: "Highmere, an island drawn by hand.",
            note: "**Move** and **Resize** work on every island, including the ones the module made.",
            narration: "And you can draw your own. Each island is a land mask, just like the ones we drew at the start. Choose Draw, click round an island off the west coast, and right-click to finish. Name it Highmere.",
            pause: 4,
        },
        {
            id: "save",
            title: "See the sky, and save",
            instruction: "Click **Stop drawing** at the foot of the panel and close the inspector. Under **Next**, click **Terrain ▸** to see the islands without their outlines. Then click **Save world**.",
            action: [
                { do: "click", target: { role: "button", name: "Stop drawing" }, label: "Stop drawing" },
                { do: "click", target: `${INSPECTOR} .fwmb-overlay-close`, label: "Close on the inspector" },
                { do: "tool", tool: "terrain", label: "Terrain" },
                { do: "settle" },
                { do: "camera", view: "fit" },
                { do: "click", target: '[data-action="saveMap"]', label: "Save world" },
                { do: "expect", check: (studio) => !studio.isDirty || "the world was not saved", within: 60000 },
            ],
            screenshot: { name: "map", region: { map: [0, 0, 2000, 1600] }, mapOnly: true },
            caption: "The tutorial's Aerial map at the end of this page.",
            narration: "Stop drawing, close the inspector, and save the world. That's the land finished, from the caverns to the clouds. In the next chapter, we're going to find out who lives there.",
            pause: 4,
        },
    ],

    whatYouSee: "The layer switcher holds four maps: **Surface map**, **Geology map**, **Underground 1** and **Aerial map**. Large islands float over the cloud, with Highmere by itself off the west coast.",
    foundry: "Everything on this page is the same in Foundry. When you export, the Aerial map can have a scene of its own.",
    onYourOwn: "The other tools work on the islands as they do on the ground: sculpt their hills in **Terrain**, paint them in **Biomes**, and add rivers in **Rivers and faults**. Each island the module makes is tied to a place on the ground by a **sky anchor**, which you can move in [[Links]]. See [[Aerial map]].",
    related: ["Aerial map", "Maps and layers", "Links"],
};
