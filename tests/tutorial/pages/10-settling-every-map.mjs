// Tutorial page 10: settling every map. Places the two surface peoples' homelands and runs Peoples
// and realms on the Surface map, then has Update all make the first run of the Underground and
// Aerial maps. The rest of the chapter edits and adds to what these runs make.

/** Where each surface people starts: the uplands south-east of the snowy peaks, and the southern forests. */
const HILLFOLK_HOME = [950, 330];
const VALEFOLK_HOME = [850, 1050];

const DIALOG = "dialog.fwmb-overlay-modal[open]";
const PANEL = '[data-region="context"]';
const LAYER = (name) => `.fwmb-layers .fwmb-layer[aria-label^="${name}"]`;

/** How long a run may take on a slow computer. */
const RUN_MS = 600000;

/** A people's row in the Homelands section, by its name: its Place button. */
const placeButton = (name) => `${PANEL} .fwmb-homeland-culture:has(.fwmb-name:text-is("${name}")) [data-action="placeHomeland"]`;

export default {
    number: 10,
    chapter: 2,
    slug: "settling-every-map",
    title: "Settling every map",
    start: "09-peoples-and-ages",
    goal: "Let Peoples and realms fill the Surface map with towns, roads and realms, then settle the caverns and the islands too.",
    intro: `**Peoples and realms** works out where people could live, from the land, climate, rivers and coast you made. Then it places their towns and castles, joins them with roads and sea lanes, and divides the land into realms, all of them named.

Everything it makes is ordinary map content, so you can change any of it afterwards. The next two pages do just that.`,
    narration: "The land is ready, and so are its peoples. Now let's bring them together, and fill every map with towns, roads and realms.",

    steps: [
        {
            id: "open",
            title: "Open Peoples and realms",
            instruction: "Click **Surface map** in the layer switcher, then **Peoples and realms** on the rail.",
            action: [
                { do: "click", target: LAYER("Surface map"), label: "Surface map in the layer switcher" },
                { do: "tool", tool: "generate", label: "Peoples and realms" },
            ],
            narration: "Go back to the Surface map, and click Peoples and realms on the rail.",
        },
        {
            id: "homelands",
            title: "Place the homelands",
            instruction: `A people spreads out from its **homelands**. Under **Homelands**:

1. Click **Place** beside **Hillfolk**, then click the uplands in the north, south-east of the snowy peaks. Click **Done** on the bar.
2. Click **Place** beside **Valefolk**, then click the forests in the south of the continent. Click **Done**.

Leave the Deepfolk on **Auto**, which lets the module choose.`,
            action: [
                { do: "click", target: placeButton("Hillfolk"), label: "Place beside Hillfolk" },
                { do: "mapClick", at: HILLFOLK_HOME, label: "Click the uplands in the north, south-east of the snowy peaks." },
                { do: "click", target: '[data-action="stopWorldPick"]', label: "Done" },
                { do: "click", target: placeButton("Valefolk"), label: "Place beside Valefolk" },
                { do: "mapClick", at: VALEFOLK_HOME, label: "Click the forests in the south of the continent." },
                { do: "click", target: '[data-action="stopWorldPick"]', label: "Done" },
            ],
            screenshot: { name: "homelands", region: "studio" },
            caption: "The two homelands, marked in each people's colour.",
            note: "The Deepfolk are listed here because they also settle in the Surface map's rocky country. Each of their settlements there has a gate on a road.",
            narration: "Each people spreads out from a homeland. Click Place beside the Hillfolk, and click the uplands in the north, then click Done. Do the same for the Valefolk, in the southern forests. The rest can be left on Auto.",
            pause: 3,
        },
        {
            id: "generate",
            title: "Generate",
            instruction: "Click **Generate** at the top of the panel. The run grows the first age, then the present on top of it. It usually takes less than a minute, and longer on a slow computer.",
            action: [
                { do: "click", target: `${PANEL} [data-action="generateWorld"]`, label: "Generate" },
                { do: "settle" },
                { do: "expect", check: (studio) => (studio.modelRun && studio.layerSets.some((set) => set.name === "Political")) || "the run made no Political set", within: RUN_MS },
                { do: "camera", view: "fit" },
            ],
            screenshot: { name: "generated", region: "studio" },
            caption: "The Surface map after its run, with realms, towns and roads.",
            note: "Your realms may look very different from these. Moving a homeland by only a few pixels, or drawing a coast in a slightly different place, can change where every people settles, and where every border falls. That is expected. To see the same realms as the pictures, open the world in **Start from** on the next page.",
            narration: "Now click Generate. It grows the first age, then the present on top of it. And there we have it. Realms, towns, castles, roads and sea lanes, all with names. Don't worry if yours look very different. Moving a homeland by even a few pixels can change every realm.",
            pause: 5,
        },
        {
            id: "detail",
            title: "Choose the detail",
            instruction: "There is far more here than fits on one screen. In the map controls, click **Show**, then **Detail**, and choose **Province**. You see the realms, their duchies and the larger places. **World** shows less, and **Regional**, **Local** and **Everything** show more.",
            action: [
                { do: "click", target: '[data-layer-group="show"] > [data-action="toggleLayerMenu"]', label: "Show" },
                { do: "click", target: '[data-action="openShowPart"][data-show-part="detail"]', label: "Detail" },
                { do: "click", target: '[data-action="setDetailLevel"][data-detail-level="1"]', label: "Province" },
                { do: "key", key: "Escape", label: "Close the menu." },
            ],
            screenshot: { name: "province", region: { map: [0, 0, 2000, 1600] }, mapOnly: true },
            caption: "The Surface map at the Province detail level.",
            narration: "There's a lot here, so choose how much you want to see. Click Show, then Detail, and pick Province, for the realms, their duchies, and the larger places.",
            pause: 4,
        },
        {
            id: "results",
            title: "Read the results",
            instruction: "Scroll down the panel to **Results**. It counts everything the run made, from realms to ruins, and gives each people's share of the population. The invasion went well for the Hillfolk: about two in every three people are now theirs.",
            action: [
                { do: "openSection", section: "generateResults", label: "Results" },
                { do: "point", target: `${PANEL} details[data-section="generateResults"] summary`, label: "Results" },
            ],
            screenshot: { name: "results", region: { selector: `${PANEL} details[data-section="generateResults"]` }, pad: 8 },
            caption: "What the run made.",
            note: "Your numbers will differ from these if your realms do.",
            narration: "Scroll down to Results, to see what was made. The invasion went well for the Hillfolk. Two in every three people are now theirs. If your realms are different, your numbers will be too.",
            pause: 4,
        },
        {
            id: "update-all",
            title: "Settle the other maps",
            instruction: "The Underground and Aerial maps have runs of their own, and you can start both at once. Click **World** in the layer switcher, then **Update all…** on the rail. Under **Could also be generated**, tick **Underground map 1** and **Aerial map**.",
            action: [
                { do: "click", target: ".fwmb-layers > .fwmb-layer--world", label: "World in the layer switcher" },
                { do: "click", target: '.fwmb-rail-btn[data-tool="worldUpdateAll"]', label: "Update all… on the rail" },
                { do: "waitForDialog" },
                { do: "set", field: `${DIALOG} label:has-text("Underground map 1") input[name="updateAlso"]`, value: true, label: "Underground map 1" },
                { do: "set", field: `${DIALOG} label:has-text("Aerial map") input[name="updateAlso"]`, value: true, label: "Aerial map" },
            ],
            settle: false,
            screenshot: { name: "update-all", region: "dialog", pad: 8 },
            caption: "Update all, with the two maps ticked.",
            note: "**Update all…** is also how you bring every map up to date after you change the land or the peoples. It does them in the right order.",
            narration: "The caverns and the islands need settling too, and we can do both at once. Click World, then Update all on the rail. Tick the Underground map, and the Aerial map.",
            pause: 3,
        },
        {
            id: "run-both",
            title: "Run them",
            instruction: "Click **Update 2 maps**, and wait for both runs to finish.",
            action: [
                { do: "dialog", button: "Update 2 maps" },
                { do: "settle" },
            ],
            narration: "Then click Update 2 maps, and wait for them to finish.",
        },
        {
            id: "below",
            title: "See who lives below",
            instruction: "Click **Underground 1** in the layer switcher. The Deepfolk have realms of their own, with towns in the caverns and tunnels between them.",
            action: [
                { do: "click", target: LAYER("Underground"), label: "Underground 1 in the layer switcher" },
                { do: "settle" },
                { do: "expect", check: (studio) => studio.layerSets.some((set) => set.name === "Political") || "nobody lives below", within: RUN_MS },
                { do: "camera", view: "fit" },
            ],
            screenshot: { name: "underground", region: { map: [0, 0, 2000, 1600] }, mapOnly: true },
            caption: "The Deepfolk's realms, in the caverns.",
            narration: "Let's see how they got on. Click Underground 1. The Deepfolk have their own realms, spread through the caverns, with tunnels between them.",
            pause: 4,
        },
        {
            id: "above",
            title: "See who lives above",
            instruction: "Click **Aerial map**. The Skyfolk have settled the larger islands, joined by air lanes.",
            action: [
                { do: "click", target: LAYER("Aerial map"), label: "Aerial map in the layer switcher" },
                { do: "settle" },
                { do: "expect", check: (studio) => studio.layerSets.some((set) => set.name === "Political") || "nobody lives above", within: RUN_MS },
                { do: "camera", view: "fit" },
            ],
            screenshot: { name: "aerial", region: { map: [0, 0, 2000, 1600] }, mapOnly: true },
            caption: "The Skyfolk's realms, on the islands.",
            narration: "And on the Aerial map, the Skyfolk have settled the larger islands, with air lanes from one to the next.",
            pause: 4,
        },
        {
            id: "save",
            title: "Save",
            instruction: "Click **Surface map** to go back to it, then click **Save world**.",
            action: [
                { do: "click", target: LAYER("Surface map"), label: "Surface map in the layer switcher" },
                { do: "settle" },
                { do: "click", target: '[data-action="saveMap"]', label: "Save world" },
                { do: "expect", check: (studio) => !studio.isDirty || "the world was not saved", within: 60000 },
            ],
            narration: "Go back to the Surface map, and save the world. Next, we're going to change those realms, and make them our own.",
        },
    ],

    whatYouSee: "Three maps full of people. On the Surface map, realms cover the land, with Nordic names where the Hillfolk live and English ones where the Valefolk do. The caverns belong to the Deepfolk and the islands to the Skyfolk.",
    foundry: "Everything on this page is the same in Foundry.",
    onYourOwn: "Finish the land first. If you change it afterwards, the map is marked **Out of date**, and stays as it is until you generate again. Try a few seeds before you start editing, as each gives a different but believable world. Generating again keeps whatever you have edited or locked, and replaces the rest. See [[Peoples and realms]] for the settings, such as fewer and larger realms, or a map without castles.",
    related: ["Peoples and realms", "Map Canvas", "Maps and layers"],
};
