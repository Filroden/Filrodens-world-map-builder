// Tutorial page 18: a regional world. Cuts the Red Hills out of the tutorial's world at four times
// the detail, with its villages and market towns filled in, and goes to the parent's settings and back.

const WORLD = ".fwmb-layers > .fwmb-layer--world";
const DIALOG = "dialog.fwmb-overlay-modal[open]";

/** The crop on Tutorial world: the Red Hills, from the mountains in the north to Coverpor. */
const CROP = { from: [1040, 300], to: [1440, 740] };

/** The country round Coverpor on the regional world, framed for its picture: x0, y0, x1, y1 in pixels. */
const COVERPOR = [400, 1290, 1000, 1720];

const opened = (name) => ({ do: "expect", check: (studio, world) => studio.world?.name === world || `${world} is not open`, args: name, within: 300000 });

export default {
    number: 18,
    chapter: 5,
    slug: "a-regional-world",
    title: "A regional world",
    start: "17-exporting-and-sharing",
    goal: "Cut the Red Hills out of your world as a regional world of their own, at four times the detail, with villages and market towns filled in.",
    intro: `Tutorial world is about 4,300 km across, so one pixel of it is more than 2 km. That is right for realms and sea lanes, but too coarse for the valley where your adventure begins. A **regional world** is a closer view of one part. You draw a crop on the Surface map, and the studio makes a new world from it, with finer coasts and hills, and with your places, realms, roads and names already on it.

If your world has other places where the pictures have the Red Hills and Coverpor, crop any part of it you like, or open the world in **Start from**.`,
    narration: "Our world is thousands of kilometres across, which is too far away to see a single valley. So now we'll zoom in on one part of it. We'll cut the Red Hills out as a regional world, with much finer detail.",

    steps: [
        {
            id: "open",
            title: "Open Cut regional world…",
            instruction: "Choose **World** in the layer switcher and click **Cut regional world…** on the rail. The Surface map opens for you to draw on. In the panel, under **Crop**, set **New resolution** to `1600`. This is the width of the new world in pixels. Its height will follow the shape you draw.",
            action: [
                { do: "click", target: WORLD, label: "World" },
                { do: "click", target: '.fwmb-rail-btn[data-tool="worldCut"]', label: "Cut regional world…" },
                { do: "settle" },
                { do: "set", field: 'input[name="regionalTargetWidth"]', value: 1600, label: "New resolution" },
            ],
            narration: "Choose World in the layer switcher, then Cut regional world. The Surface map opens for you to draw on. First, set the new resolution to one thousand six hundred pixels wide.",
        },
        {
            id: "crop",
            title: "Draw the crop",
            instruction: "Drag on the map from the mountains north-west of the Red Hills to the sea south-east of Coverpor, as in the picture. To adjust the crop, drag inside it to move it, or drag a corner to resize it. **Zoom** says how much closer the new world will be: ×4 here. Then tick **Fill in villages and market towns**, under **The new regional world**. The parent world has no room for its smallest places, but this one does.",
            action: [
                { do: "drag", ...CROP, label: "Drag on the map from the north-west of the Red Hills to the south-east of Coverpor." },
                { do: "set", field: 'input[name="regionalInfill"]', value: true, label: "Fill in villages and market towns" },
                { do: "expect", check: (studio) => (document.querySelector("#fwmb-readout-regional-zoom")?.textContent === "×4" && studio.uiState.regionalInfill === true) || "the crop is not at ×4 with Fill in ticked", within: 10000 },
            ],
            screenshot: { name: "crop", region: "studio" },
            caption: "The crop round the Red Hills, at ×4, with Fill in villages and market towns ticked.",
            note: "With **Line up with the map's grid** ticked, the crop moves a little when you let go, so that the two worlds' grids match. Untick it to keep the crop exactly where you drew it.",
            narration: "Drag a box on the map, from the mountains north-west of the Red Hills to the sea south-east of Coverpor. You can drag the box to move it, or its corners to resize it. The zoom shows that this will be four times closer. Then tick Fill in villages and market towns. There was no room for them on the big map, but there will be here.",
            pause: 3,
        },
        {
            id: "cut",
            title: "Cut it",
            instruction: "Click **Cut regional world…** at the foot of the panel, name it `The Red Hills` and click **Cut regional world**. It takes a minute or so, then the new world opens. Tutorial world is unchanged, and still in **Worlds**.",
            action: [
                { do: "click", target: '.fwmb-panel-foot [data-action="cutRegionalWorld"]', label: "Cut regional world…" },
                { do: "dialog", button: "ok", input: "The Red Hills", label: "Cut regional world" },
                { do: "settle" },
                opened("The Red Hills"),
                { do: "expect", check: (studio) => (studio.mapWidth === 1600 && studio.mapPins.some((pin) => pin.generated?.tier === "village")) || "the villages were not filled in", within: 300000 },
                { do: "settle" },
                { do: "camera", view: "fit" },
            ],
            screenshot: { name: "region", region: { map: [0, 0, 1600, 1760] }, mapOnly: true },
            caption: "The Red Hills as a world of its own, with hundreds of new villages.",
            note: "If you are asked to save first, click the button to save. A regional world is cut from the saved world, so that the two match.",
            narration: "Click Cut regional world, and name it The Red Hills. It takes a minute or so, and then your new world opens. The title and the compass have come with it, along with every realm, road and name.",
            pause: 4,
        },
        {
            id: "closer",
            title: "Look closer",
            instruction: "Click **Peoples and realms** on the rail, to put the land masks away, and zoom in on Coverpor with the mouse wheel. The King's Road still runs north from the city, but now there are villages along it, joined by lanes that the larger map had no room for.",
            action: [
                { do: "tool", tool: "generate", label: "Peoples and realms" },
                { do: "frame", rect: COVERPOR, label: "Zoom in on Coverpor." },
            ],
            screenshot: { name: "coverpor", region: { map: COVERPOR }, mapOnly: true },
            caption: "Coverpor and the country round it, with its villages and lanes.",
            note: "**Generate** is off on this panel. A regional world keeps the peoples and realms of the world it was cut from, so that they always match. **Fill in** adds villages and market towns if you didn't tick it when you made the cut.",
            narration: "Zoom in on Coverpor. The King's Road still runs north from the city, but now there are villages along it, with lanes between them.",
            pause: 4,
        },
        {
            id: "maps",
            title: "See what came with it",
            instruction: "Click **Reset view**, then choose **World** in the layer switcher. Every map of the world was cut, not only the Surface map: the overview shows the Geology map, the caverns of Underground 1 and the sky islands over the Red Hills too. **Cut from** names the world it came from.",
            action: [
                { do: "camera", view: "fit", label: "Reset view" },
                { do: "click", target: WORLD, label: "World" },
                { do: "settle" },
            ],
            screenshot: { name: "overview", region: "studio" },
            caption: "The Red Hills' overview: all four maps, and the world it was cut from.",
            narration: "Go back to World, and you'll see that every map was cut. The rock, the caverns below and the islands above have all come along.",
            pause: 3,
        },
        {
            id: "save",
            title: "Save it",
            instruction: "Click **Save world**. The Red Hills has its own land, places and names, which you can change as you like without touching Tutorial world.",
            action: [
                { do: "click", target: '[data-action="saveMap"]', label: "Save world" },
                { do: "expect", check: (studio) => (!!studio.currentSaveId && !studio.isDirty) || "the world was not saved", within: 60000 },
            ],
            narration: "Save it. You can now change the land, the places and the names here, without touching the world you cut it from.",
        },
        {
            id: "parent",
            title: "Visit the parent",
            instruction: "Some things are still shared. Click **Cultures** on the rail. A regional world reads its cultures, ages, styles, biomes and climate from its parent, so here you can only look at them. To change them, click **Open parent world settings**, then **Open “Tutorial world”**. The same page opens in Tutorial world, where you can edit it.",
            action: [
                { do: "click", target: '.fwmb-rail-btn[aria-label^="Cultures"]', label: "Cultures" },
                { do: "settle" },
                { do: "click", target: { role: "button", name: "Open parent world settings" }, label: "Open parent world settings" },
                { do: "waitForDialog" },
                { do: "click", target: `${DIALOG} .fwmb-btn--primary`, label: "Open “Tutorial world”" },
                { do: "settle" },
                opened("Tutorial world"),
                { do: "settle" },
            ],
            screenshot: { name: "parent", region: "studio" },
            caption: "Tutorial world's cultures, with Back to “The Red Hills” in the world bar.",
            note: "If you started this page's world from a file and Tutorial world isn't in **Worlds**, there is no parent to open. Skip this step and the next.",
            narration: "Some things are still shared. Open Cultures, and you'll find you can only read them, because they belong to the parent world. Click Open parent world settings, and you're taken to the same page in Tutorial world, where you can change them.",
            pause: 3,
        },
        {
            id: "back",
            title: "And come back",
            instruction: "Leave the cultures as they are, and click **Back to “The Red Hills”** in the world bar. You can also open either world from **Worlds** at any time: click Tutorial world there, and The Red Hills is listed under **Its family** in the inspector.",
            action: [
                { do: "click", target: { role: "button", name: "Back to “The Red Hills”" }, label: "Back to “The Red Hills”" },
                { do: "settle" },
                opened("The Red Hills"),
                { do: "settle" },
            ],
            narration: "We'll leave them alone, and click Back to The Red Hills. You can cut as many regional worlds as you like, and even cut one from another. In the last page, we'll use this one to try some further tips.",
        },
    ],

    whatYouSee: "Two worlds in **Worlds**: Tutorial world, as it was, and under it The Red Hills, 1,600 by 1,760 pixels, with villages, market towns and lanes between the places it inherited.",
    foundry: "Everything on this page is the same in Foundry.",
    onYourOwn: `Finish the parent before you cut from it. If you change it later, the regional world is marked **Out of date** and **Cut again…** makes a new one, but the new one doesn't have the changes you made on the old.

Cut a region for each part of the world your players visit, and cut again from that for a single valley. If you want a region to go its own way, with its own cultures and realms, choose it in **Worlds** and click **Clone as new…**. See [[Regional worlds]].`,
    related: ["Regional worlds", "Peoples and realms", "Worlds", "Maps and layers"],
};
