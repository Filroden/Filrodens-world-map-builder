// Tutorial page 9: peoples and ages. Gives the world four cultures (two on the surface, one below
// the ground and one in the sky) and two ages, with an invasion in the present. Nobody is placed on
// a map yet: page 10's runs do that.

/** The biomes each surface people is at home in: the Hillfolk the cool uplands, the Valefolk the warmer lowlands. */
const HILLFOLK_BIOMES = ["Temperate rainforest", "Taiga", "Tundra", "Moorland"];
const VALEFOLK_BIOMES = ["Grassland", "Deciduous forest", "Savanna", "Tropical rainforest"];

const PANEL = '[data-region="context"]';
const INSPECTOR = "dialog.fwmb-inspector[open]";

/** Adds a culture in the table's naming row, and sets its name style and colour in the inspector. */
const culture = (name, nameStyle, colour) => [
    { do: "click", target: `${PANEL} [data-action="addCulture"]`, label: "Add a culture" },
    { do: "set", field: `${PANEL} [data-culture-naming]`, value: name, commit: "Enter", label: "the new culture's name" },
    { do: "set", field: `${INSPECTOR} select[name="cultureNameBase"]`, value: nameStyle, label: "Name style" },
    { do: "set", field: `${INSPECTOR} input[name="cultureColor"]`, value: colour, label: "Colour" },
];

/** Ticks the biomes the culture in the inspector is at home in. */
const biomes = (names) => names.map((name) => ({ do: "set", field: `${INSPECTOR} label.fwmb-culture-biome:has(span:text-is("${name}")) input[name="habitatBiome"]`, value: true, label: name }));

/** Moves the culture in the inspector off the surface, to live on one other kind of map. */
const livesOnly = (kind, label) => [
    { do: "set", field: `${INSPECTOR} input[name="cultureLives"][value="${kind}"]`, value: true, label },
    { do: "set", field: `${INSPECTOR} input[name="cultureLives"][value="surface"]`, value: false, label: "Surface" },
];

/** Checks the world's cultures, by name. */
const cultures = (...names) => ({
    do: "expect",
    check: (studio, expected) => (studio.uiState.cultures ?? []).map((each) => each.name).join(", ") === expected || `the cultures are ${(studio.uiState.cultures ?? []).map((each) => each.name).join(", ")}`,
    args: names.join(", "),
    within: 30000,
});

export default {
    number: 9,
    chapter: 2,
    slug: "peoples-and-ages",
    title: "Peoples and ages",
    start: "08-the-world-above",
    goal: "Give the world four peoples, two on the land, one below it and one above, and a history of two ages with an invasion.",
    intro: `So far, nobody lives in your world. Before they move in, you decide who they are and what has happened to them. Both belong to the whole world and not to one of its maps, so you set them up once:

- **Cultures** are the world's peoples: the land each one likes, and the language it names its places in.
- **Ages** are its history. Each age grows from the one before, and the last is the present.

Both are optional. Without them, one people lives everywhere, in a single age.`,
    narration: "So far, nobody lives in this world. Before they move in, let's decide who they are, and what's happened to them.",

    steps: [
        {
            id: "open",
            title: "Open Cultures",
            instruction: "Click **World** at the start of the layer switcher, then **Cultures** on the rail. The table is empty.",
            action: [
                { do: "click", target: ".fwmb-layers > .fwmb-layer--world", label: "World in the layer switcher" },
                { do: "tool", tool: "worldCultures", label: "Cultures" },
            ],
            narration: "Peoples belong to the whole world, not to one map. So click World in the layer switcher, then Cultures on the rail.",
        },
        {
            id: "hillfolk",
            title: "Add the Hillfolk",
            instruction: `Click **Add a culture**, type \`Hillfolk\` and press Enter. The new culture opens in the inspector. Set:

- **Name style:** **Nordic**. Their towns and realms are named in this language.
- **Colour:** \`#5b7fa6\`.
- **Climate**, under **Habitat:** leave it on **Biomes** and tick **Tundra**, **Taiga**, **Temperate rainforest** and **Moorland**, the biome you made on page 4. These are the cool, wet uplands.`,
            action: [...culture("Hillfolk", "Nordic", "#5b7fa6"), ...biomes(HILLFOLK_BIOMES), cultures("Hillfolk")],
            screenshot: { name: "hillfolk", region: "studio" },
            caption: "The Hillfolk in the inspector, at home in the cool uplands.",
            narration: "Click Add a culture, and call it Hillfolk. In the inspector, set the name style to Nordic, and choose a slate blue. Then tick the biomes they're at home in: tundra, taiga, temperate rainforest, and the moorland we made ourselves.",
            pause: 4,
        },
        {
            id: "valefolk",
            title: "Add the Valefolk",
            instruction: "Add a second culture, `Valefolk`, the same way. Set **Name style** to **English** and **Colour** to `#c9a227`, and tick the warmer lowlands: **Grassland**, **Deciduous forest**, **Tropical rainforest** and **Savanna**.",
            action: [...culture("Valefolk", "English", "#c9a227"), ...biomes(VALEFOLK_BIOMES), cultures("Hillfolk", "Valefolk")],
            narration: "Add a second culture, the Valefolk, with English names and a golden colour. They like the warmer lowlands: grassland, deciduous forest, tropical rainforest and savanna.",
            pause: 3,
        },
        {
            id: "deepfolk",
            title: "Add a people below",
            instruction: "Add a third culture, `Deepfolk`. Set **Name style** to **Dwarven** and **Colour** to `#b5562f`. Under **Habitat**, find **Lives**, which says which maps a people settles. Tick **Below**, then untick **Surface**. Leave the biomes unticked, so that any climate suits them.",
            action: [...culture("Deepfolk", "Dwarven", "#b5562f"), ...livesOnly("underground", "Below"), cultures("Hillfolk", "Valefolk", "Deepfolk")],
            screenshot: { name: "deepfolk", region: "inspector" },
            caption: "The Deepfolk live below, and not on the surface.",
            note: "A people can live in more than one place. Dwarves with halls in the mountains and towns outside them would have both **Surface** and **Below** ticked.",
            narration: "Next, someone for the caverns. Add the Deepfolk, with Dwarven names. Under Lives, tick Below, and untick Surface.",
            pause: 3,
        },
        {
            id: "skyfolk",
            title: "Add a people above",
            instruction: "Add a fourth culture, `Skyfolk`. Set **Name style** to **Elven** and **Colour** to `#4fb3a5`. Under **Lives**, tick **Sky** and untick **Surface**. The table now lists all four peoples.",
            action: [...culture("Skyfolk", "Elven", "#4fb3a5"), ...livesOnly("aerial", "Sky"), cultures("Hillfolk", "Valefolk", "Deepfolk", "Skyfolk")],
            screenshot: { name: "cultures", region: "studio" },
            caption: "The world's four peoples.",
            note: "If you skipped the Underground or Aerial map in chapter 1, you can skip its people too.",
            narration: "And someone for the islands. Add the Skyfolk, with Elven names, and this time tick Sky, and untick Surface. That's all four of our peoples.",
            pause: 3,
        },
        {
            id: "ages",
            title: "Add an age",
            instruction: "Click **Ages and events** on the rail. Every world starts with one age. Click **Add an age**: the new one goes last, so it becomes the present. It opens in the inspector.",
            action: [
                { do: "tool", tool: "worldAges", label: "Ages and events" },
                { do: "click", target: `${PANEL} [data-action="addAge"]`, label: "Add an age" },
            ],
            narration: "Now for some history. Click Ages and events on the rail. The world has one age. Click Add an age, and the new one becomes the present.",
        },
        {
            id: "invasion",
            title: "Add an invasion",
            instruction: "Things happen to a world through **Events**. In the inspector, click **Event**. Set **Kind of event** to **Invasion**, and choose the **Hillfolk** as the culture. In the present age, the Hillfolk arrive and take land from the Valefolk.",
            action: [
                { do: "click", target: `${INSPECTOR} [data-inspector-action="addEvent"]`, label: "Event" },
                { do: "set", field: `${INSPECTOR} select[name="event.0.kind"]`, value: "invasion", valueLabel: "Invasion", label: "Kind of event" },
                { do: "set", field: `${INSPECTOR} select[name="event.0.culture"]`, value: "Hillfolk", label: "the culture" },
            ],
            note: "A culture that arrives in an event isn't in the ages before it. In this world, the Valefolk had the land to themselves.",
            narration: "Click Event, and make it an invasion, by the Hillfolk. So the Valefolk once had all this land to themselves, until the Hillfolk came.",
            pause: 4,
        },
        {
            id: "past",
            title: "Set the past",
            instruction: "Click **Age 1** in the table. Set its **Era** to **Early medieval** and its **Strife** to **Peaceful**: a quieter time, with fewer people and smaller towns.",
            action: [
                { do: "click", target: `${PANEL} .fwmb-age-row[data-id="age-1"]`, label: "Age 1" },
                { do: "set", field: `${INSPECTOR} select[name="ageEra"]`, value: "earlyMedieval", valueLabel: "Early medieval", label: "Era" },
                { do: "set", field: `${INSPECTOR} select[name="ageStrife"]`, value: "peaceful", valueLabel: "Peaceful", label: "Strife" },
            ],
            screenshot: { name: "ages", region: "studio" },
            caption: "Two ages: a peaceful past, then the present, with the Hillfolk invading.",
            narration: "Click Age 1 to set the past. Make it early medieval, and peaceful, with fewer people, and smaller towns.",
            pause: 4,
        },
        {
            id: "save",
            title: "Save",
            instruction: "Close the inspector and click **Save world**. The maps look the same as before: the peoples move in on the next page.",
            action: [
                { do: "click", target: `${INSPECTOR} .fwmb-overlay-close`, label: "Close on the inspector" },
                { do: "click", target: '[data-action="saveMap"]', label: "Save world" },
                { do: "expect", check: (studio) => !studio.isDirty || "the world was not saved", within: 60000 },
            ],
            narration: "Close the inspector, and save the world. Next, everybody moves in.",
        },
    ],

    whatYouSee: "**Cultures** lists four peoples: the Hillfolk and Valefolk on the surface, the Deepfolk below and the Skyfolk in the sky. **Ages and events** lists two ages, with the invasion in the second.",
    foundry: "Everything on this page is the same in Foundry.",
    onYourOwn: "Start with two or three peoples who like different land, so that each has a part of the map to itself. **Openness** says how readily a people mixes with its neighbours, and **Coast** and **Rivers** draw it to the water or away from it. Two or three ages are enough for most worlds, and each one makes the map take longer to generate. See [[Cultures]] and [[Ages and events]].",
    related: ["Cultures", "Ages and events", "World setup"],
};
