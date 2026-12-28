// Tutorial page 11: realms and provinces. Edits the generated Political set by hand (the two realms
// on the eastern island become one, renamed and recoloured) and paints a region of the reader's
// own, the Red Hills, in a set of its own over the eastern desert.

/** Strokes back and forth across the eastern desert, one stamp per point, shorter at the top and foot. */
const HILLS_STROKES = [
    [420, 1090, 1270],
    [490, 1060, 1300],
    [560, 1060, 1300],
    [630, 1090, 1240],
].map(([y, from, to], row) => {
    const xs = Array.from({ length: Math.floor((to - from) / 30) + 1 }, (_, i) => from + i * 30);
    return (row % 2 ? xs.toReversed() : xs).map((x) => [x, y]);
});

/** The eastern desert and the land round it. */
const HILLS_VIEW = [900, 300, 1460, 750];

const PANEL = '[data-region="context"]';
const INSPECTOR = "dialog.fwmb-inspector[open]";
const DIALOG = "dialog.fwmb-overlay-modal[open]";

/** A row of a list, by the name it shows. */
const row = (kind, name) => `.fwmb-${kind}-row:has(:text-is("${name}"))`;

/** Checks for (or against) a realm by its name. */
const realm = (name, there = true) => ({
    do: "expect",
    check: (studio, [wanted, expected]) => studio.layerSets.find((set) => set.name === "Political").levels[0].regions.some((region) => region.name === wanted) === expected || `${wanted} is ${expected ? "not " : "still "}a realm`,
    args: [name, there],
    within: 30000,
});

export default {
    number: 11,
    chapter: 2,
    slug: "realms-and-provinces",
    title: "Realms and provinces",
    start: "10-settling-every-map",
    goal: "Unite two realms, rename and recolour the result, then paint a region of your own.",
    intro: `The **Regions** tool holds every area on the map with a border: realms and their provinces, and any others you want, such as climate bands or a guild's territory.

They are kept in **sets**. Each set is one way of dividing the map, and has one or more **tiers**. The set your run made is called **Political**, and its tiers are realms, duchies and counties.

The names on this page are from the tutorial's own world. If yours are different, use any two neighbouring realms, or open the world in **Start from**.`,
    narration: "The run has divided the land into realms. Now let's change them, and make them our own.",

    steps: [
        {
            id: "open",
            title: "Open Regions",
            instruction: "On the Surface map, click **Regions** on the rail. **Political** is chosen, with its realms listed below. Click a realm to see its duchies, and a duchy to see its counties.",
            action: [
                { do: "tool", tool: "regions", label: "Regions" },
                { do: "click", target: row("set", "Political"), label: "Political" },
            ],
            narration: "Click Regions on the rail. Here's the Political set, with its realms. Each realm has its duchies, and each duchy has its counties. If yours have different names, just choose any two neighbours as we go.",
            pause: 3,
        },
        {
            id: "find",
            title: "Find the island",
            instruction: "The large island in the east is split between **Skrogennia** and **Flakstad**. Click **Skrogennia** in the list, then its **Focus view** button, to zoom to it.",
            action: [
                { do: "click", target: row("region", "Skrogennia"), label: "Skrogennia" },
                { do: "point", target: row("region", "Skrogennia"), label: "Skrogennia's row" },
                { do: "click", target: `${row("region", "Skrogennia")} [data-action="zoomToFeature"]`, label: "Focus view" },
            ],
            screenshot: { name: "island", region: "studio" },
            caption: "Skrogennia, outlined on the map and open in the inspector.",
            narration: "The big island in the east is split between two realms. Choose the larger one, Skrogennia, and click Focus view to zoom to it.",
            pause: 3,
        },
        {
            id: "merge",
            title: "Unite the realms",
            instruction: "Click **Flakstad** in the list. At the foot of the inspector, click **Merge into…**. Choose **Skrogennia** in the dialogue, then click **Merge region**. Flakstad's land joins Skrogennia, and its duchy and counties come with it.",
            action: [
                { do: "click", target: row("region", "Flakstad"), label: "Flakstad" },
                { do: "click", target: `${INSPECTOR} [data-inspector-action="merge"]`, label: "Merge into…" },
                { do: "waitForDialog" },
                { do: "set", field: `${DIALOG} select[name="mergeInto"]`, value: "Skrogennia", label: "Merge into" },
                { do: "dialog", button: "Merge region" },
                realm("Flakstad", false),
            ],
            narration: "Now choose its neighbour, Flakstad. In the inspector, click Merge into, choose Skrogennia, and click Merge region. The two realms are now one, and Flakstad's duchy and counties came along with it.",
            pause: 3,
        },
        {
            id: "rename",
            title: "Rename and recolour it",
            instruction: "Click **Skrogennia** in the list. In the inspector, change **Name** to `Islemark` and press Enter, then set **Colour**, under **Fill**, to `#3f8f7a`.",
            action: [
                { do: "click", target: row("region", "Skrogennia"), label: "Skrogennia" },
                { do: "set", field: `${INSPECTOR} input[name="regionName"]`, value: "Islemark", commit: "Enter", label: "Name" },
                { do: "set", field: `${INSPECTOR} input[name="regionFillColor"]`, value: "#3f8f7a", label: "Colour" },
                realm("Islemark"),
            ],
            screenshot: { name: "islemark", region: "studio" },
            caption: "Islemark, one realm in sea green.",
            note: "The Surface map is now marked **Out of date** in the layer switcher, because its realms have changed since the run. That's expected, and there is no need to generate again. If you ever do, the regions you changed are kept. To keep one you haven't changed, click the lock on its row.",
            narration: "Choose Skrogennia again. Rename it Islemark, and give it a sea-green colour. The Surface map is now marked as out of date, but that's only because we've changed its realms. You can leave it as it is.",
            pause: 4,
        },
        {
            id: "own-set",
            title: "Make a set of your own",
            instruction: "Regions aren't only for realms. Click **Reset view**. Under **Sets**, click **+ Region set**, type `Lands` and press Enter. It has one empty tier, **Tier 1**. Click **Edit tier**, the pencil on its heading, and drag **Territorial waters** down to `0`, so that its regions stop at the coast.",
            action: [
                { do: "camera", view: "fit" },
                { do: "click", target: `${PANEL} [data-action="addLayerSet"]`, label: "+ Region set" },
                { do: "set", field: `${PANEL} [data-list-naming]`, value: "Lands", commit: "Enter", label: "the set's name" },
                { do: "click", target: `${PANEL} [data-action="editLevel"]`, label: "Edit tier" },
                { do: "set", field: `${INSPECTOR} input[name="levelWatersPx"]`, value: 0, label: "Territorial waters" },
                { do: "expect", check: (studio) => studio.layerSets.some((set) => set.name === "Lands") || "no set named Lands", within: 30000 },
            ],
            screenshot: { name: "lands", region: "studio" },
            caption: "The new Lands set, with its tier open in the inspector.",
            narration: "Regions aren't only for realms. Reset the view, and click Region set to add a set of your own, called Lands. Then click Edit tier, and set the territorial waters to nought, so its regions stop at the coast.",
            pause: 3,
        },
        {
            id: "red-hills",
            title: "Paint the Red Hills",
            instruction: "Click **+ Region in “Lands”**, type `The Red Hills` and press Enter. Choose **Paint** on the bar and set **Size** to `60`. Paint over the desert in the east of the continent. While you paint, the realms are hidden so that you can see the land.",
            action: [
                { do: "click", target: `${PANEL} [data-action="addRegion"]`, label: "+ Region in “Lands”" },
                { do: "set", field: `${PANEL} [data-list-naming]`, value: "The Red Hills", commit: "Enter", label: "the region's name" },
                { do: "mode", action: "setRegionMode", mode: "paint", label: "Paint" },
                { do: "set", field: '[data-region="editToolbar"] input[name="brushSize"]', value: 60, label: "Size" },
                ...HILLS_STROKES.map((path) => ({ do: "brush", path, label: "Paint across the desert." })),
                { do: "settle" },
                { do: "frame", rect: HILLS_VIEW, label: "Zoom in on the Red Hills." },
            ],
            screenshot: { name: "red-hills", region: { map: HILLS_VIEW }, mapOnly: true },
            caption: "The Red Hills, painted over the eastern desert.",
            note: "**Erase** takes land away from a region, and **Fill** gives it a whole connected area in one click. You can repaint the borders of realms, duchies and counties in the same way.",
            narration: "Add a region to it, called The Red Hills. Choose Paint, set the size to 60, and paint over the desert in the east. The realms are hidden while you paint, so you can see the land.",
            pause: 4,
        },
        {
            id: "save",
            title: "Stop and save",
            instruction: "Click **Stop painting** at the foot of the panel and close the inspector. Then click **Save world**.",
            action: [
                { do: "click", target: { role: "button", name: "Stop painting" }, label: "Stop painting" },
                { do: "click", target: `${INSPECTOR} .fwmb-overlay-close`, label: "Close on the inspector" },
                { do: "camera", view: "fit" },
                { do: "settle" },
                { do: "click", target: '[data-action="saveMap"]', label: "Save world" },
                { do: "expect", check: (studio) => !studio.isDirty || "the world was not saved", within: 60000 },
            ],
            screenshot: { name: "map", region: { map: [0, 0, 2000, 1600] }, mapOnly: true },
            caption: "Islemark in the east, and the Red Hills over the desert.",
            narration: "Stop painting, close the inspector, and save the world. Next, we're going to draw some roads, and add some places of our own.",
        },
    ],

    whatYouSee: "The large eastern island is one realm, Islemark, in sea green. **Regions** has a second set, **Lands**, with one region in it, the Red Hills.",
    foundry: "Everything on this page is the same in Foundry. When you export to a scene, regions can have journal pages of their own.",
    onYourOwn: "Use the realms from a run as a starting point, then merge, rename and repaint them until the map tells your story. A tier can sit below another, so you can lay out provinces inside your own regions with **+ Tier below**. If you'd rather draw the realms first and have the run settle them, see [Your own realms](Regions#your-own-realms).",
    related: ["Regions", "Peoples and realms", "Styles and icons"],
};
