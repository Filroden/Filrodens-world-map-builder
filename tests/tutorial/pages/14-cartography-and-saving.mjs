// Tutorial page 14: cartography and saving. Adds a scale bar, a border, a compass rose, a title and
// a grid to the Surface map, saves the world and backs it up.

/** The map's bottom left corner, where the scale bar is drawn. */
const CORNER = [0, 1200, 800, 1600];

/** The Red Hills, for the grid. */
const HILLS = [1030, 330, 1430, 740];

const PANEL = '[data-region="context"]';
const INSPECTOR = "dialog.fwmb-inspector[open]";

/** Add decoration's menu on the bar, and one of its items by kind. */
const ADD_MENU = '[data-region="editToolbar"] .fwmb-bar-add > button';
const addItem = (kind) => `[data-region="editToolbar"] [data-action="addDecoration"][data-kind="${kind}"]`;

/** A design's picture in the inspector, by its value. */
const design = (name, value) => `${INSPECTOR} .fwmb-design-option:has(input[name="${name}"][value="${value}"])`;

const CLOSE = { do: "click", target: `${INSPECTOR} .fwmb-overlay-close`, label: "Close on the inspector" };

/** The map controls' Show button, which opens its menu and closes it. */
const SHOW = '.fwmb-map-menu[data-action="toggleLayerMenu"][aria-label^="Show"]';

/** Checks the map has a decoration of a kind. */
const decorated = (kind) => ({
    do: "expect",
    check: (studio, wanted) => (studio.mapDecorations ?? []).some((each) => each.kind === wanted) || `no ${wanted} on the map`,
    args: kind,
    within: 30000,
});

export default {
    number: 14,
    chapter: 3,
    slug: "cartography-and-saving",
    title: "Cartography and saving",
    start: "13-labels-and-styles",
    goal: "Give the Surface map a scale bar, a border, a compass rose, a title and a grid, then save the world and back it up.",
    intro: `**Cartography** holds the finishing touches that lie over a map. Each of the world's maps has its own, except the grid, which they all share.

When the map is finished, you'll make a **backup**, so that you can't lose the world.`,
    narration: "It's time for the finishing touches: a scale bar, a border, a compass, and a title. Then we'll make sure the world is safe.",

    steps: [
        {
            id: "scale-bar",
            title: "Add a scale bar and a border",
            instruction: `Click **Cartography** on the rail, then:

- Under **Scale bar**, tick **Enable scale bar**.
- Under **Border**, tick **Enable map border** and set **Border style** to **Ornate**.

Zoom in on the bottom left corner to see them both. The scale bar matches the size of your world.`,
            action: [
                { do: "tool", tool: "cartography", label: "Cartography" },
                { do: "set", field: 'input[name="cartographyScaleEnable"]', value: true, label: "Enable scale bar" },
                { do: "set", field: 'input[name="cartographyBorderEnable"]', value: true, label: "Enable map border" },
                { do: "set", field: 'select[name="cartographyBorderStyle"]', value: "ornate", valueLabel: "Ornate", label: "Border style" },
                { do: "expect", check: (studio) => (studio.uiState.cartographyScaleEnable && studio.uiState.cartographyBorderEnable) || "no scale bar or border", within: 30000 },
                { do: "settle" },
                { do: "frame", rect: CORNER, label: "Zoom in on the bottom left corner." },
            ],
            screenshot: { name: "scale-bar", region: { map: CORNER }, mapOnly: true },
            caption: "The scale bar and the ornate border.",
            narration: "Click Cartography on the rail. Turn on the scale bar, then the map border, and set the border style to Ornate. Zoom in on the bottom left corner, and you'll see them both. The scale bar already matches the size of the world.",
            pause: 4,
        },
        {
            id: "compass",
            title: "Add a compass rose",
            instruction: "Click **Reset view**. Then click **Add decoration** on the bar and choose **Compass rose**. In the inspector, choose the **Mariner's** design, and set **Colour scheme** to **Sea chart**. The rose is in the bottom right corner: click **Reset view** again if the inspector has pushed it out of sight.",
            action: [
                { do: "camera", view: "fit" },
                { do: "click", target: ADD_MENU, label: "Add decoration" },
                { do: "click", target: addItem("compass"), label: "Compass rose" },
                { do: "settle" },
                { do: "click", target: design("compassDesign", "mariner"), label: "Mariner's" },
                { do: "set", field: `${INSPECTOR} select[name="compassScheme"]`, value: "seaChart", valueLabel: "Sea chart", label: "Colour scheme" },
                decorated("compass"),
                { do: "settle" },
                { do: "camera", view: "fit" },
            ],
            screenshot: { name: "compass", region: "studio" },
            caption: "A mariner's compass rose, in the inspector.",
            narration: "Reset the view. On the bar, click Add decoration, and choose Compass rose. In the inspector, pick the mariner's design, and the Sea chart colours. There it is, in the bottom right corner.",
            pause: 3,
        },
        {
            id: "title",
            title: "Add a title",
            instruction: "Close the inspector. Click **Add decoration** again and choose **Cartouche**, a panel that holds the map's title. Choose the **Ribbon** design, then type `The known lands` in **Subtitle** and press Enter.",
            action: [
                CLOSE,
                { do: "click", target: ADD_MENU, label: "Add decoration" },
                { do: "click", target: addItem("cartouche"), label: "Cartouche" },
                { do: "settle" },
                { do: "click", target: design("cartoucheDesign", "ribbon"), label: "Ribbon" },
                { do: "set", field: `${INSPECTOR} input[name="cartoucheSubtitle"]`, value: "The known lands", commit: "Enter", label: "Subtitle" },
                decorated("cartouche"),
                { do: "settle" },
                CLOSE,
                { do: "camera", view: "fit" },
            ],
            screenshot: { name: "title", region: { map: [0, 0, 2000, 1600] }, mapOnly: true },
            caption: "The finished map, with its title and its compass rose.",
            note: "To move a decoration, choose **Move** on the bar and drag it. The names on the map move out of its way.",
            narration: "Close the inspector, and click Add decoration again. This time choose Cartouche, a panel for the map's title. Pick the ribbon, and give it a subtitle: The known lands. You can move either of them, by choosing Move on the bar.",
            pause: 5,
        },
        {
            id: "grid",
            title: "Set the grid",
            instruction: "If you'll play on this map, give it a grid. Under **Grid**, set **Grid pattern** to **Hexagonal (columns)**, and zoom in on the Red Hills to see it.",
            action: [
                { do: "set", field: 'select[name="gridType"]', value: "hexC", valueLabel: "Hexagonal (columns)", label: "Grid pattern" },
                { do: "settle" },
                { do: "frame", rect: HILLS, label: "Zoom in on the Red Hills." },
            ],
            screenshot: { name: "grid", region: { map: HILLS }, mapOnly: true },
            caption: "Hexagons over the Red Hills.",
            narration: "If you're going to play on this map, you may want a grid. Set the grid pattern to Hexagonal, in columns, and zoom in on the Red Hills to see it.",
            pause: 3,
        },
        {
            id: "hide-grid",
            title: "Hide it again",
            instruction: "The grid can be hidden and still be there when you need it. Click **Show** on the map controls, then **Map aids**, and untick **Grid**.",
            action: [
                { do: "camera", view: "fit" },
                { do: "click", target: SHOW, label: "Show on the map controls" },
                { do: "click", target: '[data-action="openShowPart"][data-show-part="aids"]', label: "Map aids" },
                { do: "click", target: '[data-show-panel="aids"] [data-action="toggleGrid"]', label: "Grid" },
                { do: "expect", check: (studio) => (!studio.uiState.gridVisible && studio.uiState.gridType === "hexC") || "the grid is still shown, or no longer set", within: 30000 },
            ],
            settle: false,
            screenshot: { name: "hide-grid", region: "studio", keepFocus: true },
            caption: "The map aids, with the grid hidden.",
            note: "A scene you export to Foundry gets this grid, whether it is hidden or not. An image has it only while it is shown.",
            narration: "We don't need to see it all the time. On the map controls, click Show, then Map aids, and untick Grid. It's still there when you need it.",
            pause: 3,
        },
        {
            id: "save",
            title: "Save the world",
            instruction: "Click **Save world**. There is no autosave, so save often.",
            action: [
                { do: "click", target: SHOW, label: "Show again, to close its menu" },
                { do: "click", target: '[data-action="saveMap"]', label: "Save world" },
                { do: "expect", check: (studio) => !studio.isDirty || "the world was not saved", within: 60000 },
            ],
            narration: "Now save the world. Nothing is saved by itself, so do this often.",
        },
        {
            id: "back-up",
            title: "Back it up",
            instruction: "On the web, your worlds are kept in this browser, so clearing its data would delete them. Click **Open world…** in the world bar. At the foot of **Worlds**, click **Back up all**. Every world you have saved goes into one file in your downloads. Keep it somewhere safe.",
            action: [
                { do: "click", target: '.fwmb-barbtn[data-action="changeTool"][data-tool="manage"]', label: "Open world… in the world bar" },
                { do: "settle" },
                { do: "download", target: `${PANEL} .fwmb-worlds-foot-buttons [data-action="backUpMaps"]`, file: "fwmb-tutorial-backup.zip", label: "Back up all" },
                { do: "settle" },
            ],
            screenshot: { name: "back-up", region: "studio" },
            caption: "Worlds, with the backup buttons at its foot.",
            note: "In Chrome or Edge on a computer, **Keep a copy in a folder…** does this for you every time you save. To bring worlds back from a backup, use **Restore…**.",
            narration: "On the web, your worlds are kept in this browser, and clearing its data would delete them. So click Open world, and then, at the bottom, Back up all. Every world goes into one file, in your downloads. In Chrome or Edge, you can also choose Keep a copy in a folder, and it happens every time you save. So that's our world, finished and safe. In the next chapter, we'll explore it, build a map of one of its towns, and export the maps to share.",
            pause: 4,
        },
    ],

    whatYouSee: "The Surface map has an ornate border, a scale bar, a compass rose and a title. The world is saved, and there is a backup in your downloads.",
    foundry: "Worlds are kept with your Foundry world, not in the browser, so a backup of the Foundry world includes them. **Back up all** works there too, but **Keep a copy in a folder…** is only on the web.",
    onYourOwn: "Do the same for the world's other maps, so that each has its own title. Decorations can be pictures of your own, such as a sea monster: choose **Image** in **Add decoration**. Make a backup at the end of every session. See [[Cartography]] and [[Saving and backups]].",
    related: ["Cartography", "Saving and backups", "Worlds"],
};
