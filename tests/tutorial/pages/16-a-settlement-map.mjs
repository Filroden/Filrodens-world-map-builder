// Tutorial page 16: a settlement map. Draws Coverpor from its pin, colours its houses by wealth and
// reads a household, then draws Gazinb, the city below Gladsker Delve, and steps through its levels.

const INSPECTOR = "dialog.fwmb-inspector[open]";
const LAYER = (name) => `.fwmb-layers .fwmb-layer[aria-label^="${name}"]`;

/** A house of the wealthy, just inside Coverpor's north-eastern wall: metres from the middle of the town view. */
const HOUSE = [229, -191];

/** Every version offered is drawn, and the map kept shows. */
const DRAWN = {
    do: "expect",
    check: () => {
        const versions = [...document.querySelectorAll(".fwmb-version[data-state]")];
        return (versions.length > 0 && versions.every((version) => version.dataset.state === "ready")) || "a version is still being drawn";
    },
    within: 300000,
};
const SHOWN = { do: "expect", check: () => !!document.querySelector(".fwmb-settlement-canvas") || "the settlement map does not show", within: 300000 };

/** Finds a pin of the map in view by its name, and opens it in the inspector. */
const findPin = (name) => [
    { do: "tool", tool: "infrastructure", label: "Routes and pins" },
    { do: "set", field: 'input[name="listSearch-pin"]', value: name, label: "Search by name, in Pins" },
    { do: "click", target: `.fwmb-list-item[data-type="pin"]:has(.fwmb-name:text-is("${name}"))`, label: name },
];
const MAKE = { do: "click", target: `${INSPECTOR} [data-inspector-action="makeSettlementMap"]`, label: "Make settlement map…" };
const KEEP = { do: "click", target: '[data-local="keep"]', label: "Keep default" };

export default {
    number: 16,
    chapter: 4,
    slug: "a-settlement-map",
    title: "A settlement map",
    start: "14-cartography-and-saving",
    goal: "Draw a city from its pin, street by street, meet the people in its houses, and visit a city under the ground.",
    intro: `Every town on your maps can have a **settlement map**, which shows its streets, walls and houses. It's drawn from the town's pin and everything round it: how many people live there, the roads that reach it, the land and the climate.

You'll make two: Coverpor, on the surface, and Gazinb, in the cavern below Gladsker Delve. If your world has other names, use any large city on each map, or open the world in **Start from**.`,
    narration: "Every town in this world can have a map of its own, drawn street by street. Let's make two of them.",

    steps: [
        {
            id: "find",
            title: "Find the city",
            instruction: "On the Surface map, click **Routes and pins** on the rail. In the **Pins** list, search for `Coverpor` and click its row.",
            action: [...findPin("Coverpor"), { do: "settle" }],
            narration: "Click Routes and pins on the rail, and search the pins for Coverpor, the capital where our King's Road begins.",
        },
        {
            id: "versions",
            title: "Draw it",
            instruction: "In the inspector, click **Make settlement map…**. Four versions of the city are drawn. They have the same people and the same roads, but different streets. To look at one closely, double-click it.",
            action: [MAKE, DRAWN, { do: "settle" }],
            screenshot: { name: "versions", region: "studio" },
            caption: "Four versions of Coverpor to choose from.",
            note: "If you don't like any of them, click **Three new alternatives**. The default stays the same.",
            narration: "In the inspector, click Make settlement map. You get four versions of the city to choose from. They have the same people, and the same roads, but different streets.",
            pause: 3,
        },
        {
            id: "keep",
            title: "Keep one",
            instruction: "To match the pictures, leave the first one chosen and click **Keep default**. The city opens, with its walls, its markets and the fields that feed it. Move and zoom as on any map.",
            action: [KEEP, SHOWN, { do: "settle" }],
            screenshot: { name: "coverpor", region: "studio" },
            caption: "Coverpor, a walled capital of 27,757 people.",
            note: "The panel has a few choices. **Walls** can be turned off, for example, and **Look** can use the studio's colours. Each one redraws the same city.",
            narration: "Leave the first one chosen, and click Keep default. And here's Coverpor, with its walls, its markets, and the fields around it.",
            pause: 4,
        },
        {
            id: "wealth",
            title: "Find the rich quarter",
            instruction: "On the map controls, click **Thematic views** and choose **Wealth**. The houses are coloured by how well off their people are, from grey for the poor to purple for the wealthy. Most of the wealthy live inside the walls.",
            action: [
                { do: "click", target: '.fwmb-map-menu[data-action="toggleLayerMenu"][aria-label^="Thematic"]', label: "Thematic views on the map controls" },
                { do: "click", target: '[data-local="setView"]:has-text("Wealth")', label: "Wealth" },
                { do: "key", key: "Escape", label: "Press Escape to close the menu." },
                { do: "settle" },
            ],
            screenshot: { name: "wealth", region: "map" },
            caption: "Coverpor's houses, coloured by wealth.",
            narration: "Thematic views work here too. Choose Wealth, and the houses show how well off their people are. Most of the wealthy live inside the walls, and the poorer houses spread outside them.",
            pause: 3,
        },
        {
            id: "household",
            title: "Meet a household",
            instruction: "Click **Households and supply** on the rail. The panel describes the whole city: its people, their trades, and where its food comes from. Zoom in on the houses just inside the wall, and point at one to see who lives there. Click a house to keep its card open.",
            action: [
                { do: "tool", tool: "households", label: "Households and supply" },
                { do: "settle" },
                { do: "town", at: HOUSE, notches: 16, click: true, label: "Zoom in on the houses inside the wall, and click one." },
                { do: "settle" },
            ],
            screenshot: { name: "household", region: "studio" },
            caption: "A merchant's house in Coverpor, with the names, ages and trades of everyone in it.",
            narration: "Click Households and supply on the rail. This is the whole city: how many people it has, what they do, and how it's fed. Now zoom in, and click a house. Everyone in this city has a name, an age, and a place in a family.",
            pause: 5,
        },
        {
            id: "below",
            title: "Go below ground",
            instruction: "Click **Underground 1** in the layer switcher. Click **Routes and pins**, search the pins for `Gazinb` and click its row. This is the Deepfolk's city in the cavern below Gladsker Delve, the cave mouth you followed in the second chapter. Click **Make settlement map…**, then **Keep default**.",
            action: [
                { do: "click", target: LAYER("Underground"), label: "Underground 1 in the layer switcher" },
                { do: "settle" },
                ...findPin("Gazinb"),
                MAKE,
                DRAWN,
                { do: "settle" },
                KEEP,
                SHOWN,
                { do: "settle" },
            ],
            screenshot: { name: "entrance", region: "studio" },
            caption: "Gazinb's Entrance level: the part of the city above ground, built against the hillside.",
            narration: "Now for something different. Click Underground 1, and search the pins for Gazinb. Remember Gladsker Delve, the cave mouth we followed down in chapter two? This is the city at the bottom of it. Click Make settlement map, and keep the default.",
            pause: 3,
        },
        {
            id: "levels",
            title: "Change level",
            instruction: "A place below ground has levels. You're looking at the **Entrance**, where the way down starts at the surface. Click **Cavern floor**, at the top right, to go down to the city itself, among its fields of fungus.",
            action: [
                { do: "click", target: '.fwmb-level[data-local="setLevel"] >> nth=1', label: "Cavern floor in the level switcher" },
                { do: "settle" },
            ],
            screenshot: { name: "cavern-floor", region: "studio" },
            caption: "Gazinb's Cavern floor level.",
            note: "Where a cavern is small, the people carve halls into the rock instead, one below another, and each hall is a level. To see that here, choose **Carved** under **Levels** in the panel.",
            narration: "It has two levels. This is the entrance, up on the hillside. Click Cavern floor, and here's the city underneath, with its fields of fungus.",
            pause: 4,
        },
        {
            id: "save",
            title: "Go back and save",
            instruction: "Click **Back to \"Gazinb\"**, at the top left, to leave the settlement map. Close the inspector, click **Surface map**, then click **Save world** to keep both maps. **Settlement maps**, in the world bar, opens them again.",
            action: [
                { do: "click", target: '[data-local="backToPin"]', label: "Back to “Gazinb”" },
                { do: "settle" },
                { do: "click", target: `${INSPECTOR} .fwmb-overlay-close`, label: "Close on the inspector" },
                { do: "click", target: LAYER("Surface map"), label: "Surface map in the layer switcher" },
                { do: "settle" },
                { do: "camera", view: "fit" },
                { do: "click", target: '[data-action="saveMap"]', label: "Save world" },
                { do: "expect", check: (studio) => !studio.isDirty || "the world was not saved", within: 60000 },
            ],
            narration: "Go back to the Surface map, and save the world, to keep both cities. Next, we'll turn all these maps into pictures you can share.",
            pause: 3,
        },
    ],

    whatYouSee: "**Settlement maps**, in the world bar, lists Coverpor and Gazinb. The world's own maps haven't changed.",
    foundry: "Everything on this page is the same in Foundry. To play in a town, export its map as a picture and use it as a scene's background. See [[Settlement maps]].",
    onYourOwn: `You don't need to make a map for every town. Make one when your players are about to visit. A town suits the place its pin stands in, so a port has quays, and an island town on an air lane has a sky dock.

If you change the world round a town, its map is marked **Out of date**. **Generate again** then draws it afresh.`,
    related: ["Settlement maps", "Routes and pins", "Links"],
};
