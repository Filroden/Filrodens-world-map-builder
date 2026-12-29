// Tutorial page 13: labels and styles. Names the natural features, renames an ocean, changes a
// label style and a pin style, then places a name that had no room.

/** Where the name of the ocean east of the continent is. */
const OCEAN = [1640, 814];

/** The bay between Winland and Islemark, whose name has no room. Names are drawn at random, so a reader's differ. */
const BAY_NAME = "Lauda Bay";
const BAY = [1160, 900, 1500, 1160];

/** The Red Hills, for the castles' names. */
const HILLS = [1030, 330, 1430, 740];

const PANEL = '[data-region="context"]';
const INSPECTOR = "dialog.fwmb-inspector[open]";
const LAYER = (name) => `.fwmb-layers .fwmb-layer[aria-label^="${name}"]`;
const KIND_FILTER = 'select[data-list-query="label"][data-query-field="kind"]';

/** A row of the world's styles, by its name. */
const style = (name) => `${PANEL} tr:has(:text-is("${name}"))`;

const CLOSE = { do: "click", target: `${INSPECTOR} .fwmb-overlay-close`, label: "Close on the inspector" };

export default {
    number: 13,
    chapter: 3,
    slug: "labels-and-styles",
    title: "Labels and styles",
    start: "12-roads-sea-lanes-and-places",
    goal: "Name the seas, mountains, forests and rivers, change how names and castles look, and find a place for a name that had no room.",
    intro: `Every name on the map is a **label**. Towns, roads and realms already have theirs. The seas, mountains and rivers don't yet, and the module can name those for you.

How a label looks comes from its **style**. Change a style, and everything that uses it changes too.`,
    narration: "Our world is full of towns and realms, but its seas and mountains still have no names. Let's give them some, and then choose how the names look.",

    steps: [
        {
            id: "features",
            title: "Name the natural features",
            instruction: "On the Surface map, click **Labels** on the rail, then **Name natural features**. It finds the oceans, bays, lakes, mountains, forests, deserts and largest rivers, and names each in the language of the people who live there.",
            action: [
                { do: "tool", tool: "labels", label: "Labels" },
                { do: "openSection", section: "featureNames", label: "Natural features" },
                { do: "click", target: `${PANEL} [data-action="nameFeatures"]`, label: "Name natural features" },
                { do: "expect", check: (studio) => studio.mapLabels.filter((each) => each.feature).length > 10 || "the natural features were not named", within: 120000 },
                { do: "settle" },
            ],
            screenshot: { name: "features", region: "studio" },
            caption: "The natural features named, and counted in the panel.",
            note: "Your names will differ from the ones pictured, because they are made up as you click. If you change the land later, click **Name natural features** again. It moves the names to fit, and leaves alone any you have changed yourself.",
            narration: "On the Surface map, click Labels on the rail, then Name natural features. It finds the oceans, mountains, forests and rivers, and names each one in the language of the people who live there.",
            pause: 4,
        },
        {
            id: "rename",
            title: "Rename an ocean",
            instruction: "You can change any of these names. On the map, click the name of the ocean east of the continent. In the inspector, change **Text** to `The Sunset Sea` and press Enter.",
            action: [
                { do: "mapClick", at: OCEAN, label: "Click the name of the ocean east of the continent." },
                { do: "set", field: `${INSPECTOR} input[name="labelName"]`, value: "The Sunset Sea", commit: "Enter", label: "Text" },
                { do: "expect", check: (studio) => studio.mapLabels.some((each) => each.name === "The Sunset Sea") || "the ocean was not renamed", within: 30000 },
            ],
            screenshot: { name: "rename", region: "inspector" },
            caption: "The Sunset Sea in the inspector.",
            note: "You don't need to now, but you can add a name of your own anywhere: choose **Place** on the bar, click the map, then edit the label's text and look in the inspector.",
            narration: "Yours will be different from mine, because they're made up as you click. If you don't like one, change it. Click the name of the ocean to the east, and in the inspector, change its text to The Sunset Sea.",
            pause: 3,
        },
        {
            id: "sea-style",
            title: "Make the seas' names larger",
            instruction: "Styles belong to the whole world. Close the inspector. Click **World** in the layer switcher, then **Styles and icons** on the rail. Scroll down to **Label styles** and click **Ocean and sea**. In the inspector, set **Size** to `6`.",
            action: [
                CLOSE,
                { do: "click", target: ".fwmb-layers > .fwmb-layer--world", label: "World in the layer switcher" },
                { do: "tool", tool: "library", label: "Styles and icons" },
                { do: "click", target: style("Ocean and sea"), label: "Ocean and sea" },
                { do: "set", field: `${INSPECTOR} input[name="styleFontSize"]`, value: "6", label: "Size" },
            ],
            screenshot: { name: "sea-style", region: "studio" },
            caption: "The Ocean and sea style in the inspector.",
            narration: "That changed one name. A style changes many at once. Click World in the layer switcher, then Styles and icons on the rail. Scroll down to the label styles, and click Ocean and sea. In the inspector, set the size to 6.",
            pause: 3,
        },
        {
            id: "castle-style",
            title: "Show the castles' names",
            instruction: "Pins have styles too. Scroll back up to **Pin styles** and click **Castle**. Under **Label**, set **Size** to `1.2` and **Name detail level** to **Province**, so that castles' names show sooner.",
            action: [
                { do: "click", target: style("Castle"), label: "Castle" },
                { do: "set", field: `${INSPECTOR} input[name="styleLabelSize"]`, value: "1.2", label: "Size, under Label" },
                { do: "set", field: `${INSPECTOR} select[name="styleLabelDetailLevel"]`, value: "1", valueLabel: "Province", label: "Name detail level" },
            ],
            screenshot: { name: "castle-style", region: "studio" },
            caption: "The Castle style, with its names shown from the Province level.",
            narration: "Pins have styles too. Click Castle, near the top. Under Label, set the size to 1.2, and the name detail level to Province, so castles' names show sooner.",
            pause: 3,
        },
        {
            id: "look",
            title: "See what changed",
            instruction: "Click **Surface map**. Every ocean and sea has a larger name. Then zoom in on the Red Hills: Redwatch, the castle you placed, now shows its name, and so do the others where there is room.",
            action: [
                { do: "click", target: LAYER("Surface map"), label: "Surface map in the layer switcher" },
                { do: "settle" },
                { do: "camera", view: "fit" },
                { do: "settle" },
                { do: "frame", rect: HILLS, label: "Zoom in on the Red Hills." },
            ],
            screenshot: { name: "castles", region: { map: HILLS }, mapOnly: true },
            caption: "Redwatch and other castles, with their names.",
            narration: "Go back to the Surface map. The seas have larger names. Zoom in on the Red Hills, and there's Redwatch, the castle we placed in the last chapter, with its name showing.",
            pause: 4,
        },
        {
            id: "no-room",
            title: "Find a name with no room",
            instruction: "Names are placed so that they don't cover each other, and a name with no room is left out. Set the filter above the list from **All kinds** to **With no room**. The list shows the names that were left out. While **Labels** is open, the map shows them too, faintly. Zoom in on the coast west of Islemark to find the bay there, **Lauda Bay** in the pictures.",
            action: [
                { do: "set", field: KIND_FILTER, value: "noRoom", valueLabel: "With no room", label: "the list's filter" },
                { do: "frame", rect: BAY, label: "Zoom in on the coast west of Islemark." },
            ],
            screenshot: { name: "no-room", region: "studio" },
            caption: "Lauda Bay, shown faintly because it has no room.",
            narration: "On a busy map, some names have no room, so they're left out. To find them, set the filter above the list to With no room. They show faintly on the map, too. Zoom in on the coast west of Islemark, and you can see one. Mine is Lauda Bay.",
            pause: 4,
        },
        {
            id: "drag",
            title: "Place it yourself",
            instruction: "Choose **Place** on the bar, then drag the bay's name a little to the north-east, into open water. A name you have placed stays where you put it, and others make room for it. If your bay already has room, drag any other faint name instead. Then choose **Select**, and set the filter back to **All kinds**.",
            action: [
                { do: "mode", action: "setPickMode", mode: "place", label: "Place" },
                { do: "dragLabel", name: BAY_NAME, owner: "custom", by: [60, -25], label: "Drag the bay's name into open water." },
                { do: "expect", check: (studio, name) => studio.mapLabels.some((each) => each.name === name && Math.abs(each.x - each.feature.x) >= 0.5) || `${name} was not moved`, args: BAY_NAME, within: 30000 },
                { do: "settle" },
                { do: "mode", action: "setPickMode", mode: "select", label: "Select" },
                { do: "set", field: KIND_FILTER, value: "all", valueLabel: "All kinds", label: "the list's filter" },
            ],
            screenshot: { name: "placed", region: { map: BAY }, mapOnly: true },
            caption: "Lauda Bay, placed by hand.",
            note: "While you hold a name, scroll to turn it, or Shift+scroll to resize it.",
            narration: "Choose Place on the bar, then drag it out into open water, and let go. It stays where you put it, and the other names make room.",
            pause: 4,
        },
        {
            id: "save",
            title: "Save",
            instruction: "Choose **Reset view** to see the whole map, then click **Save world**.",
            action: [
                { do: "camera", view: "fit" },
                { do: "click", target: '[data-action="saveMap"]', label: "Save world" },
                { do: "expect", check: (studio) => !studio.isDirty || "the world was not saved", within: 60000 },
            ],
            screenshot: { name: "map", region: { map: [0, 0, 2000, 1600] }, mapOnly: true },
            caption: "The tutorial's Surface map at the end of this page.",
            narration: "Save the world. Next, we'll add a few finishing touches.",
        },
    ],

    whatYouSee: "The Surface map's seas, mountains, forests and rivers have names, with The Sunset Sea east of the continent. The names of seas are larger, castles show theirs, and the bay west of Islemark has its name where you put it.",
    foundry: "Everything on this page is the same in Foundry, where the list of fonts also has the ones from your Foundry world.",
    onYourOwn: "Start with the styles when you want a new look, since one change there reaches the whole world. To make a style from something you have already changed by hand, use **Save as…** in its inspector. If the map is still too busy, set **Detail** to **World** in the **Show** menu, on the map controls, to see only the largest places and realms. See [[Labels]] and [[Styles and icons]].",
    related: ["Labels", "Styles and icons", "Map Canvas"],
};
