// Tutorial page 19: further tips. On the Red Hills from page 18: filtering a long list and changing
// everything it shows with mass edit. Then a new world traced over a sketch with the reference
// image, the usual way to bring in an existing map, and made complete with Update all….

/** The country round Coverpor on the Red Hills, where ruined towns stand: x0, y0, x1, y1 in pixels. */
const COVERPOR = [400, 1290, 1000, 1720];

/** The sketch map, and the new world's size, the same as the sketch's. */
const SKETCH = "samples/tutorial/ashgrove-sketch.png";
const SKETCH_URL = "https://github.com/Filroden/Filrodens-world-map-builder/raw/main/samples/tutorial/ashgrove-sketch.png";
const SKETCH_SIZE = [1200, 900];
const WHOLE = [0, 0, ...SKETCH_SIZE];

/** The sketch's outlines, in its pixels (and the new map's): the island, the isle and the lake. */
const ISLAND = [[250, 250], [420, 170], [610, 190], [780, 140], [930, 240], [960, 400], [890, 520], [940, 650], [800, 760], [600, 720], [450, 780], [300, 690], [220, 540], [170, 400]];
const ISLE = [[1010, 600], [1090, 570], [1130, 650], [1080, 730], [1000, 700]];
const LAKE = [[560, 420], [640, 400], [680, 460], [620, 510], [550, 480]];

/** The sketch's towns, close to where it has them. */
const TOWNS = [
    ["Thornby", [345, 470]],
    ["Ashcombe", [815, 385]],
    ["Wetherhold", [700, 545]],
    ["Gull Rock", [1058, 630]],
];

/** Above the new map's top edge, in its margin: a right-click there finishes a shape. */
const FINISH_AT = [600, -25];

const INSPECTOR = "dialog.fwmb-inspector[open]";
const DIALOG = "dialog.fwmb-overlay-modal[open]";
const PIN_LIST = (field) => `select[data-list-query="pin"][data-query-field="${field}"]`;
const MENU = (name) => `.fwmb-map-menu[data-action="toggleLayerMenu"][aria-label^="${name}"]`;

/** Ticks or unticks GM only in the Visibility menu. */
const gmOnly = [
    { do: "click", target: MENU("Visibility"), label: "Visibility on the map controls" },
    { do: "click", target: '[data-action="toggleViewFilter"][data-filter="gm"]', label: "GM only" },
    { do: "click", target: MENU("Visibility"), label: "Visibility again, to close its menu" },
];

/** Ticks every pin the list shows, and opens Mass edit. */
const massEdit = [
    { do: "click", target: '[data-action="toggleMassEditMode"][data-type="pin"]', label: "Select items for mass edit" },
    { do: "click", target: '[data-action="massEditSelectAll"][data-type="pin"]', label: "Select all" },
    { do: "click", target: '[data-action="openMassEdit"][data-type="pin"]', label: "Mass edit" },
    { do: "waitForDialog" },
];

/** Draws one land mask: Draw on the bar and what it makes, its points, a right-click to finish. */
const mask = (land, points, name) => [
    { do: "mode", action: "setMaskMode", mode: "draw", label: "Draw" },
    { do: "set", field: 'select[name="sceneMode"]', value: land ? "addMask" : "subtractMask", valueLabel: land ? "Land" : "Ocean", label: "Makes" },
    { do: "shape", points, finishAt: FINISH_AT, fitAfterFirst: true, label: `Click round the outline of ${name} (${points.length} points), then right-click to finish it.` },
];

export default {
    number: 19,
    chapter: 5,
    slug: "further-tips",
    title: "Further tips",
    start: "18-a-regional-world",
    goal: "Change many places at once, then turn a sketch into a new world and bring all its maps up to date together.",
    intro: `This last page has two tips you will use again and again. The first saves time on a map with hundreds of places: filter a list, then change everything in it at once. The second is how to bring in a map you already have: lay its picture over a new world and trace it.

The first part uses The Red Hills, but any world with ruined towns will do. The second starts a new world, so you can follow it on its own.`,
    narration: "To finish, here are two tips you'll use again and again: how to change many places at once, and how to turn a sketch into a world.",

    steps: [
        {
            id: "filter",
            title: "Filter the list",
            instruction: "With The Red Hills open, choose **Surface map** in the layer switcher and click **Routes and pins** on the rail. The **Pins** list now holds hundreds of places. Set **Made by** to **Generated** and **Kind of pin** to **Ruined town**, and it shows only the towns that didn't survive the last age. The lists of routes, regions and labels have filters like these too.",
            action: [
                { do: "click", target: '.fwmb-layers .fwmb-layer[aria-label^="Surface map"]', label: "Surface map" },
                { do: "settle" },
                { do: "tool", tool: "infrastructure", label: "Routes and pins" },
                { do: "set", field: PIN_LIST("origin"), value: "generated", valueLabel: "Generated", label: "Made by" },
                { do: "set", field: PIN_LIST("kind"), value: "ruinedTown", valueLabel: "Ruined town", label: "Kind of pin" },
                { do: "frame", rect: COVERPOR, label: "Zoom in on Coverpor." },
            ],
            screenshot: { name: "filter", region: "studio" },
            caption: "The Pins list showing only ruined towns. On the map they are marked in red.",
            narration: "Open the Surface map, and then Routes and pins. There are hundreds of places in this list. Set the filters to Generated, and Ruined town, and it shows only the towns that didn't survive. They're marked in red on the map.",
            pause: 3,
        },
        {
            id: "mass-edit",
            title: "Change them all at once",
            instruction: "Let's make every ruined town a secret. Click **Select items for mass edit**, the pencil in the Pins section's title. Click **Select all**, which ticks every pin the list shows, then **Mass edit**. The dialogue shows each field with the value the pins share, or **Mixed** where they differ. Under **Pins**, set **Visibility** to **GM only**, then click **Apply changes**.",
            action: [
                ...massEdit,
                { do: "set", field: `${DIALOG} select[name="item.visibility"]`, value: "gm", valueLabel: "GM only", label: "Visibility" },
            ],
            settle: false,
            screenshot: { name: "mass-edit", region: "dialog", pad: 8 },
            caption: "Mass edit for the ruined towns, with Visibility changed to GM only.",
            note: "Only the fields you change are written. Everything else stays as each pin has it. If it isn't what you wanted, one **Undo** puts them all back.",
            narration: "We'll make every ruined town a secret. Click the pencil at the top of the list, then Select all, then Mass edit. Change the visibility to GM only.",
            pause: 3,
        },
        {
            id: "secret",
            title: "Check what players see",
            instruction: "The ruins are still on the map, because you're looking at everything. Click **Visibility** on the map controls and untick **GM only**, as you did when you exported the world. Every ruined town disappears.",
            action: [
                { do: "dialog", button: "ok", label: "Apply changes" },
                { do: "expect", check: (studio) => { const ruins = studio.mapPins.filter((pin) => pin.generated?.tier === "ruinedTown"); return (ruins.length > 0 && ruins.every((pin) => pin.visibility === "gm")) || "the ruined towns are not all GM only"; }, within: 60000 },
                ...gmOnly,
            ],
            screenshot: { name: "secret", region: { map: COVERPOR }, mapOnly: true },
            caption: "The same country as your players see it, with no ruined towns.",
            narration: "Click Apply changes, and they all change together. Untick GM only in the Visibility menu, and every ruined town disappears, which is just how your players will see it.",
            pause: 3,
        },
        {
            id: "save-region",
            title: "Save the regional world",
            instruction: "In **Visibility**, tick **GM only** again, so that you can see your own secrets. Click the pencil once more to put the tick boxes away, then click **Save world**.",
            narration: "Turn GM only back on, put the tick boxes away, and save the world.",
            action: [
                ...gmOnly,
                { do: "click", target: '[data-action="toggleMassEditMode"][data-type="pin"]', label: "Select items for mass edit, to put the tick boxes away" },
                { do: "click", target: '[data-action="saveMap"]', label: "Save world" },
                { do: "expect", check: (studio) => !studio.isDirty || "the world was not saved", within: 60000 },
            ],
        },
        {
            id: "new-world",
            title: "Start a world to trace",
            instruction: `Now for the sketch. Download [ashgrove-sketch.png](${SKETCH_URL}), an island drawn by hand. Click **Open world…**, then **New world…**, and name it \`The Isle of Ashgrove\`. Set **Size** to \`1200\` × \`900\`, the same as the picture, so that one lies exactly over the other. Set **Latitude** to \`60\` to \`0\`, which makes it about 2,300 km across, and click **Create world**.`,
            action: [
                { do: "click", target: '.fwmb-barbtn[data-action="changeTool"][data-tool="manage"]', label: "Open world…" },
                { do: "settle" },
                { do: "click", target: '.fwmb-worlds-foot [data-action="newWorld"]', label: "New world…" },
                { do: "set", field: 'input[name="newWorldName"]', value: "The Isle of Ashgrove", label: "Name" },
                { do: "set", field: 'input[name="mapWidth"]', value: SKETCH_SIZE[0], label: "the world's width" },
                { do: "set", field: 'input[name="mapHeight"]', value: SKETCH_SIZE[1], label: "the world's height" },
                { do: "set", field: 'input[name="latTop"]', value: 60, label: "the top latitude" },
                { do: "set", field: 'input[name="latBottom"]', value: 0, label: "the bottom latitude" },
                { do: "click", target: '[data-action="createWorld"]', label: "Create world" },
                { do: "expect", check: (studio) => studio.world?.name === "The Isle of Ashgrove" || "the world was not created", within: 30000 },
            ],
            narration: "Now for the second tip. Download the sketch from the link on the wiki page, and start a new world. Make it the same size as the picture, twelve hundred by nine hundred pixels, so that one lies exactly over the other. Set the latitudes from sixty to zero, and create it.",
        },
        {
            id: "ocean",
            title: "Make an empty Surface map",
            instruction: "Click **Make the Surface map**. Choose **Guided** in **Terrain engine** and type `51745D` in **Map seed**, then click **Make Surface map**. As at the start of the tutorial, the map is all ocean.",
            action: [
                { do: "click", target: { text: "Make the Surface map" }, label: "Make the Surface map" },
                { do: "set", field: "#fwmb-generation-engine", value: "guided", valueLabel: "Guided", label: "Terrain engine" },
                { do: "set", field: "#fwmb-map-seed", value: "51745D", label: "Map seed" },
                { do: "click", target: '[data-action="makeSurfaceMap"]', label: "Make Surface map" },
                { do: "expect", check: (studio) => (studio.surfaceMade && studio.uiState.generationEngine === "guided" && studio.uiState.mapSeed === "51745D") || "the Surface map was not made as asked", within: 60000 },
            ],
            narration: "Make the Surface map with the Guided engine and the seed shown here. Just like our first world, it starts as open ocean.",
        },
        {
            id: "reference",
            title: "Lay the sketch over it",
            instruction: "Click **Reference image**, near the foot of the rail. Click **Choose a file** beside **Image source** and choose the sketch. It lies over the map at half **Opacity**, so you can see both. Only trace maps you have permission to use.",
            action: [
                { do: "tool", tool: "reference", label: "Reference image" },
                { do: "chooseFile", target: '[data-region="context"] button[data-tooltip="Choose a file"]', file: SKETCH, label: "Choose a file" },
                { do: "expect", check: (studio) => !!studio.uiState.referenceImage || "no reference image", within: 60000 },
                { do: "camera", view: "fit" },
            ],
            screenshot: { name: "reference", region: "studio" },
            caption: "The sketch, lying over the empty map.",
            note: "If your own picture doesn't fit, drag it to move it and hold Shift while you scroll to resize it. The picture is saved with the world, but never exported.",
            narration: "Open Reference image, near the foot of the rail, and choose the sketch. It lies over the map, half see-through, for you to trace.",
            pause: 3,
        },
        {
            id: "trace",
            title: "Trace the coasts",
            instruction: "Click **Map setup** on the rail. As you did for your first world, choose **Draw** and **Land** on the bar, click round the coast of the island and right-click to finish. Draw the small isle in the east the same way. Then choose **Ocean** and draw round the lake. Click **Stop drawing** and close the inspector.",
            action: [
                { do: "tool", tool: "scene", label: "Map setup" },
                ...mask(true, ISLAND, "the island"),
                ...mask(true, ISLE, "the isle"),
                ...mask(false, LAKE, "the lake"),
                { do: "settle" },
                { do: "click", target: { role: "button", name: "Stop drawing" }, label: "Stop drawing" },
                { do: "click", target: `${INSPECTOR} .fwmb-overlay-close`, label: "Close on the inspector" },
                { do: "camera", view: "fit" },
                { do: "expect", check: (studio) => studio.landMasks.length === 3 || "the three outlines were not drawn", within: 60000 },
            ],
            screenshot: { name: "traced", region: "studio" },
            caption: "The island, the isle and the lake, traced from the sketch.",
            note: "The outlines are yours, but the hills inside them are the seed's choice. To try others, change **Map seed** and click **Make the Surface map again…**. Your outlines are kept.",
            narration: "Go back to Map setup, and trace the coasts just as you drew your first world. Click around the island, then the isle, and then draw the lake as ocean. The engine fills your outlines with land.",
            pause: 4,
        },
        {
            id: "coast",
            title: "Smooth the coast",
            instruction: "Click **Terrain** on the rail and lower **Coastal fracture** to about `0.1`. The coast breaks up less, so it stays nearer to the sketch. Then hide the sketch: on the map controls, click **Show**, then **Map aids**, and untick **Reference image**.",
            action: [
                { do: "tool", tool: "terrain", label: "Terrain" },
                { do: "set", field: 'input[name="coastlineFracture"]', value: 0.102, label: "Coastal fracture" },
                { do: "expect", check: (studio) => Number(studio.uiState.coastlineFracture) === 0.102 || "coastal fracture was not lowered", within: 30000 },
                { do: "settle" },
                { do: "click", target: MENU("Show"), label: "Show on the map controls" },
                { do: "click", target: '[data-action="openShowPart"][data-show-part="aids"]', label: "Map aids" },
                { do: "click", target: '[data-action="toggleLayer"][data-layer="reference"]', label: "Reference image" },
                { do: "click", target: MENU("Show"), label: "Show again, to close its menu" },
                { do: "camera", view: "fit" },
            ],
            screenshot: { name: "coast", region: { map: WHOLE }, mapOnly: true },
            caption: "The island on its own, with real hills, rivers and forests.",
            narration: "In Terrain, lower the coastal fracture, so the coast stays closer to the sketch. Then open Show, and Map aids, and hide the reference image. There's our sketch, with real hills and rivers.",
            pause: 4,
        },
        {
            id: "towns",
            title: "Place the towns",
            instruction: "Click **Routes and pins** on the rail, choose **Place** on the bar and set **Pin style** to **Town**. Click the map to place each of the sketch's four towns, and type its name in the inspector: **Thornby** in the west, **Ashcombe** in the east, **Wetherhold** in the south and **Gull Rock** on the isle. Then choose **Select** on the bar and close the inspector.",
            action: [
                { do: "tool", tool: "infrastructure", label: "Routes and pins" },
                { do: "mode", action: "setPickMode", mode: "place", label: "Place" },
                { do: "set", field: '[data-region="editToolbar"] select[name="activePinStyle"]', value: "Town", label: "Pin style" },
                ...TOWNS.flatMap(([name, at]) => [
                    { do: "camera", view: "fit" },
                    { do: "mapClick", at, label: `Click the map to place ${name}.` },
                    { do: "set", field: `${INSPECTOR} input[name="pinName"]`, value: name, commit: "Enter", label: "Name" },
                ]),
                { do: "expect", check: (studio, names) => names.every((name) => studio.mapPins.some((pin) => pin.name === name)) || "not every town was placed", args: TOWNS.map(([name]) => name), within: 30000 },
                { do: "mode", action: "setPickMode", mode: "select", label: "Select" },
                { do: "click", target: `${INSPECTOR} .fwmb-overlay-close`, label: "Close on the inspector" },
                { do: "camera", view: "fit" },
            ],
            note: "To see where a town goes, turn the **Reference image** back on in **Show**.",
            narration: "Now place the sketch's four towns in Routes and pins, and name each one in the inspector.",
        },
        {
            id: "update-all",
            title: "Bring every map up to date",
            instruction: "The Geology map has an orange mark, since you've changed the land above it, and the island has no people yet. You can do both at once. Choose **World** in the layer switcher and click **Update all…** on the rail. The Geology map is already in the list. Under **Could also be generated**, tick **Surface map**, then tick **Save world when it finishes**.",
            action: [
                { do: "click", target: ".fwmb-layers > .fwmb-layer--world", label: "World" },
                { do: "click", target: '.fwmb-rail-btn[aria-label^="Update all"]', label: "Update all…" },
                { do: "waitForDialog" },
                { do: "set", field: `${DIALOG} input[name="updateAlso"]`, value: true, label: "Surface map" },
                { do: "set", field: `${DIALOG} input[name="saveWhenDone"]`, value: true, label: "Save world when it finishes" },
            ],
            screenshot: { name: "update-all", region: "dialog", pad: 8 },
            caption: "Update all, about to refresh the Geology map and populate the Surface map.",
            narration: "Two things are left. The rock needs to catch up with the new land, and the island has no people. Go to World, and click Update all. It does everything that needs doing, in the right order. Tick the Surface map as well, to give it its first people, and tick Save world when it finishes.",
            pause: 3,
        },
        {
            id: "finished",
            title: "See the finished island",
            instruction: "Click **Update 2 maps**, and wait for it to finish. Then choose **Surface map** in the layer switcher. The island has realms, roads and names, but only its larger places show at first. On the map controls, click **Show**, then **Detail**, and choose **Local**: your four towns are there among the rest. Click **Save world**. From here you can do everything in this tutorial with it: choose its cultures, write its history, or cut a regional world of its own.",
            action: [
                { do: "click", target: `${DIALOG} [data-overlay-action="run"]`, label: "Update 2 maps" },
                { do: "settle" },
                { do: "expect", check: (studio, names) => (!studio.isDirty && !document.querySelector("dialog.fwmb-overlay-modal[open]") && studio.mapPins.length > 50 && names.every((name) => studio.mapPins.some((pin) => pin.name === name))) || "the island was not populated and saved with its four towns", args: TOWNS.map(([name]) => name), within: 300000 },
                { do: "click", target: '.fwmb-layers .fwmb-layer[aria-label^="Surface map"]', label: "Surface map" },
                { do: "settle" },
                { do: "camera", view: "fit" },
                { do: "click", target: MENU("Show"), label: "Show on the map controls" },
                { do: "click", target: '[data-action="openShowPart"][data-show-part="detail"]', label: "Detail" },
                { do: "click", target: '[data-action="setDetailLevel"][data-detail-level="3"]', label: "Local" },
                { do: "key", key: "Escape", label: "Close the menu." },
                { do: "settle" },
                { do: "click", target: '[data-action="saveMap"]', label: "Save world" },
                { do: "expect", check: (studio) => (studio.uiState.detailLevel === 3 && !studio.isDirty) || "the island was not saved at the Local detail level", within: 60000 },
            ],
            screenshot: { name: "ashgrove", region: { map: WHOLE }, mapOnly: true },
            caption: "The Isle of Ashgrove, from a sketch to a world with realms and roads.",
            narration: "Click Update, and wait for it to finish. Then go back to the Surface map. What began as a sketch is now a world, with realms and roads. Click Show, then Detail, and pick Local, and there are your own four towns among the rest. Save it one last time. Everything you've learned in this tutorial works here too. Now it's time to make a world of your own.",
            pause: 5,
        },
    ],

    whatYouSee: "Two more worlds beside Tutorial world: The Red Hills, listed under it, with its ruined towns GM only, and The Isle of Ashgrove, traced from the sketch, with its four towns and the realms round them.",
    foundry: "Everything on this page is the same in Foundry, apart from where the sketch comes from. There, **Choose a file** opens Foundry's file picker, so upload the picture to your world's data first.",
    onYourOwn: `Use a filter and **Select all** whenever you want to change one kind of thing everywhere. To change how every pin of a kind looks, change its style instead: every pin with that style follows it.

When you remake a map you already have, place the pins you care about before you generate. The run keeps them, and builds its realms and roads round them. If you change something later, **Update all…** brings the world up to date again and keeps what you made.

That is the end of the tutorial. Thank you for following it.`,
    related: ["Map Making Tools", "Reference image", "Maps and layers", "World setup"],
};
