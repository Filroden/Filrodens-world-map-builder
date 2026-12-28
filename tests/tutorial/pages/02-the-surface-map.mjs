// Tutorial page 2: the Surface map. Draws P0JBVA's land masks (p0jbva.mjs), so a reader who
// imports this page's checkpoint has exactly the land the rest of the tutorial uses.
import { MASKS } from "./p0jbva.mjs";

const [continent, ...rest] = MASKS;
const islands = rest.filter((mask) => mask.land);
const inlandSea = rest.find((mask) => !mask.land);

/** An empty spot above the map's top edge, inside its margin: right-clicking there finishes a shape. */
const FINISH_AT = [1000, -100];

/** The whole map with room round its edges, for the outlines that run off it. */
const ROOM = ["fit", "zoomOut"];

/** Draws one land mask: Draw on the bar and what it makes, its points, a right-click to finish. */
function drawMask(mask) {
    return [
        { do: "mode", action: "setMaskMode", mode: "draw", label: "Draw" },
        { do: "set", field: 'select[name="sceneMode"]', value: mask.land ? "addMask" : "subtractMask", valueLabel: mask.land ? "Land" : "Ocean", label: "Makes" },
        { do: "shape", points: mask.points, finishAt: FINISH_AT, fitAfterFirst: true, camera: ROOM, label: `Click round the outline of ${mask.name} (${mask.points.length} points), then right-click to finish it.` },
    ];
}

export default {
    number: 2,
    chapter: 1,
    slug: "the-surface-map",
    title: "The Surface map",
    start: "01-new-world",
    goal: "Draw the land on the Surface map: one large continent, three islands and an inland sea.",
    intro: "On a Guided map, **land masks** say where the land is. You draw their outlines, and the engine fills them with hills, mountains and natural coasts. Your shapes will not match the pictures exactly, and that is fine. To carry on with exactly the tutorial's land, use the file in **Start from** at the top of the next page.",
    narration: "Now let's draw the land. We'll outline a continent and three islands, then cut a sea into the middle of the continent.",

    steps: [
        {
            id: "draw",
            title: "Choose Draw",
            instruction: "Choose **Surface map** in the layer switcher and **Map setup**, the first tool on the rail, if they aren't open already. Then choose **Draw** on the bar above the map, and **Land** in **Makes** beside it.",
            action: [
                { do: "tool", tool: "scene", label: "Map setup" },
                { do: "mode", action: "setMaskMode", mode: "draw", label: "Draw" },
                { do: "set", field: 'select[name="sceneMode"]', value: "addMask", valueLabel: "Land", label: "Makes" },
            ],
            screenshot: { name: "bar", region: "bar", pad: 4 },
            caption: "The bar above the map, ready to draw land.",
            narration: "On the Surface map, open Map setup, the first tool on the rail. Choose Draw on the bar above the map, and make sure it's set to make land.",
        },
        {
            id: "continent",
            title: "Draw the continent",
            instruction: "Click **Zoom out** once in the map controls (bottom right), so there is room round the map. Then click to place the points of the continent's outline, going round the shape in the picture below. You can click a little outside the map's edge: the land then runs off the map. Right-click (or press Enter) to finish the shape. It opens in the inspector on the right, and the engine makes the terrain inside it. Click **Reset view** in the map controls to see the whole map beside the inspector.",
            action: [{ do: "camera", view: ROOM, label: "Zoom out once in the map controls." }, ...drawMask(continent), { do: "camera", view: "fit" }],
            screenshot: { name: "continent", region: "studio" },
            caption: "The continent's land mask, with the terrain the engine made inside it.",
            note: "Your outline does not need to match. While drawing, Backspace takes back the last point. Once it is finished, choose **Select** on the bar and click the mask: drag a point to move it, Shift+click the outline to add a point, and Ctrl+click a point to remove it. **Move** and **Resize** move or scale a whole mask.",
            narration: "Zoom out a little, so there's room around the map. Then click around the continent's outline. You can go a little past the edge of the map. Right-click to finish, and the engine fills the shape with land.",
            pause: 4,
        },
        {
            id: "islands",
            title: "Draw the islands",
            instruction: "Draw the three islands to the east the same way: click round each one and right-click to finish it, before starting the next. Each land mask is listed in the panel's **Land masks** section.",
            action: [
                ...islands.flatMap((mask) => drawMask(mask)),
                { do: "camera", view: "fit" },
                {
                    do: "expect",
                    check: (studio, count) => studio.landMasks.filter((mask) => mask.operation === "add").length === count || `${studio.landMasks.length} land masks drawn`,
                    args: islands.length + 1,
                },
            ],
            screenshot: { name: "islands", region: "studio" },
            caption: "The continent and the three islands, listed under Land masks.",
            note: "> **Tip:** the land is made again after each shape, which takes a few seconds at this size. To draw several without waiting, turn on the pause button on the bar first, then click **Apply changes** when you are ready.",
            narration: "Add the three islands to the east of the continent in the same way, finishing each one with a right-click.",
            pause: 3,
        },
        {
            id: "inland-sea",
            title: "Cut the inland sea",
            instruction: "Choose **Ocean** in **Makes** and draw the inland sea in the middle of the continent. An ocean mask cuts water out of the land beneath it.",
            action: [...drawMask(inlandSea), { do: "camera", view: "fit" }],
            screenshot: { name: "inland-sea", region: "studio" },
            caption: "The ocean mask cuts an inland sea out of the continent.",
            narration: "Next, change Land to Ocean, and draw the inland sea. An ocean mask cuts water out of the land.",
            pause: 3,
        },
        {
            id: "stop",
            title: "Stop drawing",
            instruction: "Click **Stop drawing** in the panel, close the inspector with its **Close** button (top right), and click **Reset view** to see the whole map.",
            action: [
                { do: "click", target: { role: "button", name: "Stop drawing" }, label: "Stop drawing" },
                { do: "click", target: "dialog.fwmb-inspector[open] .fwmb-overlay-close", label: "Close on the inspector" },
                { do: "camera", view: "fit" },
                {
                    do: "expect",
                    check: (studio, expected) => {
                        const drawn = studio.landMasks.map((mask) => ({ operation: mask.operation, points: mask.points.map(({ x, y }) => [x, y]) }));
                        return JSON.stringify(drawn) === JSON.stringify(expected) || "the land masks are not P0JBVA's";
                    },
                    args: MASKS.map((mask) => ({ operation: mask.land ? "add" : "subtract", points: mask.points })),
                    message: "land masks",
                },
            ],
            narration: "Stop drawing, and close the inspector.",
        },
        {
            id: "save",
            title: "See the land, and save",
            instruction: "At the foot of the panel, under **Next**, click **Terrain ▸**. Every panel ends with the tool that usually comes next, and leaving **Map setup** hides the masks, so you see the land on its own. Then click **Save world**.",
            action: [
                { do: "tool", tool: "terrain", label: "Terrain" },
                { do: "settle" },
                { do: "click", target: '[data-action="saveMap"]', label: "Save world" },
                { do: "expect", check: (studio) => !studio.isDirty || "the world was not saved", within: 60000 },
            ],
            screenshot: { name: "map", region: { map: [0, 0, 2000, 1600] }, mapOnly: true },
            caption: "The tutorial's Surface map at the end of this page.",
            note: "The **Geology map** now has an orange mark in the layer switcher: it is **Out of date**, since the land has changed under it. That will happen each time you reshape the land, and it does no harm. Page 6 brings it up to date.",
            narration: "At the foot of the panel, click Next, Terrain. Every panel ends with the tool that usually comes next. The outlines are hidden, and there's our world. You'll see an orange mark on the Geology map. That just means the land has changed since it was made, and we'll come back to it once the land is finished. Save the world, and next, we're going to shape the land.",
            pause: 4,
        },
    ],

    whatYouSee: "One large continent running from the north-west corner down to the south, three islands to the east and an inland sea, all with hills, mountains and coasts the engine made. The colours come from the biomes, which are worked out from the terrain and the climate. Later pages change both.",
    foundry: "Everything on this page is the same in Foundry.",
    onYourOwn: "To try other land on the same outlines, change **Map seed** and click **Make the Surface map again…**. The land masks are kept, but anything else drawn on the map is lost, so do this before you start work on it. With no shape in mind, **Random map** on the bar draws a whole set of land and seas for you to edit. If you are remaking a map you already have, [[Reference image]] lays its picture over the map to trace.",
    related: ["Map setup", "Terrain", "Map Canvas"],
};
