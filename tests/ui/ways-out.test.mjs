// A settlement's ways out (B3c; see WaysOut): the links standing in a settlement's place, by the
// one rule both maps' drawing, the pin's inspector and Inspect read: its gate (`link.place`), a
// link in its cavern below, or a link whose icon overlaps the pin's on either map; drawn as badges
// on the pin's shoulder while they overlap, not with the Links tool open; and, on a map whose kind
// gives links a detail level (an Underground map), any other link left out below that level.
import assert from "node:assert/strict";
import { test } from "node:test";

const { installPlatform, platform } = await import("../../src/platform/index.js");
installPlatform({ ...platform, i18n: { localize: (key) => key, format: (key, data) => `${key} ${JSON.stringify(data ?? {})}`, lang: "en" } });
const { FILRODENSWMB } = await import("../../src/config.js");
const { WaysOut } = await import("../../src/studios/world/app/WaysOut.js");
const { WorldLinks } = await import("../../src/studios/world/app/WorldLinks.js");

const BADGE = FILRODENSWMB.LINKS.BADGE;
const LOOK = FILRODENSWMB.LINKS.LOOK;
const WIDTH = 400;
const HEIGHT = 300;

/** A town at (100, 100) and a ruin at (300, 100), each the run's (a tier of its own). */
const town = () => ({ id: "town", name: "Stonehall", icon: "castle", x: 100, y: 100, visibility: "all", generated: { tier: "town", cavern: "c1" } });
const ruin = () => ({ id: "ruin", name: "Old hall", icon: "castle", x: 300, y: 100, visibility: "all", generated: { tier: "ruin" } });

/** A link from the Surface map ("S") to the band ("U") at a map point (the frame is the root's here). */
const link = (id, x, y, extra = {}) => ({ id, kind: "caveMouth", upper: "S", lower: "U", x, y, name: id, ...extra });

/**
 * A stand-in studio on a map: its pins and links, the band's mask (cavern "c1" over the left half,
 * rock elsewhere), the detail level and what the kind registers.
 */
function studio({ mapType = "underground", pins = [town(), ruin()], links = [], detailLevel = 4, shown = true } = {}) {
    const mask = new Int32Array(WIDTH * HEIGHT).fill(-1);
    for (let y = 0; y < HEIGHT; y++) mask.fill(0, y * WIDTH, y * WIDTH + WIDTH / 2);
    const band = { id: "U", exists: true, mask, frame: () => ({ width: WIDTH, height: HEIGHT }), network: { nodes: [{ record: { id: "c1" } }] }, names: { short: "The Deeps" } };
    return {
        mapType,
        mapWidth: WIDTH,
        mapHeight: HEIGHT,
        mapPins: pins,
        worldLinks: links,
        surfaceMade: true,
        surfaceDocument: { id: "S" },
        undergroundShown: mapType === "underground" ? band : null,
        underground: { find: (id) => (id === "U" ? band : null), made: [band] },
        uiState: { detailLevel, customPinStyles: [] },
        canvasEngine: { symbolSizeScale: 1, linkSize: (scale) => 20 * scale, isLayerShown: (id) => id !== "infrastructure" || shown, isDrawn: (visibility) => visibility !== "none" },
        definition: { mapKindFor: (type) => (type === "underground" ? { links: { detailLevel: FILRODENSWMB.LINKS.DETAIL_LEVEL } } : {}) },
    };
}

/** Each link's point as LinkTool.refresh gives them. */
const points = (app) => WorldLinks.all(app).map((each) => ({ id: each.id, link: each, ...WorldLinks.toMap(app, each) }));

test("a settlement's ways out below: its gate wherever it is, a link in its cavern, one overlapping it; never a ruin's, nor one in rock away from it", () => {
    const links = [link("gate", 380, 280, { place: "town" }), link("cavern", 150, 250), link("beside", 104, 98), link("rock", 350, 250)];
    const app = studio({ links });
    assert.deepEqual(
        WaysOut.of(app, app.mapPins[0]).map((each) => each.id),
        ["beside", "cavern", "gate"],
        "nearest first",
    );
    assert.deepEqual(WaysOut.of(app, app.mapPins[1]), [], "a ruin is no settlement");
    // Its rows: the link's name, where it leads, and Go to the other end's words
    const [row] = WaysOut.rows(app, app.mapPins[0]);
    assert.equal(row.id, "beside");
    assert.match(row.goLabel, /LinkGoToOtherEndNamed/);
    assert.match(row.line, /LinkSurfaceMap/);
});

test("on the Surface map a hand-placed cave mouth beside a town is its way out, by overlap alone", () => {
    const pins = [{ ...town(), generated: { tier: "town" } }];
    const app = studio({ mapType: "surface", pins, links: [link("beside", 106, 104), link("away", 200, 200)] });
    assert.deepEqual(WaysOut.of(app, pins[0]).map((each) => each.id), ["beside"]);
});

test("a way out overlapping its settlement is a badge on the pin's shoulder; apart, at its own point; none with the Links tool open", () => {
    const links = [link("beside", 104, 98), link("second", 98, 103), link("cavern", 150, 250)];
    const app = studio({ links });
    const placed = WaysOut.placed(app, points(app));
    const first = placed.get("beside");
    const second = placed.get("second");
    assert.ok(first && second, "both overlapping links are badges");
    assert.equal(first.pin.id, "town");
    assert.equal(first.scale, LOOK.SCALE * BADGE.SCALE);
    assert.ok(first.x > 100 && first.y < 100, "the first top right of the pin");
    assert.notDeepEqual([first.x, first.y], [second.x, second.y], "the next further round");
    assert.equal(placed.get("cavern"), null, "a way out apart from its pin at its own point");
    const open = WaysOut.placed(app, points(app), { badges: false });
    assert.deepEqual([...open.values()], [null, null, null], "the Links tool open: every link at its point");
    // Its pin hidden (Show's Routes and pins off): no badge
    const hidden = studio({ links, shown: false });
    assert.equal(WaysOut.placed(hidden, points(hidden)).get("beside"), null);
});

test("below, a link that is no drawn settlement's way out shows from the links' detail level; on the Surface map at every level", () => {
    const links = [link("beside", 104, 98), link("rock", 350, 250)];
    // A city shows at every level, a town from level 2 (PINS.DEFAULT_STYLES)
    const city = { ...town(), generated: { tier: "city", cavern: "c1" } };
    const low = studio({ links, pins: [city], detailLevel: FILRODENSWMB.LINKS.DETAIL_LEVEL - 1 });
    const placed = WaysOut.placed(low, points(low));
    assert.ok(placed.has("beside"), "a way out shows with its settlement");
    assert.equal(placed.has("rock"), false, "any other left out below its level");
    const hidden = studio({ links, detailLevel: FILRODENSWMB.LINKS.DETAIL_LEVEL - 1 });
    assert.equal(WaysOut.placed(hidden, points(hidden)).has("beside"), false, "a town's way out hidden with its town");
    const at = studio({ links, detailLevel: FILRODENSWMB.LINKS.DETAIL_LEVEL });
    assert.ok(WaysOut.placed(at, points(at)).has("rock"));
    const surface = studio({ mapType: "surface", links, detailLevel: 0 });
    assert.ok(WaysOut.placed(surface, points(surface)).has("rock"), "no links' level on the Surface map");
});
