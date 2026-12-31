import { FILRODENSWMB } from "../../../config.js";
import { LAYER_SET_KINDS, NESTING_MODES, ROUTE_CLASSES, ROUTE_STYLE_TRANSPORTS, ROUTE_TRANSPORTS, TUNNEL_CLASSES, UNDERGROUND_ROUTE_TRANSPORTS, VISIBILITIES } from "../mesh/Schema.js";
import { MODEL_RUN_ARRAYS } from "../generator/ModelRun.js";
import { Sanitize } from "../../../kernel/data/Sanitize.js";
import { FEATURE_KINDS } from "../../../kernel/names/FeatureDetection.js";
import { FORMS, HOUSEHOLD_HEADS, LINEAGES, ORDERS, WIVES } from "../../../kernel/names/NameConventions.js";
import { KINDS } from "../layers/Geology.js";
import { CUSTOM_DEPOSIT, CUSTOM_ROCK, DEPOSIT_SHAPES, ROCK_CLASSES } from "../layers/GeologyKeys.js";

/**
 * The allow-list of a saved map's data: every field each kind of object may hold, and what its
 * value must be. Anything not listed is dropped; a listed value that fails its rule is dropped too
 * (so the load path's own default applies), except where a rule names a fallback.
 *
 * One set of rules serves three callers, so the three can never disagree about what a field holds:
 * - MapImport cleans a whole imported map with `clean(data, RULES.map, context)`;
 * - every inspector and dialogue apply passes its values through `typed(kind, values, current)`,
 *   which keeps the current value wherever a typed one fails;
 * - an export checks free text against its limits with `overLimit(data)`.
 *
 * Ranges are deliberately wider than the sliders that set them: they exist to keep impossible
 * values (NaN, a negative size, a number in the billions) away from buffers and drawing, not to
 * second-guess a value an older version of the module or a hand-edited file stored.
 *
 * A rule is a plain object with a `t` (its type) and options:
 * - `text` (`kind`: name | description | label), `seed` (text, or an older map's number);
 * - `color` (`transparent`), `rgb`, `colorish` (a colour, or an older fault's packed number);
 * - `enum` (`values`), `key` (an id-like word such as an icon or a tool), `id` (an object's own id),
 *   `ref` (another object's id, with `also` for extra words such as "custom");
 * - `num` (`min`, `max`, `int`), `bool`, `null`, `font`, `image`, `base64`;
 * - `points` (`[{x, y}]`, or an older map's pairs or flat numbers), `cells` (cell ids), `legs`;
 * - `segment` (a biome rule segment, `[min, max, openMin, openMax]`), `biomeId` (a biome's id,
 *   dropped when it names none, rather than kept in range as a number would be);
 * - `obj` (`fields`), `list` (`of`), `record` (`keys`: id | biome, `of`);
 * - `numTree` (derived data of numbers, booleans and nesting only, kept as stored).
 * Any rule may be `nullable`. A `text` rule may carry `where`, the localisation key of the kind of
 * object it belongs to, and `field`, the key naming the field, for the over-limit report.
 */

/** The largest biome id: biome ids are kept in Uint8Arrays (see BiomePlacement). */
const MAX_BIOME_ID = 255;

const RANGE = Object.freeze({
    COORD: { min: -1e6, max: 1e6 },
    UNIT: { min: 0, max: 1 },
    ANGLE: { min: -3600, max: 3600 },
    SCALE: { min: 0, max: 1000 },
    SIZE: { min: 0, max: 1e6 },
    SIGNED: { min: -1e6, max: 1e6 },
    COUNT: { min: 0, max: 1e9, integer: true },
});

// ------------------------------------------------------------------ rule builders

const text = (kind, where, field, options = {}) => ({ t: "text", kind, where, field, ...options });
const name = (where) => text("name", where, "FILRODENSWMB.UI.LimitFieldName");
const description = (where) => text("description", where, "FILRODENSWMB.UI.LimitFieldDescription");
const num = (range, options = {}) => ({ t: "num", ...range, ...options });
const int = (min = 0, max = 1e9, options = {}) => ({ t: "num", min, max, integer: true, ...options });
const bool = { t: "bool" };
const color = { t: "color" };
const enumOf = (values, options = {}) => ({ t: "enum", values, ...options });
const key = { t: "key" };
const id = { t: "id" };
const ref = (options = {}) => ({ t: "ref", nullable: true, ...options });
const points = { t: "points" };
const obj = (fields, options = {}) => ({ t: "obj", fields, ...options });
const list = (of, options = {}) => ({ t: "list", of, ...options });
const numTree = { t: "numTree" };

const visibility = enumOf(VISIBILITIES);
const hidden = bool;
const lineStyle = enumOf(["solid", "dashed", "dotted", "dashdot"]);
const routeStroke = enumOf(["solid", "dashed", "dotted", "dashdot"]);
const fillStyle = enumOf(["solid", "diagonal", "crosshatch", "hatch"], { nullable: true });
const justify = enumOf(["left", "center", "right"]);
const custom = ref({ also: ["custom"] });
// Where an item's name came from and its reroll count (see RandomNames)
const nameSource = enumOf(FILRODENSWMB.PLACE_NAMES.SOURCES);
const nameRoll = int(0, 1e6);

// ------------------------------------------------------------------ generated content

/**
 * What the generator records on everything it makes: its run, what it is (a realm, duchy or
 * county; a town or castle; a route), its tier (kingdom or independent, a pin style tier, a route
 * class), its index in the run, its people, its dominant culture and culture mix (by the map
 * culture's id; a number is an older run's index into its own cultures), a realm's ruling culture,
 * and whether the user has
 * edited or locked it (which a re-run reads).
 */
/**
 * A place's mine (U-surface): its deposit's kind, the Geology map deposit's id and richness, its
 * stopes and the households working them.
 */
const MINE = obj({ kind: enumOf(["ore", "stone", "gems", "salt"]), deposit: key, richness: num(RANGE.UNIT), stopes: int(0, 1000), households: int(0, 1e6) }, { nullable: true });

/**
 * What an underground place carries (U-surface's case B, the record the Local studio's underground
 * places will read): below ground and near the surface, how far its gate stands from the surface's
 * settlements (km), the food its surface cell set aside for it, and any mine it works.
 */
const BELOW_FIELDS = Object.freeze({
    underground: bool,
    nearSurface: bool,
    gateClearKm: num(RANGE.SIZE, { nullable: true }),
    surfaceSetAside: num(RANGE.COUNT),
    mine: MINE,
    // An Underground map's place (B3b): the cavern it stands in, and a near-surface place's gate
    // (the link's id) and the gate's point in root-world pixels
    cavern: { ...key, nullable: true },
    gate: { ...key, nullable: true },
    gateAt: obj({ x: num(RANGE.COORD), y: num(RANGE.COORD) }, { nullable: true }),
});

const GENERATED = obj(
    {
        run: { t: "key" },
        kind: enumOf(["realm", "duchy", "county", "town", "castle", "route", "ruin", "abandonedCastle", "underground", "mine", "tunnel", "cavern"]),
        tier: { t: "key", nullable: true },
        sourceId: int(0),
        population: num(RANGE.COUNT, { nullable: true }),
        culture: { t: "cultureRef", nullable: true },
        mix: list(obj({ culture: key, share: num(RANGE.UNIT) })),
        // A realm's ruling culture: its capital's people (the others in its mix are its subjects)
        rulingCulture: { t: "cultureRef", nullable: true },
        // With ages (see Pipeline): the tier in each age (-1 for none), the age last a realm's seat,
        // and for what the age before left: the age, its tier and people then, and an old road
        ages: list(int(-1, 10)),
        formerCapital: int(1, 100, { nullable: true }),
        formerAge: int(1, 100, { nullable: true }),
        formerTier: int(0, 10, { nullable: true }),
        formerPopulation: num(RANGE.COUNT, { nullable: true }),
        oldRoad: bool,
        // Added by the map's own Fill in (see Infilling)
        infill: bool,
        ...BELOW_FIELDS,
        // An Underground map's tunnel (Sub B2b1): the caverns it joins by id and the network's key
        // for its pair; a cavern's grid site keeps its own record (see UndergroundFile)
        from: { ...key, nullable: true },
        to: { ...key, nullable: true },
        key: int(0, 0xffffffff),
        edited: bool,
        locked: bool,
    },
    { nullable: true },
);

/**
 * What the last run gave a hand-placed settlement pin it built on as a seat (see RunSources.seats):
 * the run, the place's index in it, its pin style tier, people, culture and mix, its past with
 * several ages, and whether it was a realm's seat, walled or a port. Read only: the pin stays the
 * reader's.
 */
const MODELLED = obj(
    {
        run: { t: "key" },
        sourceId: int(0),
        tier: { t: "key", nullable: true },
        population: num(RANGE.COUNT, { nullable: true }),
        culture: { t: "cultureRef", nullable: true },
        mix: list(obj({ culture: key, share: num(RANGE.UNIT) })),
        ages: list(int(-1, 10)),
        formerCapital: int(1, 100, { nullable: true }),
        capital: bool,
        fortified: bool,
        port: bool,
        ...BELOW_FIELDS,
    },
    { nullable: true },
);

/**
 * What the last run made of a region the reader drew in its Political set and the run built round
 * (see Regeneration.merge): the run, the unit's index in it, what it is (a realm, duchy or
 * county), a realm's rank, its people, culture and mix, and a realm's ruling culture. Read only:
 * the region stays the reader's.
 */
const MODELLED_REGION = obj(
    {
        run: { t: "key" },
        kind: enumOf(["realm", "duchy", "county"]),
        tier: { t: "key", nullable: true },
        sourceId: int(0),
        population: num(RANGE.COUNT, { nullable: true }),
        culture: { t: "cultureRef", nullable: true },
        mix: list(obj({ culture: key, share: num(RANGE.UNIT) })),
        rulingCulture: { t: "cultureRef", nullable: true },
    },
    { nullable: true },
);

/**
 * The figures a reader entered on a settlement pin (see UserFigures): its population, a whole
 * number. Only the inspector writes it; a run never refreshes it.
 */
const USER_FIGURES = obj(
    {
        population: int(0, 1e7),
    },
    { nullable: true },
);

// ------------------------------------------------------------------ labels, pins, decorations

/** The look of a label, owned (a pin's, route's or region's) or standalone. */
const LABEL_LOOK = Object.freeze({
    x: num(RANGE.COORD),
    y: num(RANGE.COORD),
    rotation: num(RANGE.ANGLE),
    quickStyle: custom,
    fontFamily: { t: "font" },
    fontSize: num({ min: 0.01, max: 100 }),
    fillColor: color,
    maxChars: int(0, 100000),
    maxWidth: num(RANGE.SIZE),
    justify,
    bold: bool,
    italic: bool,
    visibility,
    hidden,
});

const OWNED_LABEL = obj({ ...LABEL_LOOK, text: text("label", "FILRODENSWMB.UI.LimitKindLabel", "FILRODENSWMB.UI.LimitFieldText") }, { nullable: true });

const PIN = obj({
    id,
    name: name("FILRODENSWMB.UI.LimitKindPin"),
    nameSource,
    nameRoll,
    description: description("FILRODENSWMB.UI.LimitKindPin"),
    icon: key,
    x: num(RANGE.COORD),
    y: num(RANGE.COORD),
    scale: num(RANGE.SCALE),
    color,
    visibility,
    hidden,
    journalPageId: ref(),
    label: OWNED_LABEL,
    pinStyle: custom,
    cell: int(0, 1e9, { nullable: true }),
    generated: GENERATED,
    modelled: MODELLED,
    userFigures: USER_FIGURES,
    type: enumOf(["spring", "block_spring"]),
    radius: num(RANGE.SIZE),
    inflow: num(RANGE.SIGNED),
});

/**
 * What a natural feature's label keeps of its feature (see FeatureNames): the feature's kind, its
 * footprint (an area's cells on a grid of `cell` pixels as row runs, or a river's course), and
 * what the action gave the label, against which a change by the reader is told.
 */
const FEATURE = obj(
    {
        kind: enumOf(Object.keys(FEATURE_KINDS)),
        cell: int(1, 1000),
        runs: { t: "cells" },
        path: points,
        x: num(RANGE.COORD),
        y: num(RANGE.COORD),
        rotation: num(RANGE.ANGLE),
        fontSize: num({ min: 0.01, max: 100 }),
        text: text("label", "FILRODENSWMB.UI.LimitKindLabel", "FILRODENSWMB.UI.LimitFieldText"),
        style: key,
    },
    { nullable: true },
);

const LABEL = obj({
    ...LABEL_LOOK,
    id,
    name: text("label", "FILRODENSWMB.UI.LimitKindLabel", "FILRODENSWMB.UI.LimitFieldText"),
    feature: FEATURE,
});

const { COMPASS, CARTOUCHE } = FILRODENSWMB.DECORATIONS;

/**
 * A map decoration: an image the user supplied (`src`, no `kind`), or one the module draws (`kind`:
 * a compass rose or a cartouche, see DrawnDecoration), with the fields its kind reads. A drawn
 * kind's colours are one object (`colors`), each a colour.
 */
const DECORATION = obj({
    id,
    type: enumOf(["decoration"]),
    name: name("FILRODENSWMB.UI.LimitKindDecoration"),
    src: { t: "image" },
    x: num(RANGE.COORD),
    y: num(RANGE.COORD),
    rotation: num(RANGE.ANGLE),
    scale: num(RANGE.SCALE),
    opacity: num(RANGE.UNIT),
    visibility,
    hidden,
    kind: enumOf(FILRODENSWMB.DECORATIONS.KINDS),
    design: enumOf([...COMPASS.DESIGNS, ...CARTOUCHE.DESIGNS]),
    // A compass's radius, or a cartouche's title size, in map pixels at scale 1
    size: num({ min: 1, max: 1e5 }),
    colors: obj(Object.fromEntries(["light", "dark", "line", "accent", "letter", "backing", "fill", "shade", "text"].map((key) => [key, color]))),
    fontFamily: { t: "font" },
    bold: bool,
    // Compass rose
    points: enumOf(COMPASS.POINTS),
    rings: int(0, 2),
    degreeRing: bool,
    north: enumOf(COMPASS.NORTH),
    letters: enumOf(COMPASS.LETTERS),
    letterSize: num({ min: COMPASS.LETTER_SIZE.MIN, max: COMPASS.LETTER_SIZE.MAX }),
    upright: bool,
    backing: bool,
    backingOpacity: num(RANGE.UNIT),
    halo: bool,
    // Cartouche
    titleSource: enumOf(CARTOUCHE.TITLE_SOURCES),
    title: text("name", "FILRODENSWMB.UI.LimitKindDecoration", "FILRODENSWMB.UI.LimitFieldTitle"),
    subtitle: text("name", "FILRODENSWMB.UI.LimitKindDecoration", "FILRODENSWMB.UI.LimitFieldSubtitle"),
    subtitleSize: num({ min: CARTOUCHE.SUBTITLE_SIZE.MIN, max: CARTOUCHE.SUBTITLE_SIZE.MAX }),
    subtitleItalic: bool,
    subtitleFontFamily: { t: "font" },
    capitals: bool,
    maxWidth: num({ min: CARTOUCHE.MAX_WIDTH.MIN, max: CARTOUCHE.MAX_WIDTH.MAX }),
});

// ------------------------------------------------------------------ routes

const ROUTE = obj({
    id,
    name: name("FILRODENSWMB.UI.LimitKindRoute"),
    nameSource,
    nameRoll,
    description: description("FILRODENSWMB.UI.LimitKindRoute"),
    visibility,
    hidden,
    label: OWNED_LABEL,
    quickStyle: custom,
    color,
    thickness: num({ min: 0, max: 1000 }),
    style: routeStroke,
    outline: bool,
    smoothing: bool,
    spanWater: bool,
    mode: enumOf(["terrain", "direct", "trace"]),
    waypoints: { t: "cells" },
    legs: { t: "legs" },
    class: enumOf(ROUTE_CLASSES, { nullable: true }),
    transport: enumOf(ROUTE_TRANSPORTS),
    journalPageId: ref(),
    generated: GENERATED,
    legacy: obj({ points }),
    // An older (polygon) map's route, before it is moved onto the mesh
    points,
});

/**
 * An Underground map's tunnel (Sub B2b1): a route on its band's mesh, of transport `tunnel` only,
 * read from the map's own file (UndergroundFile), never from a Surface map's.
 */
const UNDERGROUND_ROUTE = obj({ ...ROUTE.fields, class: enumOf(TUNNEL_CLASSES, { nullable: true }), transport: enumOf(UNDERGROUND_ROUTE_TRANSPORTS) });

// ------------------------------------------------------------------ regions

const REGION_LEGACY = obj({ points, fillStyle, lineColor: color, lineThickness: num(RANGE.SIZE), lineStyle, smoothing: bool });

const REGION = obj({
    id,
    key: int(0),
    name: name("FILRODENSWMB.UI.LimitKindRegion"),
    nameSource,
    nameRoll,
    description: description("FILRODENSWMB.UI.LimitKindRegion"),
    fillColor: { t: "color", transparent: true, nullable: true },
    fillStyle,
    quickStyle: custom,
    parentKey: int(0, 1e9, { nullable: true }),
    // A lone duchy or county of the Political set: a state of its own when a run builds round it (see UserRealms)
    independent: bool,
    // The parent a run gave a lone region, which the next run may change (see Regeneration.merge)
    parentFromRun: bool,
    visibility,
    hidden,
    label: OWNED_LABEL,
    journalPageId: ref(),
    generated: GENERATED,
    modelled: MODELLED_REGION,
    // The cultures the reader gave the region (UC phase 2; see RegionCultures): in order, the
    // first the ruling one, with whole shares or none
    cultures: { t: "regionCultures", nullable: true },
    legacy: REGION_LEGACY,
});

const LEVEL_STYLE = obj({
    quickStyle: ref(),
    lineColor: color,
    lineThickness: num(RANGE.SIZE),
    lineStyle,
    seaLineThickness: num(RANGE.SIZE),
    seaLineStyle: lineStyle,
    scaleWithMap: bool,
});

const LEVEL = obj({
    id: { t: "id", strict: true },
    name: name("FILRODENSWMB.UI.LimitKindLayer"),
    titleTemplate: text("name", "FILRODENSWMB.UI.LimitKindLayer", "FILRODENSWMB.UI.LimitFieldTitleTemplate"),
    parentLevelId: ref(),
    nestingMode: enumOf(NESTING_MODES),
    visibility,
    opacity: num(RANGE.UNIT),
    watersPx: num(RANGE.SIZE),
    nextKey: int(0),
    // Always rebuilt from the level's id by MapImport, never taken from the file
    regions: list(REGION),
    style: LEVEL_STYLE,
});

const LAYER_SET = obj({
    id: { t: "id", strict: true },
    name: name("FILRODENSWMB.UI.LimitKindSet"),
    kind: enumOf(LAYER_SET_KINDS),
    visibility,
    waterTint: bool,
    opacity: num(RANGE.UNIT),
    levels: list(LEVEL),
});

// ------------------------------------------------------------------ the generator's settings

const generatorText = (field) => text("name", "FILRODENSWMB.UI.LimitKindGenerator", field);

/** A habitat band: [lo, hi] (see CultureInput), or null for no limit. */
const band = { t: "band", nullable: true };

/** One row of a custom biome's rules, or one of a culture's climate zones: ranges on each axis. */
const RULE_ROW = obj({ elevation: list({ t: "segment" }), moisture: list({ t: "segment" }), temperature: list({ t: "segment" }) });

/**
 * A culture (the Cultures section and the culture inspector; see CultureInput): its look, name
 * base, how open and how dense it is, its habitat (its climate from chosen biomes or from zones,
 * or, saved before that choice, from its temperature, moisture and height bands; see
 * CultureClimate), its homelands as map points, and its names settings (N3; Automatic when absent).
 */
const CULTURE = obj({
    id,
    name: name("FILRODENSWMB.UI.LimitKindCulture"),
    color,
    nameBase: generatorText("FILRODENSWMB.UI.LimitFieldName"),
    openness: num(RANGE.UNIT),
    density: num({ min: FILRODENSWMB.GENERATOR.CULTURES.FIELDS.density.min, max: FILRODENSWMB.GENERATOR.CULTURES.FIELDS.density.max }),
    habitat: obj({
        climate: enumOf(Object.values(FILRODENSWMB.GENERATOR.CULTURES.CLIMATES)),
        biomes: list({ t: "biomeId" }),
        zones: list(RULE_ROW),
        temperature: band, moisture: band, height: band, relief: band, coast: num({ min: -1, max: 1 }), river: num({ min: -1, max: 1 }) }),
    homelands: list({ t: "xy" }),
    // Its names settings (N3): each null for Automatic (the name style's own), so an unknown value
    // reads as Automatic; and who heads its households (N2b), null for Automatic (by the lineage)
    names: obj({ form: enumOf(FORMS, { nullable: true }), order: enumOf(ORDERS, { nullable: true }), lineage: enumOf(LINEAGES, { nullable: true }), wife: enumOf(WIVES, { nullable: true }) }),
    households: obj({ heads: enumOf(HOUSEHOLD_HEADS, { nullable: true }) }),
    // Where it lives and how readily it mines (U-surface): absent on a culture saved before, which
    // reads as on the surface and neutral
    dwelling: enumOf(FILRODENSWMB.GENERATOR.CULTURES.DWELLINGS),
    // Where it lives (Layers 4b, Lives): the map kinds it lives on, by map type; absent on a culture
    // saved before, which reads as its Dwelling (GeneratorSettings.livesOf)
    lives: list(key),
    miningAffinity: num({ min: FILRODENSWMB.GENERATOR.CULTURES.FIELDS.miningAffinity.min, max: FILRODENSWMB.GENERATOR.CULTURES.FIELDS.miningAffinity.max }),
});

/**
 * An age's event (see GeneratorSettings.resolveEvent): its kind, the culture a peoples event names,
 * and the place on the map an event that acts somewhere may name (none for the largest realm or
 * town). An age saved before ages held several keeps its one `event` (or none), read as a list of one.
 */
const AGE_EVENT = obj({ kind: enumOf(Object.values(FILRODENSWMB.GENERATOR.EVENTS.GROUPS).flat()), culture: key, place: { t: "xy", nullable: true } }, { nullable: true });
const AGE_EVENTS = list(AGE_EVENT);

/** The settings a run was made with (see GeneratorSettings.resolveSettings). */
const GENERATOR_SETTINGS = obj({
    seed: generatorText("FILRODENSWMB.UI.LimitFieldSeed"),
    nameBase: generatorText("FILRODENSWMB.UI.LimitFieldName"),
    world: obj({ density: num(RANGE.SCALE), urbanisation: num(RANGE.SCALE), realmSpacing: num(RANGE.SCALE), fragmentation: num(RANGE.SCALE) }),
    ages: list(obj({ era: key, development: num(RANGE.UNIT), plague: num(RANGE.UNIT), urbanisation: num(RANGE.SCALE), fragmentation: num(RANGE.SCALE), capacity: num(RANGE.SCALE), frontier: num(RANGE.SCALE), strifeName: key, strife: num(RANGE.UNIT), event: AGE_EVENT, events: AGE_EVENTS })),
    cultures: list(CULTURE),
});

/** An object of on and off switches, by name. */
const flags = (keys) => obj(Object.fromEntries(keys.map((field) => [field, bool])));

/** The Generate panel's settings a map keeps (see GeneratorSettings.panelSettings). */
const GENERATOR_PANEL = obj({
    seed: generatorText("FILRODENSWMB.UI.LimitFieldSeed"),
    nameBase: generatorText("FILRODENSWMB.UI.LimitFieldName"),
    world: GENERATOR_SETTINGS.fields.world,
    // The ages as the panel keeps them: each age's id, era and strife presets, and its events
    ages: list(obj({ id: key, era: enumOf(Object.keys(FILRODENSWMB.GENERATOR.ERAS)), strife: enumOf(Object.keys(FILRODENSWMB.GENERATOR.STRIFES)), event: AGE_EVENT, events: AGE_EVENTS })),
    output: obj({
        duchies: bool,
        counties: bool,
        places: flags(Object.keys(FILRODENSWMB.GENERATOR.OUTPUT.places)),
        routes: flags(Object.keys(FILRODENSWMB.GENERATOR.OUTPUT.routes)),
        labels: bool,
        history: bool,
        // null until the run (or the reader) first chooses it, so a map saved before that keeps null
        defaultStyles: { t: "bool", nullable: true },
    }),
    // The Underground section (U-surface): each only once the user has set it
    underground: obj({ settlements: bool, mines: bool }),
});

/** An older map's region layer and its polygon regions, before they move onto the mesh. */
const LEGACY_REGION_LAYER = obj({
    id: { t: "id", strict: true },
    name: name("FILRODENSWMB.UI.LimitKindLayer"),
    opacity: num(RANGE.UNIT),
    visibility,
    hidden,
    regions: list(
        obj({
            id,
            name: name("FILRODENSWMB.UI.LimitKindRegion"),
            description: description("FILRODENSWMB.UI.LimitKindRegion"),
            points,
            fillColor: { t: "color", transparent: true, nullable: true },
            fillStyle,
            lineColor: color,
            lineThickness: num(RANGE.SIZE),
            lineStyle,
            smoothing: bool,
            label: OWNED_LABEL,
            visibility,
            hidden,
            quickStyle: custom,
            journalPageId: ref(),
        }),
    ),
});

// ------------------------------------------------------------------ terrain features

const FAULT = obj({
    id,
    name: name("FILRODENSWMB.UI.LimitKindFault"),
    description: description("FILRODENSWMB.UI.LimitKindFault"),
    points,
    type: enumOf(["convergent", "divergent", "slip", "hotspot", "range", "subduction", "rift"]),
    thickness: num(RANGE.SIZE),
    strength: num(RANGE.SIGNED),
    color: { t: "colorish" },
    visibility,
    hidden,
    revision: int(0, 1000),
    reversed: bool,
    style: enumOf(["simple", "fold", "rugged"]),
    arcDistance: num(RANGE.SIGNED),
    trenchDepth: num(RANGE.SIGNED),
    floorTexture: num(RANGE.SIGNED),
    volcanoes: num(RANGE.SIGNED),
    spacing: num(RANGE.SIGNED),
    spacingTrend: num(RANGE.SIGNED),
    scatter: num(RANGE.SIGNED),
    variation: num(RANGE.SIGNED),
    pulses: num(RANGE.SIGNED),
    vents: num(RANGE.SIGNED),
    drowned: num(RANGE.SIGNED),
});

const RIVER = obj({
    id,
    name: name("FILRODENSWMB.UI.LimitKindRiver"),
    // Where its name came from (see RandomNames), and its label: its name drawn along it (see RiverLabels)
    nameSource,
    nameRoll,
    label: OWNED_LABEL,
    points,
    // Rivers drawn before the width was kept as a number carry it as text ("4"), so a numeric
    // string is read as its number
    width: num(RANGE.SIZE, { fromText: true }),
    widthScale: num(RANGE.SIZE),
    // From terrain revision 3 on (see RiverCorridor): the corridor's half-width in river widths,
    // and whether the river cuts through high ground; a regional map's river also carries the way
    // its parent's runs and the flow it enters the crop with
    corridor: num({ min: 1, max: 100 }),
    cutThrough: bool,
    reversed: bool,
    inflow: num(RANGE.SIZE),
    visibility,
    hidden,
});

const LAND_MASK = obj({
    id,
    name: name("FILRODENSWMB.UI.LimitKindLandMask"),
    // "settings": a Coast only mask, which shapes no land (see MaskSettings)
    operation: enumOf(["add", "subtract", "settings"]),
    points,
    // A mask's own coast settings (absent: the map's), and whether they stop sharply at its edge
    coastlineFracture: num(RANGE.SIGNED, { nullable: true }),
    coastalPlain: num(RANGE.SIGNED, { nullable: true }),
    shelfRange: num(RANGE.SIGNED, { nullable: true }),
    sharpEdge: bool,
});

const HISTORY_ENTRY = obj({
    layer: enumOf(["terrain", "biome"]),
    tool: key,
    size: num(RANGE.SIZE),
    strength: num(RANGE.SIGNED),
    feather: num(RANGE.UNIT),
    paintValue: int(0, 255, { nullable: true }),
    paintSides: int(0, 255),
    revision: int(0, 1000),
    points,
    anchor: num(RANGE.SIGNED),
    scale: num(RANGE.SIGNED),
});

// ------------------------------------------------------------------ biomes and styles

const CUSTOM_BIOME = obj({
    id: int(FILRODENSWMB.LIMITS.CUSTOM_BIOME_START_ID, MAX_BIOME_ID),
    name: name("FILRODENSWMB.UI.LimitKindBiome"),
    code: text("name", "FILRODENSWMB.UI.LimitKindBiome", "FILRODENSWMB.UI.LimitFieldCode", { nullable: true }),
    color: { t: "rgb" },
    placement: enumOf(Object.values(FILRODENSWMB.BIOME_PLACEMENT)),
    solidOverWater: bool,
    // The built-in biome the generator treats it as (GENERATOR.BIOMES); null: the biome the climate gives
    behavesLike: enumOf(Object.keys(FILRODENSWMB.GENERATOR.BIOMES), { nullable: true }),
    // Numbers of its own for the generator (see ModelBiomes); null: those of behavesLike
    properties: obj(Object.fromEntries(FILRODENSWMB.GENERATOR.BIOME_PROPERTIES.map((property) => [property.key, num({ min: property.min, max: property.max })])), { nullable: true }),
    rules: list(RULE_ROW),
});

// A world's own underground biome (Sub B2b2; see UndergroundBiomes): its rules' rows on the three
// underground axes, each a list of ranges as a custom biome's; where it lies; the built-in biome whose
// numbers an Underground map's run reads of it (B3b; null: Bare floor's, see UndergroundBiomes.behavesLike)
const UNDERGROUND_RULE_ROW = obj({ depth: list({ t: "segment" }), wetness: list({ t: "segment" }), height: list({ t: "segment" }) });
const UNDERGROUND_BIOME = obj({
    id: int(1, FILRODENSWMB.UNDERGROUND.MAX_CUSTOM_BIOMES),
    name: name("FILRODENSWMB.UI.LimitKindBiome"),
    color: { t: "rgb" },
    where: enumOf(["floor", "shore"]),
    behavesLike: enumOf(FILRODENSWMB.UNDERGROUND.BIOMES.map((biome) => biome.key), { nullable: true }),
    rules: list(UNDERGROUND_RULE_ROW),
});

// The world's own rock and deposit types (World › Rocks and deposits; see GeologyTypes): a rock
// type's id is its code in the Geology map's rock raster, so it stays in the custom range
const CUSTOM_ROCK_TYPE = obj({
    id: int(CUSTOM_ROCK.FIRST_ID, CUSTOM_ROCK.MAX_ID),
    name: name("FILRODENSWMB.UI.LimitKindRockType"),
    color: { t: "rgb" },
    behavesLike: enumOf(ROCK_CLASSES),
});
const CUSTOM_DEPOSIT_TYPE = obj({
    id: int(CUSTOM_DEPOSIT.FIRST_ID, CUSTOM_DEPOSIT.MAX_ID),
    name: name("FILRODENSWMB.UI.LimitKindDepositType"),
    symbol: enumOf(Object.keys(DEPOSIT_SHAPES)),
    color: { t: "rgb" },
    behavesLike: enumOf(KINDS),
});

const styleName = name("FILRODENSWMB.UI.LimitKindStyle");

const ROUTE_STYLE = obj({
    id: { t: "id", strict: true },
    name: styleName,
    transport: enumOf(ROUTE_STYLE_TRANSPORTS),
    color,
    thickness: num({ min: 0, max: 1000 }),
    style: routeStroke,
    outline: bool,
    smoothing: bool,
});

const REGION_STYLE = obj({
    id: { t: "id", strict: true },
    name: styleName,
    fillColor: { t: "color", transparent: true },
    fillStyle: enumOf(["solid", "diagonal", "crosshatch", "hatch"]),
    lineColor: color,
    lineThickness: num(RANGE.SIZE),
    lineStyle,
    smoothing: bool,
});

const LABEL_STYLE = obj({
    id: { t: "id", strict: true },
    name: styleName,
    fontFamily: { t: "font" },
    fontSize: num({ min: 0.01, max: 100 }),
    fillColor: color,
    maxChars: int(0, 100000),
    maxWidth: num(RANGE.SIZE),
    justify,
    bold: bool,
    italic: bool,
});

const PIN_STYLE = obj({
    id: { t: "id", strict: true },
    name: styleName,
    // The settlement or site tier the style stands for, which the generator finds it by
    tier: enumOf(FILRODENSWMB.PINS.DEFAULT_STYLES.map((style) => style.tier), { nullable: true }),
    icon: key,
    scale: num(RANGE.SCALE),
    color,
    detailLevel: int(0, 100),
    // The label's detailLevel is the level from which the style's pins' names are drawn
    label: obj({ fontSize: num({ min: 0.01, max: 100 }), visibility, quickStyle: custom, detailLevel: int(0, 100) }),
});

// ------------------------------------------------------------------ the map

/**
 * A map's Cartography settings, its scale bar and border: the Surface map's in its params, a
 * Geology or Underground map's in its file (FA4d, each map its own; see CartographySettings).
 */
const CARTOGRAPHY = obj({
    scaleEnable: bool,
    // The bar's units before the map had a unit of its own: read once, as such a map opens (see MapUnit)
    scaleUnits: text("name", "FILRODENSWMB.UI.LimitKindMap", "FILRODENSWMB.UI.LimitFieldScaleUnits"),
    scaleMatchWorld: bool,
    scaleInterval: num(RANGE.SIZE),
    scaleValue: num(RANGE.SIGNED),
    scaleMajorTicks: int(0, 1000),
    scaleMinorTicks: int(0, 1000),
    scaleX: num(RANGE.COORD),
    scaleY: num(RANGE.COORD),
    borderEnable: bool,
    borderStyle: enumOf(["solid", "double", "ornate"]),
    borderColor: color,
});

// The influences painted on a map's cells (see Influences): each kind painted, its steps encoded as
// the level owners are (the Surface map's params, and an Underground map's file since B3c)
const INFLUENCES = obj({ capacity: { t: "base64" }, security: { t: "base64" } }, { nullable: true });

const PARAMS = obj({
    seaLevel: num(RANGE.SIGNED),
    globalTemp: num(RANGE.SIGNED),
    seasonOffset: num(RANGE.SIGNED),
    latTop: num({ min: -90, max: 90 }),
    latBottom: num({ min: -90, max: 90 }),
    globalMoisture: num(RANGE.SIGNED),
    riverDensity: num(RANGE.SIGNED),
    tectonicPlates: num(RANGE.SIGNED),
    coastlineFracture: num(RANGE.SIGNED),
    continentalGrouping: num(RANGE.SIGNED),
    shelfRange: num(RANGE.SIGNED),
    coastalPlain: num(RANGE.SIGNED),
    flatTexture: bool,
    continentScale: num(RANGE.SIGNED),
    oceanScale: num(RANGE.SIGNED),
    oceanRidges: num(RANGE.SIGNED),
    noise: obj({
        offsetX: num(RANGE.SIGNED),
        offsetY: num(RANGE.SIGNED),
        moistureOffset: num(RANGE.SIGNED),
        tempOffset: num(RANGE.SIGNED),
        elevation: obj({ scale: num(RANGE.SIGNED), octaves: int(0, 64), stretch: num(RANGE.SIGNED) }),
        moisture: obj({ scale: num(RANGE.SIGNED), octaves: int(0, 64) }),
        temperature: obj({ scale: num(RANGE.SIGNED), octaves: int(0, 64) }),
    }),
    hydrology: obj({
        maxLakeSize: num(RANGE.SIGNED),
        springAltOffset: num(RANGE.SIGNED),
        springMoistMin: num(RANGE.SIGNED),
        meanderJitter: num(RANGE.SIGNED),
        riverMeander: num(RANGE.SIGNED),
        riverWidthScale: num(RANGE.SIGNED),
    }),
    climate: obj({ altCooling: num(RANGE.SIGNED), freezingThreshold: num(RANGE.SIGNED), windDistance: num(RANGE.SIGNED) }),
    display: obj({
        contourInterval: num(RANGE.SIGNED),
        reliefShading: num(RANGE.SIGNED),
        reliefEmphasis: num(RANGE.SIGNED),
        seabedRelief: num(RANGE.SIGNED),
        waterClarity: num(RANGE.SIGNED),
        waterHue: num(RANGE.SIGNED),
        waterSaturation: num(RANGE.SIGNED),
        biomeAlphaActive: num(RANGE.UNIT),
        biomeAlphaInactive: num(RANGE.UNIT),
        regionOpacity: num(RANGE.UNIT),
    }),
    cartography: CARTOGRAPHY,
    // A built-in biome's colour, by the biome's name in BIOME_IDS
    customColors: { t: "record", keys: "biome", of: { t: "rgb" } },
    // Worked out afresh whenever the map is generated; kept as plain numbers for the journal
    terrain: numTree,
    biomePalette: numTree,
    biomeSides: numTree,
    customBiomeRules: numTree,
    solidOverWater: numTree,
});

/** One packed array of a run's model-cell outputs (see ModelRun.packArray). */
const PACKED_ARRAY = obj({ type: enumOf(["u8", "u16", "u32"]), scale: num({ min: 1e-9, max: 1e9 }), offset: num(RANGE.SIGNED), data: { t: "base64" } });

/** A culture as a run used it (see ModelRun); `homeland`, a single cell, is an older run's. */
const RUN_CULTURE = obj({ id: { ...key, nullable: true }, name: generatorText("FILRODENSWMB.UI.LimitFieldName"), color: { ...color, nullable: true }, nameBase: generatorText("FILRODENSWMB.UI.LimitFieldName"), homelands: { t: "cells" }, homelandsAuto: bool, homelandsLeftOut: int(0, 1e6), homeland: int(0, 1e9, { nullable: true }) });

/**
 * A regional map's copy of the run of the map it was cut from (see ParentRun): a run's cells and
 * cultures, with each cell's site in the regional map's pixels. MapImport also checks that every
 * array holds a value per cell.
 */
const HISTORY_NAME = generatorText("FILRODENSWMB.UI.LimitFieldName");

/** An earlier age of a run, in brief (see ModelRun); MapImport checks that its names run with its places, castles and seats, and its arrays with the run's cells. */
const RUN_AGE = obj({
    development: num(RANGE.UNIT),
    plague: num(RANGE.UNIT),
    strife: num(RANGE.UNIT),
    places: { t: "cells" },
    placeNames: list(HISTORY_NAME),
    castles: { t: "cells" },
    castleNames: list(HISTORY_NAME),
    castleKeeps: list(HISTORY_NAME),
    seats: { t: "cellSlots" },
    realmNames: list(HISTORY_NAME),
    realmPeople: list(int(0, 1e12)),
    realm: PACKED_ARRAY,
    culture: PACKED_ARRAY,
    roadFrom: PACKED_ARRAY,
    roadTo: PACKED_ARRAY,
});

const PARENT_RUN = obj(
    {
        version: int(0, 1000),
        origin: enumOf(["parent"]),
        run: key,
        revision: int(0, 1000),
        cellCount: int(0, FILRODENSWMB.MESH.MAX_CELLS),
        cultures: list(RUN_CULTURE),
        cells: obj(Object.fromEntries(MODEL_RUN_ARRAYS.map((name) => [name, PACKED_ARRAY]))),
        sites: obj({ x: PACKED_ARRAY, y: PACKED_ARRAY }),
        spacingKm: num({ min: 1e-6, max: 1e6 }),
        spacingPx: num({ min: 1e-6, max: 1e6 }),
        // The parent run's settings and earlier ages on the regional map's cells, for its History (see ParentRun)
        settings: GENERATOR_SETTINGS,
        ages: obj({ asked: int(1, 100), run: int(1, 100) }),
        history: list(RUN_AGE),
    },
    { nullable: true },
);

const UPWIND_STRIP = obj({ start: num(RANGE.SIGNED), min: num(RANGE.SIGNED), max: num(RANGE.SIGNED), data: { t: "base64" } });

const MAP = obj({
    // The saved map's name, which an export carries beside the map data (see MapJson.toExport)
    name: name("FILRODENSWMB.UI.LimitKindMap"),
    seed: { t: "seed", kind: "name", where: "FILRODENSWMB.UI.LimitKindMap", field: "FILRODENSWMB.UI.LimitFieldSeed" },
    generationEngine: enumOf(["standard", "flat", "advanced", "guided"]),
    terrainVersion: int(0, 1000),
    sizeRevision: int(0, 1000),
    // Whether generated names hidden by older runs have been shown again (see NameLevels)
    nameLevels: bool,
    localLevel: bool,
    waterRoutes: bool,
    world: obj(
        {
            zoom: num(RANGE.SIGNED),
            originX: num(RANGE.SIGNED, { nullable: true }),
            originY: num(RANGE.SIGNED, { nullable: true }),
            rootW: num(RANGE.SIZE, { nullable: true }),
            rootH: num(RANGE.SIZE, { nullable: true }),
            areaFactor: num(RANGE.SIGNED),
        },
        { nullable: true },
    ),
    // The name every distance shown is labelled with (see MapUnit)
    mapUnit: text("name", "FILRODENSWMB.UI.LimitKindMap", "FILRODENSWMB.UI.LimitFieldMapUnit"),
    // How many km one unit is, and settlement maps' smaller unit with how many make one unit (see MapUnit)
    mapUnitKm: num({ min: FILRODENSWMB.MAP_UNIT.KM_RANGE.MIN, max: FILRODENSWMB.MAP_UNIT.KM_RANGE.MAX }, { nullable: true }),
    mapSmallUnit: text("name", "FILRODENSWMB.UI.LimitKindMap", "FILRODENSWMB.UI.LimitFieldMapUnit", { nullable: true }),
    mapSmallUnitPer: num({ min: FILRODENSWMB.MAP_UNIT.SMALL_PER_RANGE.MIN, max: FILRODENSWMB.MAP_UNIT.SMALL_PER_RANGE.MAX }, { nullable: true }),
    generatorStale: bool,
    // The generator rules the map follows (see GeneratorRevision); absent on maps made before it was kept
    generatorRevision: int(0, 1000),
    // The influences painted on the map's cells (see Influences): each kind painted, its steps
    // encoded as the level owners are; a kind that does not decode to the mesh's cells is unpainted
    influences: INFLUENCES,
    generatorSettings: GENERATOR_PANEL,
    cultures: list(CULTURE),
    upwindMargin: obj(
        {
            format: int(0, 1000),
            scale: num(RANGE.SIGNED),
            cropX: num(RANGE.SIGNED),
            cropY: num(RANGE.SIGNED),
            rowStart: num(RANGE.SIGNED),
            rows: int(0, 1e6),
            cols: int(0, 1e6),
            left: UPWIND_STRIP,
            right: UPWIND_STRIP,
        },
        { nullable: true },
    ),
    parentRun: PARENT_RUN,
    // A regional map asked to be filled in when cut, not yet filled in (see Infilling)
    infillPending: bool,
    // A fingerprint of what the last fill-in read, as it left the map (see Infilling.inputs)
    infillInputs: obj({ places: key, routes: key, influences: key }, { nullable: true }),
    riverRoutes: bool,
    // A regional map's inherited ports and river towns stand on its own shore and rivers (see ShoreRelay)
    shoresPlaced: bool,
    terrainUpgradeDismissed: bool,
    springsBaked: bool,
    mapWidth: num(RANGE.SIZE),
    mapHeight: num(RANGE.SIZE),
    gridType: enumOf(Object.keys(FILRODENSWMB.GRID_TYPES)),
    gridSize: num(RANGE.SIZE),
    gridVisible: bool,
    detailLevel: int(0, FILRODENSWMB.DETAIL.EVERYTHING),
    avoidLabelOverlaps: bool,
    // The map's symbol size (see SymbolScale), or null for Auto
    symbolSize: num({ min: FILRODENSWMB.SYMBOLS.RANGE[0], max: FILRODENSWMB.SYMBOLS.RANGE[1] }, { nullable: true }),
    hiddenLabelStyles: list(key),
    hiddenLevels: list(key),
    hideRegionFills: bool,
    // The Travel tool's way of travel, the map's speeds (km a day), its band width in days (null
    // for automatic), its start and its season (see TravelView)
    travel: obj({
        mode: enumOf(FILRODENSWMB.TRAVEL_TIME.MODES),
        season: enumOf(FILRODENSWMB.TRAVEL_TIME.SEASONS),
        speeds: obj(Object.fromEntries(Object.keys(FILRODENSWMB.TRAVEL_TIME.SPEEDS).map((key) => [key, num({ min: FILRODENSWMB.TRAVEL_TIME.SPEED_RANGE.MIN, max: FILRODENSWMB.TRAVEL_TIME.SPEED_RANGE.MAX })]))),
        interval: enumOf(FILRODENSWMB.TRAVEL_TIME.INTERVALS, { nullable: true }),
        start: { t: "xy", nullable: true },
    }),
    // The age the History tool shows (see HistoryView), from 1; null until one is chosen
    historyAge: int(1, 100, { nullable: true }),
    // The thematic layer shown over the map and its opacity (see ThematicView)
    thematic: obj({
        fill: enumOf(FILRODENSWMB.THEMATIC.LAYERS.map((layer) => layer.id), { nullable: true }),
        lines: list(enumOf(FILRODENSWMB.THEMATIC.LINES)),
        opacity: num({ min: FILRODENSWMB.THEMATIC.OPACITY_RANGE.MIN, max: FILRODENSWMB.THEMATIC.OPACITY_RANGE.MAX }),
    }),
    params: PARAMS,
    customBiomes: list(CUSTOM_BIOME),
    nextCustomBiomeId: int(0, MAX_BIOME_ID + 1),
    undergroundBiomes: list(UNDERGROUND_BIOME),
    // The built-in underground biomes' colours the world changed, by key
    undergroundBiomeColors: { t: "record", keys: "undergroundBiome", of: { t: "rgb" } },
    customRocks: list(CUSTOM_ROCK_TYPE),
    customDeposits: list(CUSTOM_DEPOSIT_TYPE),
    nextCustomRockId: int(0, CUSTOM_ROCK.MAX_ID + 1),
    nextCustomDepositId: int(0, CUSTOM_DEPOSIT.MAX_ID + 1),
    // The built-in rock types' colours the world changed, by class
    geologyColors: { t: "record", keys: "rock", of: { t: "rgb" } },
    customRouteStyles: list(ROUTE_STYLE),
    customLabelStyles: list(LABEL_STYLE),
    customRegionStyles: list(REGION_STYLE),
    customPinStyles: list(PIN_STYLE, { nullable: true }),
    history: list(HISTORY_ENTRY),
    tectonicFaults: list(FAULT),
    manualRivers: list(RIVER),
    mapPins: list(PIN),
    mapRoutes: list(ROUTE),
    landMasks: list(LAND_MASK),
    mapLabels: list(LABEL),
    mapDecorations: list(DECORATION),
    reference: obj({ src: { t: "image" }, alpha: num(RANGE.UNIT), scale: num(RANGE.SCALE), x: num(RANGE.COORD), y: num(RANGE.COORD) }, { nullable: true }),
    // The custom pin icons the map's pins and pin styles use, which a file carries beside the map
    // (see MapPackage); an import registers them and keeps them apart from the map data
    pinIcons: list(obj({ id: { t: "id", strict: true }, name: name("FILRODENSWMB.UI.LimitKindIcon"), src: { t: "image" } })),
    parentId: ref(),
    vectorSchemaVersion: int(0, 1000),
    mesh: obj({
        seed: int(0, 0xffffffff),
        spacing: num(RANGE.SIZE),
        cells: int(0),
        modelSpacingKm: num(RANGE.SIZE),
        modelSpacingPx: num(RANGE.SIZE),
        width: num(RANGE.SIZE),
        height: num(RANGE.SIZE),
        version: int(0, 1000),
    }),
    layerSets: list(LAYER_SET),
    regionLayers: list(LEGACY_REGION_LAYER),
});

// ------------------------------------------------------------------ the generator's outputs

/** A name an earlier age gave a place, castle or realm, or a kind of keep (empty for none). */


/**
 * A run's saved model-cell outputs (see ModelRun), kept beside the map data. MapImport also checks
 * that every array holds as many values as the run has cells.
 */
const MODEL_RUN = obj({
    version: int(0, 1000),
    run: key,
    revision: int(0, 1000),
    seed: generatorText("FILRODENSWMB.UI.LimitFieldSeed"),
    settings: GENERATOR_SETTINGS,
    cellCount: int(0, FILRODENSWMB.MESH.MAX_CELLS),
    // Each culture as the run used it (see ModelRun); `homeland`, a single cell, is an older run's
    cultures: list(RUN_CULTURE),
    stats: numTree,
    cells: obj(Object.fromEntries(MODEL_RUN_ARRAYS.map((name) => [name, PACKED_ARRAY]))),
    ages: obj({ asked: int(1, 100), run: int(1, 100) }),
    // The settlement pins the run built on (see Pipeline.markSeatPlaces): how many, and each it could not honour
    // A fingerprint of the map's own items the run read, as it left them (see RunInputs)
    // An Underground map's run's own kinds besides (B3b; see RunInputs' UNDERGROUND_INPUTS), and the Aerial map's (Layers 4b; AERIAL_INPUTS)
    inputs: obj({ routes: key, seats: key, regions: key, cultures: key, rivers: key, features: key, influences: key, geology: key, caverns: key, homelands: key, settings: key, surfaceRun: key, above: key, climate: key }, { nullable: true }),
    seats: obj(
        {
            used: int(0, 1e6),
            unhonoured: list(obj({ pin: ref(), kind: enumOf(["capital", "city", "largeTown", "town", "fortifiedTown", "port", "castle", "entered", "underground"]), reason: enumOf(["noPlace", "dry", "notCapital", "water", "islet", "noRock"]) })),
            // Entered populations (see UserFigures): the pins the run could not bring to their figure, and where the people given up by the others went
            short: list(obj({ pin: ref(), entered: num(RANGE.COUNT), made: num(RANGE.COUNT) })),
            givenUp: list(obj({ pin: ref(), toTowns: num(RANGE.COUNT), toCountry: num(RANGE.COUNT) })),
            // The links with a settlement at each end (Layers 2.5b): each where the run read it, with the place built there or why none
            links: list(obj({ link: key, x: num(RANGE.COORD), y: num(RANGE.COORD), place: int(0), reason: enumOf(["noPlace", "water", "islet", "rock"]) })),
        },
        { nullable: true },
    ),
    // The cultures the map's regions were given (see RegionCultures): each region whose first culture ended up under half its people
    regionCultures: obj({ minority: list(obj({ level: enumOf(["realm", "duchy", "county"]), key: int(0), culture: ref(), share: num(RANGE.UNIT) })) }, { nullable: true }),
    // Below ground (U-surface's case B; see ModelRun.undergroundReport): the places and mines in
    // brief, each kind's demand and what was worked, the share of gates clear, and the cultures with
    // nowhere to live
    underground: obj(
        {
            places: int(0, 1e6),
            people: num(RANGE.COUNT),
            ownMines: int(0, 1e6),
            rockCells: int(0, FILRODENSWMB.MESH.MAX_CELLS),
            mines: bool,
            gatesClear: num({ min: 0, max: 100 }, { nullable: true }),
            demand: obj({ ore: num(RANGE.COUNT), stone: num(RANGE.COUNT), salt: num(RANGE.COUNT), gems: num(RANGE.COUNT) }),
            worked: obj({ ore: num(RANGE.COUNT), stone: num(RANGE.COUNT), salt: num(RANGE.COUNT), gems: num(RANGE.COUNT) }),
            unplaced: list(obj({ culture: ref(), name: name("FILRODENSWMB.UI.LimitKindCulture"), reason: enumOf(["off", "noRock"]) })),
        },
        { nullable: true },
    ),
    // Each age before the last, in brief (see ModelRun); MapImport checks that its names run with
    // its places, castles and seats, and its arrays with the run's cells
    history: list(RUN_AGE),
    // An Underground map's run (B3b; see BandGeneration): the band rules it followed, and its report
    bandRevision: int(1, 1000),
    band: obj(
        {
            events: obj({ kept: int(0, 1e6), dropped: list(obj({ age: int(0, 100), kind: key, why: key })) }),
            mines: obj({ own: int(0, 1e6), demand: obj({ ore: num(RANGE.COUNT), stone: num(RANGE.COUNT), salt: num(RANGE.COUNT), gems: num(RANGE.COUNT) }), worked: obj({ ore: num(RANGE.COUNT), stone: num(RANGE.COUNT), salt: num(RANGE.COUNT), gems: num(RANGE.COUNT) }) }, { nullable: true }),
            people: num(RANGE.COUNT),
            openKm2: num(RANGE.COUNT),
            nodes: int(0, FILRODENSWMB.MESH.MAX_CELLS),
            top: bool,
            gates: int(0, 1e6),
        },
        { nullable: true },
    ),
    // The Aerial map's run (Layers 4b; see AerialGeneration): the sky rules it followed, and its report
    aerialRevision: int(1, 1000),
    sky: obj(
        {
            events: obj({ kept: int(0, 1e6), dropped: list(obj({ age: int(0, 100), kind: key, why: key })) }),
            islands: int(0, 1e6),
            settled: int(0, 1e6),
            lanes: int(0, 1e6),
        },
        { nullable: true },
    ),
});

/** The rules, by kind. `map` is a whole saved map; the rest are the objects inside it. */
export const RULES = Object.freeze({
    map: MAP,
    pin: PIN,
    label: LABEL,
    ownedLabel: OWNED_LABEL,
    decoration: DECORATION,
    cartography: CARTOGRAPHY,
    route: ROUTE,
    undergroundRoute: UNDERGROUND_ROUTE,
    region: REGION,
    level: LEVEL,
    levelStyle: LEVEL_STYLE,
    layerSet: LAYER_SET,
    fault: FAULT,
    river: RIVER,
    landMask: LAND_MASK,
    // A brush stroke as BrushEngine's history keeps it (the Aerial map's in its file, Layers 4)
    historyEntry: HISTORY_ENTRY,
    customBiome: CUSTOM_BIOME,
    undergroundBiome: UNDERGROUND_BIOME,
    customRock: CUSTOM_ROCK_TYPE,
    customDeposit: CUSTOM_DEPOSIT_TYPE,
    culture: CULTURE,
    routeStyle: ROUTE_STYLE,
    regionStyle: REGION_STYLE,
    labelStyle: LABEL_STYLE,
    pinStyle: PIN_STYLE,
    params: PARAMS,
    modelRun: MODEL_RUN,
    // A regional map's copy of the run it was cut from (a held Aerial map's in its file, Layers 4b)
    parentRun: PARENT_RUN,
    // Peoples and realms' settings as a map keeps them (an Underground map's own, B3b)
    generatorPanel: GENERATOR_PANEL,
    // The influences painted on a map (an Underground map's in its file, B3c)
    influences: INFLUENCES,
});

/** The style lists of a map, each with the rule of its entries. */
export const STYLE_LIST_RULES = Object.freeze({
    customRouteStyles: ROUTE_STYLE,
    customRegionStyles: REGION_STYLE,
    customLabelStyles: LABEL_STYLE,
    customPinStyles: PIN_STYLE,
    customBiomes: CUSTOM_BIOME,
});

// ------------------------------------------------------------------ the engine

/** Returned by a rule for a value that fails it: the field is left out. */
const DROP = Symbol("drop");

/**
 * The state of one cleaning pass: what it found, and how to make a new id.
 * @typedef {object} CleanContext
 * @property {{where: string, item: string, field: string, length: number, limit: number}[]} overLimit
 *     Free text longer than its limit, with where it is (filled in as the pass goes).
 * @property {number} corrected - How many values failed their rule and were dropped or replaced.
 * @property {Function} newId - Makes an id for an object whose own id failed its rule.
 * @property {boolean} strictIds - Set when an object that others refer to (a layer, a set, a
 *     style) had an id that failed its rule; MapImport refuses such a file.
 * @property {string} item - The name of the object being cleaned, for the over-limit report.
 */

/**
 * A fresh context for a cleaning pass.
 * @param {Function} newId
 * @returns {CleanContext}
 */
export function cleanContext(newId) {
    return { overLimit: [], corrected: 0, newId, strictIds: false, item: "" };
}

/**
 * The value cleaned by its rule, or `undefined` when it fails and has no fallback.
 * @param {*} value
 * @param {object} rule
 * @param {CleanContext} context
 * @returns {*}
 */
export function clean(value, rule, context) {
    const result = cleanValue(value, rule, context);
    return result === DROP ? undefined : result;
}

function cleanValue(value, rule, context) {
    if (value === null && rule.nullable) return null;
    if (value === undefined) return DROP;
    const cleaner = CLEANERS[rule.t];
    const result = cleaner ? cleaner(value, rule, context) : DROP;
    if (result === DROP) context.corrected += 1;
    return result;
}

/** Each rule type's check. Each returns the cleaned value or DROP. */
const CLEANERS = {
    text: (value, rule, context) => checkText(Sanitize.text(value), rule, context),
    seed: (value, rule, context) => checkText(Sanitize.text(value), rule, context),
    color: (value, rule) => orDrop(Sanitize.color(value, { transparent: rule.transparent === true })),
    colorish: (value) => (typeof value === "number" && Number.isFinite(value) ? value : orDrop(Sanitize.color(value))),
    rgb: (value) => orDrop(Sanitize.rgb(value)),
    enum: (value, rule) => orDrop(Sanitize.oneOf(value, rule.values)),
    key: (value) => orDrop(Sanitize.id(value)),
    id: (value, rule, context) => cleanOwnId(value, rule, context),
    ref: (value, rule) => (rule.also?.includes(value) ? value : orDrop(Sanitize.id(value))),
    num: (value, rule) => orDrop(Sanitize.number(rule.fromText ? numberFromText(value) : value, rule)),
    bool: (value) => orDrop(Sanitize.bool(value)),
    null: () => null,
    font: (value) => orDrop(Sanitize.fontFamily(value)),
    image: (value) => orDrop(Sanitize.imageSource(value, { packaged: true })),
    base64: (value) => (typeof value === "string" && /^[A-Za-z0-9+/]*={0,2}$/.test(value) ? value : DROP),
    points: (value) => (Array.isArray(value) ? value.filter(isPoint) : DROP),
    cells: (value) => (Array.isArray(value) ? value.filter(isCell) : DROP),
    // Cells that stand at fixed places in a list (an age's realm seats), so one moved off the map
    // is -1 rather than dropped
    cellSlots: (value) => (Array.isArray(value) && value.every((cell) => cell === -1 || isCell(cell)) ? value : DROP),
    legs: (value) => (Array.isArray(value) ? value.map((leg) => (Array.isArray(leg) ? leg.filter(isCell) : [])) : DROP),
    segment: (value) => cleanSegment(value),
    biomeId: (value) => (Number.isInteger(value) && value >= 1 && value <= MAX_BIOME_ID ? value : DROP),
    // A map point: finite x and y within the coordinate range, and nothing else
    xy: (value) => (value && typeof value === "object" && !Array.isArray(value) && [value.x, value.y].every((n) => Number.isFinite(n) && Math.abs(n) <= RANGE.COORD.max) ? { x: value.x, y: value.y } : DROP),
    cultureRef: (value) => (Number.isInteger(value) && value >= 0 && value < 1e6 ? value : orDrop(Sanitize.id(value))),
    regionCultures: (value) => cleanRegionCultures(value),
    band: (value) => (Array.isArray(value) && value.length === 2 && value.every(Number.isFinite) && value[0] <= value[1] ? [value[0], value[1]] : DROP),
    numTree: (value) => cleanNumTree(value, 0),
    obj: (value, rule, context) => cleanObject(value, rule.fields, context),
    list: (value, rule, context) => (Array.isArray(value) ? cleanList(value, rule.of, context) : DROP),
    record: (value, rule, context) => cleanRecord(value, rule, context),
};

const orDrop = (value) => (value === null ? DROP : value);

/**
 * A region's cultures (see REGION's `cultures`): a list of `{culture, share}`, the culture a world
 * culture's id (each once, at most the most cultures a world holds), the share a whole percent or
 * null. Shares are all given or none, and add to 100 at most (the rest is Unassigned): a list
 * breaking either keeps its cultures without shares. Empty means none.
 */
function cleanRegionCultures(value) {
    if (!Array.isArray(value)) return DROP;
    const seen = new Set();
    const out = [];
    for (const entry of value) {
        if (!entry || typeof entry !== "object" || Array.isArray(entry)) continue;
        const culture = Sanitize.id(entry.culture);
        if (culture === null || seen.has(culture) || out.length >= FILRODENSWMB.GENERATOR.CULTURES.MAX) continue;
        seen.add(culture);
        const share = Number.isInteger(entry.share) && entry.share >= 0 && entry.share <= 100 ? entry.share : null;
        out.push({ culture, share });
    }
    const total = out.reduce((sum, entry) => sum + (entry.share ?? 0), 0);
    if (out.some((entry) => entry.share === null) || total > 100) for (const entry of out) entry.share = null;
    return out.length ? out : DROP;
}

/** A number written as text ("4") as its number; anything else as it is. */
const numberFromText = (value) => (typeof value === "string" && /^\s*-?\d+(\.\d+)?\s*$/.test(value) ? Number(value) : value);

function checkText(value, rule, context) {
    if (value === null) return DROP;
    if (Sanitize.textTooLong(value, rule.kind)) {
        context.overLimit.push({ where: rule.where ?? "", item: context.item, field: rule.field ?? "", length: value.length, limit: Sanitize.textLimit(rule.kind) });
    }
    return value;
}

function cleanOwnId(value, rule, context) {
    if (Sanitize.isId(value)) return value;
    if (rule.strict) {
        context.strictIds = true;
        return DROP;
    }
    return context.newId();
}

/** A point as an older or newer map stores it: `{x, y}`, an `[x, y]` pair, or one number of a flat list. */
function isPoint(point) {
    if (typeof point === "number") return Number.isFinite(point);
    if (Array.isArray(point)) return point.length === 2 && point.every(Number.isFinite);
    return !!point && typeof point === "object" && Number.isFinite(point.x) && Number.isFinite(point.y);
}

const isCell = (cell) => Number.isInteger(cell) && cell >= 0;

function cleanSegment(value) {
    if (!Array.isArray(value) || value.length !== 4) return DROP;
    const [min, max, openMin, openMax] = value;
    if (!Number.isFinite(min) || !Number.isFinite(max) || typeof openMin !== "boolean" || typeof openMax !== "boolean") return DROP;
    return [min, max, openMin, openMax];
}

/** Derived data of numbers and booleans, nested a few levels at most; strings are not kept. */
const NUM_TREE_DEPTH = 6;
function cleanNumTree(value, depth) {
    if (typeof value === "number") return Number.isFinite(value) ? value : DROP;
    if (typeof value === "boolean" || value === null) return value;
    if (typeof value !== "object" || depth >= NUM_TREE_DEPTH) return DROP;
    if (Array.isArray(value)) return value.map((item) => cleanNumTree(item, depth + 1)).filter((item) => item !== DROP);
    const copy = {};
    for (const [field, entry] of Object.entries(value)) {
        if (!Sanitize.isSafeKey(field) || !/^[A-Za-z0-9_]+$/.test(field)) continue;
        const cleaned = cleanNumTree(entry, depth + 1);
        if (cleaned !== DROP) copy[field] = cleaned;
    }
    return copy;
}

/**
 * An object's known fields, each cleaned by its rule, **in the order the object holds them**: a run's
 * fingerprint (RunInputs) hashes some of them (cultures, ages, faults, custom rivers) as their JSON,
 * so a map that arrived with its fields in the rules' order read as out of date though nothing in
 * it had changed (Ken's Layers 2.5c tests).
 */
function cleanObject(value, fields, context) {
    if (!value || typeof value !== "object" || Array.isArray(value)) return DROP;
    const copy = {};
    for (const field of Object.keys(value)) {
        if (!Object.hasOwn(fields, field)) continue;
        const cleaned = cleanValue(value[field], fields[field], context);
        if (cleaned !== DROP) copy[field] = cleaned;
    }
    return copy;
}

function cleanList(value, of, context) {
    const outer = context.item;
    const copy = [];
    for (const entry of value) {
        context.item = itemName(entry, outer);
        const cleaned = cleanValue(entry, of, context);
        if (cleaned !== DROP) copy.push(cleaned);
    }
    context.item = outer;
    return copy;
}

/** How an object is named in the over-limit report: its name (shortened), else the enclosing object's. */
const ITEM_NAME_LENGTH = 40;
function itemName(entry, fallback) {
    const own = typeof entry?.name === "string" ? entry.name.trim() : "";
    if (!own) return fallback;
    return own.length > ITEM_NAME_LENGTH ? `${own.slice(0, ITEM_NAME_LENGTH)}…` : own;
}

/** What a record's keys may be, by its rule's `keys`: a biome's key, a built-in rock class, else an id. */
const RECORD_KEYS = Object.freeze({
    biome: (field) => Object.hasOwn(FILRODENSWMB.BIOME_IDS, field),
    undergroundBiome: (field) => FILRODENSWMB.UNDERGROUND.BIOMES.some((biome) => biome.key === field),
    rock: (field) => ROCK_CLASSES.includes(field),
});

function cleanRecord(value, rule, context) {
    if (!value || typeof value !== "object" || Array.isArray(value)) return DROP;
    const allowed = RECORD_KEYS[rule.keys] ?? ((field) => Sanitize.isId(field));
    const copy = {};
    for (const [field, entry] of Object.entries(value)) {
        if (!allowed(field)) {
            context.corrected += 1;
            continue;
        }
        const cleaned = cleanValue(entry, rule.of, context);
        if (cleaned !== DROP) copy[field] = cleaned;
    }
    return copy;
}

// ------------------------------------------------------------------ inspector and dialogue applies

/**
 * The values an inspector or dialogue is about to apply, each checked by its kind's rule: free
 * text cut to its limit, and any colour, enum, number or name that fails its rule replaced by the
 * object's current value (or left out when the object has none). Fields the rules do not know are
 * passed on as they are: they are the editor's own (a label object's merged fields, a style id the
 * editor resolved).
 *
 * @param {keyof RULES} kind
 * @param {object} values - What the editor read from its form.
 * @param {object} [current] - The object as it is now.
 * @returns {object} A new object with the checked values.
 */
export function typed(kind, values, current = {}) {
    const rule = RULES[kind];
    if (!rule || !values || typeof values !== "object") return values;
    return typedObject(values, rule.fields, current ?? {});
}

function typedObject(values, fields, current) {
    const context = cleanContext(() => null);
    const result = {};
    for (const [field, value] of Object.entries(values)) {
        if (!Sanitize.isSafeKey(field)) continue;
        const rule = fields[field];
        if (!rule) {
            result[field] = value;
            continue;
        }
        result[field] = typedValue(value, rule, current[field], context);
    }
    return result;
}

function typedValue(value, rule, current, context) {
    if (rule.t === "text" || rule.t === "seed") {
        const typedText = Sanitize.text(value);
        return typedText === null ? current : typedText.slice(0, Sanitize.textLimit(rule.kind));
    }
    if (rule.t === "obj" && value && typeof value === "object") return typedObject(value, rule.fields, current ?? {});
    if (rule.t === "id") return Sanitize.isId(value) ? value : current;
    const cleaned = clean(value, rule, context);
    return cleaned === undefined ? current : cleaned;
}

// ------------------------------------------------------------------ export check

/**
 * Every piece of free text in a map that is longer than its limit, with where it is: what an
 * export refuses on.
 * @param {object} mapData
 * @param {Object<string, *>} [extras] - Further one-line text checked as the map's (its name), by
 *     the localisation key naming the field.
 * @returns {{where: string, item: string, field: string, length: number, limit: number}[]}
 */
export function overLimit(mapData, extras = {}) {
    const context = cleanContext(() => "x");
    for (const [field, value] of Object.entries(extras)) {
        if (Sanitize.textTooLong(value, "name")) context.overLimit.push({ where: "FILRODENSWMB.UI.LimitKindMap", item: "", field, length: value.length, limit: Sanitize.textLimit("name") });
    }
    clean(mapData, MAP, context);
    return context.overLimit;
}
