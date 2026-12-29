// Tutorial page 15: exploring the world. Holds a point with Inspect, shows Population and Culture,
// steps back an age in History, times a journey from Coverpor to Skrogenney and turns the land in
// 3D. It changes nothing, so it writes no checkpoint: page 16 starts from page 14's.

/** Coverpor, where the point is held and the journey starts, and Skrogenney, Islemark's capital. */
const COVERPOR = [1201, 700];
const SKROGENNEY = [1438, 1081];

/** The mainland's east coast and Islemark, for the journey. */
const JOURNEY = [960, 470, 1640, 1180];

/** A map controls button that opens a menu, by its name. */
const MENU = (name) => `.fwmb-map-menu[data-action="toggleLayerMenu"][aria-label^="${name}"]`;
const VIEW = (id) => `[data-action="setThematicFill"][data-thematic-layer="${id}"]`;
const AGE = (number) => `[data-action="chooseHistoryAge"][data-age="${number}"]`;

/** Shows or hides the regions' colours: Show, Regions, Fills. */
const FILLS = [
    { do: "click", target: MENU("Show"), label: "Show on the map controls" },
    { do: "click", target: '[data-action="openShowPart"][data-show-part="regions"]', label: "Regions" },
    { do: "click", target: '[data-show-panel="regions"] [data-action="toggleContentRow"][data-content-kind="fills"]', label: "Fills" },
    { do: "click", target: MENU("Show"), label: "Show again, to close its menu" },
];

/** Chooses a thematic view, and closes the menu. */
const view = (id, label) => [
    { do: "click", target: MENU("Thematic views"), label: "Thematic views on the map controls" },
    { do: "click", target: VIEW(id), label },
    { do: "click", target: MENU("Thematic views"), label: "Thematic views again, to close its menu" },
];

export default {
    number: 15,
    chapter: 4,
    slug: "exploring-the-world",
    title: "Exploring the world",
    start: "14-cartography-and-saving",
    checkpoint: false,
    goal: "Read any place on the map, see where people live, go back an age, time a journey, and look at the land in 3D.",
    intro: `The **Explore** tools, at the foot of the rail, are for reading a world. None of them changes it, so you can use them freely, even during a game.

While you explore, the panel says that the Surface map is **Out of date**. That's because you added a road, a sea lane and a castle after the run. It's only a reminder, and the tutorial keeps the run it has.

The names on this page are from the tutorial's own world. If yours are different, use any capital you like, or open the world in **Start from**.`,
    narration: "Our world is finished, so let's explore it. None of these tools changes anything, so click whatever you like.",

    steps: [
        {
            id: "inspect",
            title: "Read a place",
            instruction: "On the Surface map, click **Inspect** on the rail. Rest the pointer on **Coverpor**, the capital just south of the Red Hills, and a card says what is there. Click to hold the point, and the panel lists it all: the city and its people, the roads, the realm, and the land itself.",
            action: [
                { do: "tool", tool: "inspect", label: "Inspect" },
                { do: "hover", at: COVERPOR, label: "Rest the pointer on Coverpor." },
                { do: "settle" },
                { do: "mapClick", at: COVERPOR, label: "Click to hold the point." },
                { do: "expect", check: () => document.querySelector('[data-region="context"]').innerText.includes("Coverporia") || "Coverpor is not held", within: 30000 },
            ],
            screenshot: { name: "inspect", region: "studio" },
            caption: "Coverpor held, with everything there in the panel.",
            note: "To let go of a point, click **Clear held point**, or Ctrl+click the map.",
            narration: "Click Inspect on the rail, and rest your pointer on Coverpor, just south of the Red Hills. A card tells you what's there. Click, and the panel lists everything: the city, its people, its roads, its realm, and the land it stands on.",
            pause: 4,
        },
        {
            id: "population",
            title: "See where people live",
            instruction: `The run worked out much more than the map shows. **Thematic views** draw it in colour. First, hide the realms' own colours: on the map controls, click **Show**, then **Regions**, and untick **Fills**. Then click **Thematic views** and choose **Population**. The darker the red, the more people live there.`,
            action: [{ do: "click", target: '[data-action="inspectClear"]', label: "Clear held point" }, ...FILLS, ...view("population", "Population"), { do: "settle" }],
            screenshot: { name: "population", region: "studio" },
            caption: "Population: crowded land in dark red, and the emptiest pale.",
            note: "**Trade**, in the same menu, draws the goods carried along each road, river and sea lane. The busier the route, the wider the line.",
            narration: "The run worked out much more than the map shows. On the map controls, click Show, then Regions, and untick Fills, to hide the realms' colours. Then click Thematic views, and choose Population. The darker the red, the more people live there.",
            pause: 4,
        },
        {
            id: "culture",
            title: "See who they are",
            instruction: "Click **Thematic views** again and choose **Culture**. The Hillfolk are blue and the Valefolk gold, and the colour is paler where they live together.",
            action: [...view("culture", "Culture"), { do: "settle" }],
            screenshot: { name: "culture", region: "studio" },
            caption: "Culture: the Hillfolk in blue, and the Valefolk in gold.",
            narration: "Now choose Culture. The Hillfolk are blue, and the Valefolk are gold. The Hillfolk have most of the land, but it wasn't always theirs.",
            pause: 3,
        },
        {
            id: "history",
            title: "Go back an age",
            instruction: "Keep **Culture** on and click **History** on the rail. Under **Ages**, choose **Age 1**. This is the world before the invasion, with its own realms, towns and roads, and only the Valefolk live here.",
            action: [
                { do: "tool", tool: "history", label: "History" },
                { do: "click", target: AGE(1), label: "Age 1" },
                { do: "settle" },
            ],
            screenshot: { name: "age-1", region: "studio" },
            caption: "Age 1, before the Hillfolk came.",
            narration: "Click History on the rail, and choose Age 1. This is the same land before the invasion, with its own realms and towns, and it's Valefolk gold from coast to coast.",
            pause: 4,
        },
        {
            id: "present",
            title: "Come back to the present",
            instruction: "Choose **Age 2: the present**, and watch the Hillfolk take the north. Scroll the panel down to **What changed**, which lists the realms that fell and rose, and each people's share of the land.",
            action: [
                { do: "click", target: AGE(2), label: "Age 2: the present" },
                { do: "settle" },
                { do: "point", target: '[data-region="context"] summary:has-text("What changed")', label: "What changed, further down the panel" },
            ],
            screenshot: { name: "what-changed", region: "studio" },
            caption: "The present, and what changed since Age 1.",
            note: "**Export image…**, at the foot of the panel, saves the map of the age you are looking at. Save each age to tell your world's story in pictures.",
            narration: "Now choose Age 2, the present. The Hillfolk have arrived. Scroll down to What changed, to see which realms fell, which ones rose, and how much of the land each people holds.",
            pause: 4,
        },
        {
            id: "travel",
            title: "Time a journey",
            instruction: `Click **Travel** on the rail. The first time, it takes a moment to work out the ways across the map.

1. Under **Way of travel**, choose **By wagon**.
2. Click **Coverpor**, where the journey starts. The land is coloured by how many days it takes to reach.
3. Shift+click **Skrogenney**, the capital of Islemark, to draw the way to the pointer.

The way goes by road to the coast, then by sea. The information bar, at the top left of the map, gives the time **There** and **Back**.`,
            action: [
                { do: "tool", tool: "travel", label: "Travel" },
                { do: "click", target: '[data-action="chooseTravelMode"][data-mode="wagon"]', label: "By wagon" },
                { do: "frame", rect: JOURNEY, label: "Zoom in until you can see Coverpor and Islemark." },
                { do: "mapClick", at: COVERPOR, label: "Click Coverpor." },
                { do: "expect", check: (studio) => !!studio.uiState.travel?.start || "no journey start", within: 60000 },
                { do: "settle" },
                { do: "mapClick", at: SKROGENNEY, modifiers: ["Shift"], label: "Shift+click Skrogenney." },
                { do: "hover", at: SKROGENNEY, label: "Point at Skrogenney." },
                { do: "settle" },
            ],
            screenshot: { name: "journey", region: "studio", pointer: SKROGENNEY },
            caption: "From Coverpor to Skrogenney, by wagon and ship.",
            note: "Try **Winter** under **Season**: snow closes the high passes, and some journeys can't be made at all.",
            narration: "How long would it take to cross this world? Click Travel, and choose By wagon. Click Coverpor to start there, and the colours show how many days it takes to reach every part of the land. Now hold Shift, and click Skrogenney, over on Islemark. The way is drawn by road and by sea, and the information bar gives the time there, and back.",
            pause: 4,
        },
        {
            id: "three-d",
            title: "Look at the land in 3D",
            instruction: "Click **3D view** on the rail. Drag to turn the land, and scroll to move closer. **Relief emphasis** makes the mountains taller or flatter.",
            action: [
                { do: "tool", tool: "threeD", label: "3D view" },
                { do: "settle" },
                { do: "orbit", by: [0.3, 0.05], label: "Drag to turn the land." },
                { do: "wheel", notches: -4, label: "Scroll to move closer." },
            ],
            screenshot: { name: "three-d", region: "studio", pointer: "keep" },
            caption: "The Surface map in 3D, turned round.",
            narration: "And finally, click 3D view. Drag to turn the land round, and scroll to move closer. These are the same mountains and rivers we shaped in the first chapter.",
            pause: 4,
        },
        {
            id: "tidy",
            title: "Put the map back",
            instruction: "Click **Inspect** to leave the 3D view. In **Thematic views**, choose **None**, and in **Show**, under **Regions**, tick **Fills** again. Then click **Reset view**.",
            action: [
                { do: "tool", tool: "inspect", label: "Inspect" },
                { do: "settle" },
                ...view("none", "None"),
                ...FILLS,
                { do: "camera", view: "fit" },
                { do: "expect", check: (studio) => !studio.uiState.hideRegionFills || "the fills are still hidden", within: 30000 },
            ],
            narration: "Click Inspect to leave the 3D view. Turn the thematic view off, and the fills back on. Next, we'll look at one of these towns, street by street.",
            pause: 3,
        },
    ],

    whatYouSee: "The Surface map looks as it did when you started, with the realms' colours showing and no thematic view.",
    foundry: "Everything on this page is the same in Foundry. If a thematic view is on when you export a scene, it is part of the scene's picture.",
    onYourOwn: "The other maps can be explored too. Inspect reads the rock on the Geology map, and Travel goes by tunnel below ground and by airship above it. Give your world more ages in [[Ages and events]], and History has more to show.",
    related: ["Inspect", "History", "Travel", "Map Canvas"],
};
