import { DEFAULT_LABEL_FONT } from "../../kernel/data/fonts.js";
import { KERNEL_PARTS } from "../../kernel/config.js";
import { SHELL_PARTS } from "../../shell/config.js";
import * as ExactMath from "../../kernel/util/ExactMath.js";

/** The geographic label styles (see LABELS.DEFAULT_STYLES and FEATURE_NAMES). */
const FEATURE_LABEL_STYLES = Object.freeze([
    Object.freeze({ id: "label-style-ocean-sea", nameKey: "FILRODENSWMB.LABELS.StyleOceanSea", fontFamily: "Cormorant Garamond", fontSize: 3.2, fillColor: "#E0F0FA", maxChars: 0, justify: "center", bold: false, italic: true }),
    Object.freeze({ id: "label-style-gulf-bay-lake", nameKey: "FILRODENSWMB.LABELS.StyleGulfBayLake", fontFamily: "Cormorant Garamond", fontSize: 1.8, fillColor: "#E0F0FA", maxChars: 0, justify: "center", bold: false, italic: true }),
    Object.freeze({ id: "label-style-river", nameKey: "FILRODENSWMB.LABELS.StyleRiver", fontFamily: "Cormorant Garamond", fontSize: 1.3, fillColor: "#C4DDEE", maxChars: 0, justify: "center", bold: true, italic: true }),
    Object.freeze({ id: "label-style-mountains", nameKey: "FILRODENSWMB.LABELS.StyleMountains", fontFamily: "Alegreya Sans SC", fontSize: 2.2, fillColor: "#A9CC8F", maxChars: 0, justify: "center", bold: true, italic: false }),
    Object.freeze({ id: "label-style-hills", nameKey: "FILRODENSWMB.LABELS.StyleHills", fontFamily: "Alegreya Sans SC", fontSize: 1.7, fillColor: "#A9CC8F", maxChars: 0, justify: "center", bold: false, italic: false }),
    Object.freeze({ id: "label-style-land", nameKey: "FILRODENSWMB.LABELS.StyleLand", fontFamily: "Alegreya SC", fontSize: 1.9, fillColor: "#CDD98C", maxChars: 0, justify: "center", bold: false, italic: true }),
]);

// FILRODENSWMB split by layer (RF1): this file holds the World studio's settings.
// src/config.js puts every layer's part back together in the shape the module has always read,
// so code importing it is unchanged.

/** Settings of the World studio's that sit in the Local studio's group (LOCAL): src/config.js puts them there. */
export const WORLD_PARTS = Object.freeze({
    // Out of date (step 2b) worked out once the Surface map has been left alone this long (ms),
    // then when the window is idle, so an edit never waits for it
    STATES_AFTER_MS: 1500,
    // A re-run's new pin for a place with a settlement map takes the old pin's id (Ken,
    // 2026-11-24): on its cell, its model cell, or the nearest new settlement within this many
    // model cells' spacing
    FOLLOW_CELLS: 1.5,
});

/** The World studio's own groups of FILRODENSWMB. */
export const WORLD_CONFIG = {
    DEFAULTS: {
        // The engine of a new map: Advanced (tectonics), which gives the most natural worlds.
        // Legacy terrain ("standard", the original noise engine) stays for maps made with it, and
        // the engine list offers it only on those maps. A saved map with no engine recorded is a
        // Legacy terrain map, since that was the only engine then.
        ENGINE: "advanced",
        SEED: "FILRODEN",
        SEA_LEVEL: 0.35,
        LAT_TOP: 90,
        LAT_BOTTOM: -90,
        GLOBAL_TEMP: 0.5,
        GLOBAL_MOISTURE: 0.5,
        MAP_WIDTH: 1000,
        MAP_HEIGHT: 1000,
    },
    GENERATION: {
        // How far above sea level a Flat map's ground sits
        FLAT_HEIGHT: 0.05,
        // Surface texture: the fine, rolling roughness a Flat map can start with and the Roughen
        // brush paints (see ProceduralEngine.generateSurfaceTexture and BrushEngine#stampTerrain).
        // It is a property of the ground rather than of a stroke, so it is laid out in the top
        // map's pixels and matches between a map and its regional maps.
        SURFACE_TEXTURE: {
            // Its greatest height either side of the ground it roughens, as a share of
            // FLAT_HEIGHT, so textured Flat ground always stays well above sea level
            AMPLITUDE_SHARE: 0.4,
            // Elsewhere it never moves ground by more than this share of the ground's own height
            // above, or depth below, sea level, so it fades out towards the coast instead of
            // moving the coastline (see BrushEngine#textureAmplitudeAt)
            COAST_SHARE: 0.8,
            // Wavelength of its coarsest layer, in pixels of a BASELINE_DIMENSION map (scaled to
            // the map's size like the coastline settings, so it looks the same at any size).
            // Kept short: a layer much wider than a brush makes Roughen look as if it pushes the
            // ground up or down rather than roughening it.
            WAVELENGTH: 30,
            OCTAVES: 4,
            // Arbitrary offsets, as for the other noise fields, so the texture comes from a region
            // of the noise no other field reads
            NOISE_OFFSET: { X: -7300, Y: 4100 },
            // The outer share of the Roughen brush's radius across which it eases out, so a
            // roughened patch blends into the ground around it instead of ending in a step
            EDGE: 0.5,
            // The roughness (see BrushLayerCache) of ground carrying all of the texture: roughness
            // is stored as a byte per pixel, from 0 (none) to this
            FULL_ROUGHNESS: 255,
            // Edge of the square tiles the texture is worked out in, in map pixels. Only the tiles
            // a brush touches are worked out (see ProceduralOrchestrator.getSurfaceTexture), so
            // the first Roughen stroke on a large map does not wait for the whole map's texture;
            // small enough that a stamp works out little it does not use, large enough that the
            // per-tile bookkeeping costs nothing noticeable.
            TILE_SIZE: 64,
        },
        TECTONIC_PLATES: 10,
        COASTLINE_FRACTURE: 0.2,
        // The Coastline Fracture slider is on a power curve (see RangeCurve): its value is its
        // position, from 0 to 1 in steps of 0.01, to the power COASTLINE_FRACTURE_CURVE. The
        // setting's visible effect (coastline length, islands) changes fastest near 0, and
        // against the square of the position it grows by about the same amount per step, so each
        // step of the slider looks like about as much change as the last. Values worked out in
        // code, such as the one a map is given when it is updated to the current terrain rules,
        // are rounded to COASTLINE_FRACTURE_STEP, the precision a curved slider keeps.
        COASTLINE_FRACTURE_CURVE: 2,
        COASTLINE_FRACTURE_STEP: 0.001,
        CONTINENTAL_GROUPING: 0.4,
        COASTAL_BAND: 30,
        CONTINENT_SCALE: 150,
        OCEAN_SCALE: 150,
        // The Mid-Ocean Ridges setting's default (0 is none, 1 the full height in
        // COASTAL_PROFILE.OCEAN_RIDGES)
        OCEAN_RIDGES: 0.5,
        SHELF_RANGE: 0.15,
        COASTAL_PLAIN: 0.05,
        OCEAN_DEPTH_CAP: 0.9,
        MASK_BLEND_WIDTH: 0.25,
        WARP: {
            OCTAVES: 3,
            FREQUENCY_MULT: 5,
            AMPLITUDE: 200,
            OFFSETS: {
                X: { X: 5321, Y: 1234 },
                Y: { X: 8765, Y: 4321 },
            },
        },
        BLEND_WEIGHTS: {
            TECTONIC_MACRO: 0.55,
            TECTONIC_DETAIL: 0.45,
            GUIDED_MACRO: 0.5,
            GUIDED_DETAIL: 0.5,
        },
        // Tectonic terrain under the current rules (ProceduralEngine.generateTectonicV2Topography)
        TECTONICS_V2: {
            // Plates draw from a random stream of their own, this far from the map's seed
            PLATE_SEED_OFFSET: 3,
            // A plate's buoyancy: how far it leans towards what the continent noise says at its
            // centre (per unit of noise above or below the land threshold), and the size of the
            // random part added to that (see ProceduralEngine#buildPlateModel)
            BUOYANCY_ALIGNMENT: 1.5,
            BUOYANCY_RANDOMNESS: 0.75,
            // Multipliers mixing the seed and a plate's number into its buoyancy hash
            BUOYANCY_SEED_MULTIPLIER: 31,
            BUOYANCY_PLATE_MULTIPLIER: 7919,
            // How strongly a plate's buoyancy (-1 to 1) pushes its area towards ocean or land,
            // against the continent noise and the Continental Grouping threshold
            PLATE_WEIGHT: 0.45,
            // Added to Continental Grouping before it is used as the land threshold. The slider
            // keeps the range and default the original tectonic engine uses, but that threshold
            // turned about two thirds of a map into land here; this brings the default to
            // roughly a third, with the rest of the slider's range still running from mostly
            // land to open ocean.
            GROUPING_OFFSET: 0.35,
            // Height of the mountain ranges (and depth of the rift valleys) plate boundaries
            // raise on land, as a share of the land's full height
            RIDGE_WEIGHT: 0.6,
            // Depth of the trenches colliding plates cut at sea, as a share of the ocean depth
            TRENCH_DEPTH: 0.12,
            // The boundary relief the plate mesh gives colliding plates (see
            // ProceduralEngine#calculateTectonicBoundaries), used to scale trenches to 0-1
            CONVERGENT_RELIEF: 0.8,
        },
        TECTONIC_MESH: {
            WIDTH: 100,
            HEIGHT: 100,
            BLUR_RADIUS: 2,
        },
        CONTINENTAL_MASKING: {
            OCTAVES: 2,
            FREQUENCY_MULT: 1.5,
        },
        // Lets tapered, independent noise perturb the guided-mode coastline itself (see
        // ProceduralEngine#computeEffectiveCoastDistance), instead of noise being suppressed to
        // zero exactly at the drawn edge. BAND_RATIO/AMPLITUDE_RATIO are expressed relative to
        // CONTINENT_SCALE, calibrated against its default of 150. Legacy maps multiply them by the
        // map's own Continent Scale; from terrain revision 2 on they are multiplied by the default
        // instead, so Continent Scale shapes the relief without also changing the coastline.
        COASTAL_VARIANCE: {
            BAND_RATIO: 0.53,
            AMPLITUDE_RATIO: 1.33,
            OCTAVES: 5,
            FREQUENCY_MULT: 16.7,
            // Arbitrary large offsets, matching the pattern of WARP.OFFSETS above, so this noise
            // field samples a different region of the simplex field than the domain warp does.
            NOISE_OFFSET: { X: 4000, Y: 4000 },
        },
        // The most cells the guided-mode coastline distance field may have. The field covers the
        // map plus a margin at up to one cell per map pixel; on a zoomed-in regional map that
        // would otherwise grow with the square of the zoom, so beyond this size its cells are
        // made coarser instead (the field is smooth, so it is sampled between cells without
        // visible steps). A map that was never cropped always gets one cell per pixel.
        COAST_FIELD_MAX_CELLS: 4000000,
        // How guided terrain rises from the coast and the seabed falls away from it, from terrain
        // revision 2 on (see ProceduralEngine#shapeCoastalProfile). Continental Shelf and Coastal
        // Plains each set the width of a band along the coast: shallow shelf on the sea side, low
        // plain on the land side. Beyond them, Continent Scale sets how far it takes the land to
        // reach its full height, and Ocean Scale how far it takes the seabed to reach the
        // abyssal plain.
        COASTAL_PROFILE: {
            // Width of each band, in pixels of a BASELINE_DIMENSION map, for a slider value of 1
            // (the sliders' maximum).
            BUFFER_WIDTH: 100,
            // How much the band widths wander along the coast (0.4 is 40% either way), so the
            // bands do not trace the coastline exactly, and how long that wandering is, in
            // pixels of a BASELINE_DIMENSION map.
            BUFFER_VARIATION: 0.4,
            BUFFER_VARIATION_LENGTH: 90,
            BUFFER_VARIATION_OCTAVES: 3,
            BUFFER_VARIATION_OFFSET: { X: 9100, Y: -7300 },
            // Share of the land's full height reached at the inland edge of the coastal plain.
            PLAIN_RISE: 0.06,
            // Share of the usual land detail noise kept on the coastal plain, so it reads as low,
            // gently rolling ground rather than a flat sheet.
            PLAIN_DETAIL: 0.6,
            // Landmasses too small to rise fully over Continent Scale rise over their own size
            // instead: the distance from their coast to their middle, less any coastal plain,
            // times LANDMASS_RISE_FACTOR (above 1 so the middle stops a little short of the full
            // height). The coastal plain may take up at most PLAIN_SHARE_OF_LANDMASS of that
            // distance, so a small island is never all plain. LANDMASS_MIN_RISE, in pixels of a
            // BASELINE_DIMENSION map, stops the tiniest islets turning into spikes.
            LANDMASS_RISE_FACTOR: 1.25,
            PLAIN_SHARE_OF_LANDMASS: 0.4,
            LANDMASS_MIN_RISE: 10,
            // Shares of the full ocean depth (OCEAN_DEPTH_CAP below sea level) at the outer edge
            // of the shelf and on the abyssal plain.
            SHELF_DEPTH: 0.08,
            ABYSS_DEPTH: 0.85,
            // The continental slope: the share of Ocean Scale over which the seabed falls
            // from the shelf edge to the abyssal plain, and how sharply (a higher exponent falls
            // faster at first and levels out sooner).
            SLOPE_REACH: 0.6,
            SLOPE_EXPONENT: 4,
            // Amplitude of the detail noise on the seabed: on the shelf, and the extra it gains
            // out on the abyssal plain.
            SHELF_NOISE: 0.04,
            ABYSS_NOISE: 0.08,
            // Mid-ocean ridges, raised along the line through the ocean equally far from two
            // continents (see ProceduralEngine#buildRidgeField and #ridgeLift). Lengths are in
            // pixels of a BASELINE_DIMENSION map; heights are shares of the full ocean depth.
            OCEAN_RIDGES: {
                // Size of a cell of the grid the ridge lines are found on (the whole map at the
                // top of the chain of crops, whatever this map's own size or zoom)
                CELL_SIZE: 4,
                // Only landmasses whose middle lies at least this far from their coast divide the
                // ocean; smaller islands would each sit inside their own ring of ridges
                MIN_LANDMASS_REACH: 25,
                // Height of the crest above the abyssal plain with the setting at 1
                HEIGHT: 0.6,
                // Distance from the crest at which the flanks reach the abyssal plain
                HALF_WIDTH: 90,
                // The rift valley along the crest: its width, and its depth as a share of the
                // ridge's height
                RIFT_WIDTH: 4,
                RIFT_DEPTH: 0.2,
                // How far, and over what length, the crest wanders from side to side (the finer
                // layers make it kink on a small scale too, rather than bending smoothly)
                WANDER: 16,
                WANDER_LENGTH: 70,
                WANDER_OCTAVES: 5,
                // How much, and over what length, the crest's height varies along the ridge
                HEIGHT_VARIATION: 0.35,
                HEIGHT_VARIATION_LENGTH: 120,
                HEIGHT_VARIATION_OCTAVES: 2,
                NOISE_OFFSET: { X: 6200, Y: -2900 },
                // Abyssal hills: low, narrow hills running parallel to the ridge across its flanks
                // and out onto the abyssal plain, as the seabed breaks into blocks while it
                // spreads away from the crest (see ProceduralEngine#abyssalHills)
                ABYSSAL_HILLS: {
                    // Their greatest height with the setting at 1, as a share of the full ocean depth
                    HEIGHT: 0.035,
                    // How far from the crest they reach, as a multiple of HALF_WIDTH
                    REACH: 1.4,
                    // Spacing of the hills across the ridge
                    WAVELENGTH: 18,
                    OCTAVES: 3,
                    // Over what length along the ridge a hill ends and the next begins (roughly
                    // ALONG_LENGTH divided by ALONG_SPAN)
                    ALONG_LENGTH: 200,
                    ALONG_SPAN: 4,
                    NOISE_OFFSET: { X: -4100, Y: 8300 },
                },
            },
        },
        // A land mask's own coast settings on a guided map (see MaskSettings). Lengths are in
        // pixels of a BASELINE_DIMENSION map.
        MASK_SETTINGS: {
            // How far beyond a mask's edge its settings fade into what lies beneath. A change of
            // Coastline Fracture fades over at least its size times WARP.AMPLITUDE (the furthest
            // the change moves the coastline warp): any shorter, and the warp folds the coastline
            // into a seam along the mask's edge.
            FADE: 40,
            // The fade of a mask with Sharp edge on, whatever the change
            SHARP_FADE: 4,
            // How far values blend at sea, so the sea between two coasts that are about equally
            // near takes a mix of their settings
            SEA_BLEND: 30,
        },
    },
    // Which revision of the terrain generation rules a saved map was built with. Generation is
    // re-run from the saved settings every time a map is opened (no terrain pixels are stored),
    // so a change to the rules that alters the output of existing settings would silently change
    // every saved map. Instead, each map records the revision it was made with, and anything that
    // differs between revisions is decided from that number (see TerrainVersion).
    //   1 - every map saved before the number existed. Regional maps store a wind distance that
    //       was scaled by the crop's zoom on top of the scaling getWindDistance already applies,
    //       and add no extra terrain detail when zoomed in.
    //   2 - regional maps store a wind distance that makes their wind reach exactly their
    //       parent's enlarged by the zoom, whatever the crop's shape, and add finer terrain,
    //       moisture and temperature detail (extra noise octaves) in proportion to how far they
    //       are zoomed in. Guided terrain is worked out in the pixels of the map at the top of
    //       its chain of crops (so a regional map matches its parent), and its pixel-sized
    //       settings are scaled to the map's size (so a slider value looks the same at any
    //       resolution; see COASTLINE_ENGINES). Its coastal profile is rebuilt: Continental Shelf
    //       and the new Coastal Plains are bands of set width along the coast, the seabed beyond
    //       the shelf falls steeply to an abyssal plain, and Continent Scale no longer changes the
    //       coastline itself (see GENERATION.COASTAL_PROFILE). Tectonic terrain is rebuilt on
    //       the same pipeline, with its land placed by tectonic plates. Fault lines read their
    //       noise, and space their hotspot volcanoes, in the top map's pixels, so a regional
    //       map's faults match its parent's (on a map that was never cropped this changes nothing).
    //   3 - tectonic features and custom rivers, on every engine: hotspot chains are rebuilt to
    //       match the terrain around them (see TerrainVersion.usesCurrentHotspots), a custom
    //       river follows the land within a corridor round the line drawn, rather than the line
    //       itself (see TerrainVersion.usesGuidedRivers), and both follow, and are drawn along,
    //       the centripetal Catmull-Rom curve through their points (see
    //       TerrainVersion.usesCentripetalLines). Nothing else differs from revision 2, so a
    //       revision 2 map with neither is moved to revision 3 as it opens (see
    //       TerrainVersion.settlesOnLoad); one with either is offered the update.
    //   4 - a regional map draws its rivers as a map symbol: as wide as the same river would be on
    //       a top map of its pixel size, rather than its parent's width magnified by the zoom (see
    //       TerrainVersion.usesSymbolRivers and RiverNetwork). Nothing else differs from revision
    //       3, and nothing at all on a top map, so a revision 3 top map is moved to revision 4 as it
    //       opens (see TerrainVersion.settledVersion); a revision 3 regional map is offered the
    //       update, and a regional map cut from a revision 3 map is made at revision 4.
    // Each rule is gated on the revision that brought it (REVISION_2, REVISION_3), never on
    // CURRENT, so a later revision cannot move an older rule; CURRENT is only what a new map gets.
    TERRAIN_VERSION: {
        LEGACY: 1,
        // Revision 2 also brings the current river rules: rivers follow the slope's own direction
        // and join a river they run beside, and custom rivers carve a channel with wider, gentler
        // banks (see TerrainVersion.usesCurrentRivers)
        REVISION_2: 2,
        REVISION_3: 3,
        REVISION_4: 4,
        // The revision a new map, or a regional map of a map at it, is made with
        CURRENT: 4,
        // Engines that build their terrain outward from a coastline, and so use the coastline
        // rules of revision 2 on: settings measured in pixels of a map BASELINE_DIMENSION
        // pixels across and scaled to the actual map (before, they were fixed pixel counts, so
        // the same values gave smoother, straighter coastlines on bigger maps), and the coastal
        // profile described in GENERATION.COASTAL_PROFILE. For the tectonic engine ("advanced")
        // revision 2 is a different engine altogether: the guided pipeline with land
        // placed by tectonic plates (ProceduralEngine.generateTectonicV2Topography), where
        // revision 1 kept the original tectonic engine (generateTectonicTopography).
        COASTLINE_ENGINES: ["guided", "advanced"],
        // Coastline engines whose legacy revision was a different engine altogether, so updating
        // one of their maps builds new terrain from the same settings rather than refining it
        // (and no setting can be converted to keep its old look)
        REPLACED_ENGINES: ["advanced"],
    },
    // The random land mask button in Guided mode (see LandMaskGenerator). Sizes are fractions of
    // the map's shorter side, so a shape covers the same share of any map.
    RANDOM_LAND_MASK: {
        // Radius of an Add Land shape: MIN_RADIUS + RADIUS_RANGE * r^RADIUS_SKEW for a random r,
        // so most shapes are islands and fewer are continents
        MIN_RADIUS: 0.12,
        RADIUS_RANGE: 0.36,
        RADIUS_SKEW: 1.3,
        // Remove Land shapes are smaller, so a hole bites into the land rather than erasing it
        SUBTRACT_RADIUS_SCALE: 0.6,
        // Up to this stretch along a random axis, weighted towards round shapes
        MAX_STRETCH: 1.2,
        // Share of Add Land shapes centred on a map edge, so they run into the canvas buffer
        EDGE_SHARE: 0.3,
        // Where along an edge (as a fraction of its length) an edge-hugging shape is centred, and
        // how far its centre sits beyond the edge (negative) or inside it, in radii
        EDGE_SPAN: { MIN: 0.1, MAX: 0.9 },
        EDGE_OFFSET: { MIN: -0.6, MAX: 0.3 },
        // Where inside the map a shape that does not hug an edge is centred, as a fraction of each side
        INTERIOR_SPAN: { MIN: 0.12, MAX: 0.88 },
        // Nodes for the smallest and the largest shape on a BASELINE_DIMENSION map. The count grows
        // with the square root of the map's size, so larger maps get more detailed outlines
        // without the node count (and the work of editing them) growing with the map's area.
        NODES: { MIN: 14, MAX: 40 },
        MIN_NODES: 8,
        // The turning walk: the typical deviation (radians) of each turn from an even share of a
        // full circle, and the range of step lengths (relative to each other)
        TURN_DEVIATION: { MIN: 0.35, MAX: 0.8 },
        STEP_LENGTH: { MIN: 0.4, MAX: 1.3 },
        // Walks tried before settling for one whose edges cross (a crossing is harmless but
        // turns any area the outline loops over twice into sea)
        MAX_SHAPE_ATTEMPTS: 6,
        // Random spots tried when looking for existing land to place a Remove Land shape over
        MAX_LAND_SEARCH_ATTEMPTS: 200,
        // Nodes closer together than this (pixels) are merged, which tidies nodes clamped onto
        // the edge of the canvas buffer
        MIN_NODE_SPACING: 1,
    },
    // The random map button in Guided mode (see RandomLandMap)
    RANDOM_LAND_MAP: {
        // Spacing (pixels) of the Voronoi cells on a BASELINE_DIMENSION map. It grows with the
        // square root of the map's size, so a larger map has more cells and more detailed
        // coastlines, but the node count grows with its side rather than its area. The cells are
        // coarse on purpose: Coastline Fracture adds the fine detail when the terrain is generated.
        CELL_SPACING: 55,
        // How many regions the cells are grouped into, and how fast each can grow relative to the
        // others (a wider range gives a wider mix of region sizes)
        GROUPS: { MIN: 8, MAX: 16 },
        GROWTH_RATE: { MIN: 0.3, MAX: 2.5 },
        // Share of the map (inside the canvas) to make land, chosen at random in this range
        LAND_SHARE: { MIN: 0.55, MAX: 0.7 },
        // A region is skipped when making it land would overshoot the land share by more than this
        LAND_OVERSHOOT: 0.06,
        // Regions are made land largest first, their sizes scaled by a random factor in this range
        // so a smaller region sometimes wins; land is therefore usually, not always, the larger
        SIZE_JITTER: { MIN: 0.5, MAX: 1.5 },
        // Share of coastal cells swapped between land and sea, for ragged coasts, small islands
        // and lakes
        COAST_RAGGING: 0.15,
        // Decimal places Voronoi corners are matched to when outlines are traced. Neighbouring
        // cells share corners, but a corner cut by the canvas edge is computed separately for
        // each cell and can differ in the last digits.
        CORNER_PRECISION: 2,
    },
    UI: {
        // Defined in the shell's config (SHELL_PARTS.RTL_LANGUAGES), which reads it too
        RTL_LANGUAGES: SHELL_PARTS.RTL_LANGUAGES,
        // Inspect's map card (EX1): defined in the shell's config (SHELL_PARTS), which reads it
        INSPECT_REST_MS: SHELL_PARTS.INSPECT_REST_MS,
        VISIBILITY_STATES: ["all", "gm", "none"],
        EDITABLE_TOOLS: ["scene", "terrain", "biomes", "features", "influences", "infrastructure", "regions", "labels", "cartography", "geologyRock", "undergroundCaverns", "undergroundBiomes", "links"],
        VECTOR_TOOLS: ["scene", "features", "influences", "infrastructure", "regions", "labels", "cartography"],
        // How far (in screen pixels) the pointer must travel after pressing on a node, pin, label or
        // decoration before it counts as a drag. A press-and-release below this - such as either
        // half of a double-click - is a click and must not move the item, record an undo step or
        // trigger a terrain regeneration.
        NODE_DRAG_THRESHOLD_PX: 4,
        // How near (in screen pixels) the pointer must be to a shape, a point, a side or a route's
        // line to take it, for every canvas tool (see CanvasReach; FA5c)
        CANVAS_PICK_PX: 8,
        WHEEL: {
            ROTATION_STEP: 5,
            CAMERA_FACTOR: 1.1,
        },
        // Resizing a held label, pin or decoration with Shift + mouse wheel (see
        // StudioCanvas#resizeHeldItem). Each notch moves the stored value by one STEP inside the
        // same range, and on the same step, as the item's edit dialogue slider, so a wheel-resized
        // value always sits on a slider position and opening the dialogue never rounds it to
        // something else.
        WHEEL_RESIZE: {
            LABEL_FONT_SIZE: { MIN: 0.2, MAX: 20, STEP: 0.1 },
            PIN_SCALE: { MIN: 0.2, MAX: 16, STEP: 0.1 },
            DECORATION_SCALE: { MIN: 0.05, MAX: 5, STEP: 0.05 },
        },
        // The rotation of labels and decorations, in degrees, as their edit dialogues' Rotation
        // slider shows it. Stored angles are kept inside this range (see
        // CanvasTransforms.normalizeAngle), with 0 (level) in the middle so small tilts either way
        // sit close to it. The wheel's ROTATION_STEP is a whole number of STEPs, so wheel changes
        // land exactly on slider positions.
        ROTATION: { MIN: -180, MAX: 180, STEP: 1 },
        // The cyan box drawn around a feature: the undo/redo preview and the zoom-to-feature flash
        // share this look (see StudioCanvas#drawHighlightBox). Widths and the corner radius are in screen pixels.
        HIGHLIGHT: {
            COLOR: 0x00e5ff,
            LINE_WIDTH: 4,
            FILL_ALPHA: 0.15,
            CORNER_RADIUS: 12,
            // Opacity of the box while a shape is held
            HELD_ALPHA: 0.75,
            // The fade after a zoom-to-feature, or on letting go of a shape: its length in frames
            // (about 1.5 s at 60 fps), and how much the box grows as it fades.
            FADE_FRAMES: 90,
            FADE_GROWTH: 0.15,
        },
        // The list of canvas actions in the canvas's bottom start corner (see CanvasHints). Each context
        // lists the suffixes of its `FILRODENSWMB.UI.Hint…` localisation keys, in display order.
        // Every hint names the thing it acts on (a pin, the crop area, the whole region), so each
        // reads on its own. A context's own actions are shown first, in the normal ink; COMMON
        // follows them, muted, for every context except a held item, whose own list replaces the
        // whole hint while the pointer holds it. Keep these lists in step with the pointer and
        // wheel handling in StudioCanvas and the tool click handlers in MapStudio.
        CANVAS_HINTS: {
            COMMON: ["Pan", "Zoom"],
            CONTEXTS: {
                view: [],
                // The 3D view's orbit camera: left-drag rotates, right-drag pans, scroll zooms
                view3d: ["Rotate3D"],
                reference: ["ReferenceMove", "ReferenceResize"],
                crop: ["CropDraw", "CropMove", "CropResize"],
                // A culture's homeland being picked on the map (see CultureMarkers)
                homeland: ["PlaceHomeland", "StopHomeland"],
                // An age's event's place being picked on the map (see AgeEventRows)
                eventPlace: ["PlaceEventPlace", "StopEventPlace"],
                // The Travel tool: a click sets where the journey starts, Shift+click shows or hides
                // the way to the pointer (see TravelView)
                travel: ["SetTravelStart", "ToggleTravelWay"],
                // Inspect: resting reads the map, a click holds a point, Ctrl+click clears it (see
                // InspectView; not Escape, which Foundry keeps for its windows)
                inspect: ["InspectRest", "InspectHold", "InspectClear"],
                terrain: ["PaintTerrain"],
                // Alt+click picks the biome under the pointer, as on the layer maps (FA5b, FA1 2.6)
                biomes: ["PaintBiomes", "PickBiome"],
                biomesErase: ["EraseBiomes"],
                spring: ["PlaceSpring", "MoveSpring", "DeleteSpring"],
                line: ["AddPoint", "FinishLine", "MovePoint", "InsertPoint", "DeletePoint", "EditLine"],
                // The Influences tool, by mode (see InfluencePainter)
                influenceRaise: ["InfluenceRaise", "InfluenceRaiseShift"],
                influenceLower: ["InfluenceLower", "InfluenceLowerShift"],
                influenceErase: ["InfluenceErase"],
                // The Regions tool, by edit mode (see RegionPainter)
                regionSelect: ["SelectRegion"],
                regionPaint: ["RegionPaint", "RegionPaintShift"],
                regionErase: ["RegionErase", "RegionEraseShift"],
                regionFill: ["RegionFill", "RegionFillShift"],
                // The Routes tool (Infrastructure in Route mode), by edit mode (see RouteTool)
                routeSelect: ["SelectRoute"],
                routeDraw: ["RouteAddWaypoint", "RouteTrace", "RouteFinish", "RouteUndoWaypoint", "RouteCancel"],
                routeEdit: ["RouteMoveWaypoint", "RouteInsertWaypoint", "RouteRemoveWaypoint", "RouteSplit", "RouteJoin", "EditRoute"],
                // Pins (Infrastructure in Pin mode) and labels, by mode (see PickTool)
                pinSelect: ["SelectPin"],
                pinPlace: ["PlacePin", "MovePin", "ResizePin", "DeletePin", "EditPin"],
                labelSelect: ["SelectLabel"],
                labelPlace: ["PlaceLabel", "MoveLabel", "RotateLabel", "ResizeLabel", "EditLabel"],
                // Rivers and faults and decorations in their Select modes (see PickTool)
                featureSelect: ["SelectFeature"],
                // A Guided map's land masks, by mode, as the Caverns tool's (see MaskTool, FA4c 3.4)
                maskSelect: ["SelectMask", "MovePoint", "InsertPoint", "DeletePoint"],
                // Select with editing off only chooses: its points are editing's (Ken, FA4c's tests)
                maskSelectOff: ["SelectMask"],
                maskDraw: ["AddPoint", "FinishMask", "UndoMaskPoint", "DeletePoint", "CancelMask"],
                maskMove: ["MoveMask", "RemoveMask", "DeleteMask"],
                maskResize: ["ResizeMask", "RemoveMask", "DeleteMask"],
                cartographySelect: ["SelectDecoration"],
                // Rock and deposits on the Geology map, by mode (see GeologyRockTool)
                geologySelect: ["SelectDeposit"],
                geologyPaint: ["PaintRock", "PickRock"],
                geologyErase: ["EraseRock"],
                geologyPlace: ["PlaceDeposit", "DeleteDeposit"],
                // The Caverns tool on an Underground map, by mode (see CavernTool)
                cavernsSelect: ["SelectCavern", "MovePoint", "AddCavernPoint", "RemoveCavernPoint"],
                cavernsSelectOff: ["SelectCavern"],
                cavernsDraw: ["AddPoint", "DrawCavernStroke", "FinishCavern", "UndoMaskPoint", "RemoveCavernPoint", "CancelCavern"],
                cavernsMove: ["MoveCavern", "RemoveCavern", "DeleteCavern"],
                cavernsResize: ["ResizeCavern", "RemoveCavern", "DeleteCavern"],
                // The Biomes tool on an Underground map, by mode (see UndergroundBiomeTool)
                // How painting works there, once in the panel's Painting section (FA4c 2.8)
                undergroundBiomesPaint: ["PaintBiomes", "PickBiome", "BiomesWhere"],
                undergroundBiomesErase: ["EraseBiomes", "EraseBiomesBack"],
                // The Links tool on the Surface map and every Underground map, by mode (see LinkTool)
                linksSelect: ["SelectLink"],
                linksPlace: ["PlaceLink", "RemoveLink", "DeleteLink"],
                linksMove: ["MoveLink", "RemoveLink", "DeleteLink"],
                cartography: ["MoveDecoration", "RotateDecoration", "ResizeDecoration", "EditDecoration"],
                heldLabel: ["RotateHeldLabel", "ResizeHeldLabel"],
                heldDecoration: ["RotateHeldDecoration", "ResizeHeldDecoration"],
                heldPin: ["ResizeHeldPin"],
            },
            // On a touch screen (no hovering pointer), the action a finger takes in place of the
            // mouse's: each hint named here shows its touch wording instead (see CanvasHints.getItems).
            // Actions a finger cannot make (Shift, Ctrl and Alt with a click, and the keys) keep
            // their wording, for a tablet with a keyboard.
            TOUCH: {
                Pan: "PanTouch",
                Zoom: "ZoomTouch",
                PlaceSpring: "PlaceSpringTouch",
                AddPoint: "AddPointTouch",
                FinishLine: "FinishLineTouch",
                EditLine: "EditLineTouch",
                SelectRegion: "SelectRegionTouch",
                RegionFill: "RegionFillTouch",
                SelectRoute: "SelectRouteTouch",
                SelectFeature: "SelectFeatureTouch",
                SelectMask: "SelectMaskTouch",
                SelectDecoration: "SelectDecorationTouch",
                EditRoute: "EditRouteTouch",
                RouteAddWaypoint: "RouteAddWaypointTouch",
                RouteFinish: "RouteFinishTouch",
                FinishMask: "FinishMaskTouch",
                SelectPin: "SelectPinTouch",
                PlacePin: "PlacePinTouch",
                ResizePin: "ResizePinTouch",
                EditPin: "EditPinTouch",
                SelectLabel: "SelectLabelTouch",
                PlaceLabel: "PlaceLabelTouch",
                RotateLabel: "RotateLabelTouch",
                ResizeLabel: "ResizeLabelTouch",
                EditLabel: "EditLabelTouch",
                RotateDecoration: "RotateDecorationTouch",
                ResizeDecoration: "ResizeDecorationTouch",
                EditDecoration: "EditDecorationTouch",
                RotateHeldLabel: "RotateHeldLabelTouch",
                ResizeHeldLabel: "ResizeHeldLabelTouch",
                RotateHeldDecoration: "RotateHeldDecorationTouch",
                ResizeHeldDecoration: "ResizeHeldDecorationTouch",
                ResizeHeldPin: "ResizeHeldPinTouch",
                SetTravelStart: "SetTravelStartTouch",
                InspectHold: "InspectHoldTouch",
                PlaceHomeland: "PlaceHomelandTouch",
                PlaceEventPlace: "PlaceEventPlaceTouch",
            },
        },
        // The keyboard shortcuts sheet's sections that are no tool's (see MapTools.sheet,
        // CanvasHints.sheet and dialogs/shortcuts.hbs): what works everywhere, at its head, and
        // holding, the reference image and the 3D view after the tools. Each table names the hint
        // context whose actions it lists, then its keys, as suffixes of `FILRODENSWMB.UI.Shortcut…`
        // keys. A tool's own section is its registration's (MapTools, FA4c).
        SHORTCUTS: {
            // The last group's heading (see MapTools.sheet: a heading per map between)
            OTHER: "FILRODENSWMB.UI.ShortcutsOther",
            EVERYWHERE: { title: "FILRODENSWMB.UI.ShortcutsEverywhere", tables: [{ caption: null, context: "everywhere", keys: ["Undo", "Redo", "Sheet", "Escape"] }] },
            AFTER: [
                {
                    title: "FILRODENSWMB.UI.ShortcutsHolding",
                    tables: [
                        { caption: "FILRODENSWMB.UI.ShortcutsHeldLabel", context: "heldLabel" },
                        { caption: "FILRODENSWMB.UI.ShortcutsHeldDecoration", context: "heldDecoration" },
                        { caption: "FILRODENSWMB.UI.ShortcutsHeldPin", context: "heldPin" },
                    ],
                },
                { title: "FILRODENSWMB.UI.ToolReference", tables: [{ caption: null, context: "reference" }] },
                { title: "FILRODENSWMB.UI.ThreeDView", tables: [{ caption: null, context: "view3d" }] },
            ],
        },
        ZOOM: {
            FACTOR: 1.25,
            MIN_BOUNDS_SIZE: 400,
            PADDING_FACTOR: 1.2,
            MAX_ZOOM_SCALE: 2,
            MIN_ZOOM_FLOOR: 5,
            MAX_ZOOM_DIVISOR: 250,
            VISUAL_PADDING: 30,
        },
        REFERENCE_IMAGE: {
            SCALE_MIN: 0.1,
            SCALE_MAX: 10,
            // Per wheel notch (Shift+Scroll over the image)
            SCALE_FACTOR: 1.01,
            // Per press of the panel's Zoom in and Zoom out buttons: one is the other's inverse, so
            // a zoom in then a zoom out returns the image to the same scale
            IN_FACTOR: 1.1,
            OUT_FACTOR: 1 / 1.1,
        },
        REGIONAL_CROP: {
            PADDING: 50,
            // The finest a regional world may be cut, in effective km a pixel (roadmap §7; Ken,
            // 2026-11-20: 0.1 to start, so the smallest crop of a 1000 x 1000 map is 100 km across,
            // perhaps raised to 0.2 or more once tried). Finer than this is a settlement map's
            // ground, which reads no terrain.
            MIN_KM_PER_PX: 0.1,
        },
        CANVAS_BUFFER: 200,
        DEBOUNCE_MS: {
            TERRAIN: 800,
            CLIMATE: 800,
            FEATURES: 600,
            CANVAS: 2000,
            // Repainting the map after a display slider moves (contours, relief shading). Short,
            // since nothing is regenerated, but long enough that dragging a slider does not
            // repaint the whole map for every step it passes through.
            DISPLAY: 300,
            // How long after the last refresh the rebuild scratch buffer (a map-sized float raster
            // used to compare the rebuilt terrain and water with the live ones) is released.
            // It is recreated on demand, so this only trades a short allocation on the next edit
            // for not holding the memory while the map sits idle.
            SCRATCH_RELEASE: 30000,
        },
    },
    // The thematic layers (see ThematicData and ThematicView): what the generator's last run left in
    // each model cell, drawn over the map as colour. One colour layer shows at a time, at OPACITY
    // (its default) or the map's own setting. A graded layer's scale is fixed, the same on every
    // map, so a colour always means the same value: SCALE is linear or logarithmic between min
    // and max (values beyond them take the end colours), TICKS are the legend's labelled values,
    // and RAMP its colours from min to max (ColorBrewer's sequential schemes, which stay readable
    // with the common colour-vision deficiencies). READOUT names how a value is worded: "perArea"
    // is a number per square map unit, "percent" a share, "culture" the culture's name and share.
    // NEEDS lists the run's arrays a layer is worked out from: a run saved before one existed
    // cannot show the layer.
    // Travel time (the Travel tool; see TravelTime): the ways of travel over land, and each speed
    // as a day's distance in km (a land speed on a road over level ground; rivers are slower
    // against the current). The map keeps its own speeds (uiState.travel), these are the presets.
    // A regional map's copy of its parent's run (see ParentRun): the cells within this many cell
    // spacings of its edges are kept too, so a cell at its edge keeps its neighbours
    // Regional in-fill (see Infill): villages and market towns between the towns a regional map
    // inherited, joined by local lanes, from its parent's people
    INFILL: Object.freeze({
        // The in-fill cells' spacing, in effective km (a village's fields and a walk across them)
        CELL_KM: 5,
        // Offered once the generator's cells lie at least this many map pixels apart
        MIN_PARENT_PX: 30,
        // Market towns and villages stand only within this many effective km over land of an
        // inherited road, river route or town; beyond, people live in hamlets and farms
        ROUTE_REACH_KM: 15,
        // A town of the generator's tiers (GENERATOR.TOWNS.TIERS, largest first) reaches this many
        // times as far, for the country a big town feeds and is fed by; it matters most where a
        // land has no road (one joined to the rest by sea lanes alone)
        TOWN_REACH_SCALE: Object.freeze([3, 2, 1]),
        // A place is served by a market within this many days' walk on foot (a day's round trip).
        // Markets stand this times the square root of the map's area factor apart, so they thin
        // out as villages do
        MARKET_REACH_DAYS: 0.5,
        // A market town draws this share of the country people it serves (over the square root of
        // the area factor, as it serves more of them), and has at least MARKET_MIN_POP
        MARKET_SHARE: 0.06,
        MARKET_MIN_POP: 300,
        // The people a settlement pin with no figures of its own (drawn on the regional map, or
        // carried without them) holds, by its style's tier, from generator revision 2 (see
        // InfillInput.places): each tier's least (a town tier's the generator's minimum, a castle
        // none of its own)
        PIN_PEOPLE: Object.freeze({ capital: 15000, city: 15000, largeTown: 4000, town: 1500, fortifiedTown: 1500, port: 1500, marketTown: 300, largeVillage: 1000, village: 100, castle: 0 }),
        // A market needs at least this many people within its reach that no town or market serves yet
        MARKET_MIN_SERVED: 4000,
        // A cell with fewer country people than this has hamlets and farms, not a village
        VILLAGE_MIN_POP: 100,
        // A village holds at most this many; more people in its cell live in hamlets and farms
        VILLAGE_MAX_POP: 2000,
        // A village of at least this many people is a large village, shown from the Local detail level
        LARGE_VILLAGE_POP: 1000,
        // A place keeps this many map pixels clear of a river as the map draws it
        RIVER_MARGIN_PX: 3,
        // At most this many villages. About one settled cell in the map's area factor has one, the
        // area factor being the map's trade between a real landscape and a believable one
        MAX_VILLAGES: 4000,
    }),
    PARENT_RUN: Object.freeze({
        MARGIN_CELLS: 1.5,
    }),
    TRAVEL_TIME: Object.freeze({
        MODES: Object.freeze(["foot", "wagon", "mount"]),
        // Per day, in km. A sailing ship keeps to the run's sea routes; off them, and on a river
        // with no trade, a small boat
        SPEEDS: Object.freeze({ foot: 30, wagon: 25, mount: 60, riverDown: 60, riverUp: 20, sea: 150, boat: 40 }),
        SPEED_RANGE: Object.freeze({ MIN: 1, MAX: 1000 }),
        // The bands and rings shown, from the start, each INTERVALS days wide: a small region reads
        // best by the day, a world by ten. Automatic picks by the map's longer side (AUTO_KM, km).
        MAX_DAYS: 10,
        INTERVALS: Object.freeze([1, 2, 5, 10]),
        AUTO_KM: Object.freeze([700, 1500, 4000]),
        // The day bands' colours, nearest first (ColorBrewer YlGnBu), one per band
        RAMP: Object.freeze(["#ffffd9", "#edf8b1", "#c7e9b4", "#7fcdbb", "#41b6c4", "#1d91c0", "#225ea8", "#253494", "#081d58", "#040e2c"]),
        // The day rings: line width in pixels of a BASELINE_DIMENSION map, and their alpha; the way
        // to the pointer drawn in the trade layer's transport colours (THEMATIC.TRADE.TRANSPORTS).
        // A pale halo under each ring keeps it readable over the ramp's dark far days.
        RING_WIDTH: 1.2,
        RING_COLOR: "#1a1a1a",
        RING_ALPHA: 0.75,
        RING_HALO: "#f4f1e8",
        RING_HALO_WIDTH: 2.8,
        RING_HALO_ALPHA: 0.85,
        WAY_WIDTH: 3,
        // The start's mark: its radius in pixels of a BASELINE_DIMENSION map
        START_RADIUS: 5,
        // The turn between one ring's name and the next, round the start (radians)
        LABEL_TURN: Math.PI / 6,
        // How the generator's land costs (made to compare ways, not to time them) become pace.
        // Open level ground off the road goes at a share of the road's pace: land cleared for
        // farming has tracks, the wilds have none, and a mount or a wagon loses more of its lead
        // there than a walker. Cover and relief then slow a step by their cost to the power
        // TERRAIN (a cost of 4, dense forest on hills, about a third of the pace). The ordering of
        // ways is the generator's.
        OFF_ROAD: Object.freeze({
            foot: Object.freeze({ wild: 0.5, cleared: 0.8 }),
            wagon: Object.freeze({ wild: 0.15, cleared: 0.5 }),
            mount: Object.freeze({ wild: 0.3, cleared: 0.6 }),
        }),
        TERRAIN: 0.7,
        // Days to find passage when going aboard at sea: at a town's harbour, and anywhere else on
        // the coast. Coming ashore takes no wait.
        HARBOUR_DAYS: 0.25,
        SHORE_DAYS: 2,
        // How close to a place a click must fall to start there, in screen pixels
        SNAP_PX: 12,
        // The travel cells (see TravelGrid): about CELL_PX map pixels apart where the generator's
        // cells lie further apart than that (a regional map), and never more than MAX_CELLS
        CELL_PX: 10,
        MAX_CELLS: 40000,
        // Edges longer than this many cell spacings are not travelled (see TravelTime.edgeDays)
        MAX_EDGE_SPACINGS: 2.5,
        // From generator revision 2 (see GeneratorRevision.rules, travelCosts): the lie of the
        // land, the winds and the seasons (see TravelTime.travelConditions).
        // Climbing: the metres climbed that cost a day of travel, on top of the step's time
        // (Naismith's hour per 600 m over a six-hour day; a wagon twice as slow). Descent is free.
        CLIMB_M: Object.freeze({ foot: 3600, mount: 3600, wagon: 1800 }),
        // Winds at sea, from the climate's prevailing winds (latitude bands, see
        // ProceduralEngine.getMoistureAt): a ship's speed rises by WITH straight downwind and
        // falls by AGAINST straight upwind (tacking), scaled by the band's strength; a small boat
        // feels BOAT of that. Unchanged across the wind, and none when the climate has no wind.
        WIND: Object.freeze({ WITH: 0.25, AGAINST: 0.4, BOAT: 0.5 }),
        // The seasons the Travel tool offers: the map's temperatures as drawn, or warmer or
        // colder by the climate's own season swing (SWING at the poles, none at the equator,
        // as the Season slider at its ends). Land below freezing is snowbound and closed; within
        // SNOW_BAND above it, travel goes at SNOW_PACE. A river below freezing has no boats. Sea
        // or lake below freezing is ice, closed; within COLD_SEA_BAND above it, boats and ships
        // are up to COLD_SEA_SLOW slower (storms), the most at freezing.
        SEASONS: Object.freeze(["year", "summer", "winter"]),
        SEASON_SWING: 0.35,
        SNOW_BAND: 0.1,
        SNOW_PACE: 0.5,
        COLD_SEA_BAND: 0.25,
        COLD_SEA_SLOW: 0.3,
    }),
    THEMATIC: Object.freeze({
        OPACITY: 0.7,
        OPACITY_RANGE: Object.freeze({ MIN: 0.1, MAX: 1, STEP: 0.05 }),
        LAYERS: Object.freeze([
            Object.freeze({
                id: "population",
                label: "FILRODENSWMB.UI.ThematicPopulation",
                hint: "FILRODENSWMB.UI.ThematicPopulationHint",
                // The legend's caption for the scale, with the map unit
                unit: "FILRODENSWMB.UI.ThematicPopulationUnit",
                legend: "ramp",
                needs: Object.freeze(["population", "landArea"]),
                scale: Object.freeze({ kind: "log", min: 0.5, max: 100 }),
                ticks: Object.freeze([1, 10, 100]),
                // YlOrRd
                ramp: Object.freeze(["#ffffcc", "#ffeda0", "#fed976", "#feb24c", "#fd8d3c", "#fc4e2a", "#e31a1c", "#bd0026", "#800026"]),
                readout: "perArea",
            }),
            Object.freeze({
                id: "capacity",
                label: "FILRODENSWMB.UI.ThematicCapacity",
                hint: "FILRODENSWMB.UI.ThematicCapacityHint",
                unit: "FILRODENSWMB.UI.ThematicCapacityUnit",
                legend: "ramp",
                needs: Object.freeze(["capacity", "landArea"]),
                // Population's scale, so the two layers can be compared colour for colour
                scale: Object.freeze({ kind: "log", min: 0.5, max: 100 }),
                ticks: Object.freeze([1, 10, 100]),
                // YlGn
                ramp: Object.freeze(["#ffffe5", "#f7fcb9", "#d9f0a3", "#addd8e", "#78c679", "#41ab5d", "#238443", "#006837", "#004529"]),
                readout: "perArea",
            }),
            Object.freeze({
                id: "cleared",
                label: "FILRODENSWMB.UI.ThematicCleared",
                hint: "FILRODENSWMB.UI.ThematicClearedHint",
                unit: "FILRODENSWMB.UI.ThematicClearedUnit",
                legend: "ramp",
                needs: Object.freeze(["cleared", "water"]),
                scale: Object.freeze({ kind: "linear", min: 0, max: 1 }),
                ticks: Object.freeze([0, 0.5, 1]),
                // BuGn: a green of its own, apart from Capacity's
                ramp: Object.freeze(["#f7fcfd", "#e5f5f9", "#ccece6", "#99d8c9", "#66c2a4", "#41ae76", "#238b45", "#006d2c", "#00441b"]),
                readout: "percent",
            }),
            Object.freeze({
                id: "danger",
                label: "FILRODENSWMB.UI.ThematicDanger",
                hint: "FILRODENSWMB.UI.ThematicDangerHint",
                unit: "FILRODENSWMB.UI.ThematicDangerUnit",
                legend: "ramp",
                needs: Object.freeze(["security", "water"]),
                // The share of a cell's people lost to raiders and strife (1 - the generator's
                // security): up to the age's strife, which a war-torn age or an invasion takes
                // towards 1, so the scale runs the whole way
                scale: Object.freeze({ kind: "linear", min: 0, max: 1 }),
                ticks: Object.freeze([0, 0.5, 1]),
                // Purples
                ramp: Object.freeze(["#fcfbfd", "#efedf5", "#dadaeb", "#bcbddc", "#9e9ac8", "#807dba", "#6a51a3", "#54278f", "#3f007d"]),
                readout: "percent",
            }),
            Object.freeze({
                id: "culture",
                label: "FILRODENSWMB.UI.ThematicCulture",
                hint: "FILRODENSWMB.UI.ThematicCultureHint",
                unit: "FILRODENSWMB.UI.ThematicCultureUnit",
                // A class per culture, in the culture's own colour, paler where its share of the
                // people is lower (see ThematicData.cultureLookup); shown at model-cell resolution,
                // since a class cannot be blended
                legend: "classes",
                needs: Object.freeze(["culture", "shareStart", "shareCulture", "shareValue"]),
                readout: "culture",
            }),
        ]),
        // The line layers, shown beside the colour layer: TRADE draws the last run's trade along
        // the edges that carried it, its width by class (CLASSES, by the traffic's share of the
        // busiest edge's, least first; WIDTH_PX in map pixels at the baseline map size, scaled
        // with the map as pins are) and its colour by transport (Dark2, readable over land and sea
        // and with the common colour-vision deficiencies). HIT_PX is how near the pointer must be
        // for the information bar to read a line.
        LINES: Object.freeze(["trade"]),
        TRADE: Object.freeze({
            CLASSES: Object.freeze([
                Object.freeze({ id: "light", from: 0, label: "FILRODENSWMB.UI.ThematicTradeLight", widthPx: 1 }),
                Object.freeze({ id: "moderate", from: 0.01, label: "FILRODENSWMB.UI.ThematicTradeModerate", widthPx: 2 }),
                Object.freeze({ id: "heavy", from: 0.05, label: "FILRODENSWMB.UI.ThematicTradeHeavy", widthPx: 3.5 }),
                Object.freeze({ id: "major", from: 0.2, label: "FILRODENSWMB.UI.ThematicTradeMajor", widthPx: 6 }),
            ]),
            TRANSPORTS: Object.freeze([
                Object.freeze({ id: "road", label: "FILRODENSWMB.UI.ThematicTradeRoad", value: "FILRODENSWMB.UI.ThematicTradeRoadValue", color: "#d95f02" }),
                Object.freeze({ id: "river", label: "FILRODENSWMB.UI.ThematicTradeRiver", value: "FILRODENSWMB.UI.ThematicTradeRiverValue", color: "#1b9e77" }),
                Object.freeze({ id: "sea", label: "FILRODENSWMB.UI.ThematicTradeSea", value: "FILRODENSWMB.UI.ThematicTradeSeaValue", color: "#7570b3" }),
            ]),
            ALPHA: 0.85,
            // The routes' strength while the trade is shown. Trade is drawn only along the
            // generated routes it was worked out on, so a hand-placed route has no trade line over
            // it; drawn at full strength it would stand out above the trade as if it were the
            // busiest road on the map. Every route is drawn fainter, so the trade reads first and
            // the routes stay as the context it runs along.
            ROUTE_ALPHA: 0.4,
            HIT_PX: 6,
        }),
        // The culture layer's fading: a cell whose dominant culture holds SHARE_FULL of its people
        // or more is drawn at full strength, one at SHARE_FAINT or less at ALPHA_FAINT, and between
        // them in proportion; the palette a culture with no colour of its own takes
        CULTURE: Object.freeze({
            SHARE_FAINT: 0.4,
            SHARE_FULL: 0.9,
            ALPHA_FAINT: 0.3,
            PALETTE: Object.freeze(["#1b9e77", "#d95f02", "#7570b3", "#e7298a", "#66a61e", "#e6ab02", "#a6761d", "#666666"]),
        }),
    }),
    // An Underground map's floor (Sub B2a2b2a; its biomes from the world's table since Sub B2b2, see
    // UndergroundBiomes). Each part of a cavern's floor is read on three axes, as the surface's biome
    // rules are, and by where it lies (dry floor, or a shore beside dark water), and takes the first
    // biome whose every range holds it: the world's own underground biomes first, then these.
    // Ranges are segments [min, max, openMin, openMax] on 0 to 1, as a rule row's (see
    // BiomeRuleEngine): Depth is a share of DEPTH_KM (the deepest a band reaches), Wetness the
    // seepage above varied across the cavern, Floor height 0 at its lowest floor and 1 at its
    // highest. Dark water lies by height (Sub B2b1b, see Water): a cavern's own pool or the band's
    // water, one colour (Ken, 2026-12-05: both only mean standing water), and a cavern drowned to
    // its roof
    // The world's links between its maps (Sub B2b3; see Links and WorldRecord.link)
    LINKS: Object.freeze({
        // A cave mouth comes up under dry ground at least this steep (the digest's slope, a block's
        // mean: on P0JBVA nine top-band caverns in ten lie under less than 1.4°), this far from every
        // settlement on the Surface map (Y2), on this share of the top band's caverns, the steepest first;
        // moved this share of the way in from the wall towards the cavern's heart
        STEEP_DEG: 1,
        CLEAR_OF_SURFACE_KM: 25,
        ENTRANCE_SHARE: 0.1,
        INSET: 0.3,
        // Shafts a pair of neighbouring bands, the largest overlaps first
        SHAFTS_PER_PAIR: 5,
        // A cave mouth's reading: roads and places this near, this many places, the step downhill is read over
        NEAREST_KM: 40,
        NEAREST_PLACES: 3,
        DOWNHILL_STEP_KM: 2,
        // How every link is drawn (see LinkStyles; Sub B2b3b: not a pin style, so never a pin's):
        // interface icons (Material Symbols, Apache 2.0, with the others), white as pins and mines
        // are (Ken's B3c tests: a pale gold was lost on the cream tunnels, floors and labels below),
        // at a pin's size 1. On a map, the way the link leads from it (Ken, 2026-12-06): Arrow circle
        // down where the map is its upper end, Arrow circle up where it is its lower end; Swap
        // vertical circle (ICON) for links in general, as the legend and the Links tool show them
        LOOK: Object.freeze({
            ICON: "assets/icons/swap_vertical_circle.svg",
            DOWN: Object.freeze({ path: "assets/icons/arrow_circle_down.svg", icon: "arrow-circle-down" }),
            UP: Object.freeze({ path: "assets/icons/arrow_circle_up.svg", icon: "arrow-circle-up" }),
            COLOR: "#ffffff",
            SCALE: 1,
        }),
        // A settlement's way out whose icon overlaps the pin's is drawn as a badge on the pin's shoulder
        // (B3c; see WaysOut): this share of a link's size, the first at FIRST_ANGLE (radians from
        // the pin's right, anticlockwise: top right), each next STEP_ANGLE on round its edge, its
        // centre OUT of its own radius beyond the pin's edge, so it sits clear of the pin's symbol
        // (Ken's B3c tests: centred on the edge, a white badge was lost in a white symbol)
        BADGE: Object.freeze({ SCALE: 0.75, FIRST_ANGLE: Math.PI / 4, STEP_ANGLE: -Math.PI / 4, OUT: 0.75 }),
        // On an Underground map (its kind's links.detailLevel), a link not a settlement's way out shows
        // from this detail level (Regional; DETAIL.LEVELS), a way out with its settlement (B3c)
        DETAIL_LEVEL: 2,
        // A link's name (Sub B2b3b; Ken, 2026-12-06): a name in its culture's language (a cave
        // mouth's, the surface culture's above it; a shaft's, the world's default until the
        // bands have cultures of their own, B3) in one of its kind's forms, keyed by its id
        FORMS: Object.freeze({
            caveMouth: Object.freeze(["FILRODENSWMB.UI.NameFormMouth", "FILRODENSWMB.UI.NameFormDelve", "FILRODENSWMB.UI.NameFormGate"]),
            shaft: Object.freeze(["FILRODENSWMB.UI.NameFormShaft", "FILRODENSWMB.UI.NameFormWell", "FILRODENSWMB.UI.NameFormDrop"]),
            // The Aerial map's (Layers 4)
            skyAnchor: Object.freeze(["FILRODENSWMB.UI.NameFormAnchor", "FILRODENSWMB.UI.NameFormTether", "FILRODENSWMB.UI.NameFormChain"]),
            landing: Object.freeze(["FILRODENSWMB.UI.NameFormLanding", "FILRODENSWMB.UI.NameFormStair", "FILRODENSWMB.UI.NameFormDock"]),
        }),
        // Each kind's words (LINK_KINDS): its name, a link of it with no name, and its count in a line
        KINDS: Object.freeze({
            caveMouth: Object.freeze({ label: "FILRODENSWMB.UI.LinkKindCaveMouth", unnamed: "FILRODENSWMB.UI.LinkUnnamedCaveMouth", count: "FILRODENSWMB.UI.CountCaveMouths" }),
            shaft: Object.freeze({ label: "FILRODENSWMB.UI.LinkKindShaft", unnamed: "FILRODENSWMB.UI.LinkUnnamedShaft", count: "FILRODENSWMB.UI.CountShafts" }),
            skyAnchor: Object.freeze({ label: "FILRODENSWMB.UI.LinkKindSkyAnchor", unnamed: "FILRODENSWMB.UI.LinkUnnamedSkyAnchor", count: "FILRODENSWMB.UI.CountSkyAnchors" }),
            landing: Object.freeze({ label: "FILRODENSWMB.UI.LinkKindLanding", unnamed: "FILRODENSWMB.UI.LinkUnnamedLanding", count: "FILRODENSWMB.UI.CountLandings" }),
        }),
        // The reserved label style links' names are drawn in: a small italic in the Link style's colour
        LABEL_STYLE: Object.freeze({ id: "label-style-link", nameKey: "FILRODENSWMB.LABELS.StyleLink", fontFamily: "EB Garamond", fontSize: 1.1, fillColor: "#E8D9A8", maxChars: 0, justify: "left", bold: false, italic: true }),
    }),
    UNDERGROUND: Object.freeze({
        // Depth's track runs 0 to DEPTH_KM below the datum (BAND_LIMITS.BOTTOM_KM)
        DEPTH_KM: 10,
        // The built-in underground biomes, in the order they are tried. `where` is floor (dry floor
        // away from water) or shore (beside dark water; `beside` narrows a built-in shore to a dark
        // lake or the underground sea). An axis a rule leaves out holds every value
        // `numbers`: what an Underground map's run reads of each (B3b; Y8, Ken at B3a's checkpoint), in
        // the Surface table's form (GENERATOR.BIOME_PROPERTIES): farming (people fed a km² of dry floor
        // as a share of the surface's best land), cover, travel (off-road cost a km) and raiders
        BIOMES: Object.freeze([
            Object.freeze({ key: "hotSprings", label: "FILRODENSWMB.UI.UndergroundBiomeHotSprings", colour: "#c98b4e", where: "shore", beside: "lake", rules: Object.freeze([{ depth: [[0.4, 1, false, true]] }]), numbers: Object.freeze({ farming: 2, cover: 1, travel: 1.2, raiders: 0.8 }) }),
            // One shore for both waters (Ken, 2026-12-06: as dark lake and sea share one colour, their shores are one biome)
            Object.freeze({ key: "shore", label: "FILRODENSWMB.UI.UndergroundBiomeShore", colour: "#8fa3c0", where: "shore", rules: Object.freeze([{}]), numbers: Object.freeze({ farming: 2, cover: 1, travel: 1.2, raiders: 1 }) }),
            Object.freeze({ key: "ventField", label: "FILRODENSWMB.UI.UndergroundBiomeVentField", colour: "#b5a35b", where: "floor", rules: Object.freeze([{ depth: [[0.5, 1, false, true]], wetness: [[0, 0.3, true, false]], height: [[0.45, 1, false, true]] }]), numbers: Object.freeze({ farming: 0.4, cover: 1, travel: 2, raiders: 1.5 }) }),
            Object.freeze({ key: "scree", label: "FILRODENSWMB.UI.UndergroundBiomeScree", colour: "#857a6c", where: "floor", rules: Object.freeze([{ height: [[0.9, 1, false, true]] }]), numbers: Object.freeze({ farming: 0.1, cover: 1, travel: 3, raiders: 1.2 }) }),
            Object.freeze({ key: "mudFlats", label: "FILRODENSWMB.UI.UndergroundBiomeMudFlats", colour: "#6f5c45", where: "floor", rules: Object.freeze([{ height: [[0, 0.22, true, false]], wetness: [[0.55, 1, false, true]] }]), numbers: Object.freeze({ farming: 1.5, cover: 1, travel: 2, raiders: 0.8 }) }),
            Object.freeze({ key: "flowstone", label: "FILRODENSWMB.UI.UndergroundBiomeFlowstone", colour: "#e0cfaa", where: "floor", rules: Object.freeze([{ wetness: [[0.3, 0.6, false, false]], height: [[0.6, 1, false, true]] }]), numbers: Object.freeze({ farming: 0.4, cover: 1, travel: 1.6, raiders: 1 }) }),
            Object.freeze({ key: "crystalCavern", label: "FILRODENSWMB.UI.UndergroundBiomeCrystalCavern", colour: "#9cc3cf", where: "floor", rules: Object.freeze([{ wetness: [[0, 0.25, true, false]], height: [[0.5, 1, false, true]] }]), numbers: Object.freeze({ farming: 0.3, cover: 1, travel: 1.5, raiders: 1 }) }),
            Object.freeze({ key: "rootHollow", label: "FILRODENSWMB.UI.UndergroundBiomeRootHollow", colour: "#8a7a3e", where: "floor", rules: Object.freeze([{ depth: [[0, 0.08, true, false]], wetness: [[0.45, 1, false, true]] }]), numbers: Object.freeze({ farming: 1.5, cover: 0.85, travel: 1.4, raiders: 1 }) }),
            Object.freeze({ key: "glowcapForest", label: "FILRODENSWMB.UI.UndergroundBiomeGlowcapForest", colour: "#5fae9a", where: "floor", rules: Object.freeze([{ depth: [[0.3, 1, false, true]], wetness: [[0.6, 1, false, true]] }]), numbers: Object.freeze({ farming: 2.5, cover: 0.8, travel: 1.6, raiders: 1.2 }) }),
            Object.freeze({ key: "fungusForest", label: "FILRODENSWMB.UI.UndergroundBiomeFungusForest", colour: "#8f7bb8", where: "floor", rules: Object.freeze([{ wetness: [[0.6, 1, false, true]] }]), numbers: Object.freeze({ farming: 2.5, cover: 0.8, travel: 1.6, raiders: 1 }) }),
            Object.freeze({ key: "lichenFloor", label: "FILRODENSWMB.UI.UndergroundBiomeLichenFloor", colour: "#a9a27a", where: "floor", rules: Object.freeze([{ wetness: [[0.35, 1, false, true]] }]), numbers: Object.freeze({ farming: 1, cover: 1, travel: 1.2, raiders: 1 }) }),
            Object.freeze({ key: "bareFloor", label: "FILRODENSWMB.UI.UndergroundBiomeBareFloor", colour: "#b6a892", where: "floor", rules: Object.freeze([{}]), numbers: Object.freeze({ farming: 0.3, cover: 1, travel: 1.2, raiders: 1 }) }),
        ]),
        // Where nothing fits, and the floor of a cavern whose chosen biome the world no longer has
        FALLBACK_BIOME: "bareFloor",
        // What each part of the floor is read by (see UndergroundBiomes): the wetness noise's first
        // cell in km (so a small cavern is one wetness and a large one varies), its octaves and how
        // far it moves the seepage (±WET_VARY at most); the floor within WATER_REACH_KM of dark water
        // is up to WATER_WET wetter, most at the water; a shore is the dry floor within SHORE_KM of
        // dark water (and at least SHORE_MIN_PX on the map)
        READING: Object.freeze({ WET_CELL_KM: 9, WET_OCTAVES: 2, WET_VARY: 0.5, WATER_REACH_KM: 5, WATER_WET: 0.35, SHORE_KM: 1.6, SHORE_MIN_PX: 1 }),
        // Dark water's kinds (see Water): a pool and the band's water one colour, a cavern drowned to its roof
        WATER: Object.freeze({
            lake: Object.freeze({ key: "darkLake", label: "FILRODENSWMB.UI.UndergroundDarkLake", colour: "#22405e" }),
            sea: Object.freeze({ key: "darkSea", label: "FILRODENSWMB.UI.UndergroundDarkSea", colour: "#22405e" }),
            drowned: Object.freeze({ key: "drowned", label: "FILRODENSWMB.UI.UndergroundDrowned", colour: "#331c5c" }),
        }),
        // The rock between the caverns
        ROCK: "#26221e",
        // The dry floor is one flat tone (Ken, 2026-12-03: a lit floor reads as raised or sunk by
        // turns); dark water deepens towards its middle, DEPTH_SHADE darker from RISE_PX in from its
        // wall, and where it meets the rock it has a one-pixel rim RIM of the way to white, so a
        // drowned cavern keeps its edge against the rock (Ken, 2026-12-05)
        RELIEF: Object.freeze({ RISE_PX: 4, DEPTH_SHADE: 0.3, RIM: 0.35 }),
        // The world's own underground biomes (World › Biomes): at most this many, their ids 1 to it
        MAX_CUSTOM_BIOMES: 64,
    }),
    // The map controls' Detail menu (see DetailLevel): a level shows every pin and region level at
    // or below it. Pins take theirs from their style (PINS.DEFAULT_STYLES) and a Political set's
    // levels from their place in it (Realms, Duchies, Counties). Routes are shown at every level
    DETAIL: Object.freeze({
        LEVELS: Object.freeze([
            Object.freeze({ value: 4, label: "FILRODENSWMB.UI.DetailEverything" }),
            Object.freeze({ value: 3, label: "FILRODENSWMB.UI.DetailLocal" }),
            Object.freeze({ value: 2, label: "FILRODENSWMB.UI.DetailRegional" }),
            Object.freeze({ value: 1, label: "FILRODENSWMB.UI.DetailProvince" }),
            Object.freeze({ value: 0, label: "FILRODENSWMB.UI.DetailWorld" }),
        ]),
        // Local (3) came between Regional and Everything later; see LocalLevel
        EVERYTHING: 4,
        LOCAL: 3,
        // A run starts the map at the most detailed level whose places are still this many map
        // pixels apart, from each tier's typical spacing (GENERATOR.TOWNS.TIERS)
        MIN_SPACING_PX: 60,
    }),
    // Help's links (see HelpPanel). A link set to null is hidden.
    HELP: {
        REPOSITORY: "https://github.com/Filroden/Filrodens-world-map-builder",
        LICENCE: "https://github.com/Filroden/Filrodens-world-map-builder/blob/main/LICENSE.md",
        SPONSOR: "https://github.com/sponsors/Filroden",
        CHANGELOG: "https://filroden.com/modules/filroden-s-world-map-builder/",
        WIKI: "https://filroden.com/modules/filroden-s-world-map-builder/wiki/",
        TUTORIAL: "https://filroden.com/modules/filroden-s-world-map-builder/wiki/tutorial-01-a-new-world/",
        // The migration page (written at v5's close), opened from a 4.3 map's first-opening notice
        UPDATING_5: "https://filroden.com/modules/filroden-s-world-map-builder/wiki/updating-to-5-0-0/",
        ISSUE: "https://github.com/Filroden/Filrodens-world-map-builder/issues/new",
        // The other host: the web version from Foundry, the Foundry module from the web
        WEB_VERSION: "https://fwmb.filroden.com",
        FOUNDRY_PACKAGE: "https://foundryvtt.com/packages/filrodens-world-map-builder",
    },
    DISPLAY: {
        ALPHA: 0.8,
        GRID_ALPHA: 0.15,
        BIOME_ALPHA_ACTIVE: 0.85,
        BIOME_ALPHA_INACTIVE: 0.65,
        REGION_OPACITY: 0.5,
        RIVER_WIDTH: 2,
        PIN_RADIUS: 6,
        PIN_ALPHA: 0.4,
        // Procedural springs, shown as rings while editing Features (screen pixels for the line)
        PROCEDURAL_SPRING: {
            COLOUR: 0xff0000,
            ALPHA: 0.9,
            LINE_WIDTH: 2,
            HIT_RADIUS: 10,
        },
        CONTOUR_INTERVAL: 0.1,
        // Relief shading of the terrain (see ProceduralEngine#reliefChange and TerrainShading): its default
        // strength (0 is off; each map sets its own) and the compass bearing the light comes from.
        // The bearing is fixed as part of the module's look rather than offered as a setting:
        // 315 (the north-west) is the usual choice for maps, and light from the south or east
        // makes hills read as sunken, so other angles gain little.
        RELIEF_SHADING: 0.5,
        LIGHT_DIRECTION: 315,
        RELIEF: {
            // How high the light stands above the horizon, in degrees
            ALTITUDE: 45,
            // How much slopes are steepened before shading, per pixel of a BASELINE_DIMENSION
            // map; elevations run from 0 to 1, so real slopes are far too gentle to shade visibly
            EXAGGERATION: 100,
            // Limits on how far shading can darken or brighten a pixel (as multiples of its colour)
            MIN_FACTOR: 0.35,
            MAX_FACTOR: 1.6,
        },
        // How the terrain is drawn (see TerrainShading, which holds the maths, and
        // TerrainCompositor, which runs it on the GPU). Colours are 0-255 RGB.
        TERRAIN: {
            // The elevation layer on land: a grey that darkens with height, from GREY_LOW at sea
            // level to GREY_LOW - GREY_RANGE at the map's highest point, never below GREY_MIN
            GREY_LOW: 200,
            GREY_RANGE: 140,
            GREY_MIN: 60,
            // The ground under water (sea and lake beds) before any biome is laid on it
            SEDIMENT: [172, 168, 158],
            // The flat colours shown when the Elevation layer is switched off
            BASE_LAND: [212, 184, 114],
            BASE_SEA: [26, 75, 132],
            // How strongly the flat sea colour covers the bed when Elevation is off (it carries no depth)
            FLAT_WATER_ALPHA: 0.6,
        },
        // The water drawn over the sea and lakes (see TerrainShading.waterColour and waterAlpha).
        WATER: {
            // The water's colour starts at SHALLOW_COLOUR (depth 0) and each channel falls by
            // DEEP_SLOPE over the full depth, never below DEEP_COLOUR. Depth is a share of the
            // way from sea level to the map's lowest point.
            SHALLOW_COLOUR: [100, 150, 200],
            DEEP_SLOPE: [80, 120, 120],
            DEEP_COLOUR: [20, 30, 80],
            // Over the first TURQUOISE_DEPTH of depth the colour leans towards TURQUOISE, by up
            // to TURQUOISE_MIX at the shore, so shallows over a pale bed read as clear water
            TURQUOISE: [40, 170, 190],
            TURQUOISE_DEPTH: 0.2,
            TURQUOISE_MIX: 0.6,
            // How much of the bed shows through: T = (1 - VEIL) * (FLOOR + (1 - FLOOR) * e^(-ABSORPTION * depth)).
            // VEIL makes even the shoreline look wet; FLOOR is the share of the bed that always
            // shows, so the deep sea floor's ridges stay readable.
            VEIL: 0.3,
            FLOOR: 0.06,
            ABSORPTION: 7,
            // Lakes are far shallower than the sea (a few thousandths of the elevation range), so
            // their depth is scaled up by this much to give them a visible range of depth
            LAKE_DEPTH_SCALE: 10,
            // Defaults of the map's water settings: the share of relief shading still seen on the
            // water's surface, the water's clarity (1 is the default depth of view; higher sees
            // deeper), and the tint as a hue in degrees and a saturation multiplier. BASE_HUE is
            // the hue of the colours above, so a tint of BASE_HUE leaves them exactly as they are;
            // the tint is limited to HUE_MIN-HUE_MAX (blue-greens through blues to blue-violets),
            // so the sea always reads as water.
            SEABED_RELIEF: 0.75,
            CLARITY: 1,
            BASE_HUE: 210,
            HUE: 210,
            HUE_MIN: 170,
            HUE_MAX: 260,
            SATURATION: 1,
        },
        // The Aerial map's sea of cloud (Layers 4; see TerrainShading): its colour, drawn over its sea
        // and thinned by Show the surface's opacity to show the Surface map below
        CLOUD_SEA: {
            COLOUR: [234, 238, 243],
        },
        // Rivers, drawn by the terrain shader from the river image (see RiverNetwork.rasterise and
        // TerrainShading). FIELD_RANGE is how far either side of a river's edge the image's
        // distance field reaches, in map pixels. A river is water of depth DEPTH_SHALLOW at its
        // edge to DEPTH_DEEP DEPTH_RANGE map pixels in (the same depth scale as a lake's), covering
        // its bed at least MIN_ALPHA; a frozen river is ICE_COLOUR.
        RIVER: {
            FIELD_RANGE: 4,
            DEPTH_SHALLOW: 0.08,
            DEPTH_DEEP: 0.3,
            DEPTH_RANGE: 3,
            MIN_ALPHA: 0.7,
            ICE_COLOUR: [225, 235, 240],
        },
        // The shoreline drawn on the contour layer where dry ground meets the sea or a lake (see
        // ProceduralEngine#drawShoreline): the dry pixel darkened, the water pixel lightened
        SHORELINE: {
            DRY_COLOUR: [20, 25, 30],
            DRY_ALPHA: 0.35,
            WET_COLOUR: [235, 245, 250],
            WET_ALPHA: 0.45,
        },
        // The 3D view (see Scene3D).
        THREE_D: {
            // How far up the terrain stands: the height in map pixels of one whole unit of elevation.
            ALTITUDE_SCALE: 40,
            // The sea's surface. The water's colour over the bed is already painted into the
            // terrain, so the surface only adds a faint sheen: this opacity at the default water
            // clarity, less for clearer water and more for murkier.
            WATER_OPACITY: 0.2,
            WATER_MIN_OPACITY: 0.05,
            WATER_MAX_OPACITY: 0.5,
            // How far above the sea's surface a surface biome (Pack Ice and the like) is raised,
            // so the surface does not cover it.
            SURFACE_LIFT: 0.05,
            // Under the Aerial map's sea of cloud (Layers 4c), the height everything below its sea
            // level is flattened to, just under the cloud's plane
            CLOUD_DIP: -0.5,
            // The light (see Scene3D). The sun comes from the flat map's bearing
            // (DISPLAY.LIGHT_DIRECTION), lower in the sky and over a weaker ambient than before, and
            // is made just strong enough that flat ground stays as bright as it was: the old ambient
            // 0.8 plus the old 1.2 sun at its old height, 0.8 + 1.2 × 2000 / |(-1000, 2000, 1000)|
            FLAT_BRIGHTNESS: 0.8 + (1.2 * 2000) / ExactMath.hypot(1000, 2000, 1000),
            AMBIENT: 0.4,
            // Degrees above the horizon
            SUN_ALTITUDE: 35,
            // How the terrain's lighting normals add its broad slope to each vertex's own (see
            // LightingNormals), so land that rises gently over large areas reads as relief
            RELIEF: {
                // The per-map Relief Emphasis (params.display.reliefEmphasis): its default and most
                EMPHASIS: 20,
                EMPHASIS_MAX: 30,
                // Baseline pixels the broad slope is measured over (scaled to the map's resolution)
                RADIUS: 25,
                // A soft cap on the broad slope's added tilt, as a gradient (1 = 45°)
                TILT_LIMIT: 0.6,
                // How strongly each vertex's own slope counts
                FINE_GAIN: 1.5,
                // The share of the emphasis the sea bed takes
                SEABED_SHARE: 0.5,
            },
        },
        // How far past a repaint area the colour, biome and contour painters also write: each pixel
        // there depends on its neighbours (contour lines sit between two pixels), so the ring just
        // outside the area is redrawn with it. See ProceduralEngine.getRepaintBounds.
        REPAINT_MARGIN: 1,
        FALLBACK_HIGHLIGHT_COLOR: [255, 32, 200],
        FALLBACK_HIGHLIGHT_ALPHA: 0.55,
        // Guided-mode land mask colours, shared by the canvas outline and the Land Masks list swatch
        // so the two always agree: "add" shapes mark land, "subtract" shapes mark ocean holes,
        // and "settings" (Coast only) shapes carry coast settings without shaping land.
        LAND_MASK_COLORS: {
            ADD: "#4ade80",
            SUBTRACT: "#f87171",
            COAST: "#fbbf24",
        },
    },
    HYDROLOGY: {
        RIVER_DENSITY: 40,
        // The largest lake: MAX_LAKE_SIZE is the legacy limit in pixels, set per map (maps made
        // before the current river rules keep theirs, and a river ends in a lake that reaches
        // it). The current limits are in square pixels of a BASELINE_DIMENSION map, so they hold
        // the same share of the world at any size or zoom: MAX_LAKE_AREA for any lake, and
        // LOOP_LAKE_AREA for a lake that floods its own river's course on flat ground. A lake that
        // reaches its limit is breached and the river flows on, if a way out lower than the lake
        // lies within BREACH_AREA of it (see ProceduralEngine#breachBasin).
        MAX_LAKE_SIZE: 8000,
        MAX_LAKE_AREA: 3000,
        LOOP_LAKE_AREA: 20,
        BREACH_AREA: 30000,
        SPRING_ALTITUDE_OFFSET: 0.25,
        SPRING_MOISTURE_MIN: 0.45,
        // The legacy River Meander: random noise on the river trace, up to MEANDER_JITTER_MAX.
        // Only maps made before the current river rules still use it (see
        // TerrainVersion.usesCurrentRivers); the current setting is CHANNELS.MEANDER.
        MEANDER_JITTER: 0,
        MEANDER_JITTER_MAX: 0.02,
        // Custom rivers under the current river rules: the valley reaches MANUAL_RIVER_VALLEY_SPREAD
        // times the channel's half-width either side of the line (see HydrologyEngine#carveValley),
        // and the river drawn along it starts MANUAL_RIVER_START_SHARE as wide as its Width.
        // MANUAL_RIVER_DEPTHS gives the depth for each Width (MANUAL_RIVER_DEFAULT_DEPTH for any
        // other), of which the valley is MANUAL_RIVER_VALLEY_DEPTH as deep as the legacy trench.
        MANUAL_RIVER_VALLEY_SPREAD: 5,
        MANUAL_RIVER_VALLEY_DEPTH: 0.4,
        MANUAL_RIVER_START_SHARE: 0.5,
        MANUAL_RIVER_DEFAULT_DEPTH: 0.025,
        MANUAL_RIVER_DEPTHS: {
            2: 0.015,
            4: 0.025,
            6: 0.035,
            8: 0.05,
        },
        // Custom rivers from terrain revision 3 on (see RiverCorridor): the corridor reaches
        // CORRIDOR river widths either side of the line drawn (a river's own `corridor`, from
        // CORRIDOR_MIN to CORRIDOR_MAX)
        CORRIDOR: 10,
        CORRIDOR_MIN: 3,
        CORRIDOR_MAX: 15,
        // A river running downhill follows the slope measured STREAM_GRADIENT_REACH pixels either
        // side of it, and may lag up to STREAM_SLACK pixels behind (see ProceduralEngine#followSlope)
        STREAM_GRADIENT_REACH: 1.5,
        STREAM_SLACK: 0.75,
        // Procedural springs under the current river rules: RIVER_DENSITY * SPRING_CANDIDATES
        // places are tried across the world (see RiverSources)
        SPRING_CANDIDATES: 10,
        MAX_PATH_LENGTH: 5,
        MAX_RIVER_LENGTH_MULT: 1.5,
        // A lake smaller than this (in square pixels of a BASELINE_DIMENSION map) is a pool the
        // river is drawn across, rather than a lake it stops at (see RiverNetwork)...
        POOL_AREA: 6,
        // ... or one no wider than this, in pixels of a BASELINE_DIMENSION map from the shore to
        // its middle (a string of water along a valley)
        POOL_WIDTH: 1.5,
        // How the traced rivers are drawn (see RiverNetwork). Lengths and widths are in pixels of
        // a BASELINE_DIMENSION map unless they say otherwise.
        CHANNELS: {
            // Width: SOURCE_WIDTH + FLOW_WIDTH * sqrt(flow), where flow is the length of river
            // upstream (tributaries included), times the slope factor, times WIDTH (the setting)
            SOURCE_WIDTH: 0.8,
            FLOW_WIDTH: 0.08,
            WIDTH: 1,
            // Slope, as elevation per baseline pixel measured over SLOPE_WINDOW either side:
            // at or below FLAT_SLOPE the river is FLAT_FACTOR as wide, at or above STEEP_SLOPE
            // STEEP_FACTOR as wide, in between in proportion
            SLOPE_WINDOW: 6,
            FLAT_SLOPE: 0.0004,
            STEEP_SLOPE: 0.006,
            FLAT_FACTOR: 1.35,
            STEEP_FACTOR: 0.75,
            // Over the last MOUTH_LENGTH before the sea a river widens by up to MOUTH_WIDENING
            // times (on a flat coast)
            MOUTH_LENGTH: 12,
            MOUTH_WIDENING: 1.5,
            // Never narrower than this half-width, in map pixels
            MIN_RADIUS: 0.6,
            // Smoothing of the pixel steps, and of the direction meanders are measured across
            SMOOTHING: 1.6,
            GUIDE_SMOOTHING: 6,
            // Gentle wander everywhere: its size and wavelength
            WANDER: 0.8,
            WANDER_WAVELENGTH: 40,
            // Meanders on flat ground: MEANDER is the setting (0 none, 1 default). On flat ground
            // the river swings up to MEANDER_ANGLE radians either way (about 1.9 closes loops),
            // over a wavelength of MEANDER_WAVELENGTH river widths (at least MEANDER_MIN_WAVELENGTH)
            MEANDER: 1,
            // Meanders are full at or below MEANDER_FLAT_SLOPE and gone at MEANDER_STEEP_SLOPE
            MEANDER_FLAT_SLOPE: 0.0003,
            MEANDER_STEEP_SLOPE: 0.0016,
            MEANDER_ANGLE: 1.6,
            MEANDER_WAVELENGTH: 16,
            MEANDER_MIN_WAVELENGTH: 18,
            // How much one bend differs from the next in size and length (0 all alike)
            MEANDER_VARIETY: 0.6,
            MEANDER_ROUNDNESS: 0.2,
            MEANDER_RETURN: 0.6,
            // Deltas (DELTA is the setting, 0 none, 1 default): a river carrying at least
            // DELTA_MIN_FLOW whose last stretch is at least DELTA_FLATNESS flat (on the meander
            // measure) splits DELTA_LENGTH * sqrt(flow) before the sea into up to DELTA_BRANCHES
            // branches fanning out up to DELTA_ANGLE radians from its course, each
            // DELTA_BRANCH_WIDTH as wide as the river at the fork
            DELTA: 1,
            DELTA_MIN_FLOW: 250,
            DELTA_FLATNESS: 0.5,
            DELTA_LENGTH: 2.2,
            DELTA_BRANCHES: 5,
            DELTA_ANGLE: 0.8,
            DELTA_BRANCH_WIDTH: 0.5,
            // (the river's drawn line must end within this many steps of its mouth)
            DELTA_REACH_SLACK: 3,
            // How much higher (elevation) than its own ground a bend may be pushed
            MEANDER_CLIMB: 0.004,
            // Spacing of the points while bending, and of the points drawn, in map pixels
            SPACING: 0.75,
            DRAWN_SPACING: 1.5,
        },
    },
    CLIMATE: {
        WIND_DISTANCE: 40,
        ALTITUDE_COOLING: 0.4,
        FREEZING_THRESHOLD: 0.2,
        // The sea bed deeper than this share of the sea level is Deep Ocean, shallower is
        // Shallow Ocean (the built-in default for the bed under the sea)
        DEEP_OCEAN_DEPTH: 0.5,
        THRESHOLDS: {
            TEMPERATURE: {
                ARCTIC: 0.2,
                SUBARCTIC: 0.4,
                TEMPERATE: 0.8,
            },
            MOISTURE: {
                ARCTIC: {
                    SNOW: 0.5,
                },
                SUBARCTIC: {
                    TUNDRA: 0.3,
                    TAIGA: 0.6,
                },
                TEMPERATE: {
                    DESERT: 0.25,
                    GRASSLAND: 0.6,
                    DECIDUOUS: 0.85,
                },
                TROPICAL: {
                    DESERT: 0.2,
                    SAVANNA: 0.4,
                    DECIDUOUS: 0.7,
                },
            },
        },
    },
    // Thresholds used by GridDataExporter to classify each Scene grid cell's terrain, moisture and
    // temperature into the coarse bands published on the module wiki's "Grid Cell Data" page.
    // Keeping these as named constants, rather than literals inside the exporter, means there is
    // only ever one place that defines the real cut-points. If a threshold changes here, that
    // page's band tables need updating to match, since other modules rely on them.
    GRID_DATA: {
        // Bump only for a breaking change to the flag's shape (a field removed, renamed, or
        // reinterpreted). Adding a new optional field to a cell does not require a bump - existing
        // consumers reading older fields are unaffected.
        // 2 (Layers 25a): the header's `map`, and an Aerial map's `openSky` terrain band; a Surface
        // map's cells are as version 1's.
        SCHEMA_VERSION: 2,
        // Land terrain bands are each defined by a lower threshold only, open-ended at the top, and
        // read against the map's effective sea level (MapStateManager.getDerivedMapParameters's
        // `params.seaLevel`, not the raw uiState.seaLevel slider - Advanced-mode maps pin their
        // effective sea level to 0.35 regardless of what that slider shows). There is deliberately
        // no upper bound: hand-edited terrain (brush, tectonic faults, carved rivers) can push
        // elevation past 1.0, and a band with a fixed ceiling would either drop that terrain from
        // every band or need constant re-clamping as the edit tools' own ceiling changes.
        TERRAIN_BAND_OFFSETS: {
            LOWLAND: 0,
            UPLAND: 0.1,
            HIGHLAND: 0.22,
            MOUNTAIN: 0.38,
        },
        // Flat cut-points against the raw [0,1] moisture value, independent of sea level. Not tied
        // to getBiomeKey's own per-band moisture cutoffs (FILRODENSWMB.CLIMATE.THRESHOLDS.MOISTURE),
        // which are deliberately differently-spaced for biome selection rather than a general-purpose
        // export classification.
        MOISTURE_CUTOFFS: {
            DRY: 0.33,
            WET: 0.66,
        },
        // Flat cut-points against the raw [0,1] temperature value, equal fifths across the full
        // range. Like MOISTURE_CUTOFFS, deliberately not tied to getBiomeKey's own (differently
        // spaced) arctic/subarctic/temperate thresholds - temperature is never hand-edited past
        // [0,1] by any tool in the module, so unlike TERRAIN_BAND_OFFSETS this needs no open-ended
        // top band.
        TEMPERATURE_CUTOFFS: {
            FRIGID: 0.2,
            COLD: 0.4,
            TEMPERATE: 0.6,
            WARM: 0.8,
        },
    },
    NOISE: {
        OFFSET_MOISTURE: 10000,
        OFFSET_TEMP: 20000,
        ELEVATION: { SCALE: 250, OCTAVES: 5, PERSISTENCE: 0.5, LACUNARITY: 2, EXPONENT: 1.2, STRETCH: 1.75 },
        MOISTURE: { SCALE: 500, OCTAVES: 3, PERSISTENCE: 0.6, LACUNARITY: 2, EXPONENT: 1, STRETCH: 1.2 },
        TEMPERATURE: { SCALE: 500, OCTAVES: 2, PERSISTENCE: 0.5, LACUNARITY: 2, EXPONENT: 1, STRETCH: 1 },
    },
    BIOMES: {
        // Oceans
        DEEP_OCEAN: [26, 75, 132],
        SHALLOW_OCEAN: [46, 117, 182],
        PACK_ICE: [225, 235, 240],

        // Cold
        SNOW: [240, 240, 240],
        TUNDRA: [149, 163, 164],
        TAIGA: [77, 107, 83],

        // Temperate
        GRASSLAND: [141, 163, 104],
        DECIDUOUS_FOREST: [58, 122, 70],
        TEMPERATE_RAINFOREST: [41, 92, 53],
        TEMPERATE_DESERT: [194, 178, 128],

        // Tropical
        TROPICAL_RAINFOREST: [23, 66, 32],
        SAVANNA: [196, 186, 114],
        SUBTROPICAL_DESERT: [214, 198, 137],
    },
    BIOME_IDS: {
        // Sentinel: "erase to the computed biome" - never a real painted colour.
        // ProceduralEngine.resolveBiomeLookup already treats any override <= 0 as "no override,
        // compute the biome normally" (its `overrideId > 0` check); this just gives that existing
        // sentinel a name instead of a bare literal 0. Deliberately excluded from
        // MapStudio's context.biomeList, since it's offered as its own toolbar icon rather
        // than a dropdown option.
        ERASER: 0,
        DEEP_OCEAN: 1,
        SHALLOW_OCEAN: 2,
        SNOW: 3,
        TUNDRA: 4,
        TAIGA: 5,
        GRASSLAND: 6,
        DECIDUOUS_FOREST: 7,
        TEMPERATE_RAINFOREST: 8,
        TEMPERATE_DESERT: 9,
        TROPICAL_RAINFOREST: 10,
        SAVANNA: 11,
        SUBTROPICAL_DESERT: 12,
        PACK_ICE: 13,
    },
    // Where a biome may appear, relative to water. Every biome has exactly one of these; see
    // BiomePlacement for how each one maps onto the three places a biome can be drawn (dry
    // land, the bed under water, and the surface of the water). The values are saved with
    // custom biomes, so they must never be renamed.
    BIOME_PLACEMENT: {
        LAND: "land",
        UNDERWATER: "underwater",
        OVERWATER: "overwater",
        LAND_UNDERWATER: "landUnderwater",
        LAND_OVERWATER: "landOverwater",
    },
    // Placement of the built-in biomes that are not land-only. Every built-in biome missing
    // from this list is land-only. Deep and Shallow Ocean are the default beds under the sea
    // (the water itself is drawn over them); Pack Ice floats on the surface.
    BUILT_IN_BIOME_PLACEMENT: {
        DEEP_OCEAN: "underwater",
        SHALLOW_OCEAN: "underwater",
        PACK_ICE: "overwater",
    },
    REGIONS: {
        PRESETS: ["#C84B31", "#E28743", "#E8B851", "#4F7942", "#8A9A5B", "#3B8388", "#2D70B3", "#4A4E69", "#7A5C9B", "#B56576", "#A0522D", "#CC7161", "#6C7A89", "#A89F91", "#E08E79"],
    },
    LABELS: {
        DEFAULT_FONT: DEFAULT_LABEL_FONT,
        // The size new labels start with, and the size a label with none set is drawn at (what size 1
        // was before SYMBOLS.REVISION, so older maps look as they did)
        DEFAULT_SIZE: 2,
        // Defined in the kernel's config (KERNEL_PARTS.LABEL_UNSET_SIZE), which reads it too
        UNSET_SIZE: KERNEL_PARTS.LABEL_UNSET_SIZE,
        // Defined in the kernel's config (KERNEL_PARTS.LABEL_HALO), which reads it too
        HALO: KERNEL_PARTS.LABEL_HALO,
        DEFAULT_COLOR: "#DEDCD3",
        DEFAULT_TEXT: "FILRODENSWMB.LABELS.DefaultLabel",
        // Placing names so they do not cover each other (see LabelLayout). Each kind of label has
        // its turn (lower first: capitals and cities are placed before the realm names fitted round
        // them) and its weight (what dropping it costs). Realm names are always drawn.
        PLACEMENT: Object.freeze({
            PIN_TIERS: Object.freeze({
                capital: Object.freeze({ order: 0, weight: 50 }),
                city: Object.freeze({ order: 1, weight: 20 }),
                largeTown: Object.freeze({ order: 5, weight: 3 }),
                castle: Object.freeze({ order: 5, weight: 2 }),
                fortifiedTown: Object.freeze({ order: 5, weight: 2 }),
                port: Object.freeze({ order: 5, weight: 2 }),
                landmark: Object.freeze({ order: 5, weight: 2 }),
                town: Object.freeze({ order: 5, weight: 1.5 }),
                ruin: Object.freeze({ order: 5, weight: 1 }),
                ruinedCapital: Object.freeze({ order: 5, weight: 2 }),
                ruinedCity: Object.freeze({ order: 5, weight: 1.5 }),
                ruinedLargeTown: Object.freeze({ order: 5, weight: 1 }),
                ruinedTown: Object.freeze({ order: 5, weight: 1 }),
                abandonedCastle: Object.freeze({ order: 5, weight: 1 }),
                marketTown: Object.freeze({ order: 5, weight: 1.2 }),
                largeVillage: Object.freeze({ order: 5, weight: 1.1 }),
                village: Object.freeze({ order: 5, weight: 1 }),
                undergroundCity: Object.freeze({ order: 1, weight: 15 }),
                undergroundLargeTown: Object.freeze({ order: 5, weight: 2.5 }),
                undergroundTown: Object.freeze({ order: 5, weight: 1.2 }),
                mine: Object.freeze({ order: 5, weight: 1 }),
                // A link's name (Sub B2b3b): placed last and dropped first, so links never crowd places out
                link: Object.freeze({ order: 8, weight: 0.5 }),
            }),
            OTHER_PIN: Object.freeze({ order: 5, weight: 2 }),
            // Region names by their level's depth in its set: realms, then duchies, then counties
            REGION_DEPTHS: Object.freeze([Object.freeze({ order: 2, weight: 30, mustShow: true }), Object.freeze({ order: 3, weight: 8 }), Object.freeze({ order: 4, weight: 4 })]),
            ROUTE: Object.freeze({ order: 6, weight: 1 }),
            // A named route (a hand-made route with a name, or a generated one whose name the reader
            // typed or edited, or that is locked): placed before places and land areas (so they go
            // round it), and weighing more than the smallest places, less than towns
            NAMED_ROUTE: Object.freeze({ order: 4, weight: 1.3 }),
            // Natural features' names (see FEATURE_NAMES) not moved by the reader: oceans and seas
            // with the realms, then ranges, gulfs and lakes, then hills and land areas (after named
            // routes, with the places), then rivers, and bays last
            FEATURES: Object.freeze({
                ocean: Object.freeze({ order: 2, weight: 20 }),
                sea: Object.freeze({ order: 2, weight: 15 }),
                mountains: Object.freeze({ order: 3, weight: 8 }),
                gulf: Object.freeze({ order: 3, weight: 6 }),
                lake: Object.freeze({ order: 3, weight: 5 }),
                hills: Object.freeze({ order: 5, weight: 3 }),
                highlands: Object.freeze({ order: 5, weight: 3 }),
                forest: Object.freeze({ order: 5, weight: 2.5 }),
                jungle: Object.freeze({ order: 5, weight: 2.5 }),
                desert: Object.freeze({ order: 5, weight: 2.5 }),
                steppe: Object.freeze({ order: 5, weight: 2.5 }),
                tundra: Object.freeze({ order: 5, weight: 2.5 }),
                plains: Object.freeze({ order: 5, weight: 2.5 }),
                river: Object.freeze({ order: 6, weight: 1.2 }),
                bay: Object.freeze({ order: 7, weight: 0.8 }),
            }),
            // A feature's name's place costs this much for each share of its box outside the feature
            FEATURE_SPILL_COST: 1.5,
            // Decorations and the scale bar: names keep clear of them, as of a capital's icon
            OBSTACLE_WEIGHT: 50,
            // A pin's name beside it, in order of preference: right (as drawn without placement),
            // upper right, left, above, lower right, below, upper left, lower left. `side` is where
            // the name sits horizontally (1 right, -1 left, 0 centred) and `rise` vertically (-1 above)
            PIN_CANDIDATES: Object.freeze([
                Object.freeze({ side: 1, rise: 0, cost: 0 }),
                Object.freeze({ side: 1, rise: -1, cost: 0.3 }),
                Object.freeze({ side: -1, rise: 0, cost: 0.4 }),
                Object.freeze({ side: 0, rise: -1, cost: 0.5 }),
                Object.freeze({ side: 1, rise: 1, cost: 0.55 }),
                Object.freeze({ side: 0, rise: 1, cost: 0.6 }),
                Object.freeze({ side: -1, rise: -1, cost: 0.7 }),
                Object.freeze({ side: -1, rise: 1, cost: 0.8 }),
            ]),
            // A region name's place costs this much for each share of its box outside the region
            // (a goal, not a rule: a small region's name may spill over its border)
            SPILL_COST: 2,
            // A name drawn faintly where it would go when there is no room, while labels are edited
            DROPPED_ALPHA: 0.35,
            SEED: 1,
        }),
        // The label styles a new map starts with: realm names in engraved
        // capitals, places in a book serif, water in its italic, and notes in handwriting
        DEFAULT_STYLES: Object.freeze([
            Object.freeze({ id: "label-style-realm", nameKey: "FILRODENSWMB.LABELS.StyleRealm", fontFamily: "Cinzel", fontSize: 3, fillColor: "#CEBB92", maxChars: 0, justify: "center", bold: true, italic: false }),
            Object.freeze({ id: "label-style-place", nameKey: "FILRODENSWMB.LABELS.StylePlace", fontFamily: "EB Garamond", fontSize: 2, fillColor: "#DEDCD3", maxChars: 0, justify: "left", bold: true, italic: false }),
            Object.freeze({ id: "label-style-note", nameKey: "FILRODENSWMB.LABELS.StyleNote", fontFamily: "Kalam", fontSize: 1.6, fillColor: "#DEDCD3", maxChars: 24, justify: "left", bold: false, italic: false }),
            // For the routes' labels (see ROUTES.DEFAULT_STYLES)
            Object.freeze({ id: "label-style-road", nameKey: "FILRODENSWMB.LABELS.StyleRoad", fontFamily: "Barlow Semi Condensed", fontSize: 1.4, fillColor: "#5a3a1e", maxChars: 0, justify: "center", bold: false, italic: false }),
            Object.freeze({ id: "label-style-sea-lane", nameKey: "FILRODENSWMB.LABELS.StyleSeaLane", fontFamily: "Noto Serif", fontSize: 1.4, fillColor: "#2e5f8a", maxChars: 0, justify: "center", bold: false, italic: true }),
            // For generated content: the political levels' region labels (see GENERATOR.REGION_LABEL_STYLES),
            // in gold (the third preset, as Realm above) to set them apart from place names, and the
            // settlements' pin labels (see PINS.DEFAULT_STYLES' labelStyle)
            Object.freeze({ id: "label-style-duchy", nameKey: "FILRODENSWMB.LABELS.StyleDuchy", fontFamily: "Cinzel", fontSize: 2.2, fillColor: "#CEBB92", maxChars: 0, justify: "center", bold: false, italic: false }),
            Object.freeze({ id: "label-style-county", nameKey: "FILRODENSWMB.LABELS.StyleCounty", fontFamily: "EB Garamond", fontSize: 1.6, fillColor: "#CEBB92", maxChars: 0, justify: "center", bold: false, italic: true }),
            Object.freeze({ id: "label-style-capital", nameKey: "FILRODENSWMB.LABELS.StyleCapital", fontFamily: "EB Garamond", fontSize: 1.6, fillColor: "#FFFFFF", maxChars: 0, justify: "left", bold: true, italic: false }),
            Object.freeze({ id: "label-style-settlement", nameKey: "FILRODENSWMB.LABELS.StyleSettlement", fontFamily: "EB Garamond", fontSize: 1.2, fillColor: "#DEDCD3", maxChars: 0, justify: "left", bold: false, italic: false }),
            // The geographic family, for natural features' names (see FEATURE_NAMES): water in a
            // light italic, rivers smaller, relief in spaced small capitals in a grass green, and
            // land areas in an italic small-capital face in a paler yellow-green, so neither is
            // taken for a place's or a realm's name
            ...FEATURE_LABEL_STYLES,
        ]),
        PRESETS: ["#FFFFFF", "#DEDCD3", "#CEBB92", "#8A734D", "#A9CC8F", "#CDD98C", "#E0F0FA", "#8DB2CC", "#2A4B66", "#1A1A1A"],
    },
    ROUTES: {
        // The route styles a new map starts with (a saved map keeps its own), each for one
        // transport, so the bar and the inspector offer a road's styles to roads and a sea lane's
        // to sea routes. The generator uses the same names and looks. Their names come
        // from the localisation keys, so a map keeps the names it was made with.
        DEFAULT_STYLES: Object.freeze([
            Object.freeze({ id: "route-style-trunk-road", nameKey: "FILRODENSWMB.UI.RouteStyleTrunkRoad", transport: "road", color: "#6b3a1f", thickness: 3, style: "solid", outline: true, smoothing: false }),
            Object.freeze({ id: "route-style-main-road", nameKey: "FILRODENSWMB.UI.RouteStyleMainRoad", transport: "road", color: "#8a5a2b", thickness: 2, style: "solid", outline: true, smoothing: false }),
            Object.freeze({ id: "route-style-minor-road", nameKey: "FILRODENSWMB.UI.RouteStyleMinorRoad", transport: "road", color: "#8a6a45", thickness: 1.25, style: "solid", outline: false, smoothing: false }),
            Object.freeze({ id: "route-style-track", nameKey: "FILRODENSWMB.UI.RouteStyleTrack", transport: "road", color: "#7a6a55", thickness: 1, style: "dotted", outline: false, smoothing: false }),
            // In-fill's lanes (see Infill): lighter and finer than a minor road
            Object.freeze({ id: "route-style-lane", nameKey: "FILRODENSWMB.UI.RouteStyleLane", transport: "road", color: "#a8916f", thickness: 0.9, style: "solid", outline: false, smoothing: false }),
            Object.freeze({ id: "route-style-old-road", nameKey: "FILRODENSWMB.UI.RouteStyleOldRoad", transport: "road", color: "#8c7f6c", thickness: 1, style: "dashed", outline: false, smoothing: false }),
            // Sea lanes are a pale yellow: the sea already holds depth contours and territorial
            // waters' limits in pale lines, and a blue lane was lost among them. River trade keeps a
            // pale blue (a colour picker preset), which stands out against the land. Thickness and
            // dashes tell each pair's busier and quieter routes apart
            Object.freeze({ id: "route-style-sea-lane", nameKey: "FILRODENSWMB.UI.RouteStyleSeaLane", transport: "sea", color: "#fff29e", thickness: 1.5, style: "dashed", outline: false, smoothing: false }),
            Object.freeze({ id: "route-style-minor-sea-lane", nameKey: "FILRODENSWMB.UI.RouteStyleMinorSeaLane", transport: "sea", color: "#fff29e", thickness: 1, style: "dotted", outline: false, smoothing: false }),
            Object.freeze({ id: "route-style-river-trade", nameKey: "FILRODENSWMB.UI.RouteStyleRiverTrade", transport: "river", color: "#8db2cc", thickness: 1.5, style: "dashed", outline: false, smoothing: false }),
            Object.freeze({ id: "route-style-minor-river-trade", nameKey: "FILRODENSWMB.UI.RouteStyleMinorRiverTrade", transport: "river", color: "#8db2cc", thickness: 1, style: "dotted", outline: false, smoothing: false }),
            // The Underground maps' tunnels (Sub B2a2b2b2; see TUNNEL_STYLES): pale lines over the
            // dark floor, each outlined so it reads over the floor and the rock alike
            Object.freeze({ id: "route-style-main-tunnel", nameKey: "FILRODENSWMB.UI.RouteStyleMainTunnel", transport: "tunnel", color: "#e9dcc0", thickness: 2, style: "solid", outline: true, smoothing: false }),
            Object.freeze({ id: "route-style-side-tunnel", nameKey: "FILRODENSWMB.UI.RouteStyleSideTunnel", transport: "tunnel", color: "#d2c4a6", thickness: 1.25, style: "solid", outline: true, smoothing: false }),
            // A tunnel the reader floods (Sub B2b1): dark water's blue, dashed; never generated
            Object.freeze({ id: "route-style-flooded-tunnel", nameKey: "FILRODENSWMB.UI.RouteStyleFloodedTunnel", transport: "tunnel", color: "#4f86b0", thickness: 2, style: "dashed", outline: true, smoothing: false }),
        ]),
        // The reserved Tunnel styles (Sub B2a2b2b2): every Underground map draws its main and side
        // tunnels with these, so restyling one in Styles and icons sets how every tunnel of its
        // class is drawn. Their transport is fixed (`tunnel`), so they are never offered to the
        // Surface map's routes (B2b1: the reader's own styles can be for tunnels too)
        TUNNEL_STYLES: Object.freeze({ main: "route-style-main-tunnel", side: "route-style-side-tunnel" }),
        // The reserved Flooded tunnel style (Sub B2b1, Ken's answer 3): offered to every tunnel, and
        // given by the generator to a tunnel whose two ends lie under the band's water (Sub B2b1b)
        FLOODED_TUNNEL_STYLE: "route-style-flooded-tunnel",
        TUNNEL_TRANSPORT: "tunnel",
        // The label style a route drawn by hand starts its name with, by transport (see
        // LABELS.DEFAULT_STYLES), so its name looks like the map's other route names rather than
        // the larger default label. A map that no longer has the style starts it with the default.
        LABEL_STYLES: Object.freeze({ road: "label-style-road", sea: "label-style-sea-lane", river: "label-style-sea-lane" }),
        // The Aerial map's air lanes (Layers 4b): its run's sea routes, drawn across the sea of cloud
        // in a sky blue its pale cloud shows. Their transport is the sea's, so a sea route drawn by
        // hand may take them. Seeded as the Aerial map's run first needs them (StyleSeeds), never
        // given to a new world, so a world with no Aerial map keeps the styles it had
        // An air route's name on the Aerial map (Ken's 4b tests): Sea lane's label style as it is,
        // named Sky lane, seeded as a route drawn there first needs it (RouteTool)
        SKY_LABEL_STYLE: Object.freeze({ id: "label-style-sky-lane", nameKey: "FILRODENSWMB.LABELS.StyleSkyLane", fontFamily: "Noto Serif", fontSize: 1.4, fillColor: "#2e5f8a", maxChars: 0, justify: "center", bold: false, italic: true }),
        SKY_STYLES: Object.freeze([
            Object.freeze({ id: "route-style-sky-lane", nameKey: "FILRODENSWMB.UI.RouteStyleSkyLane", transport: "sea", color: "#3f78b5", thickness: 1.5, style: "dashed", outline: false, smoothing: false }),
            Object.freeze({ id: "route-style-minor-sky-lane", nameKey: "FILRODENSWMB.UI.RouteStyleMinorSkyLane", transport: "sea", color: "#3f78b5", thickness: 1, style: "dotted", outline: false, smoothing: false }),
        ]),
    },
    // A custom river's name (see RiverLabels): drawn along the traced river nearest its guide, the
    // guide read every COURSE_STEP_PX and each point moved onto the traced river within SNAP_PX;
    // Name natural features leaves a river to a custom river whose name is shown when at least
    // COVER_SHARE of that river's course lies within SNAP_PX of it
    RIVER_LABELS: Object.freeze({ COURSE_STEP_PX: 4, SNAP_PX: 12, COVER_SHARE: 0.5 }),
    // Natural features named by the Labels tool (see FeatureDetection and FeatureNames): the
    // label style each group is named in, how each kind is written ({name} is the proper name),
    // and the old Water style the family replaces
    FEATURE_NAMES: Object.freeze({
        STYLES: Object.freeze({
            oceanSea: "label-style-ocean-sea",
            gulfBayLake: "label-style-gulf-bay-lake",
            river: "label-style-river",
            mountains: "label-style-mountains",
            hills: "label-style-hills",
            land: "label-style-land",
        }),
        FORMS: Object.freeze({
            ocean: Object.freeze(["FILRODENSWMB.UI.NameFormOcean"]),
            sea: Object.freeze(["FILRODENSWMB.UI.NameFormSea", "FILRODENSWMB.UI.NameFormSeaOf"]),
            gulf: Object.freeze(["FILRODENSWMB.UI.NameFormGulf"]),
            bay: Object.freeze(["FILRODENSWMB.UI.NameFormBay"]),
            lake: Object.freeze(["FILRODENSWMB.UI.NameFormLake"]),
            mountains: Object.freeze(["FILRODENSWMB.UI.NameFormMountains"]),
            hills: Object.freeze(["FILRODENSWMB.UI.NameFormHills"]),
            highlands: Object.freeze(["FILRODENSWMB.UI.NameFormHighlands"]),
            forest: Object.freeze(["FILRODENSWMB.UI.NameFormForest", "FILRODENSWMB.UI.NameFormWeald"]),
            jungle: Object.freeze(["FILRODENSWMB.UI.NameFormJungle"]),
            desert: Object.freeze(["FILRODENSWMB.UI.NameFormDesert"]),
            steppe: Object.freeze(["FILRODENSWMB.UI.NameFormSteppe"]),
            tundra: Object.freeze(["FILRODENSWMB.UI.NameFormBarrens"]),
            plains: Object.freeze(["FILRODENSWMB.UI.NameFormPlains"]),
            river: Object.freeze(["FILRODENSWMB.UI.NameFormRiver"]),
        }),
        RETIRED_STYLE: "label-style-water",
        // A feature's name fitted inside it is turned at most this far (degrees): water less than land
        MAX_ANGLE: Object.freeze({ water: 30, land: 60 }),
        // How alike a feature found now and a label's must be (see FeatureDetection.matchFeatures)
        MATCH: 0.5,
        // The share of a character's height its width is, where the face cannot be measured, and
        // the length of a river's name a river must have room for to be named
        CHAR_RATIO: 0.55,
        RIVER_NAME_CHARACTERS: 13,
    }),
    PINS: {
        // The size new pins (and their labels) start with: small, so a map of many places stays readable
        DEFAULT_SCALE: 1.2,
        // The look of a pin placed with no style (its icon and colour are changed in the inspector)
        DEFAULT_ICON: "map_pin",
        DEFAULT_COLOR: "#ffffff",
        // The pin styles every map starts with (see PinStyles): one per settlement or site tier
        // (`tier`, which the generator finds a place's style by), each a built-in icon, a scale,
        // the label's size and label style (see LABELS.DEFAULT_STYLES), and a detail level (0 is always shown;
        // higher levels are the first hidden when a map is viewed at world scale, which the
        // generator's tier filter reads). The label's detail level (labelDetailLevel) is the level
        // from which the pin's name is drawn too, so stepping Detail up shows a tier's places one
        // step before their names (see DetailLevel.ofName). Their names come from the NAME
        // localisation keys, so a map made in one language keeps the names it was made with.
        DEFAULT_STYLES: [
            { tier: "capital", icon: "circle_outline_with_star", scale: 1.6, labelSize: 1.6, labelStyle: "label-style-capital", detailLevel: 0, labelDetailLevel: 0, name: "FILRODENSWMB.UI.PinStyleCapital" },
            { tier: "city", icon: "star", scale: 1.2, labelSize: 1.2, labelStyle: "label-style-settlement", detailLevel: 0, labelDetailLevel: 0, name: "FILRODENSWMB.UI.PinStyleCity" },
            { tier: "largeTown", icon: "circle_with_dot", scale: 0.8, labelSize: 0.8, labelStyle: "label-style-settlement", detailLevel: 1, labelDetailLevel: 2, name: "FILRODENSWMB.UI.PinStyleLargeTown" },
            { tier: "town", icon: "circle_outline_with_dot", scale: 0.7, labelSize: 0.7, labelStyle: "label-style-settlement", detailLevel: 2, labelDetailLevel: 3, name: "FILRODENSWMB.UI.PinStyleTown" },
            // The places regional in-fill adds (see Infill), shown only at the most detailed level
            { tier: "marketTown", icon: "dot", scale: 0.6, labelSize: 0.6, labelStyle: "label-style-settlement", detailLevel: 3, labelDetailLevel: 3, name: "FILRODENSWMB.UI.PinStyleMarketTown" },
            // A filled-in village of at least INFILL.LARGE_VILLAGE_POP, shown from Local and named at Everything
            { tier: "largeVillage", icon: "dot_outline", scale: 0.5, labelSize: 0.5, labelStyle: "label-style-settlement", detailLevel: 3, labelDetailLevel: 4, name: "FILRODENSWMB.UI.PinStyleLargeVillage" },
            { tier: "village", icon: "dot_outline", scale: 0.5, labelSize: 0.5, labelStyle: "label-style-settlement", detailLevel: 4, labelDetailLevel: 4, name: "FILRODENSWMB.UI.PinStyleVillage" },
            { tier: "castle", icon: "castle", scale: 0.8, labelSize: 0.8, labelStyle: "label-style-settlement", detailLevel: 1, labelDetailLevel: 2, name: "FILRODENSWMB.UI.PinStyleCastle" },
            { tier: "fortifiedTown", icon: "fortress", scale: 0.8, labelSize: 0.8, labelStyle: "label-style-settlement", detailLevel: 1, labelDetailLevel: 2, name: "FILRODENSWMB.UI.PinStyleFortifiedTown" },
            { tier: "port", icon: "anchor", scale: 0.8, labelSize: 0.8, labelStyle: "label-style-settlement", detailLevel: 1, labelDetailLevel: 2, name: "FILRODENSWMB.UI.PinStylePort" },
            { tier: "ruin", icon: "classical_building", scale: 0.6, labelSize: 0.6, labelStyle: "label-style-settlement", detailLevel: 2, labelDetailLevel: 3, name: "FILRODENSWMB.UI.PinStyleRuin" },
            // What the age before the present left (see GENERATOR.PIN_TIERS): the tier's own icon in
            // the ruins' colour, so a ruin reads as what it was
            { tier: "ruinedCapital", icon: "circle_outline_with_star", scale: 1.2, labelSize: 1.2, labelStyle: "label-style-settlement", detailLevel: 1, labelDetailLevel: 3, color: "#ff6464", name: "FILRODENSWMB.UI.PinStyleRuinedCapital" },
            { tier: "ruinedCity", icon: "star", scale: 1, labelSize: 1, labelStyle: "label-style-settlement", detailLevel: 1, labelDetailLevel: 3, color: "#ff6464", name: "FILRODENSWMB.UI.PinStyleRuinedCity" },
            { tier: "ruinedLargeTown", icon: "circle_with_dot", scale: 0.7, labelSize: 0.7, labelStyle: "label-style-settlement", detailLevel: 2, labelDetailLevel: 3, color: "#ff6464", name: "FILRODENSWMB.UI.PinStyleRuinedLargeTown" },
            { tier: "ruinedTown", icon: "circle_outline_with_dot", scale: 0.6, labelSize: 0.6, labelStyle: "label-style-settlement", detailLevel: 2, labelDetailLevel: 3, color: "#ff6464", name: "FILRODENSWMB.UI.PinStyleRuinedTown" },
            { tier: "abandonedCastle", icon: "castle", scale: 0.7, labelSize: 0.7, labelStyle: "label-style-settlement", detailLevel: 2, labelDetailLevel: 3, color: "#ff6464", name: "FILRODENSWMB.UI.PinStyleAbandonedCastle" },
            { tier: "landmark", icon: "jp_landmark", scale: 0.8, labelSize: 0.8, labelStyle: "label-style-settlement", detailLevel: 2, labelDetailLevel: 2, name: "FILRODENSWMB.UI.PinStyleLandmark" },
            // Underground places on the Surface map (U-surface's case B), each at its gate: Pinhead's
            // cave, sized as the tier it mirrors at or below (board M3); and a mine of its own
            { tier: "undergroundCity", icon: "cave", scale: 1.2, labelSize: 1.2, labelStyle: "label-style-settlement", detailLevel: 0, labelDetailLevel: 0, name: "FILRODENSWMB.UI.PinStyleUndergroundCity" },
            { tier: "undergroundLargeTown", icon: "cave", scale: 0.8, labelSize: 0.8, labelStyle: "label-style-settlement", detailLevel: 1, labelDetailLevel: 2, name: "FILRODENSWMB.UI.PinStyleUndergroundLargeTown" },
            { tier: "undergroundTown", icon: "cave", scale: 0.6, labelSize: 0.6, labelStyle: "label-style-settlement", detailLevel: 2, labelDetailLevel: 3, name: "FILRODENSWMB.UI.PinStyleUndergroundTown" },
            { tier: "mine", icon: "mineshaft_profile", scale: 0.6, labelSize: 0.6, labelStyle: "label-style-settlement", detailLevel: 2, labelDetailLevel: 3, name: "FILRODENSWMB.UI.PinStyleMine" },
        ],
        // The colour the default styles use (unless one gives its own), and the detail levels a style may have
        DEFAULT_STYLE_COLOR: "#ffffff",
        DETAIL_LEVELS: [0, 1, 2, 3, 4],
        // Where a pin's name starts, from the pin's centre, in pin widths: a little beyond the
        // pin's edge (half a width)
        LABEL_OFFSET: 0.6,
    },
    TECTONICS: {
        // The thickness a fault without one is drawn with (faults saved before thickness existed)
        DEFAULT_THICKNESS: 40,
        // Fault line thickness's range on a map: from MIN pixels up to MAX_SHARE of the map's
        // width, in steps of STEP, with DEFAULT_SHARE of the width for a new fault (FaultThickness)
        THICKNESS: { MIN: 10, MAX_SHARE: 0.15, DEFAULT_SHARE: 0.05, STEP: 5 },
        DEFAULT_STRENGTH: 0.25,
        HOTSPOT_SPACING: 35,
        HOTSPOT_DECAY: 0.85,
        BOUNDING_PADDING: 1.5,
        TYPES: {
            CONVERGENT: "convergent",
            DIVERGENT: "divergent",
            SLIP: "slip",
            HOTSPOT: "hotspot",
        },
        LABELS: {
            convergent: "FILRODENSWMB.TECTONICS.Convergent",
            divergent: "FILRODENSWMB.TECTONICS.Divergent",
            slip: "FILRODENSWMB.TECTONICS.Slip",
            hotspot: "FILRODENSWMB.TECTONICS.Hotspot",
        },
        COLORS: {
            convergent: "#ef4444",
            divergent: "#06b6d4",
            slip: "#f59e0b",
            hotspot: "#d97706",
        },
        // Tectonic features: the fault types of maps at the current terrain version (see
        // TectonicFeatureEngine). A fault saved with `revision` at or above REVISION is a feature;
        // any other fault keeps the original TectonicEngine maths.
        FEATURES: {
            REVISION: 2,
            TYPES: {
                RANGE: "range",
                SUBDUCTION: "subduction",
                RIFT: "rift",
                HOTSPOT: "hotspot",
            },
            LABELS: {
                range: "FILRODENSWMB.TECTONICS.Range",
                subduction: "FILRODENSWMB.TECTONICS.Subduction",
                rift: "FILRODENSWMB.TECTONICS.Rift",
                hotspot: "FILRODENSWMB.TECTONICS.HotspotChain",
            },
            COLORS: {
                range: "#ef4444",
                subduction: "#a855f7",
                rift: "#06b6d4",
                hotspot: "#d97706",
            },
            DEFAULT_TYPE: "range",
            // How far each type can change the terrain from its line, as a multiple of its
            // thickness, so a regional crop keeps every feature that reaches into it. A hotspot
            // chain's volcanoes stray from the line and stand on aprons much wider than their
            // islands, so it reaches furthest.
            REACH: {
                range: 1.4,
                subduction: 1.2,
                rift: 2,
                hotspot: 4,
            },
            // Converting an original fault when a map is updated to the current terrain version:
            // the feature type each original type becomes (slip faults have none and are removed),
            // and how its width changes. A rift's floor is narrower than an original divergent
            // fault's valley, and a hotspot chain's islands are a share of its thickness
            // (HOTSPOT.ISLAND_SHARE), where an original chain's volcanoes were its full thickness.
            CONVERSION: {
                convergent: { type: "range", thicknessScale: 1 },
                divergent: { type: "rift", thicknessScale: 1.3 },
                hotspot: { type: "hotspot", thicknessScale: 1.6, reverse: true },
            },
            RANGE_STYLES: {
                simple: "FILRODENSWMB.TECTONICS.StyleSimple",
                fold: "FILRODENSWMB.TECTONICS.StyleFold",
                rugged: "FILRODENSWMB.TECTONICS.StyleRugged",
            },
            // Every width and length below is in pixels of a BASELINE_DIMENSION map unless it is
            // a share of the feature's own width; heights are shares of the land's height range
            // (1 - sea level) unless stated otherwise.
            LINE: {
                // Points per span between two control points, matching StudioCanvas#getSplinePoints
                // so the terrain follows the curve the canvas draws
                SPLINE_RESOLUTION: 20,
                // The line field is worked out exactly on a grid this many cells across the
                // feature's reach, and interpolated between (see LineField)
                GRID_CELLS_PER_REACH: 24,
                MAX_GRID_STEP: 12,
                // The distance along the line is blurred over this share of the reach, so it does
                // not jump on the inside of a bend
                ALONG_SMOOTHING: 0.25,
            },
            RANGE: {
                // Share of the half-width that stays at full height before the fronts fall away
                PLATEAU: 0.2,
                // How much the crest stands above the rest of the plateau
                CREST: 0.35,
                FRONT_NOISE: 0.15,
                FRONT_NOISE_LENGTH: 30,
                WANDER: 0.18,
                WANDER_LENGTH: 180,
                WIDTH_VARIATION: 0.25,
                WIDTH_VARIATION_LENGTH: 140,
                HEIGHT_VARIATION: 0.3,
                HEIGHT_VARIATION_LENGTH: 110,
                // Fade-in and fade-out at the ends, as multiples of the half-width
                END_TAPER: 1.5,
                // How far the range reaches, as a multiple of the half-width (with margin)
                REACH: 1.4,
                // Radius of the local mean the ground's own relief is measured against
                RELIEF_RADIUS: 6,
                STYLES: {
                    // Simple builds its own rolling hills as well as enlarging the ground's, so it has
                    // relief even where the ground has none (a Flat map)
                    simple: { amplify: 1.8, valleyFloor: 0.45, spur: 0, fold: 0, peaks: 0, hills: 1, hillScale: 40 },
                    fold: { amplify: 1.8, valleyFloor: 0.55, spur: 0, fold: 0.6, peaks: 0.4, hills: 0, foldAcross: 20, foldAlong: 120, peakScale: 50 },
                    rugged: { amplify: 1.2, valleyFloor: 0.45, spur: 0.5, fold: 0, peaks: 0.35, hills: 0, spurAlong: 11, spurAcross: 45, peakScale: 30 },
                },
                DEFAULT_STYLE: "simple",
            },
            SUBDUCTION: {
                DEFAULT_ARC_DISTANCE: 0.65,
                DEFAULT_TRENCH_DEPTH: 0.35,
                // Trench depth is a share of the sea level (the ocean's depth range)
                OUTER_RISE: { HEIGHT: 0.12, AT: -0.45, WIDTH: 0.22 },
                TRENCH: { AT: -0.04, OUTER_WIDTH: 0.14, INNER_WIDTH: 0.07, NOISE: 0.2, NOISE_LENGTH: 60 },
                FOREARC: { HEIGHT: 0.22, RIDGES: 0.15, RIDGE_ALONG: 40, RIDGE_ACROSS: 6 },
                ARC: { HEIGHT: 0.55, WIDTH: 0.15, NOISE: 0.35, NOISE_LENGTH: 25 },
                WANDER: 0.12,
                WANDER_LENGTH: 160,
                // The width narrows along the line by up to this share of the width set, and never
                // grows past it
                WIDTH_VARIATION: 0.35,
                WIDTH_VARIATION_LENGTH: 140,
                END_TAPER: 0.8,
                REACH: 1.2,
                // Arc volcanoes: radius and spacing as shares of the width and of the radius
                VOLCANO_RADIUS: 0.12,
                VOLCANO_SPACING: 2.4,
                VOLCANO_HEIGHT: 1.1,
                VOLCANO_PULSES: 0.8,
                VOLCANO_PULSE_LENGTH: 12,
            },
            RIFT: {
                FLOOR: 0.35,
                WALL_END: 0.75,
                SHOULDER: 0.35,
                INFILL: 0.4,
                DEFAULT_FLOOR_TEXTURE: 0.5,
                FLOOR_TEXTURE_HEIGHT: 0.12,
                FLOOR_TEXTURE_LENGTH: 9,
                // Length over which the master fault swaps sides
                SEGMENT_LENGTH: 110,
                MASTER_WALL_WIDTH: 0.06,
                RAMP_STEPS: 3,
                RAMP_STEP_WIDTH: 0.05,
                WALL_NOISE: 0.08,
                WALL_NOISE_LENGTH: 20,
                TILT: 0.25,
                BASIN_VARIATION: 0.3,
                BASIN_LENGTH: 70,
                WANDER: 0.15,
                WANDER_LENGTH: 150,
                // The width narrows along the rift by up to this share of the width set, and never
                // grows past it
                WIDTH_VARIATION: 0.4,
                WIDTH_VARIATION_LENGTH: 120,
                // Rolling hills on the shoulders, as a share of the depth, so they are not smooth
                SHOULDER_TEXTURE: 0.15,
                SHOULDER_TEXTURE_LENGTH: 30,
                END_TAPER: 1.2,
                REACH: 2,
                RELIEF_RADIUS: 6,
                VOLCANO_RADIUS: 0.55,
                VOLCANO_SPACING: 1.6,
                VOLCANO_HEIGHT: 1.4,
            },
            HOTSPOT: {
                DEFAULT_SPACING: 1.8,
                DEFAULT_SPACING_TREND: 0,
                DEFAULT_SCATTER: 0.5,
                DEFAULT_VARIATION: 1,
                DEFAULT_PULSES: 1,
                DEFAULT_VENTS: 0.5,
                DEFAULT_DROWNED: 0.5,
                PULSE_LENGTH: 9,
                // A young island's typical radius at sea level, as a share of the chain's thickness
                // (the band its volcanoes lie in, which the canvas shows around the line)
                ISLAND_SHARE: 0.3,
            },
            VOLCANO: {
                // Stations along a line (see Volcanoes.walkStations)
                QUIET_ACTIVITY: 0.18,
                STEP_SPREAD: 0.7,
                PAUSE_THRESHOLD: 0.8,
                PAUSE_THRESHOLD_SPREAD: 0.15,
                PAUSE_LENGTH: 1.5,
                BUSY_CROWDING: 0.3,
                MAX_STEP: 4,
                MIN_STEP: 0.25,
                // Shield profile: a convex shield over a long concave apron
                SHIELD_SHARE: 0.55,
                SHIELD_WEIGHT: 0.62,
                // Share of the footprint searched around a volcano's centre for its foot
                FOOT_RING_SAMPLES: 24,
                BLEND: 0.008,
                LAGOON_DEPTH: 0.01,
                REEF_HEIGHT: 0.004,
                // Lava flows and slumps over a shield, as a share of its rise from the seabed (so a
                // large volcano is as textured as a small one), plus a floor so small ones still show them
                FLOW_NOISE: 0.05,
                FLOW_NOISE_MIN: 0.012,
                FLOW_NOISE_LENGTH: 7,
                EROSION_NOISE_LENGTH: 4,
                STRATO_WOBBLE: 0.16,
                STRATO_WOBBLE_LENGTH: 11,
                STRATO_GULLY_LENGTH: 4,
                ANGLE_SAMPLES: 32,
            },
        },
    },
    // The version of the map's vector data (regions, routes and pins). Maps saved before it existed
    // have no `vectorSchemaVersion` and hold regions as polygons and routes as node lists; version 4
    // holds regions as cell ownership on the display mesh and routes as waypoint cells (see
    // src/studios/world/mesh/Migration.js, which converts the older shapes once).
    VECTOR_SCHEMA_VERSION: 4,
    // The display mesh: a Poisson-disc Voronoi mesh over the whole map that regions are painted on
    // and routes are found across (see src/studios/world/mesh/). Sizes are in map pixels unless they say km.
    MESH: {
        // Distance between neighbouring cell centres. Small enough that a border drawn along cell
        // edges reads as a line, not a staircase, at the zoom levels a map is usually edited at.
        SPACING: 4,
        // Above this many cells (roughly 0.6 x width x height / spacing²) the spacing is widened
        // until the mesh fits, so a very large map keeps a mesh that builds in a few seconds and a
        // cell-id texture that fits in GPU memory. The widened spacing is stored with the map.
        MAX_CELLS: 500000,
        MIN_SPACING: 4,
        // Spacing of the coarser model mesh the generator works on, in effective km (see
        // AREA_FACTOR). Its sites are a subset of the display mesh's sites.
        MODEL_SPACING_KM: 25,
        // A drawn map shows a world this many times larger in area than its latitudes suggest
        // would fit, so a continent spanning 120° of latitude has the size of a realistic
        // medieval landscape. Effective km per pixel = latitude span x 111.2 / height / √AREA_FACTOR.
        AREA_FACTOR: 15,
        // Latitudes assumed when a map does not record its own (top, bottom)
        DEFAULT_LAT_TOP: 60,
        DEFAULT_LAT_BOTTOM: -60,
        // How heights in the elevation buffer (0 to 1, with the sea level between) convert to
        // metres: (elevation - sea level) x METRES_PER_UNIT.
        METRES_PER_UNIT: 10000,
        // Realms claim water up to this far from their coast (effective km)
        CLAIM_KM: 60,
        // Border relaxation: cells at least RINGS steps from a differently owned cell keep their
        // owner; the band between is re-flooded with a cost that rises with the height climbed
        // (doubling per RELIEF_M_PER_STEP metres) and with entering a cell on a river carrying at
        // least RIVER_KM of upstream length (x RIVER_CROSS), so borders settle on ridges and rivers.
        RELAX: { RINGS: 3, RELIEF_M_PER_STEP: 120, RIVER_KM: 40, RIVER_CROSS: 6 },
        // Default route cost before the generator supplies its own: the step length, doubled per
        // RELIEF_M_PER_STEP metres climbed, x WATER_STEP for a step into or across water.
        ROUTE_COST: { RELIEF_M_PER_STEP: 120, WATER_STEP: 4 },
        // Finding a route's legs by hand (see RouteEdits.transportCost): a step along an existing
        // route of the same transport costs SHARED_STEP of its usual cost, so a new road joins the
        // network rather than running beside it; a river route pays RIVER_LAND_STEP for a step over
        // land without a river, so it keeps to rivers and water and crosses land only to reach them
        // (a river being the cells drawn within RIVER_CHANNEL_MARGIN pixels of a channel; see
        // MeshSession.riverChannel).
        // A road never enters water and a sea route never enters land, except that a road allowed
        // to span water (route.spanWater) pays SPAN_WATER_STEP for each step over water, on top of
        // ROUTE_COST.WATER_STEP, so it bridges a strait when the way round is longer than that and
        // keeps to land otherwise. Such a road only enters water within SPAN_WATER_MAX_CELLS / 2
        // cells of a shore (see MeshSession.shoreDistance), so the widest water it can bridge is
        // about SPAN_WATER_MAX_CELLS cells across; wider water needs a sea route. Simple factors
        // until the generator's cost model replaces them.
        ROUTE: { SHARED_STEP: 0.5, RIVER_LAND_STEP: 6, SPAN_WATER_STEP: 6, SPAN_WATER_MAX_CELLS: 12, RIVER_CHANNEL_MARGIN: 1 },
        // Corner-cutting passes applied to borders and smoothed routes. Each pass doubles the
        // points; one is enough to hide the Voronoi corners at the display spacing.
        CHAIKIN_PASSES: 1,
        // Version of the site sampler and mesh algorithms. A change that moves any cell centre
        // must bump this, since stored owner arrays are only valid for the mesh they were made on.
        ALGORITHM_VERSION: 1,
        // The range a map's own area factor (world.areaFactor) may take, whole numbers only: 1
        // shows the world exactly as drawn, 10 to 20 suits most fantasy maps, 40 is a very
        // compressed sketch. Values outside it are clamped when a map is loaded.
        AREA_FACTOR_RANGE: [1, 40],
        // How region levels are drawn (see RegionMeshLayer and RegionLevelLayers)
        FILL: {
            // Opacity of a region's colour over water, as a share of its opacity over land, when
            // its layer set tints claimed water (0 leaves claimed water untinted)
            WATER_TINT_ALPHA: 0.35,
            // Period of the diagonal and crosshatch fill patterns, in map pixels, and the width of
            // each hatch line. These match the 16 px tile with 2 px strokes earlier versions drew
            // hatched regions with, so a migrated map keeps its look.
            HATCH_PERIOD: 16,
            HATCH_LINE_WIDTH: 2,
            // Cells per row of the owners and palette textures. A paint stroke then uploads only
            // the rows of 1,024 cells it touched rather than the whole level.
            TEXTURE_ROW: 1024,
        },
        // Border line styles by arc class: land borders take the level's own line style, sea and
        // shore borders the level's sea style. Dash patterns are multiples of the line width.
        ARCS: {
            DASH: { dashed: [4, 3], dotted: [1, 2], dashdot: [4, 2, 1, 2] },
            // Thickness is rounded to this step, so a slider can offer quarter pixels
            THICKNESS_STEP: 0.25,
        },
        // The cell raster cache in the browser's IndexedDB (see MeshCache): rebuilding the mesh of
        // a large map takes about a second, reading it back a fraction of that.
        CACHE: { DATABASE: "fwmb-mesh", STORE: "rasters", MAX_ENTRIES: 8 },
        // The waypoint handles of the route being edited (see RouteOverlays), in screen pixels:
        // a handle's radius, the held one's, their outline, and how near a press must be to take
        // hold of one
        ROUTE_HANDLES: { HANDLE_PX: 5, HANDLE_HELD_PX: 7, HANDLE_LINE_PX: 1.5, REACH_PX: 10 },
        // Drawing routes (see RouteTool): a press that moves further than a drag (CanvasReach) is a
        // traced stroke rather than a click; the stroke is thinned to its bends with a tolerance of
        // the toolbar's Detail setting in mesh cell spacings, offered from DETAIL.MIN to DETAIL.MAX
        // cells (1 keeps every bend the mesh can hold; at the usual 4 px spacing the top of the
        // range is a tolerance of a few hundred map pixels, which keeps little more than a sweeping
        // stroke's ends) and starting at DETAIL.DEFAULT. A run of stroke longer than GAP_FACTOR
        // times the tolerance gains waypoints along it (see RouteEdits.fillGaps), so a long straight
        // stroke still holds a terrain-found route near itself.
        ROUTE_DRAW: { DETAIL: { MIN: 1, MAX: 60, DEFAULT: 6, GAP_FACTOR: 10 } },
        // Territorial waters (see RegionEdits.claimWaters): a level's water cells go to the nearest
        // of its regions by sea distance from that region's coast, up to the level's own limit, in
        // map pixels (the map's own measure; the scale bar can name it in the map's units). A new
        // top level starts at DEFAULT_PX; a child level at 0 (its parent's waters cover it), and
        // the level editor offers up to MAX_PX.
        WATERS: { DEFAULT_PX: 40, MAX_PX: 400, STEP_PX: 5 },
        // How a child level is drawn when it is made (the atlas convention: the top level fills,
        // the levels below it draw thinner, dashed borders inside it and no fill of their own)
        CHILD_LEVEL: { OPACITY: 0, LINE_THICKNESS: 0.75, LINE_STYLE: "dashed", SEA_LINE_THICKNESS: 0.5 },
        // The Regions tool's painting overlays (see RegionOverlays), all in screen pixels so they
        // look the same at any zoom: the outline of the region being edited (a dark halo under
        // an accent line), and the dashed outline of the area a Fill would take.
        PAINT: {
            OUTLINE_WIDTH_PX: 2.5,
            OUTLINE_HALO_PX: 6,
            OUTLINE_HALO_ALPHA: 0.45,
            PREVIEW_WIDTH_PX: 1.5,
            PREVIEW_DASH_PX: [6, 4],
            // How long the pointer rests (in ms) before the Fill preview is worked out
            PREVIEW_DELAY_MS: 60,
            // While the Regions tool is editing, the level being painted is drawn at least this
            // opaque, so a borders-only level still shows its regions while they are painted
            EDIT_FILL_OPACITY: 0.5,
        },
    },
    // The settlement, route and realm generator (see src/studios/world/generator/). It runs on the model mesh
    // (the display mesh's coarse sites, MESH.MODEL_SPACING_KM apart) in "flat-km": the time it
    // takes to walk one effective km over flat open ground, so every cost below is a travel time.
    // The figures are tuned to give believable medieval places at world scale, not to be realistic.
    GENERATOR: {
        // Stored with every run so an old run stays explainable after the model changes. Any change
        // that alters the output for the same seed and settings must bump it. A map records the
        // revision it was last generated with (or made at, before any run), and what is worked out
        // live from the map rather than saved with the run (Travel's network, a regional map's
        // Fill in) follows that map's revision (see GeneratorRevision).
        // v5's one raise is REVISION_3 (the roadmap's decision 32): every v5 change that reaches an
        // older map's run, Fill in or Travel joins it, rather than raising again
        REVISION: 3,
        // Each revision by name, so every rule that differs between them is gated on its own
        // name: LEGACY for every map made before maps recorded a revision
        REVISIONS: Object.freeze({ LEGACY: 1, REVISION_2: 2, REVISION_3: 3 }),
        // Defined in the kernel's config (KERNEL_PARTS.DEFAULT_NAME_BASE), which reads it too
        DEFAULT_NAME_BASE: KERNEL_PARTS.DEFAULT_NAME_BASE,
        // Era: development is the share of the land's food capacity actually farmed; plague the share
        // of people lost to a recent great pandemic (the Black Death took 30 to 50%).
        // An era may also carry world multipliers (urbanisation, fragmentation: a dark age has fewer,
        // smaller towns and more, smaller realms), a capacity multiplier (an age of advancement's
        // better farming, tools and boats: land and sea feed more) and a frontier lift (an age of
        // expansion: marginal land, growing less food per km² than the median, fed up to 1 + frontier
        // times as many). Listed in the Ages list in this order.
        ERAS: Object.freeze({
            darkAge: Object.freeze({ development: 0.35, plague: 0, urbanisation: 0.6, fragmentation: 1.5 }),
            earlyMedieval: Object.freeze({ development: 0.45, plague: 0 }),
            highMedieval: Object.freeze({ development: 0.7, plague: 0 }),
            expansion: Object.freeze({ development: 0.7, plague: 0, frontier: 0.8 }),
            advancement: Object.freeze({ development: 0.75, plague: 0, capacity: 1.3 }),
            afterPlague: Object.freeze({ development: 0.75, plague: 0.35 }),
        }),
        DEFAULT_ERA: "highMedieval",
        // Strife: how hard insecurity bites (the least secure ground keeps 1 - strife of its people)
        STRIFES: Object.freeze({ peaceful: 0.2, troubled: 0.5, warTorn: 0.8 }),
        DEFAULT_STRIFE: "troubled",
        MAX_AGES: 8,
        // Ages after the first start from the age before (see Pipeline): a town's cell is favoured
        // when the next age places its towns (its potential x 1 + INERTIA, at its own tier and
        // smaller), so most places carry on. An invading culture spreads at INVASION.SPREAD of the
        // cost, taking land, and where it takes land from another people the age's strife there
        // rises by INVASION.STRIFE (to at most 1).
        AGES: Object.freeze({
            INERTIA: 0.6,
            INVASION: Object.freeze({ SPREAD: 0.5, STRIFE: 0.35 }),
        }),
        // An age's events (see AgeEvents), at most one of each kind, grouped and ordered by scale as
        // the Ages list offers them. Peoples events name a culture (it is absent from the ages before
        // its first); the others may name a place on the map (a realm event acts on the realm holding
        // it, a disaster centres on it, a trade war sets that realm against the rest), else the
        // largest realm (or the largest coastal or river town of the age before).
        EVENTS: Object.freeze({
            GROUPS: Object.freeze({
                peoples: Object.freeze(["invasion", "arrival", "migration", "colonisation"]),
                hardship: Object.freeze(["plague", "famine", "disaster"]),
                realms: Object.freeze(["collapse", "civilWar", "union"]),
                prosperity: Object.freeze(["tradeBoom", "tradeWar"]),
            }),
            PEOPLES: Object.freeze(["invasion", "arrival", "migration", "colonisation"]),
            PLACED: Object.freeze(["disaster", "collapse", "civilWar", "union", "tradeWar"]),
            // A plague takes PLAGUE more of the people, on top of the era's
            PLAGUE: 0.35,
            // A famine takes FAMINE_BASE everywhere, and up to FAMINE_MARGINAL more on marginal land
            FAMINE_BASE: 0.1,
            FAMINE_MARGINAL: 0.4,
            // A disaster: within DISASTER_KM of its centre (over the cells, not by travel) the land
            // feeds up to DISASTER_LOSS fewer, fading; no town stands within DISASTER_BAR_KM
            DISASTER_KM: 50,
            DISASTER_LOSS: 0.7,
            DISASTER_BAR_KM: 15,
            // A trade boom multiplies the age's trade budget
            TRADE_BOOM: 2,
            // A trade war (the final trade round): trade between realms carries TRADE_WAR_VOLUME of its
            // volume, and a step across their border costs TRADE_WAR_COST times as much
            TRADE_WAR_VOLUME: 0.25,
            TRADE_WAR_COST: 3,
            // A civil war: the realm splits between its richest duchy and the rival splitting it most
            // evenly; strife rises by CIVIL_WAR_STRIFE in its land
            CIVIL_WAR_STRIFE: 0.3,
            // A collapse: strife rises by COLLAPSE_STRIFE in the realm's land
            COLLAPSE_STRIFE: 0.3,
            // A migrant people spreads into land another people held in the age before at
            // MIGRATION_SPREAD times the cost; a colonist into land a realm held at COLONY_SPREAD
            MIGRATION_SPREAD: 2,
            COLONY_SPREAD: 3,
        }),
        // What a run writes onto the map, as the Generate panel's Output section starts: the levels
        // below Realms, the settlement tiers given pins (capitals always are), the kinds of route,
        // and whether realm, capital and city names are shown
        OUTPUT: Object.freeze({
            duchies: true,
            counties: true,
            // Underground settlements and mines of their own (U-surface), as their tiers' switches
            places: Object.freeze({ city: true, largeTown: true, town: true, castle: true, underground: true, ownMines: true }),
            routes: Object.freeze({ road: true, river: true, sea: true }),
            labels: true,
            // What the age before the present leaves (with more than one age): ruins, abandoned
            // castles and old roads
            history: true,
        }),
        // The Generate panel's estimate of a run's time, in seconds: the per-pixel first stage
        // (PER_PIXEL), the searches, which grow faster than the model cells (CELL_FACTOR x cells ^
        // CELL_POWER), and writing the result onto the display mesh (PER_DISPLAY_CELL). Measured on
        // P0JBVA (14,293 model cells, 2.9 s) and a 3200 x 2400 regional map (2,661 cells, 1.1 s).
        // Above WARN_SECONDS the panel says the run will take a while.
        ESTIMATE: Object.freeze({ PER_PIXEL: 1.2e-7, CELL_FACTOR: 1.5e-6, CELL_POWER: 1.5, PER_DISPLAY_CELL: 3e-6, WARN_SECONDS: 60 }),
        // The settlement pin scales of the module's older default sets (in today's units), which
        // suit an earlier scale: a map whose tier styles still match one of them (at least MIN of
        // its tiers found) starts its runs with Use the default styles on
        OLDER_PIN_SCALES: Object.freeze([
            Object.freeze({ capital: 4, city: 3.4, largeTown: 2.8, town: 2.4, village: 2, castle: 2.8, fortifiedTown: 2.8, port: 2.4 }),
            Object.freeze({ capital: 1.6, city: 1.2, largeTown: 0.8, town: 2.4, village: 2, castle: 0.8, fortifiedTown: 0.8, port: 0.8 }),
        ]),
        OLDER_PIN_SCALES_MIN: 3,
        // A map with fewer land model cells than this covers too small an area for more than a few
        // realms and the larger settlements, which the panel says
        SMALL_WORLD_LAND_CELLS: 2000,
        // The light-hearted lines shown under the progress while a run works, each for QUIP_MS
        // before the next (see Generation)
        QUIP_MS: 2500,
        QUIPS: Object.freeze([
            "FILRODENSWMB.UI.GenerateQuipTools",
            "FILRODENSWMB.UI.GenerateQuipSeaLanes",
            "FILRODENSWMB.UI.GenerateQuipBorders",
            "FILRODENSWMB.UI.GenerateQuipSheep",
            "FILRODENSWMB.UI.GenerateQuipForests",
            "FILRODENSWMB.UI.GenerateQuipMarket",
            "FILRODENSWMB.UI.GenerateQuipHighRoad",
            "FILRODENSWMB.UI.GenerateQuipKings",
            "FILRODENSWMB.UI.GenerateQuipWalls",
            "FILRODENSWMB.UI.GenerateQuipHamlets",
            "FILRODENSWMB.UI.GenerateQuipTaxes",
            "FILRODENSWMB.UI.GenerateQuipAle",
            "FILRODENSWMB.UI.GenerateQuipAlliances",
            "FILRODENSWMB.UI.GenerateQuipInheritance",
            "FILRODENSWMB.UI.GenerateQuipBridge",
            "FILRODENSWMB.UI.GenerateQuipMercenaries",
            "FILRODENSWMB.UI.GenerateQuipOldRoads",
            "FILRODENSWMB.UI.GenerateQuipCathedral",
            "FILRODENSWMB.UI.GenerateQuipRaiders",
            "FILRODENSWMB.UI.GenerateQuipLighthouse",
        ]),
        // The world settings: multipliers of the model's own figures, 1 leaving them as they are.
        // density scales how many people the land feeds; urbanisation the share of them living in
        // towns; realmSpacing how far apart royal seats must be (more spacing, fewer realms);
        // fragmentation divides the power exponents, so above 1 a lord's wealth carries him less
        // far and the map breaks into more, smaller duchies and kingdoms.
        WORLD: Object.freeze({
            // 1 farms the best land about as densely as France before the Black Death (about 40
            // people per km²: PEAK_DENSITY x the era's development); 0.1 a thinly settled world
            density: Object.freeze({ min: 0.1, max: 4, default: 1 }),
            urbanisation: Object.freeze({ min: 0.25, max: 4, default: 1 }),
            realmSpacing: Object.freeze({ min: 0.4, max: 2.5, default: 1 }),
            fragmentation: Object.freeze({ min: 0.5, max: 2, default: 1 }),
        }),
        // What each built-in land biome means to the model. farming multiplies the climate's yield
        // of crops and herds (0: it feeds no one); cover is the share of farmland left after
        // clearing effort (forest below 1, so land near towns and roads gains when it is cleared);
        // travel the cost of crossing it off-road; and raiders how readily the people of land no
        // realm holds turn to raiding (land that feeds no one breeds no raiders). A custom biome
        // behaves as one of these (its "behaves like" choice, or the built-in biome the climate
        // would give there), or gives its own numbers (see BIOME_PROPERTIES).
        BIOMES: Object.freeze({
            SNOW: Object.freeze({ farming: 1, cover: 1, travel: 4, raiders: 1 }),
            TUNDRA: Object.freeze({ farming: 1, cover: 1, travel: 1.5, raiders: 1 }),
            TAIGA: Object.freeze({ farming: 1, cover: 0.8, travel: 1.8, raiders: 1 }),
            GRASSLAND: Object.freeze({ farming: 1, cover: 1, travel: 1, raiders: 1 }),
            DECIDUOUS_FOREST: Object.freeze({ farming: 1, cover: 0.95, travel: 1.4, raiders: 1 }),
            TEMPERATE_RAINFOREST: Object.freeze({ farming: 1, cover: 0.8, travel: 2, raiders: 1 }),
            TEMPERATE_DESERT: Object.freeze({ farming: 1, cover: 1, travel: 1.5, raiders: 1 }),
            TROPICAL_RAINFOREST: Object.freeze({ farming: 1, cover: 0.6, travel: 3, raiders: 1 }),
            SAVANNA: Object.freeze({ farming: 1, cover: 1, travel: 1, raiders: 1 }),
            SUBTROPICAL_DESERT: Object.freeze({ farming: 1, cover: 1, travel: 2, raiders: 1 }),
        }),
        // The properties a biome has for the model, in the order the custom biome dialogue lists
        // them: each built-in biome's are in BIOMES, and a custom biome may give its own numbers
        // (its `properties`, see ModelBiomes). `default` is the neutral value, used for a property
        // a custom biome's numbers leave out when it behaves like no built-in biome (a property
        // added after the biome was saved). min, max and step are the dialogue's fields'; cover is
        // never 0, since clearing divides by it. Later properties (an underground biome's food, a
        // biome's unfarmed land mix) are added to this list.
        BIOME_PROPERTIES: Object.freeze([
            Object.freeze({ key: "farming", min: 0, max: 3, step: 0.05, default: 1, label: "FILRODENSWMB.UI.BiomePropertyFarming", hint: "FILRODENSWMB.UI.BiomePropertyFarmingHint" }),
            Object.freeze({ key: "cover", min: 0.1, max: 1, step: 0.05, default: 1, label: "FILRODENSWMB.UI.BiomePropertyCover", hint: "FILRODENSWMB.UI.BiomePropertyCoverHint" }),
            Object.freeze({ key: "travel", min: 0.5, max: 6, step: 0.1, default: 1, label: "FILRODENSWMB.UI.BiomePropertyTravel", hint: "FILRODENSWMB.UI.BiomePropertyTravelHint" }),
            Object.freeze({ key: "raiders", min: 0, max: 3, step: 0.1, default: 1, label: "FILRODENSWMB.UI.BiomePropertyRaiders", hint: "FILRODENSWMB.UI.BiomePropertyRaidersHint" }),
        ]),
        // Stage 1, the base layer: what each model cell holds.
        VALUES: Object.freeze({
            // Rural people per km² on the best farmland; pasture feeds this share of it; fishing adds
            // this many per km² of a coastal cell's land (LEGACY_FISHING_DENSITY before revision 2,
            // see GeneratorRevision.rules), enough for open coasts to hold fishing towns
            PEAK_DENSITY: 60,
            PASTURE_SHARE: 0.2,
            FISHING_DENSITY: 30,
            LEGACY_FISHING_DENSITY: 8,
            // Crops: no harvest below the first temperature, full by the second, losing HOT_LOSS
            // towards the hottest (leached soils); moisture likewise, losing WET_LOSS when waterlogged
            CROP_TEMPERATURE: Object.freeze([0.25, 0.5]),
            CROP_HOT: Object.freeze([0.8, 1]),
            HOT_LOSS: 0.2,
            CROP_MOISTURE: Object.freeze([0.12, 0.42]),
            CROP_WET: Object.freeze([0.8, 1]),
            WET_LOSS: 0.3,
            PASTURE_TEMPERATURE: Object.freeze([0.12, 0.35]),
            PASTURE_MOISTURE: Object.freeze([0.04, 0.2]),
            // Land this close to a river or lake is watered at least to IRRIGATED_MOISTURE
            IRRIGATION_KM: 6,
            IRRIGATED_MOISTURE: 0.5,
            // Local relief (highest minus lowest land in a cell) at which farmland halves, and at
            // which overland travel costs twice as much
            RELIEF_HALF_M: 600,
            RELIEF_COST_M: 500,
            // Upstream river length at which a river carries boats
            NAVIGABLE_KM: 250,
            // Radius over which a coast's shelter (the share of land around it) is measured
            SHELTER_KM: 25,
            // A cell is land when at least this share of its pixels are; it is coastal when a
            // neighbour is more than COASTAL_SEA_SHARE sea
            LAND_SHARE: 0.5,
            COASTAL_SEA_SHARE: 0.5,
        }),
        // Travel over the cell graph: per km by sea or lake, and along a navigable river; the cost of
        // loading and unloading between land and water on an open coast, at a sheltered harbour or
        // river mouth (shelter at least SHELTERED), and at a town that already has quays; built
        // roads (relief only, no land cover) and established sea lanes cost these shares.
        TRAVEL: Object.freeze({
            SEA_COST: 0.2,
            RIVER_COST: 0.35,
            PORT_KM: 20,
            SHELTERED_PORT_KM: 8,
            SHELTERED: 0.6,
            TOWN_PORT_KM: 4,
            ROAD_FACTOR: 0.5,
            LANE_FACTOR: 0.6,
        }),
        // Ports, from revision 2 (see GeneratorRevision.rules). A land cell loads ships only when at
        // least WATER_SHARE of its own pixels are sea or lake, so trade walks overland to such a cell
        // and that cell becomes the port. A trade link that sails CALL_KM without landing puts in at
        // the best shore cell beside the lane it has passed since (a town's first, else the most
        // food), which takes CALL_SHARE of the link's volume as transfer: a port of call.
        PORTS: Object.freeze({
            WATER_SHARE: 0.02,
            CALL_KM: 150,
            CALL_SHARE: 0.25,
        }),
        // Peoples and realms' Underground section (U-surface): each setting absent until the user
        // sets it. Underground settlements then follows the cultures (on once one lives below),
        // Mines takes MINES. The run's case B (U2a; see Pipeline, RockCells, Mines), from the layers
        // prototype's Y2b as Ken signed it off:
        UNDERGROUND: Object.freeze({
            MINES: true,
            // Rock country as the underground run's cells (see RockCells): how well each rock class
            // suits delving (water, sedimentary, limestone, metamorphic, granite, volcanic,
            // alluvium); hill country from RELIEF_FROM to RELIEF_FULL metres of relief; a node from
            // MIN_SUIT; UNDER_DENSITY people a km² at full suitability; patches of rock country
            // within BRIDGE_KM joined; the built-in biome its cells behave as (bare rock)
            ROCK_CELLS: Object.freeze({
                ROCK_SUITS: Object.freeze([0, 0.15, 1, 0.8, 0.8, 0.5, 0]),
                RELIEF_FROM: 150,
                RELIEF_FULL: 900,
                MIN_SUIT: 0.2,
                UNDER_DENSITY: 10,
                LAND_COST: 1.5,
                BRIDGE_KM: 400,
                BEHAVES_AS: 6,
            }),
            // Each underground place's town before its gate takes SET_ASIDE of its people's food
            // from its surface cell; its gate aims for GATE_CLEAR_KM from every surface
            // settlement, its cell scanned every GATE_STEP pixels
            SET_ASIDE: 0.06,
            GATE_CLEAR_KM: 25,
            GATE_STEP: 3,
            // A medieval world's yearly demand (kg a person: metal ores, traded building stone, rock
            // salt; gems as one mine per GEMS_PEOPLE), fixed here, not a setting (U-surface plan, 2)
            DEMAND: Object.freeze({ ore: 3, stone: 2, salt: 3, GEMS_PEOPLE: 10_000_000 }),
            // Who works a deposit (see Mines): places within REACH_KM, mines of their own for
            // deposits of OWN_RICHNESS and up within ROUTE_KM of a route; a pairing's score is
            // richness + AFFINITY x mining affinity - NEAR x distance / reach + NOISE x (hash - 0.5),
            // a mine of its own OWN_PENALTY below; FEW + MORE x richness stopes, each
            // HOUSEHOLDS_PER_STOPE households and STOPE_TONNES a year
            MINE: Object.freeze({
                REACH_KM: 20,
                ROUTE_KM: 15,
                OWN_RICHNESS: 0.6,
                AFFINITY: 0.35,
                NEAR: 0.25,
                NOISE: 0.15,
                OWN_PENALTY: 0.15,
                FEW_STOPES: 3,
                MORE_STOPES: 21,
                HOUSEHOLDS_PER_STOPE: 12,
                STOPE_TONNES: 400,
            }),
            // Below ground, where a people living only below meets a people of both worlds, the
            // first spreads at SPREAD of the cost and the second blends in at BOTH_SHARE of its weight
            BELOW: Object.freeze({ SPREAD: 0.6, BOTH_SHARE: 0.5 }),
            // The underground places' tiers (0 city, 1 large town, 2 town) as pin style tiers
            TIERS: Object.freeze(["undergroundCity", "undergroundLargeTown", "undergroundTown"]),
        }),
        // An Underground map's own run (B3b, case A; Y8 as Ken signed it off at B3a): its cells (see
        // BandCells), the world's ages as a band takes them (EVENTS), its realms' rock, its places near
        // the surface and their gates, and its tiers
        BAND: Object.freeze({
            // The surface's best land feeds PEAK_DENSITY a km² at farming 1; a tunnel costs
            // TUNNEL_OVER_FLOOR a km against a cavern floor (Y2: 1.6 against 1.2); a floor's relief;
            // heat by depth (HEAT_AT_TOP at the datum, HEAT_PER_KM warmer a km deeper); the built-in
            // surface biome a cell behaves as for what the stages read by id; a cell is water when
            // WATER_SHARE of its open pixels are dark water, a landing keeps LANDING_SHARE dry; a
            // shore cell's shelter; each dark water's kind (1 lake, 2 the band's water)
            CELLS: Object.freeze({
                PEAK_DENSITY: 60,
                TUNNEL_OVER_FLOOR: 1.6 / 1.2,
                RELIEF_M: 120,
                HEAT_AT_TOP: 0.5,
                HEAT_PER_KM: 0.05,
                BEHAVES_AS: 6,
                WATER_SHARE: 0.5,
                LANDING_SHARE: 0.5,
                SHELTER: 0.8,
                WATER_KEYS: Object.freeze({ darkLake: 1, darkSea: 2, drowned: 2 }),
            }),
            // A realm below claims the rock within ROCK_REACH_KM of its open floor (Y2's claimRock)
            ROCK_REACH_KM: 60,
            // Whether each event kind of the world's ages reaches a band (Ken, b3-plan.md §10, 4): culture,
            // when its people lives below; below, when it lives only below; always; never; placed,
            // when its place lies within reach of the band's open floor through rock; held, when a
            // realm of the band holds its place (found by a pass without it first)
            EVENTS: Object.freeze({
                invasion: "below",
                arrival: "culture",
                migration: "below",
                colonisation: "below",
                plague: "always",
                famine: "never",
                disaster: "placed",
                collapse: "held",
                civilWar: "held",
                union: "held",
                tradeBoom: "always",
                tradeWar: "held",
            }),
            // The top band's places near the surface (b3-plan.md §1), each gated, its gate clear of
            // the Surface map's settlements and case B's gates by GATE_CLEAR_KM
            NEAR_SURFACE_SHARE: 0.12,
            GATE_CLEAR_KM: 25,
            // A place's pin stands on its cell's open floor within OPEN_RINGS pixels of its site
            OPEN_RINGS: 40,
            // The band's run's revision (RUN_REVISIONS.underground), and the Surface map's rules
            // (GENERATOR.REVISION) each of its revisions follows, so a later surface revision never
            // changes a band's run without its own
            REVISION: 1,
            SURFACE_RULES: Object.freeze({ 1: 3 }),
            // A band's roads are the run's routes across its cavern floors: a step along a tunnel is the
            // tunnel's own, so a road is cut there, and a piece shorter than MIN_ROAD_CELLS cells is left out
            MIN_ROAD_CELLS: 3,
        }),
        // The Aerial map's own run (Layers 4b, plan §1 and §8, question 6): the Surface map's run on
        // the Aerial map's terrain, with the world's ages as the sky takes them (EVENTS)
        SKY: Object.freeze({
            // Whether each event kind of the world's ages reaches the sky: culture, when its people
            // lives in the sky; only, when it lives only there; always; under, when its place lies
            // under an island; held, when a realm of the Aerial map holds its place (found by a
            // pass without it first)
            EVENTS: Object.freeze({
                invasion: "only",
                arrival: "culture",
                migration: "only",
                colonisation: "only",
                plague: "always",
                famine: "always",
                disaster: "under",
                collapse: "held",
                civilWar: "held",
                union: "held",
                tradeBoom: "always",
                tradeWar: "held",
            }),
            // The Aerial map's run's revision (RUN_REVISIONS.aerial), and the Surface map's rules
            // (GENERATOR.REVISION) each of its revisions follows, so a later surface revision never
            // changes the Aerial map's run without its own
            REVISION: 1,
            SURFACE_RULES: Object.freeze({ 1: 3 }),
            // The route style each transport and class takes on the Aerial map, where it differs
            // from the Surface map's (ROUTE_STYLES): its sea lanes are air lanes (ROUTES.SKY_STYLES)
            ROUTE_STYLES: Object.freeze({
                sea: Object.freeze({ trunk: "route-style-sky-lane", main: "route-style-sky-lane", minor: "route-style-minor-sky-lane" }),
            }),
        }),
        // Cultures. With the single default culture every culture effect is neutral.
        CULTURES: Object.freeze({
            DEFAULT: Object.freeze({ name: "", color: "#8a8a8a", nameBase: "Human Generic", openness: 0.5, density: 1, habitat: Object.freeze({}) }),
            // A map's culture's fields (the culture inspector's ranges): openness, density, the
            // relief track's top (in elevation units, about 2,500 m at METRES_PER_UNIT), and coast
            // and river affinity (-1 avoids, 1 seeks)
            FIELDS: Object.freeze({
                openness: Object.freeze({ min: 0, max: 1, default: 0.5 }),
                density: Object.freeze({ min: 0.25, max: 4, default: 1 }),
                relief: Object.freeze({ min: 0, max: 0.25 }),
                coast: Object.freeze({ min: -1, max: 1, default: 0 }),
                river: Object.freeze({ min: -1, max: 1, default: 0 }),
                // How readily its people open and work a deposit (U-surface): -1 shuns, 1 eager
                miningAffinity: Object.freeze({ min: -1, max: 1, default: 0 }),
            }),
            // Where a culture lived as saved before Lives (U-surface): on the surface, above and
            // below, or underground only; read as Lives' ticks (GeneratorSettings.livesOf). Absent
            // means surface, so a culture saved before reads as it did. Saved with cultures, so
            // they must never be renamed
            DWELLINGS: Object.freeze(["surface", "both", "underground"]),
            // Mining affinity read as a word (the culture inspector and the Cultures table): the
            // first whose `below` the value is under
            MINING_WORDS: Object.freeze([
                Object.freeze({ below: -0.55, word: "Shuns" }),
                Object.freeze({ below: -0.15, word: "Reluctant" }),
                Object.freeze({ below: 0.15, word: "Neutral" }),
                Object.freeze({ below: 0.55, word: "Keen" }),
                Object.freeze({ below: Infinity, word: "Eager" }),
            ]),
            // Where a culture's climate comes from (see CultureClimate): its chosen biomes, or
            // zones set by hand. Saved with cultures, so they must never be renamed
            CLIMATES: Object.freeze({ BIOMES: "biomes", ZONES: "zones" }),
            // The share of the map's land a culture's climate may take in before the culture
            // inspector warns that it does little
            CLIMATE_WIDE: 0.6,
            // The most cultures a map holds, and the most homelands each may have
            MAX: 24,
            MAX_HOMELANDS: 12,
            // The least a culture fits anywhere; a culture farming land that does not suit it
            // still reaches POP_FLOOR of its capacity
            FIT_FLOOR: 0.05,
            POP_FLOOR: 0.4,
            // Political cost x (1 + BARRIER x closedness) into another culture's land; trade
            // between different cultures keeps at least AFFINITY_FLOOR; border threat x (1 +
            // HOSTILITY x closedness); towns draw open cultures from further (URBAN_PULL)
            BARRIER: 3,
            // A culture spreading into a region the map gives other cultures pays its step cost x (1 +
            // REGION_BORDER x closedness) there (UC; see Cultures.regionCultures)
            REGION_BORDER: 3,
            AFFINITY_FLOOR: 0.1,
            HOSTILITY: 1,
            URBAN_PULL: 1.5,
            // Soft habitat bands ease to nothing over these widths outside their range
            SOFT: Object.freeze({ temperature: 0.12, moisture: 0.12, heightM: 500, reliefM: 250 }),
            // Coast and river affinity: seeking raises the fit by up to RAISE, avoiding lowers it
            // by up to LOWER where the feature is missing
            AFFINITY_RAISE: 0.5,
            AFFINITY_LOWER: 0.3,
            // Spreading through land of fit f costs x (1 + FIT_COST x (1 - f)); a culture fitting
            // little of the world spreads up to SPECIALIST_BONUS cheaper through what it does fit
            FIT_COST: 3,
            SPECIALIST_BONUS: 0.4,
            // Blend width between two fully open cultures (flat-km of extra travel); shares below
            // MIN_SHARE are dropped; auto-placed homelands are at least HOMELAND_SPACING_KM apart
            // (less on a small world: HOMELAND_SHARE of the side of each culture's share of the
            // land) and, where they can be, HOMELAND_EDGE_KM from the map's edges
            BLEND_KM: 250,
            MIN_SHARE: 0.02,
            HOMELAND_SPACING_KM: 500,
            HOMELAND_SHARE: 0.5,
            HOMELAND_EDGE_KM: 150,
            // A town's culture mix drops cultures below this share
            MIX_MIN_SHARE: 0.01,
        }),
        // Defined in the kernel's config (KERNEL_PARTS.USER_FIGURES), which reads it too
        USER_FIGURES: KERNEL_PARTS.USER_FIGURES,
        // Stage 2: population and central places. Tiers largest first: spacing and reach in flat-km,
        // the urban share of the catchment, and the least a town of the tier may hold.
        TOWNS: Object.freeze({
            MARSH_PENALTY: 0.45,
            // Malaria country: hot, wet, flat and low, worse beside rivers and lakes
            MARSH_TEMPERATURE: Object.freeze([0.7, 0.9]),
            MARSH_MOISTURE: Object.freeze([0.6, 0.85]),
            MARSH_RELIEF_M: Object.freeze([150, 400]),
            MARSH_HEIGHT_M: Object.freeze([200, 600]),
            MARSH_DRY_SHARE: 0.7,
            TIERS: Object.freeze([
                Object.freeze({ spacingKm: 320, reachKm: 320, urbanShare: 0.025, minPop: 15000 }),
                Object.freeze({ spacingKm: 130, reachKm: 130, urbanShare: 0.02, minPop: 4000 }),
                Object.freeze({ spacingKm: 55, reachKm: 55, urbanShare: 0.045, minPop: 1500 }),
            ]),
            // Weak towns are dropped half at a time, for at most this many passes
            PRUNE_PASSES: 6,
            // A town keeps its place if it reaches this share of its tier's minimum
            KEEP_SHARE: 0.8,
        }),
        // Stage 3: trade rounds. Gravity is popA x popB / max(cost, GRAVITY_FLOOR_KM)², each city
        // trading with its CITY_PARTNERS strongest partners (plus a spanning tree), each large town
        // with LARGE_PARTNERS within PARTNER_REACH_KM, each town with its nearest bigger place within
        // MARKET_REACH_KM. Trade supports townspeople equal to URBAN_SHARE of the population, spread
        // by score^EXPONENT, transfers at ports weighing PORT_WEIGHT; through trade feeds only towns
        // and junctions of JUNCTION_DEGREE or more routes; a trade town needs no town within
        // NEW_TOWN_GAP steps. In the final round a step through ground of security s costs
        // x (1 + DANGER x (1 - s)).
        TRADE: Object.freeze({
            ROUNDS: 2,
            CITY_PARTNERS: 4,
            LARGE_PARTNERS: 2,
            PARTNER_REACH_KM: 1200,
            MARKET_REACH_KM: 400,
            GRAVITY_FLOOR_KM: 60,
            URBAN_SHARE: 0.015,
            EXPONENT: 1.1,
            PORT_WEIGHT: 2,
            JUNCTION_DEGREE: 3,
            NEW_TOWN_GAP: 1,
            DANGER: 1,
        }),
        // Stage 4: counties (city and large-town seats, reach COUNTY_REACH_KM), duchies (city seats,
        // reach x tax^DUCHY_POWER) and kingdoms (the richest duchies at least KINGDOM_SPACING_KM
        // apart, reach KINGDOM_REACH_KM x tax^KINGDOM_POWER). Holding water costs SEA_HOLD x sailing
        // it plus CROSSING_KM per landing. A kingdom of fewer than MIN_KINGDOM_DUCHIES duchies is an
        // independent duchy; unclaimed pockets of up to ENCLAVE_MAX_CELLS join the county around them.
        REALMS: Object.freeze({
            TAX_SHARE: 0.1,
            SEA_HOLD: 4,
            CROSSING_KM: 40,
            COUNTY_REACH_KM: 220,
            DUCHY_POWER: 0.35,
            KINGDOM_POWER: 0.5,
            KINGDOM_SPACING_KM: 650,
            KINGDOM_REACH_KM: 900,
            MIN_KINGDOM_DUCHIES: 2,
            ENCLAVE_MAX_CELLS: 40,
        }),
        // Border danger felt on each side of a realm border: power x permeability x culture.
        BORDERS: Object.freeze({
            POWER_EXP: 0.6,
            POWER_FLOOR: 0.35,
            PERMEABILITY_FLOOR: 0.35,
            PERMEABILITY_MAX: 1.3,
            HOSTILITY_MAX: 2.5,
        }),
        // Stage 5, the feedback pass: security (threats fading over BORDER_KM from a realm border,
        // WILD_KM from unclaimed land that feeds at least WILD_HOSTS_PER_KM2, and SEA_RAID on an
        // exposed coast until shelter reaches RAID_SHELTER; protection fading over SEAT_KM from
        // royal and ducal seats), clearing (a town clears out to CLEAR_KM_PER_SQRT_POP x √pop, a
        // road at least ROAD_CLEAR), concentration into walled seats, fortified towns and castles.
        FEEDBACK: Object.freeze({
            BORDER_KM: 90,
            WILD_KM: 70,
            WILD_HOSTS_PER_KM2: 4,
            SEA_RAID: 0.35,
            RAID_SHELTER: 0.8,
            SEAT_KM: 160,
            ROYAL_PROTECTION: 1,
            DUCAL_PROTECTION: 0.6,
            // Searches stop at these multiples of the fading distances, where the effect is gone
            THREAT_REACH: 6,
            SEAT_REACH: 4,
            CLEAR_KM_PER_SQRT_POP: 0.25,
            CLEAR_REACH: 2,
            ROAD_CLEAR: 0.5,
            CONCENTRATION: 0.6,
            FORTIFIED_BELOW: 0.75,
            CASTLE_SPACING_KM: 120,
            CASTLE_SECURITY: 0.85,
            CASTLE_TRAFFIC_RANK: 0.5,
            CASTLE_PASS_RELIEF_M: 400,
            CASTLE_BORDER_KM: 30,
            CASTLE_SCORE: 1.5,
        }),
        // Influences (see Influences): a value painted on the map's land with a brush, from
        // -LEVELS to LEVELS (0 is none; LEVELS for the most), so a feathered stroke fades into the
        // land round it. A value v (as a share of LEVELS, -1 to 1) stands for the factor
        // MAX_FACTOR to the power v: food capacity multiplies what the land feeds by it (above 0
        // more, below less); security above 0 (safer) divides the strife felt there by it, below 0
        // (more dangerous) multiplies it. A more dangerous value also makes the painted land a
        // source of threat, DANGER_THREAT at the most dangerous and in proportion above it, fading
        // with distance as unclaimed wild land's does (FEEDBACK.WILD_KM), since scaling the strife
        // alone does nothing where nothing threatens (a heartland by its seat). BRUSH holds the
        // Influences bar's strength (the share of LEVELS one stroke adds at the brush's core) and
        // feather (the solid share of its radius, as the terrain brush's), with their ranges.
        INFLUENCES: Object.freeze({
            KINDS: Object.freeze(["capacity", "security"]),
            LEVELS: 100,
            MAX_FACTOR: 3.375,
            DANGER_THREAT: 1,
            BRUSH: Object.freeze({
                STRENGTH: Object.freeze({ MIN: 0.05, MAX: 1, STEP: 0.05, DEFAULT: 0.25 }),
                FEATHER: Object.freeze({ MIN: 0, MAX: 0.9, STEP: 0.1, DEFAULT: 0.4 }),
            }),
        }),
        // Generated routes are classed by traffic: the busiest TRUNK_SHARE of their steps trunk,
        // up to MAIN_SHARE main, the rest minor.
        ROUTES: Object.freeze({ TRUNK_SHARE: 0.08, MAIN_SHARE: 0.33 }),
        // Defined in the kernel's config (KERNEL_PARTS.NAME_RETRIES), which reads it too
        NAME_RETRIES: KERNEL_PARTS.NAME_RETRIES,
        CASTLE_WORDS: Object.freeze(["castle", "keep", "hold", "tower"]),
        // Writing a run onto the map (see Materialise). COLOUR_RINGS: realms within this many model
        // cell steps of each other take different fill colours, so realms parted by a thin strip of
        // unclaimed land still differ. SNAP_CELLS: how far (in display cells) a route waypoint may
        // move to reach ground its transport can stand on (a road's cell on the shore, a sea lane's
        // last cell beside its port). LEG_STRETCH: a leg's search stops beyond this many times the
        // straight distance's least cost, and the leg is drawn straight (an unreachable leg would
        // otherwise search the whole landmass).
        MATERIALISE: Object.freeze({ COLOUR_RINGS: 2, SNAP_CELLS: 40, LEG_STRETCH: 40 }),
        // The pin style tier each kind of generated place takes (see PINS.DEFAULT_STYLES' tier keys)
        // and the route style each transport and class takes (see ROUTES.DEFAULT_STYLES' ids).
        // Pins below LABELLED_TIERS were given a hidden label by runs before names followed the
        // detail level (see NameLevels, which shows them again once).
        PIN_TIERS: Object.freeze({ capital: "capital", city: "city", largeTown: "largeTown", town: "town", marketTown: "marketTown", largeVillage: "largeVillage", village: "village", castle: "castle", fortifiedTown: "fortifiedTown", port: "port", ruinedCapital: "ruinedCapital", ruinedCity: "ruinedCity", ruinedLargeTown: "ruinedLargeTown", ruinedTown: "ruinedTown", abandonedCastle: "abandonedCastle", undergroundCity: "undergroundCity", undergroundLargeTown: "undergroundLargeTown", undergroundTown: "undergroundTown", mine: "mine" }),
        LABELLED_TIERS: Object.freeze(["capital", "city"]),
        // The label style each political level's generated regions take (see LABELS.DEFAULT_STYLES)
        REGION_LABEL_STYLES: Object.freeze({ realm: "label-style-realm", duchy: "label-style-duchy", county: "label-style-county" }),
        ROUTE_STYLES: Object.freeze({
            road: Object.freeze({ trunk: "route-style-trunk-road", main: "route-style-main-road", minor: "route-style-minor-road" }),
            sea: Object.freeze({ trunk: "route-style-sea-lane", main: "route-style-sea-lane", minor: "route-style-minor-sea-lane" }),
            river: Object.freeze({ trunk: "route-style-river-trade", main: "route-style-river-trade", minor: "route-style-minor-river-trade" }),
            // The roads of the age before that carry nothing now
            old: Object.freeze({ trunk: "route-style-old-road", main: "route-style-old-road", minor: "route-style-old-road" }),
            // Regional in-fill's lanes (see Infill)
            lane: Object.freeze({ trunk: "route-style-lane", main: "route-style-lane", minor: "route-style-lane" }),
        }),
        // The run's stages in order, each with its share of the run's time (for the progress bar)
        STAGES: Object.freeze([
            Object.freeze({ id: "values", weight: 4 }),
            // The underground run (U-surface's case B), when there is one: its own stages, reported as one
            Object.freeze({ id: "underground", weight: 6 }),
            Object.freeze({ id: "cultures", weight: 1 }),
            Object.freeze({ id: "towns", weight: 6 }),
            Object.freeze({ id: "trade", weight: 40 }),
            Object.freeze({ id: "realms", weight: 2 }),
            Object.freeze({ id: "feedback", weight: 2 }),
            Object.freeze({ id: "finalTrade", weight: 20 }),
            Object.freeze({ id: "finalRealms", weight: 2 }),
            Object.freeze({ id: "names", weight: 1 }),
        ]),
    },
    ENTITY_CONFIG: {
        decoration: { stateKey: "mapDecorations", activeKey: null, triggersTerrain: false },
        // `smoothed: true` marks entities StudioCanvas always renders as a Catmull-Rom curve
        // (see #getSplinePoints and CatmullRom), so node-insertion hit-testing must test against
        // that curve too rather than the straight chords between control points.
        // Entities with a `toolCategory` are edited node by node in that tool; routes and regions
        // live on the display mesh and have no nodes (routes keep an entry for deletion only).
        fault: { stateKey: "tectonicFaults", activeKey: "activeFaultId", triggersTerrain: true, toolCategory: "features", smoothed: true },
        label: { stateKey: "mapLabels", activeKey: null, triggersTerrain: false },
        pin: { stateKey: "mapPins", activeKey: null, triggersTerrain: false },
        river: { stateKey: "manualRivers", activeKey: "activeRiverId", triggersTerrain: true, toolCategory: "features", smoothed: true },
        route: { stateKey: "mapRoutes", activeKey: "activeRouteId", triggersTerrain: false },
    },
};
