// The backup and the portable map file: MapPackage carries a map's images and custom pin icons out
// (embedded, packaged by hash, or not at all) and brings them back in, the host's way; Backup packs
// every map into a zip and reads one back, refusing a zip shaped to do harm (an entry whose name
// climbs out of its folder, an entry that unpacks a thousand times its size, too many entries) and
// anything that is not a backup. Raster images are decoded with a stand-in here (Node has no
// createImageBitmap); SVG cleaning is checked in a browser by svg-clean.test.mjs.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const { FILRODENSWMB } = await import("../../src/config.js");
const { Backup } = await import("../../src/studios/world/data/Backup.js");
const { MapPackage } = await import("../../src/studios/world/data/MapPackage.js");
const { MapImport } = await import("../../src/studios/world/data/MapImport.js");
const { ImageCheck } = await import("../../src/kernel/data/ImageCheck.js");
const { ImportRefusal } = await import("../../src/kernel/data/Sanitize.js");
const { zipSync, strToU8 } = await import("../../vendor/fflate/fflate.js");

const refusedFor = (reason) => (error) => error instanceof ImportRefusal && error.reason === reason;
const CHECK = { decode: async () => ({ width: 4, height: 4, close() {} }) };

/** A tiny "PNG": the signature and a marker byte, which the stand-in decoder accepts. */
const png = (marker) => new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, marker]);
const dataUrl = (bytes) => ImageCheck.toDataUrl(bytes, "png");

/** A small saved map with a decoration, a reference image and pins on a custom icon. */
function savedMap({ id = "mapAAAAAAAAAAAAA", decoration = "worlds/w/deco.png", reference = "worlds/w/ref.png" } = {}) {
    const base = JSON.parse(readFileSync(new URL("./fixtures/fwmb_eldoria.json", import.meta.url), "utf8"));
    return {
        ...base,
        mapDecorations: [{ id: "decoAAAAAAAAAAAA", type: "decoration", name: "Rose", src: decoration, x: 1, y: 1, rotation: 0, scale: 1, visibility: "all" }],
        reference: { src: reference, alpha: 0.4, scale: 2, x: 10, y: 20 },
        mapPins: [{ id: "pinAAAAAAAAAAAAA", name: "Harbour", icon: "iconOldAAAAAAAAA", x: 5, y: 5, visibility: "all" }],
        customPinStyles: [{ id: "pinStyleAAAAAAAA", name: "Port", icon: "iconOldAAAAAAAAA", scale: 1, color: "#ffffff" }],
        parentId: null,
        _id: id,
    };
}

/** A host's images by path, for `read`; and a host that keeps images by remembering them. */
function host() {
    const files = new Map([
        ["worlds/w/deco.png", png(1)],
        ["worlds/w/ref.png", png(2)],
        ["worlds/w/icon.png", png(3)],
    ]);
    const kept = [];
    const icons = [{ id: "iconOldAAAAAAAAA", name: "Anchor", path: "worlds/w/icon.png" }];
    return {
        files,
        kept,
        icons,
        read: async (src) => (src.startsWith("data:") ? ImageCheck.dataUrlBytes(src) : (files.get(src) ?? null)),
        keep: async (bytes, type, hash) => {
            kept.push(hash);
            return `worlds/other/fwmb-assets/${hash}.png`;
        },
        registry: {
            entries: [],
            list() {
                return this.entries;
            },
            async add(entry) {
                const added = { id: `iconNew${this.entries.length}AAAAAAAA`.slice(0, 16), ...entry };
                this.entries.push(added);
                return added;
            },
        },
    };
}

// ------------------------------------------------------------------ MapPackage

test("embed carries every image in the file; resolve stores each the host's way and moves pins to the icon it adds", async () => {
    const from = host();
    const map = savedMap();
    const { file, missing } = await MapPackage.prepare({ mapData: map, name: "Harbour", icons: from.icons, mode: "embed", read: from.read });
    assert.equal(missing, 0);
    assert.ok(file.mapDecorations[0].src.startsWith("data:image/png;base64,"));
    assert.ok(file.reference.src.startsWith("data:image/png;base64,"));
    assert.deepEqual(file.pinIcons.map((icon) => [icon.id, icon.name, icon.src.slice(0, 22)]), [["iconOldAAAAAAAAA", "Anchor", "data:image/png;base64,"]]);
    assert.equal(map.mapDecorations[0].src, "worlds/w/deco.png", "the saved map is left as it was");

    const to = host();
    const { mapData, pinIcons, name } = MapImport.read(JSON.parse(JSON.stringify(file)));
    assert.equal(name, "Harbour");
    const result = await MapPackage.resolve({ mapData, pinIcons, keep: to.keep, icons: to.registry, check: CHECK });
    assert.equal(result.missing, 0);
    assert.match(mapData.mapDecorations[0].src, /^worlds\/other\/fwmb-assets\/[0-9a-f]{32}\.png$/);
    assert.match(mapData.reference.src, /^worlds\/other\/fwmb-assets\/[0-9a-f]{32}\.png$/);
    assert.deepEqual({ alpha: mapData.reference.alpha, scale: mapData.reference.scale, x: mapData.reference.x }, { alpha: 0.4, scale: 2, x: 10 });
    assert.equal(to.registry.entries.length, 1);
    assert.equal(mapData.mapPins[0].icon, to.registry.entries[0].id);
    assert.equal(mapData.customPinStyles[0].icon, to.registry.entries[0].id);

    // The same icon arriving again is matched to the one already added, by its stored image
    const again = MapImport.read(JSON.parse(JSON.stringify(file)));
    await MapPackage.resolve({ mapData: again.mapData, pinIcons: again.pinIcons, keep: to.keep, icons: to.registry, check: CHECK });
    assert.equal(to.registry.entries.length, 1);
    assert.equal(again.mapData.mapPins[0].icon, to.registry.entries[0].id);
});

test("an image that cannot be read or fails its check is left out and counted, and its decoration goes", async () => {
    const from = host();
    from.files.delete("worlds/w/deco.png");
    const { file, missing } = await MapPackage.prepare({ mapData: savedMap(), icons: from.icons, mode: "embed", read: from.read });
    assert.equal(missing, 1);
    assert.ok(!("src" in file.mapDecorations[0]));

    file.reference.src = `data:image/png;base64,${Buffer.from("<html>not an image</html>").toString("base64")}`;
    const to = host();
    const { mapData, pinIcons } = MapImport.read(JSON.parse(JSON.stringify(file)));
    const result = await MapPackage.resolve({ mapData, pinIcons, keep: to.keep, icons: to.registry, check: CHECK });
    assert.equal(result.missing, 2);
    assert.deepEqual(mapData.mapDecorations, []);
    assert.equal(mapData.reference, null);
});

test("a decoration the module draws has no image: every mode carries it as it is, and bringing it in keeps it and counts nothing missing", async () => {
    const compass = { id: "roseAAAAAAAAAAAA", type: "decoration", kind: "compass", name: "Compass rose", design: "classic", size: 144, x: 1700, y: 1250, rotation: 0, scale: 1, visibility: "all", colors: { ...FILRODENSWMB.DECORATIONS.SCHEMES.parchment }, fontFamily: "Cinzel", bold: true };
    for (const mode of ["embed", "assets", "keep"]) {
        const from = host();
        const map = savedMap();
        map.mapDecorations.push(structuredClone(compass));
        const { file, missing } = await MapPackage.prepare({ mapData: map, icons: from.icons, mode, read: from.read });
        assert.equal(missing, 0, `${mode}: nothing missing`);
        assert.deepEqual(file.mapDecorations[1], compass, `${mode}: written as it is`);

        const to = host();
        const { mapData, pinIcons } = MapImport.read(JSON.parse(JSON.stringify(file)));
        const result = await MapPackage.resolve({ mapData, pinIcons, assetBytes: () => png(1), keep: to.keep, icons: to.registry, check: CHECK });
        assert.equal(result.missing, 0, `${mode}: the compass is not a missing image`);
        assert.deepEqual(mapData.mapDecorations.find((decoration) => decoration.kind === "compass"), compass, `${mode}: brought in whole`);
    }
});

test("keep (Maps only) carries no images: paths stay, embedded images go", async () => {
    const from = host();
    const map = savedMap({ decoration: dataUrl(png(9)) });
    const { file, missing } = await MapPackage.prepare({ mapData: map, icons: from.icons, mode: "keep" });
    assert.equal(missing, 1);
    assert.ok(!("src" in file.mapDecorations[0]));
    assert.equal(file.reference.src, "worlds/w/ref.png");
    assert.equal(file.pinIcons[0].src, "worlds/w/icon.png");
});

test("a layer map's image decorations (Layers 2.5c) go the Surface map's way: embedded, packaged once or kept as paths, and back; a drawn one as it is", async () => {
    const { UndergroundFile } = await import("../../src/studios/world/layers/UndergroundFile.js");
    const image = { id: "decoAAAAAAAAAAAA", type: "decoration", name: "Rose", src: "worlds/w/deco.png", x: 40, y: 40, rotation: 0, scale: 1, opacity: 1, visibility: "all" };
    const lost = { ...image, id: "decoBBBBBBBBBBBB", src: "worlds/w/gone.png" };
    const compass = { id: "compass000000001", type: "decoration", kind: "compass", name: "Compass", x: 40, y: 40, rotation: 0, scale: 1, opacity: 1, visibility: "all" };
    const layer = () => UndergroundFile.write({ ...UndergroundFile.create({ number: 1, name: "the Deeps", seed: "s-1", band: { top: 0.5, bottom: 2 } }), decorations: [image, compass, lost] });
    const surface = savedMap();
    for (const [mode, src] of [["embed", /^data:image\/png;base64,/], ["assets", /^fwmb-asset:[0-9a-f]{32}$/], ["keep", /^worlds\/w\/deco\.png$/]]) {
        const from = host();
        const assets = new Map();
        await MapPackage.prepare({ mapData: surface, icons: [], mode, read: from.read, assets });
        const packaged = assets.size;
        const file = layer();
        const out = await MapPackage.prepareLayer({ file, mode, read: from.read, assets });
        assert.equal(file.decorations[0].src, "worlds/w/deco.png", "the saved file is left as it was");
        assert.match(out.file.decorations[0].src, src, mode);
        assert.deepEqual(out.file.decorations[1], file.decorations[1], `${mode}: the drawn one as it is`);
        assert.equal(out.missing, mode === "keep" ? 0 : 1, `${mode}: the image that can't be read is counted`);
        assert.equal(assets.size, packaged, `${mode}: the Surface map's image packaged once`);

        const to = host();
        const back = await MapPackage.resolveLayer({ file: JSON.parse(JSON.stringify(out.file)), assetBytes: (hash) => assets.get(hash)?.bytes ?? null, keep: to.keep, check: CHECK });
        const checked = UndergroundFile.read(back.file);
        assert.deepEqual(checked.decorations.map((decoration) => decoration.id), mode === "keep" ? [image.id, compass.id, lost.id] : [image.id, compass.id], mode);
        assert.match(checked.decorations[0].src, mode === "keep" ? src : /^worlds\/other\/fwmb-assets\/[0-9a-f]{32}\.png$/, `${mode}: stored the host's way`);
        assert.equal(back.missing, mode === "keep" ? 0 : 1, `${mode}: and the lost one counted on arrival`);
    }
    // Embedded images don't travel in "Maps only"
    const embedded = await MapPackage.prepareLayer({ file: { decorations: [{ ...image, src: dataUrl(png(9)) }] }, mode: "keep" });
    assert.deepEqual([embedded.missing, "src" in embedded.file.decorations[0]], [1, false]);
});

test("input safety: a layer map's arriving decorations are checked before any image of theirs is read or stored (Layers 2.5c)", async () => {
    const to = host();
    const good = { id: "decoAAAAAAAAAAAA", type: "decoration", name: "Rose", x: 1, y: 1, rotation: 0, scale: 1, visibility: "all" };
    const arrive = (decorations) => MapPackage.resolveLayer({ file: { version: 1, decorations }, assetBytes: () => null, keep: to.keep, check: CHECK });
    const bad = await arrive(["not one", null, { ...good, src: "javascript:alert(1)" }, { ...good, id: "<b>", src: dataUrl(png(1)) }, { ...good, src: dataUrl(png(1)), x: "left" }]);
    assert.deepEqual([bad.file.decorations, to.kept.length], [[], 0], "none kept, nothing stored");
    const fake = await arrive([{ ...good, src: `data:image/png;base64,${Buffer.from("<html>not an image</html>").toString("base64")}` }, { ...good, id: "decoBBBBBBBBBBBB", src: `fwmb-asset:${"0".repeat(32)}` }]);
    assert.deepEqual([fake.file.decorations, fake.missing, to.kept.length], [[], 2, 0], "not an image, and one the backup doesn't hold");
    for (const file of [null, "a file", { version: 1 }, { version: 1, decorations: "none" }]) assert.deepEqual(await MapPackage.resolveLayer({ file, keep: to.keep }), { file, missing: 0 }, "a file with none is given back as it is");
});

// ------------------------------------------------------------------ Backup

test("a backup round-trips its maps, regional maps after their parents, with each image once", async () => {
    const from = host();
    const assets = new Map();
    const modelRun = { version: 1, run: "runAAAAAAAAAAAAA", cellCount: 1, cells: {} };
    const parent = await MapPackage.prepare({ mapData: savedMap(), modelRun, name: "World", icons: from.icons, mode: "assets", read: from.read, assets });
    const child = await MapPackage.prepare({ mapData: { ...savedMap(), parentId: "worldAAAAAAAAAAA" }, name: "Region", icons: from.icons, mode: "assets", read: from.read, assets });
    assert.equal(assets.size, 3, "the decoration, the reference and the icon, each once although both maps use them");
    assert.ok(parent.file.mapDecorations[0].src.startsWith("fwmb-asset:"));

    const bytes = Backup.pack({
        maps: [
            { id: "regionAAAAAAAAAA", name: "Region", parentId: "worldAAAAAAAAAAA", file: child.file },
            { id: "worldAAAAAAAAAAA", name: "World", parentId: null, file: parent.file },
        ],
        assets,
        app: "foundry",
        version: "4.0.0",
    });
    const backup = Backup.read(bytes);
    assert.equal(backup.app, "foundry");
    assert.deepEqual(
        backup.maps.map((map) => [map.id, map.name, map.parentId]),
        [
            ["regionAAAAAAAAAA", "Region", "worldAAAAAAAAAAA"],
            ["worldAAAAAAAAAAA", "World", null],
        ],
    );

    assert.deepEqual(backup.mapFile("worldAAAAAAAAAAA").modelRun, modelRun, "a map's model run travels in its file");
    assert.equal(backup.mapFile("regionAAAAAAAAAA").modelRun, undefined);

    const to = host();
    const restored = MapImport.read(backup.mapFile("regionAAAAAAAAAA"));
    assert.equal(restored.name, "Region");
    const result = await MapPackage.resolve({ mapData: restored.mapData, pinIcons: restored.pinIcons, assetBytes: backup.assetBytes, keep: to.keep, icons: to.registry, check: CHECK });
    assert.equal(result.missing, 0);
    assert.match(restored.mapData.mapDecorations[0].src, /^worlds\/other\/fwmb-assets\//);
    assert.equal(restored.mapData.parentId, "worldAAAAAAAAAAA", "the importer keeps the parent's id; the restore remaps it");
    assert.match(Backup.fileName(new Date("2026-10-21T10:00:00Z")), /^fwmb-maps-2026-10-21\.zip$/);
});

test("a zip with an entry whose name climbs out of its folder is refused before anything is unpacked", () => {
    const manifest = strToU8(JSON.stringify({ format: 1, maps: [], assets: [] }));
    for (const name of ["../../evil.json", "maps/../../evil.json", "maps\\evil.json", "/etc/passwd", "elsewhere/map.json", "maps/a b.json"]) {
        const bytes = zipSync({ "manifest.json": manifest, [name]: strToU8("{}") });
        assert.throws(() => Backup.read(bytes), refusedFor("damaged"), name);
    }
});

test("a zip bomb (an entry unpacking to a thousand times its size) is refused before it is inflated", () => {
    const manifest = strToU8(JSON.stringify({ format: 1, maps: [{ id: "mapAAAAAAAAAAAAA", name: "Bomb", parentId: null }], assets: [] }));
    const zeros = new Uint8Array(20 * 1048576);
    const bytes = zipSync({ "manifest.json": manifest, "maps/mapAAAAAAAAAAAAA.json": [zeros, { level: 9 }] });
    assert.ok(zeros.length / bytes.length > 1000, `the entry packs at ${Math.round(zeros.length / bytes.length)}:1`);
    assert.throws(() => Backup.read(bytes), refusedFor("tooLarge"));
});

test("too many entries, too large a file, and files that are not backups are refused", () => {
    const manifest = strToU8(JSON.stringify({ format: 1, maps: [], assets: [] }));
    const many = { "manifest.json": manifest };
    for (let i = 0; i < 20; i++) many[`maps/map${String(i).padStart(13, "0")}.json`] = strToU8("{}");
    const before = FILRODENSWMB.LIMITS.BACKUP.ENTRIES;
    FILRODENSWMB.LIMITS.BACKUP.ENTRIES = 10;
    try {
        assert.throws(() => Backup.read(zipSync(many)), refusedFor("tooLarge"));
    } finally {
        FILRODENSWMB.LIMITS.BACKUP.ENTRIES = before;
    }
    assert.throws(() => Backup.read(new TextEncoder().encode("not a zip at all")), refusedFor("notBackup"));
    assert.throws(() => Backup.read(zipSync({ "maps/mapAAAAAAAAAAAAA.json": strToU8("{}") })), refusedFor("notBackup"), "no manifest");
    // A later version's backup is named as one, so the user knows to update rather than that it is broken
    assert.throws(() => Backup.read(zipSync({ "manifest.json": strToU8(JSON.stringify({ format: 99, maps: [] })) })), refusedFor("newer"));
    assert.throws(() => Backup.read(zipSync({ "manifest.json": strToU8(JSON.stringify({ format: "2", maps: [] })) })), refusedFor("notBackup"));
    assert.throws(() => Backup.read(zipSync({ "manifest.json": strToU8(JSON.stringify({ format: 1, maps: [{ id: "a.b" }] })) })), refusedFor("damaged"));

    // A manifest's __proto__ pollutes nothing, and a map listed without its file is left out
    const listed = Backup.read(zipSync({ "manifest.json": strToU8('{"__proto__":{"polluted":true},"format":1,"maps":[{"id":"mapAAAAAAAAAAAAA","name":"Gone"}],"assets":[]}') }));
    assert.equal({}.polluted, undefined);
    assert.deepEqual(listed.maps, []);
    assert.throws(() => listed.mapFile("mapAAAAAAAAAAAAA"), refusedFor("notMap"));
});

// ------------------------------------------------------------------ format 2: worlds and blobs

const { WorldSettings } = await import("../../src/studios/world/data/WorldSettings.js");
const { RegionalRecord } = await import("../../src/kernel/worlds/RegionalRecord.js");
const { WorldRecord } = await import("../../src/kernel/worlds/WorldRecord.js");

/** A world and a held regional world under it, each map written without its world's settings. */
function worldsBackup({ worlds: change = (list) => list } = {}) {
    const top = savedMap({ id: "mapTopAAAAAAAAAA" });
    const region = { ...savedMap({ id: "mapRegionAAAAAAA" }), seed: "regional", parentId: "mapTopAAAAAAAAAA", cultures: [{ id: "own" }] };
    const split = (data) => WorldSettings.split(data);
    const hash = "c".repeat(32);
    const worlds = change([
        WorldRecord.create({ id: "worldTopAAAAAAAA", name: "Top", settings: { ...split(top).settings, icons: { custom: [], disabled: [] } }, maps: [{ id: "mapTopAAAAAAAAAA", type: "surface" }] }),
        {
            ...WorldRecord.create({ id: "worldRegionAAAAA", name: "Region", settings: { setup: split(region).settings.setup }, maps: [{ id: "mapRegionAAAAAAA", type: "surface" }], parentWorldId: "worldTopAAAAAAAA", held: true }),
            regional: RegionalRecord.create({ migrated: true, maps: [{ mapId: "mapRegionAAAAAAA", sourceMapId: "mapTopAAAAAAAAAA", inheritedStrokes: 2, cutBase: hash }] }),
        },
    ]);
    const bytes = Backup.pack({
        maps: [
            { id: "mapTopAAAAAAAAAA", name: "Top", parentId: null, file: { name: "Top", ...split(top).mapData } },
            { id: "mapRegionAAAAAAA", name: "Region", parentId: "mapTopAAAAAAAAAA", file: { name: "Region", ...split(region).mapData } },
        ],
        assets: new Map(),
        worlds,
        blobs: new Map([[hash, new Uint8Array([9, 9, 9])]]),
        app: "web",
        version: "5.0.0",
    });
    return { bytes, top, region, hash };
}

test("a format 2 backup holds the worlds and blobs, and hands each map back with its world's settings", () => {
    const { bytes, top, hash } = worldsBackup();
    const backup = Backup.read(bytes);
    assert.equal(backup.format, 2);
    assert.deepEqual(backup.worlds.map((world) => [world.id, world.held, world.parentWorldId]), [["worldTopAAAAAAAA", false, null], ["worldRegionAAAAA", true, "worldTopAAAAAAAA"]]);
    assert.equal(RegionalRecord.forMap(backup.worlds[1].regional, "mapRegionAAAAAAA").inheritedStrokes, 2);
    // The held world's map reads its parent's cultures, its own seed
    const regionFile = backup.mapFile("mapRegionAAAAAAA");
    assert.deepEqual(regionFile.cultures, top.cultures);
    assert.equal(regionFile.seed, "regional");
    assert.equal(regionFile.name, "Region");
    assert.equal(backup.mapFile("mapTopAAAAAAAAAA").seed, top.seed);
    // And each arrives as a map file does
    assert.equal(MapImport.read(regionFile, { newId: () => "x" }).mapData.seed, "regional");
    assert.deepEqual(backup.blobBytes(hash), new Uint8Array([9, 9, 9]));
    assert.equal(backup.blobBytes("d".repeat(32)), null);
    assert.equal(backup.blobBytes("../manifest"), null);
});

test("a format 2 backup keeps the fingerprints a world holds for its regional worlds (S0 step 5)", () => {
    const { bytes } = worldsBackup({ worlds: (list) => [{ ...list[0], childFingerprints: { worldRegionAAAAA: { mapRegionAAAAAAA: "deadbeef", bad: "zz" } } }, list[1]] });
    const [top, region] = Backup.read(bytes).worlds;
    assert.deepEqual(top.childFingerprints, { worldRegionAAAAA: { mapRegionAAAAAAA: "deadbeef" } });
    assert.equal(region.childFingerprints, undefined);
});

test("a format 2 backup keeps each map's card", () => {
    const thumbnail = "data:image/jpeg;base64,/9j/4A==";
    const { bytes } = worldsBackup({ worlds: (list) => [{ ...list[0], maps: [{ ...list[0].maps[0], thumbnail, run: true, older: false }] }, list[1]] });
    const [top] = Backup.read(bytes).worlds;
    assert.deepEqual(top.maps[0], { thumbnail, run: true, older: false, id: "mapTopAAAAAAAAAA", type: "surface" });
});

test("a format 2 backup's damaged worlds are read safely", () => {
    const { bytes } = worldsBackup({
        worlds: (list) => [
            { ...list[0], name: { evil: true }, maps: [{ ...list[0].maps[0], thumbnail: "javascript:x", run: "yes" }, ...list[0].maps.slice(1), { id: "mapNotInBackup", type: "surface" }, { id: "mapRegionAAAAAAA", type: "nope" }], settings: { cultures: "broken", junk: { a: 1 } }, settingsRevision: -4 },
            { ...list[1], parentWorldId: "worldRegionAAAAA", regional: { version: 1, maps: [{ mapId: "mapRegionAAAAAAA", cutBase: "../x", inheritedStrokes: "lots" }] } },
            { id: "worldTopAAAAAAAA", name: "Repeated" },
            { id: "../bad" },
        ],
    });
    const { worlds } = Backup.read(bytes);
    assert.equal(worlds.length, 2);
    const [top, region] = worlds;
    assert.equal(top.name, "");
    assert.deepEqual(top.maps, [{ id: "mapTopAAAAAAAAAA", type: "surface" }], "a card that fails its check is dropped");
    assert.deepEqual(Object.keys(top.settings), ["icons"]);
    assert.equal(top.settingsRevision, 1);
    assert.equal(region.parentWorldId, null, "a world cannot be its own parent");
    const part = RegionalRecord.forMap(region.regional, "mapRegionAAAAAAA");
    assert.deepEqual([part.cutBase, part.inheritedStrokes], [null, 0]);
});

test("a blob entry is the only new name a format 2 zip may hold", () => {
    const manifest = strToU8(JSON.stringify({ format: 2, maps: [], worlds: [], blobs: [], assets: [] }));
    assert.equal(Backup.read(zipSync({ "manifest.json": manifest, "blobs/": new Uint8Array(), [`blobs/${"e".repeat(32)}.gz`]: new Uint8Array([1]) })).format, 2);
    assert.throws(() => Backup.read(zipSync({ "manifest.json": manifest, "blobs/../x.gz": new Uint8Array([1]) })), refusedFor("damaged"));
    assert.throws(() => Backup.read(zipSync({ "manifest.json": manifest, "blobs/short.gz": new Uint8Array([1]) })), refusedFor("damaged"));
});

test("Back up all writes format 2; the migration's JSON backup stays format 1 and is read as before", () => {
    assert.equal(Backup.FORMAT, 2);
    const json = Backup.packJson({ maps: [{ id: "mapAAAAAAAAAAAAA", name: "Old", parentId: null, file: savedMap() }], app: "foundry", version: "5.0.0" });
    const read = Backup.read(json);
    assert.equal(read.format, 1);
    assert.deepEqual(read.worlds, []);
    assert.equal(read.mapFile("mapAAAAAAAAAAAAA").seed, savedMap().seed);
    assert.equal(read.blobBytes("e".repeat(32)), null);
});

test("a backup carries each world's Underground maps' files, read back unchecked for UndergroundTransfer (Sub B2a2)", () => {
    const top = savedMap({ id: "mapTopAAAAAAAAAA" });
    const files = [{ version: 1, number: 1, band: { top: 0.5, bottom: 2 } }];
    const bytes = Backup.pack({
        maps: [{ id: "mapTopAAAAAAAAAA", name: "Top", parentId: null, file: { name: "Top", ...WorldSettings.split(top).mapData } }],
        assets: new Map(),
        worlds: [WorldRecord.create({ id: "worldTopAAAAAAAA", name: "Top", maps: [{ id: "mapTopAAAAAAAAAA", type: "surface" }] })],
        layers: new Map([["underground", new Map([["worldTopAAAAAAAA", files]])]]),
        app: "web",
        version: "5.0.0",
    });
    const backup = Backup.read(bytes, { layers: ["geology", "underground"] });
    assert.deepEqual(backup.layerOf("underground", "worldTopAAAAAAAA"), files);
    assert.equal(backup.layerOf("underground", "worldOtherAAAAAA"), null, "none for a world without any");
    assert.equal(backup.layerOf("underground", "../manifest"), null);
    assert.equal(backup.layerOf("maps", "worldTopAAAAAAAA"), null, "only the folders a kind names");
    assert.throws(() => Backup.pack({ maps: [], assets: new Map(), layers: new Map([["maps", new Map()]]), app: "web", version: "5.0.0" }), /not a backup folder/, "a kind's folder is never one of the backup's own");
});

test("a backup carries a layer map's own Cartography (FA4d) in its file, read back as it went", async () => {
    const { GeologyFile } = await import("../../src/studios/world/layers/GeologyFile.js");
    const compass = { id: "compass000000001", type: "decoration", kind: "compass", name: "Compass", x: 40, y: 40, rotation: 0, scale: 1, opacity: 1, visibility: "all" };
    const file = GeologyFile.write({ ...GeologyFile.create({ madeFrom: "a".repeat(32), seed: "P0JBVA" }), cartography: { scaleEnable: true, borderEnable: false }, decorations: [compass] });
    const top = savedMap({ id: "mapTopAAAAAAAAAA" });
    const bytes = Backup.pack({
        maps: [{ id: "mapTopAAAAAAAAAA", name: "Top", parentId: null, file: { name: "Top", ...WorldSettings.split(top).mapData } }],
        assets: new Map(),
        worlds: [WorldRecord.create({ id: "worldTopAAAAAAAA", name: "Top", maps: [{ id: "mapTopAAAAAAAAAA", type: "surface" }] })],
        layers: new Map([["geology", new Map([["worldTopAAAAAAAA", file]])]]),
        app: "web",
        version: "5.0.0",
    });
    const arrived = Backup.read(bytes, { layers: ["geology", "underground"] }).layerOf("geology", "worldTopAAAAAAAA");
    const checked = GeologyFile.read(arrived);
    assert.deepEqual(checked.cartography, { scaleEnable: true, borderEnable: false });
    assert.deepEqual(checked.decorations.map((decoration) => decoration.id), [compass.id]);
});

test("restored whole, a held regional world is Out of date just as it was, for its parent's settings and for its crop, and a held world hides its parent's pin icons", async () => {
    const { platform, installPlatform } = await import("../../src/platform/index.js");
    const { createWebStore, MemoryRecords } = await import("../../src/platform/web/store.js");
    const { MapTransfer } = await import("../../src/studios/world/app/MapTransfer.js");
    const { Worlds } = await import("../../src/kernel/worlds/Worlds.js");
    const all = ["mapTopAAAAAAAAAA", "mapRegionAAAAAAA"];
    let ids = 0;
    installPlatform({
        store: createWebStore(new MemoryRecords(), { newId: () => `saved${String(++ids).padStart(11, "0")}` }),
        utils: { ...platform.utils, randomID: () => `made${String(++ids).padStart(12, "0")}`, deepClone: (value) => structuredClone(value) },
        worldLocks: undefined,
        i18n: { localize: (key) => key, format: (key, data) => `${key} ${JSON.stringify(data)}`, lang: "en" },
        notify: { info() {}, warn() {}, error() {} },
        templates: { render: async () => "" },
        settings: { get: () => null, set: async () => {}, register() {} },
        dialogs: { ...platform.dialogs, choose: async ({ classes }) => (classes.includes("fwmb-restore-dialog") ? all : null) },
    });
    const overlay = { start: async () => {}, text() {}, end() {} };
    /** The two worlds restored from a backup in which the parent has these settings and fingerprint. */
    const restored = async ({ settingsRevision, print }) => {
        const cut = { mapId: "mapRegionAAAAAAA", sourceMapId: "mapTopAAAAAAAAAA", size: { width: 1000, height: 1000 }, zoom: 4, crop: { parent: { x: 10, y: 10, width: 250, height: 250 }, root: null }, cropFingerprint: "aaaaaaaa" };
        const { bytes } = worldsBackup({
            worlds: (list) => [
                { ...list[0], settings: { ...list[0].settings, icons: { custom: [], disabled: ["castle"] } }, settingsRevision, settingsSavedAt: "2026-11-19T09:00:00.000Z", childFingerprints: { worldRegionAAAAA: { mapRegionAAAAAAA: print } } },
                { ...list[1], regional: RegionalRecord.create({ parentSettingsRevision: 5, maps: [cut] }) },
            ],
        });
        assert.equal(await MapTransfer.restore({ size: bytes.length, arrayBuffer: async () => bytes }, overlay), true);
        const worlds = await Worlds.all();
        const region = [...worlds.values()].filter((world) => world.held).at(-1);
        const parent = worlds.get(region.parentWorldId);
        return { region, parent, stale: RegionalRecord.staleness(region, (id) => worlds.get(id) ?? null) };
    };
    const same = await restored({ settingsRevision: 5, print: "aaaaaaaa" });
    assert.deepEqual(same.stale, []);
    assert.deepEqual(same.parent.childFingerprints, { [same.region.id]: { [same.region.maps[0].id]: "aaaaaaaa" } }, "under the restored ids");
    assert.deepEqual(same.parent.settings.icons.disabled, ["castle"]);
    const settings = await restored({ settingsRevision: 6, print: "aaaaaaaa" });
    assert.deepEqual(settings.stale.map((reason) => [reason.rule, reason.at]), [["settings", "2026-11-19T09:00:00.000Z"]]);
    const crop = await restored({ settingsRevision: 5, print: "bbbbbbbb" });
    assert.deepEqual(crop.stale.map((reason) => reason.rule), ["crop"]);
});
