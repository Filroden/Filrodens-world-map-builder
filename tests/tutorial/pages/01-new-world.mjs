// Tutorial page 1: a new world. Sets up the tutorial's world, P0JBVA (its size and latitudes), and
// makes its Surface map with the Guided engine from its seed, still all ocean. The land is page 2's.
import { SEED } from "./p0jbva.mjs";

export default {
    number: 1,
    chapter: 1,
    slug: "new-world",
    title: "A new world",
    goal: "Set up the world the whole tutorial builds on, 2,000 by 1,600 pixels from 60° north to 60° south, and make its Surface map, ready for you to draw the land.",
    startText: "Nothing: this page makes the world. If you have another world open with changes you want to keep, save it first.",
    intro: `Over the tutorial's pages you build one complete world, using nearly every tool in the studio. Each page ends with the world saved, and the next page starts from it. If you skip a page, or your world has drifted from the pictures, **Start from** at the top of each page has the world as it should be there.

A **world** is what you open, save and share. It holds **maps**: a Surface map, the Geology map that is made with it, and any Underground maps, Aerial map and settlement maps you add. It also holds the settings they all share, such as its size and its peoples. This chapter makes the world and its maps. The next one fills them with people.`,
    narration: "First, we'll set up the world that the whole tutorial builds on. A world holds several maps: the surface, the rock beneath it, and any caverns below or islands above that you choose to add.",

    steps: [
        {
            id: "open-studio",
            title: "Open the studio",
            instruction: "Open the map builder. On the web, go to [fwmb.filroden.com](https://fwmb.filroden.com). In Foundry, open the **Scenes** sidebar and click **Map builder** at its top. The studio opens on **Worlds**, the list of your saved worlds.",
            screenshot: { name: "worlds", region: "studio" },
            caption: "Worlds, as it opens the first time, with no worlds yet.",
            narration: "Open the map builder. You'll find it on the web at fwmb.filroden.com, or in Foundry from the Map builder button at the top of the Scenes sidebar. Both work in the same way, and both open on Worlds, the list of your saved worlds.",
            pause: 3,
        },
        {
            id: "new-world",
            title: "Start a new world",
            instruction: "Click **New world…**. **World setup** opens, with the settings that every map in the world shares. In **Name**, type `Tutorial world`.",
            action: [
                { do: "click", target: '.fwmb-worlds-foot [data-action="newWorld"]', label: "New world…" },
                { do: "set", field: 'input[name="newWorldName"]', value: "Tutorial world", label: "Name" },
            ],
            narration: "Click New world. World setup opens, with the settings that every map in the world shares. Call it Tutorial world.",
        },
        {
            id: "size",
            title: "The size",
            instruction: "Set **Size** to `2000` × `1600` pixels. A larger world shows more detail but takes longer to work on. This size is quick enough to experiment with and big enough for a detailed world. Choose it with care on your own worlds, since it can't be changed once the world has a map.",
            action: [
                { do: "set", field: 'input[name="mapWidth"]', value: 2000, label: "the world's width" },
                { do: "set", field: 'input[name="mapHeight"]', value: 1600, label: "the world's height" },
            ],
            narration: "Set the size to two thousand by one thousand six hundred pixels. The size is the one thing you can't change later, once the world has a map.",
        },
        {
            id: "latitude",
            title: "The latitudes",
            instruction: "Set **Latitude** to `60` to `-60`: the top edge is 60° north and the bottom edge 60° south. The latitudes shape the climate, so this world runs from cold northern lands through the tropics to cold southern ones. Leave **Area factor** at 15 and **Map unit** at km. The line under them says what one pixel measures.",
            action: [
                { do: "set", field: 'input[name="latTop"]', value: 60, label: "the top latitude" },
                { do: "set", field: 'input[name="latBottom"]', value: -60, label: "the bottom latitude" },
            ],
            screenshot: { name: "world-setup", region: { selector: '[data-region="context"] details[data-section="worldScale"]' }, pad: 8 },
            caption: "World setup, with the tutorial world's name, size and latitudes.",
            camera: "World setup page",
            note: "If you prefer miles or a unit of your own, you can set it here or at any time later. It changes only how distances and heights are shown. See [Using another unit](World-setup#using-another-unit).",
            narration: "Set the latitudes to positive sixty north and negative sixty south. They shape the climate, and from that the biomes. Leave the area factor and the unit as they are.",
            pause: 3,
        },
        {
            id: "create",
            title: "Create the world",
            instruction: "Click **Create world**. The world is saved, and opens on its **World overview**. This shows the world's maps, and later what each one needs. The world has none yet.",
            action: [
                { do: "click", target: '[data-action="createWorld"]', label: "Create world" },
                { do: "expect", check: (studio) => (studio.world?.name === "Tutorial world" && studio.activeTool === "worldOverview") || "the world was not created", within: 30000 },
            ],
            screenshot: { name: "overview", region: "studio" },
            caption: "The new world's overview, with no maps yet.",
            note: "The **layer switcher**, in the middle of the bar at the top, chooses what you are working on: **World** for the overview and the shared settings, or one of the world's maps. The tools on the rail, down the left, change with it.",
            narration: "Click Create world. It's saved, and opens on its overview, where you'll see all of its maps. At the top is the layer switcher. That's how you'll move between the world's settings and each of its maps, and the tools on the left change with it.",
            pause: 4,
        },
        {
            id: "map-setup",
            title: "Choose how the land is made",
            instruction: `Click **Make the Surface map**. **Map setup** opens. Choose **Guided** in **Terrain engine**: with this engine you draw where the land goes, and the engine makes the hills, valleys and coasts inside your shapes. Then type \`${SEED}\` in **Map seed** (the second character is a zero). The seed decides every random choice the engine makes, so the same seed, engine and settings always give the same land.`,
            action: [
                { do: "click", target: { text: "Make the Surface map" }, label: "Make the Surface map" },
                { do: "set", field: "#fwmb-generation-engine", value: "guided", valueLabel: "Guided", label: "Terrain engine" },
                { do: "set", field: "#fwmb-map-seed", value: SEED, label: "Map seed" },
            ],
            screenshot: { name: "map-setup", region: "panel" },
            caption: "Map setup, with the Guided engine and the tutorial's seed.",
            narration: "Click Make the Surface map, and Map setup opens. Choose the Guided engine, where we draw where the land goes and the engine does the rest. Then type the seed: P, zero, J, B, V, A. The same seed and settings always give the same land, which is how you can follow along exactly.",
            pause: 3,
        },
        {
            id: "make",
            title: "Make the Surface map",
            instruction: "Click **Make Surface map** at the foot of the panel. The map is all ocean: on a Guided map nothing is land until you draw it. The Geology map is made with it, so both are now in the layer switcher.",
            action: [
                { do: "click", target: '[data-action="makeSurfaceMap"]', label: "Make Surface map" },
                {
                    do: "expect",
                    check: (studio, seed) => (studio.surfaceMade && studio.uiState.generationEngine === "guided" && studio.mapWidth === 2000 && studio.mapHeight === 1600 && studio.uiState.mapSeed === seed) || "the Surface map was not made as asked",
                    args: SEED,
                    within: 60000,
                },
            ],
            screenshot: { name: "ocean", region: "studio" },
            caption: "The new Surface map, all ocean, and ready to draw on.",
            narration: "Click Make Surface map. The new map is all ocean, and it's ready for us to draw the land.",
            pause: 3,
        },
        {
            id: "save",
            title: "Save the world",
            instruction: "Click **Save world**, the disk icon beside the world's name. This saves every map in the world, and its settings. A dot on the icon means there are changes to save. There is no autosave, so save whenever you have something worth keeping.",
            action: [
                { do: "click", target: '[data-action="saveMap"]', label: "Save world" },
                { do: "expect", check: (studio) => (!!studio.currentSaveId && !studio.isDirty) || "the world was not saved", within: 30000 },
            ],
            narration: "There's no autosave, so remember to click Save world, the disk icon beside the world's name. It saves every map in one go. Next, we're going to draw the land.",
        },
    ],

    whatYouSee: "A world named **Tutorial world**, with a Surface map that is all ocean and a Geology map.",
    foundry: "Everything on this page is the same in Foundry, apart from opening the studio (from the **Scenes** sidebar) and where the world is saved. On the web it is saved in your browser. In Foundry it is saved in your game world, where every GM can open it.",
    onYourOwn: `Choose the engine that fits what you have in mind: **Guided** when you know the shape of your world, or **Advanced (tectonics)** to browse random worlds by changing the seed. [[Map setup]] compares them. Set the latitudes before you go further, since they decide the climate. Keep the size modest while you experiment: you can cut a larger, more detailed regional world from any part later.`,
    related: ["Worlds", "World setup", "Map setup", "Maps and layers"],
};
