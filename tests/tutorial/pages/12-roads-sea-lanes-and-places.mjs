// Tutorial page 12: roads, sea lanes and places. Draws a road through the Red Hills and moves one
// of its waypoints, draws a sea lane to Islemark, places a castle, finds a generated city and locks
// it, then follows a cave mouth down to the Underground map.

/** The road's waypoints, south to north: Coverpor, the middle of the Red Hills, Skroga. */
const ROAD = [
    [1201, 700],
    [1170, 560],
    [1237, 372],
];

/** Where the road's middle waypoint is dragged to. */
const ROAD_MOVED = [1240, 545];

/** The sea lane's waypoints, on the water off Lautarme and off Skrogenney, Islemark's capital. */
const SEA_LANE = [
    [1471, 543],
    [1402, 1043],
];

/** Where the castle goes: in the Red Hills, west of the road. */
const CASTLE = [1085, 545];

/** The Red Hills, for the close-ups. */
const HILLS = [1030, 330, 1430, 740];

/** The sea lane, from end to end. */
const SEA_VIEW = [1180, 480, 1720, 1130];

/** Finishes a route being drawn. */
const FINISH = { do: "key", key: "Enter", label: "Press Enter to finish the route." };

const PANEL = '[data-region="context"]';
const BAR = '[data-region="editToolbar"]';
const INSPECTOR = "dialog.fwmb-inspector[open]";
const LAYER = (name) => `.fwmb-layers .fwmb-layer[aria-label^="${name}"]`;

/** A row of the panel's lists, by its kind and name. */
const item = (type, name) => `.fwmb-list-item[data-type="${type}"]:has(:text-is("${name}"))`;

export default {
    number: 12,
    chapter: 2,
    slug: "roads-sea-lanes-and-places",
    title: "Roads, sea lanes and places",
    start: "11-realms-and-provinces",
    goal: "Draw a road and a sea lane, add a castle, keep a city you like, and follow a cave mouth down to the world below.",
    intro: `**Routes and pins** holds the map's lines and points. **Routes** are its roads and sea lanes, and **pins** are its places. Your run made thousands of them, and you can add your own.

You draw a route by clicking **waypoints**, and the map builder finds the way between them. A road goes round steep ground, and a sea lane keeps to the water.`,
    narration: "The run has made thousands of roads and places. Now let's add a few of our own.",

    steps: [
        {
            id: "road",
            title: "Draw a road",
            instruction: `Click **Routes and pins** on the rail. On the bar, choose **Route**, then **Draw**, and set **Style** to **Trunk road**. Zoom in on the Red Hills and click three points, from south to north:

1. The capital, **Coverpor**.
2. The middle of the hills.
3. The city of **Skroga**.

Press Enter to finish the road.`,
            action: [
                { do: "tool", tool: "infrastructure", label: "Routes and pins" },
                { do: "click", target: '[data-action="setInfraMode"][data-mode="route"]', label: "Route" },
                { do: "mode", action: "setRouteMode", mode: "draw", label: "Draw" },
                { do: "set", field: `${BAR} select[name="activeRouteQuickStyle"]`, value: "Trunk road", label: "Style" },
                { do: "frame", rect: HILLS, label: "Zoom in on the Red Hills." },
                ...ROAD.map((at) => ({ do: "mapClick", at, label: "Click a waypoint." })),
                FINISH,
                { do: "expect", check: (studio) => studio.mapRoutes.some((route) => !route.generated && route.transport === "road") || "no road of your own", within: 60000 },
            ],
            note: "To take back the last point while you draw, press Backspace.",
            narration: "Click Routes and pins on the rail. On the bar, choose Route, then Draw, and set the style to Trunk road. Zoom in on the Red Hills, and click three points: the capital, Coverpor; the middle of the hills; and the city of Skroga. Then press Enter. The road finds its own way between them.",
            pause: 3,
        },
        {
            id: "name",
            title: "Name it",
            instruction: "The road opens in the inspector. Change **Name** to `The King's Road` and press Enter.",
            action: [
                { do: "set", field: `${INSPECTOR} input[name="routeName"]`, value: "The King's Road", commit: "Enter", label: "Name" },
                { do: "expect", check: (studio) => studio.mapRoutes.some((route) => route.name === "The King's Road") || "no route named The King's Road", within: 30000 },
            ],
            screenshot: { name: "road", region: "studio" },
            caption: "The King's Road, from Coverpor to Skroga.",
            narration: "In the inspector, name it The King's Road.",
        },
        {
            id: "waypoint",
            title: "Move a waypoint",
            instruction: "Choose **Waypoints** on the bar (it is under **More** if your window is narrow). The three points you clicked show as handles. Drag the middle one east, and the road finds its way again.",
            action: [
                { do: "mode", action: "setRouteMode", mode: "edit", label: "Waypoints" },
                { do: "drag", from: ROAD[1], to: ROAD_MOVED, label: "Drag the middle waypoint east." },
                { do: "settle" },
            ],
            screenshot: { name: "waypoint", region: { map: HILLS }, mapOnly: true },
            caption: "The road, after its middle waypoint was moved.",
            narration: "If you don't like where it goes, choose Waypoints, and drag the middle point further east. The road finds its way again.",
            pause: 3,
        },
        {
            id: "sea-lane",
            title: "Draw a sea lane",
            instruction: "Zoom out until you can see Islemark. Choose **Draw**, then set **Transport** to **Sea** and **Style** to **Sea lane**. Click the water beside **Lautarme**, east of the hills, then the water beside **Skrogenney**, on Islemark, and press Enter. In the inspector, name it `The Islemark Crossing`.",
            action: [
                { do: "frame", rect: SEA_VIEW, label: "Zoom out until you can see Islemark." },
                { do: "mode", action: "setRouteMode", mode: "draw", label: "Draw" },
                { do: "set", field: `${BAR} select[name="routeTransport"]`, value: "sea", valueLabel: "Sea", label: "Transport" },
                { do: "set", field: `${BAR} select[name="activeRouteQuickStyle"]`, value: "Sea lane", label: "Style" },
                ...SEA_LANE.map((at) => ({ do: "mapClick", at, label: "Click a waypoint on the water." })),
                FINISH,
                { do: "expect", check: (studio) => studio.mapRoutes.some((route) => !route.generated && route.transport === "sea") || "no sea lane of your own", within: 60000 },
                { do: "set", field: `${INSPECTOR} input[name="routeName"]`, value: "The Islemark Crossing", commit: "Enter", label: "Name" },
                { do: "settle" },
            ],
            screenshot: { name: "sea-lane", region: { map: SEA_VIEW }, mapOnly: true },
            caption: "The Islemark Crossing, from Lautarme to Skrogenney.",
            narration: "Now let's draw a sea lane. Zoom out until you can see Islemark. Choose Draw, set Transport to Sea, and Style to Sea lane. Click the water beside Lautarme, then the water beside Skrogenney, over on Islemark, and press Enter. Name it The Islemark Crossing.",
            pause: 4,
        },
        {
            id: "castle",
            title: "Add a castle",
            instruction: "Choose **Pin** at the start of the bar, then **Place**, and set **Pin style** to **Castle**. Zoom in on the Red Hills again and click the hills west of your road. In the inspector, change **Name** to `Redwatch` and press Enter.",
            action: [
                { do: "click", target: '[data-action="setInfraMode"][data-mode="pin"]', label: "Pin" },
                { do: "mode", action: "setPickMode", mode: "place", label: "Place" },
                { do: "set", field: `${BAR} select[name="activePinStyle"]`, value: "Castle", label: "Pin style" },
                { do: "frame", rect: HILLS, label: "Zoom in on the Red Hills." },
                { do: "mapClick", at: CASTLE, label: "Click the hills west of the road." },
                { do: "set", field: `${INSPECTOR} input[name="pinName"]`, value: "Redwatch", commit: "Enter", label: "Name" },
                { do: "expect", check: (studio) => studio.mapPins.some((pin) => pin.name === "Redwatch" && !pin.generated) || "no pin named Redwatch", within: 30000 },
            ],
            screenshot: { name: "castle", region: "studio" },
            caption: "Redwatch, a castle in the Red Hills.",
            note: "The map shows the castle but not its name, because castles are named only from the **Regional** detail level.",
            narration: "Now for a castle, to guard the road. Choose Pin, then Place, and set the pin style to Castle. Click the hills to the west of the road, and name it Redwatch.",
            pause: 3,
        },
        {
            id: "keep",
            title: "Find a city and keep it",
            instruction: "Choose **Select** on the bar. In the **Pins** list, search for `Skroga` and click its row. In the inspector, open **Generated** to read about the city: how many people live there, who they are, and its history. Then tick **Lock**, so that it stays as it is if you generate again.",
            action: [
                { do: "mode", action: "setPickMode", mode: "select", label: "Select" },
                { do: "set", field: 'input[name="listSearch-pin"]', value: "Skroga", label: "Search by name" },
                { do: "click", target: item("pin", "Skroga"), label: "Skroga" },
                { do: "click", target: `${INSPECTOR} details[data-section="inspectorGenerated"] summary`, label: "Generated" },
                { do: "click", target: `${INSPECTOR} input[data-inspector-action="lock"]`, label: "Lock" },
                { do: "expect", check: (studio) => studio.mapPins.find((pin) => pin.name === "Skroga")?.generated?.locked === true || "Skroga is not locked", within: 30000 },
            ],
            screenshot: { name: "city", region: "inspector" },
            caption: "What the run recorded about Skroga, with Lock ticked.",
            narration: "Every place from the run has a story. Choose Select, and search the pins for Skroga. In the inspector, open Generated, to read about its people, and its history. If you like a place, tick Lock, and generating again won't change it.",
            pause: 4,
        },
        {
            id: "links",
            title: "Find a way down",
            instruction: "Click **Links** on the rail. It lists the ways between this map and the others: **cave mouths** lead down to the caverns, and **sky anchors** hold the islands above. Search for `Gladsker Delve`, a cave mouth in the north of the Red Hills, and click its row.",
            action: [
                { do: "tool", tool: "links", label: "Links" },
                { do: "set", field: `${PANEL} input[name^="listSearch"]`, value: "Gladsker Delve", label: "Search by name" },
                { do: "click", target: item("link", "Gladsker Delve"), label: "Gladsker Delve" },
            ],
            screenshot: { name: "links", region: "studio" },
            caption: "Gladsker Delve, a cave mouth, in the inspector.",
            narration: "One last thing. Click Links on the rail. These are the ways between our maps. Cave mouths lead down to the caverns, and sky anchors lead up to the islands. Find Gladsker Delve, a cave mouth in the north of the Red Hills.",
            pause: 3,
        },
        {
            id: "other-end",
            title: "Go through it",
            instruction: "Click **Go to the other end** in the inspector. The Underground map opens at the same place, in the cavern below.",
            action: [
                { do: "click", target: `${INSPECTOR} button:has-text("Go to the other end")`, label: "Go to the other end" },
                { do: "settle" },
            ],
            screenshot: { name: "other-end", region: "studio" },
            caption: "The other end of Gladsker Delve, on the Underground map.",
            narration: "Click Go to the other end, and here we are, in the cavern underneath.",
            pause: 4,
        },
        {
            id: "save",
            title: "Save",
            instruction: "Close the inspector, click **Surface map** to go back to it, then click **Save world**.",
            action: [
                { do: "click", target: `${INSPECTOR} .fwmb-overlay-close`, label: "Close on the inspector" },
                { do: "click", target: LAYER("Surface map"), label: "Surface map in the layer switcher" },
                { do: "settle" },
                { do: "camera", view: "fit" },
                { do: "click", target: '[data-action="saveMap"]', label: "Save world" },
                { do: "expect", check: (studio) => !studio.isDirty || "the world was not saved", within: 60000 },
            ],
            narration: "Go back to the Surface map, and save the world. It has its peoples, its history, and a few touches of our own. In the next chapter, we'll choose how it looks, and turn it into a finished map.",
            pause: 4,
        },
    ],

    whatYouSee: "The King's Road runs from Coverpor to Skroga through the Red Hills, with the castle of Redwatch to its west. The Islemark Crossing joins the mainland to Islemark.",
    foundry: "Everything on this page is the same in Foundry. When you export to a scene, places can have journal pages of their own.",
    onYourOwn: "You can also place pins and draw routes **before** you generate, and the run builds the world round them. A pin in the **Capital** style gets a realm, for example, and a road you drew carries trade. See [Building round your own places](Peoples-and-realms#building-round-your-own-places). To join two maps yourself, place a link, and give it a settlement at each end. See [[Links]].",
    related: ["Routes and pins", "Links", "Styles and icons"],
};
