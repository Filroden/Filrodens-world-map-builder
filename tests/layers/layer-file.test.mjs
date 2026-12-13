// What every layer map's file holds alike (FA4b, LayerFile): the version rule (newer and unreadable
// refused), the header read safely (a blob's hash, a date, a seed), the kernel's shared hash and
// date checks, and a left-out map's file carried as it came, whatever its shape, its card checked.
import assert from "node:assert/strict";
import { test } from "node:test";
import { Sanitize } from "../../src/kernel/data/Sanitize.js";
import { LayerFile } from "../../src/studios/world/layers/LayerFile.js";

const HASH = "a".repeat(32);

test("the version rule: this version and older read, newer refused with its version, anything else unreadable", () => {
    assert.equal(LayerFile.refusal({ version: 1 }, 1), null);
    assert.equal(LayerFile.refusal({ version: 1 }, 2), null);
    assert.deepEqual(LayerFile.refusal({ version: 3 }, 2), { refused: "newer", version: 3 });
    for (const raw of [null, undefined, "damaged", 7, [], {}, { version: 0 }, { version: "1" }, { version: 1.5 }]) assert.deepEqual(LayerFile.refusal(raw, 1), { refused: "unreadable" }, JSON.stringify(raw));
});

test("the header read safely: a blob's hash, a date and a trimmed seed, or none", () => {
    assert.deepEqual(LayerFile.header({ madeFrom: HASH, madeAt: "2026-12-11T10:00:00.000Z", seed: "  stone  " }), { madeFrom: HASH, madeAt: "2026-12-11T10:00:00.000Z", seed: "stone" });
    assert.deepEqual(LayerFile.header({ madeFrom: "not a hash", madeAt: "yesterday-ish", seed: 4 }), { madeFrom: null, madeAt: null, seed: "" });
    assert.deepEqual(LayerFile.header(null), { madeFrom: null, madeAt: null, seed: "" });
    assert.equal(LayerFile.seed("x".repeat(500)).length, LayerFile.MAX_SEED);
});

test("the kernel's shared checks: a hash is 32 hex digits, a date one the browser reads", () => {
    assert.ok(Sanitize.isHash(HASH));
    for (const value of [null, "", HASH.slice(1), `${HASH}0`, "g".repeat(64), 12]) assert.ok(!Sanitize.isHash(value));
    assert.equal(Sanitize.date("2026-12-11"), "2026-12-11");
    for (const value of [null, "", "not a date", 20261211, "2".repeat(500)]) assert.equal(Sanitize.date(value), null);
});

test("a left-out map's file carried as it came, of any shape; its card checked, without what its world held", () => {
    for (const file of [{ version: 99, rock: [1, 2] }, "damaged", 7, [1, 2]]) {
        const entry = { file, card: { madeFrom: HASH, revision: 4, savedAt: "2026-12-11", states: ["stale"], offers: [] }, carried: true };
        const packed = JSON.parse(JSON.stringify(LayerFile.pack(entry)));
        const unpacked = LayerFile.unpack(packed);
        assert.equal(unpacked.carried, true);
        const kept = LayerFile.carried(unpacked);
        assert.deepEqual(kept.file, file);
        assert.equal(kept.card.madeFrom, HASH);
        for (const field of ["revision", "savedAt", "states", "offers"]) assert.ok(!(field in kept.card), field);
    }
    assert.equal(LayerFile.carried({ file: null, carried: true }), null);
    assert.equal(LayerFile.carried({ file: { version: 1 } }), null);
    assert.deepEqual(LayerFile.unpack({ version: 1 }), { file: { version: 1 } });
});

// FA4d: every layer map's own Cartography (its scale bar and border, its decorations), checked by
// the Surface map's rules, kept by the Geology and Underground maps' files only when they have some
const { GeologyFile } = await import("../../src/studios/world/layers/GeologyFile.js");
const { UndergroundFile } = await import("../../src/studios/world/layers/UndergroundFile.js");

const COMPASS = { id: "compass000000001", type: "decoration", kind: "compass", name: "Compass", x: 40, y: 50, rotation: 15, scale: 1, opacity: 1, visibility: "all" };
const SETTINGS = { scaleEnable: true, scaleMatchWorld: true, scaleInterval: 120, scaleValue: 1, scaleMajorTicks: 5, scaleMinorTicks: 2, scaleX: 60, scaleY: 700, borderEnable: true, borderStyle: "double", borderColor: "#336699" };

test("a layer map's Cartography read by the Surface map's rules: its settings, its decorations, each that isn't one left out (FA4d)", () => {
    assert.deepEqual(LayerFile.cartography(SETTINGS), SETTINGS);
    // A field that isn't what it should be is dropped; the bar's old units are the Surface map's alone
    assert.deepEqual(LayerFile.cartography({ scaleEnable: "yes", borderStyle: "wavy", borderColor: "#123456", scaleUnits: "miles" }), { borderColor: "#123456" });
    for (const raw of [null, undefined, "damaged", 7, [], {}]) assert.equal(LayerFile.cartography(raw), null, JSON.stringify(raw));
    const image = { id: "image00000000001", type: "decoration", name: "Seal", src: "worlds/aethoria/seal.webp", x: 1, y: 2, rotation: 0, scale: 1 };
    assert.deepEqual(
        LayerFile.decorations([COMPASS, image, { ...COMPASS }, { id: "no", kind: "compass" }, { id: "neither000000001", name: "Nothing", x: 1, y: 1 }, "damaged", null]).map((decoration) => decoration.id),
        [COMPASS.id, image.id],
        "one of each id; none without an id of its own or a place, or that is neither drawn nor an image",
    );
    assert.deepEqual(LayerFile.decorations("damaged"), []);
    assert.deepEqual(LayerFile.cartographyOf({}), {}, "a file saved before them has neither");
    assert.deepEqual(LayerFile.cartographyOf({ cartography: SETTINGS, decorations: [] }), { cartography: SETTINGS });
});

test("the Geology and Underground maps' files keep their Cartography, written and read back; a file without any keeps none (FA4d)", () => {
    const geology = { ...GeologyFile.create({ madeFrom: HASH, seed: "P0JBVA" }), cartography: SETTINGS, decorations: [COMPASS] };
    const writtenGeology = JSON.parse(JSON.stringify(GeologyFile.write(geology)));
    assert.deepEqual(writtenGeology.cartography, SETTINGS);
    assert.deepEqual(writtenGeology.decorations.map((decoration) => decoration.id), [COMPASS.id]);
    assert.equal("cartography" in GeologyFile.write(GeologyFile.create({ madeFrom: HASH, seed: "P0JBVA" })), false);
    const underground = { ...UndergroundFile.create({ number: 1, seed: "P0JBVA-1", band: { top: 0.5, bottom: 2 } }), cartography: SETTINGS, decorations: [COMPASS] };
    const writtenUnderground = JSON.parse(JSON.stringify(UndergroundFile.write(underground)));
    assert.deepEqual(UndergroundFile.read(writtenUnderground).cartography, SETTINGS);
    assert.deepEqual(UndergroundFile.read(writtenUnderground).decorations.map((decoration) => decoration.id), [COMPASS.id]);
    assert.equal("decorations" in UndergroundFile.create({ number: 1, seed: "s", band: { top: 0.5, bottom: 2 } }), false);
});
