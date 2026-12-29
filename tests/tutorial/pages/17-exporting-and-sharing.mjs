// Tutorial page 17: exporting and sharing. Hides a secret from the players, exports every map as a
// picture, and Coverpor's settlement map as a report. Foundry's scenes are told, not played, since
// the runner works the web studio.

const PANEL = '[data-region="context"]';
const INSPECTOR = "dialog.fwmb-inspector[open]";
const DIALOG = "dialog.fwmb-overlay-modal[open]";
const MENU = (name) => `.fwmb-map-menu[data-action="toggleLayerMenu"][aria-label^="${name}"]`;

/** The north of the Red Hills, round Gladsker Delve. */
const DELVE = [1140, 330, 1380, 480];

/** Ticks one of the world's other maps in Export image, by its name. */
const alsoMap = (name) => ({ do: "set", field: `${DIALOG} [data-export-part="parts"] label:has(span:text-is("${name}")) input`, value: true, valueLabel: "ticked", label: name });

/** Every format's size has been worked out. */
const SIZED = {
    do: "expect",
    check: () => {
        const sizes = [...document.querySelectorAll("dialog.fwmb-export[open] .fwmb-format-size")];
        return (sizes.length > 0 && sizes.every((size) => /\d/.test(size.textContent))) || "a format's size is not worked out";
    },
    within: 60000,
};
const WEBP = { do: "click", target: `${DIALOG} [data-export-format="webp90"]`, label: "WebP, 90% quality" };

/** Export's button in the dialogue, whose file is kept in the temporary folder. */
const save = (file, label) => ({ do: "download", target: `${DIALOG} [data-overlay-action="export"]`, file, label });

/** Ticks or unticks GM only in the Visibility menu. */
const GM_ONLY = [
    { do: "click", target: MENU("Visibility"), label: "Visibility on the map controls" },
    { do: "click", target: '[data-action="toggleViewFilter"][data-filter="gm"]', label: "GM only" },
    { do: "click", target: MENU("Visibility"), label: "Visibility again, to close its menu" },
];

export default {
    number: 17,
    chapter: 4,
    slug: "exporting-and-sharing",
    title: "Exporting and sharing",
    start: "16-a-settlement-map",
    goal: "Keep a secret from your players, then save every map as a picture, and a city as a report to print.",
    intro: `**Export** saves your maps as pictures to print or share. In Foundry, it can also make scenes from them.

A picture shows just what the map shows. So choose what you want people to see first, then export it.

If your world has no Gladsker Delve, use any other cave mouth.`,
    narration: "Our maps are ready to share. But before we do, there's a secret to keep.",

    steps: [
        {
            id: "secret",
            title: "Keep a secret",
            instruction: "Suppose your players don't know about Gladsker Delve yet. On the Surface map, click **Links** on the rail, search for `Gladsker Delve` and click its row. In the inspector, set **Visible to** to **GM only**.",
            action: [
                { do: "tool", tool: "links", label: "Links" },
                { do: "set", field: `${PANEL} input[name^="listSearch"]`, value: "Gladsker Delve", label: "Search by name" },
                { do: "click", target: '.fwmb-list-item[data-type="link"]:has(:text-is("Gladsker Delve"))', label: "Gladsker Delve" },
                { do: "set", field: `${INSPECTOR} select[name="linkVisibility"]`, value: "gm", valueLabel: "GM only", label: "Visible to" },
                { do: "settle" },
                { do: "frame", rect: DELVE, label: "Zoom in on Gladsker Delve." },
            ],
            screenshot: { name: "secret", region: "studio" },
            caption: "Gladsker Delve, set to GM only.",
            note: "Pins, routes, regions, labels and decorations have the same choice.",
            narration: "Our players don't know about Gladsker Delve yet. Click Links, find it in the list, and in the inspector, set Visible to, to GM only.",
            pause: 3,
        },
        {
            id: "player-view",
            title: "See what your players will see",
            instruction: "The cave mouth still shows, because you're looking at everything. On the map controls, click **Visibility** and untick **GM only**. It disappears from the map, and from any picture you export.",
            action: [{ do: "click", target: `${INSPECTOR} .fwmb-overlay-close`, label: "Close on the inspector" }, ...GM_ONLY, { do: "settle" }],
            screenshot: { name: "player-view", region: "studio" },
            caption: "The same place, as your players will see it.",
            narration: "It's still on the map, because we can see everything. On the map controls, click Visibility, and untick GM only. Now we see what the players will see, and that's what goes into the picture.",
            pause: 3,
        },
        {
            id: "export",
            title: "Choose the picture",
            instruction: `Click **Reset view**, then **Export** on the rail, then **Export image…**.

- Under **Maps**, tick **Aerial map**, **Underground 1** and **Geology** as well.
- Leave **Scale** as it is. The one recommended is the smallest at which you can read every name.
- Under **Image format and quality**, choose **WebP, 90% quality**, which makes the smallest files.`,
            action: [
                { do: "camera", view: "fit" },
                { do: "tool", tool: "export", label: "Export" },
                { do: "click", target: `${PANEL} [data-action="exportPng"]`, label: "Export image…" },
                { do: "waitForDialog" },
                alsoMap("Aerial map"),
                alsoMap("Underground 1"),
                alsoMap("Geology"),
                WEBP,
                SIZED,
            ],
            screenshot: { name: "export", region: "dialog", pad: 8 },
            caption: "Export image, with all four maps ticked.",
            note: "To export only part of the map, drag a rectangle on the preview.",
            narration: "Click Export on the rail, then Export image. We can save all of our maps at once, so tick the other three. Leave the scale as it is: it's the smallest that lets you read every name. For the format, choose WebP at 90 percent quality, which makes the smallest files.",
            pause: 3,
        },
        {
            id: "save-pictures",
            title: "Save the pictures",
            instruction: "Click **Export image**. The four maps are drawn one after another, and go to your downloads together in a zip file. They all cover the same area, so you can lay one over another.",
            action: [save("fwmb-tutorial-maps.zip", "Export image"), { do: "settle" }],
            narration: "Click Export image. The maps are drawn one after another, and they're saved to your downloads in one zip file. They all line up, so you can lay one over another.",
            pause: 2,
        },
        {
            id: "report",
            title: "Print a city",
            instruction: "In the world bar, click **Settlement maps** and choose **Coverpor**. Click **Export** on the rail, then **Export image…**. Under **What**, choose **Report**. It sets the city's map on a sheet, with a summary of its people and a small map of where it lies.",
            action: [
                { do: "click", target: ".fwmb-worldbar-settlements > .fwmb-barbtn", label: "Settlement maps in the world bar" },
                { do: "click", target: '[data-action="openSettlementMap"]:has-text("Coverpor")', label: "Coverpor" },
                { do: "expect", check: () => !!document.querySelector(".fwmb-settlement-canvas") || "the settlement map does not show", within: 300000 },
                { do: "settle" },
                { do: "tool", tool: "export", label: "Export" },
                { do: "click", target: `${PANEL} button:has-text("Export image")`, label: "Export image…" },
                { do: "waitForDialog" },
                { do: "click", target: `${DIALOG} [data-export-kind="report"]`, label: "Report" },
                WEBP,
                SIZED,
            ],
            screenshot: { name: "report", region: "dialog", pad: 8 },
            caption: "Exporting Coverpor as a report.",
            narration: "Settlement maps can be exported too. In the world bar, click Settlement maps, and choose Coverpor. Click Export, then Export image, and choose Report. It puts the city on a sheet to print, with a summary of its people, and a small map of where it lies.",
            pause: 3,
        },
        {
            id: "save",
            title: "Go back and save",
            instruction: "Click **Export report**. When it's saved, click **Back to \"Coverpor\"**. In **Visibility**, tick **GM only** again, so that you can see your own secrets, then click **Save world**.",
            action: [
                save("fwmb-tutorial-coverpor.webp", "Export report"),
                { do: "settle" },
                { do: "click", target: '[data-local="backToPin"]', label: "Back to “Coverpor”" },
                { do: "settle" },
                { do: "click", target: `${INSPECTOR} .fwmb-overlay-close`, label: "Close on the inspector" },
                ...GM_ONLY,
                { do: "camera", view: "fit" },
                { do: "click", target: '[data-action="saveMap"]', label: "Save world" },
                { do: "expect", check: (studio) => !studio.isDirty || "the world was not saved", within: 60000 },
            ],
            narration: "Click Export report, and go back to the Surface map. Tick GM only again, so you can see your own secrets, and save the world.",
            pause: 3,
        },
        {
            // Told over stills in the video; the wiki page has In Foundry
            id: "foundry",
            title: "In Foundry",
            narration: "If you're using Foundry, there's one more choice: Export to scene. It makes scenes of the surface, the sky and the underground, each with the world's grid, and a ruler that measures true distances. The Geology map goes in a journal instead. It can write a journal page for every named place, and put anything marked GM only on a hidden overlay that only you can see. And that's how to share a whole world. In the next chapter, we'll zoom in on one part of it, and give it a world of its own.",
            pause: 3,
        },
    ],

    whatYouSee: "Your downloads have a zip file with a picture of each of the world's four maps, and a report of Coverpor. Gladsker Delve isn't in any of them.",
    foundry: `Foundry has one more choice, **Export to scene…**, which makes scenes to play on. Tick the maps you want. The Surface map, Aerial map and Underground 1 each become a scene, with the world's grid and true distances. The Geology map's picture goes in the journal instead. It can also:

- write a journal page for each named place, route and region;
- put everything marked **GM only** on a hidden tile that only you can see.

![Export to scene in Foundry, with all four of a world's maps ticked.](images/export/export-scene-dialogue.png)

See [Making a Foundry scene](Export#making-a-foundry-scene).`,
    onYourOwn: `Export twice, once with **GM only** ticked for yourself and once without it for your players. History and Travel have an **Export image…** of their own, for an earlier age or a journey.

To give someone the world itself, so that they can open and change it, choose it in **Worlds** and click **Export world**.`,
    related: ["Export", "Links", "Settlement maps", "Saving and backups"],
};
