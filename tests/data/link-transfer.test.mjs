// A world's links in a world file and in a backup (Ken's Layers 2.5c tests): each end follows its
// map to the id it is given on arrival, ticks and deletions with them; what a hostile file holds
// is checked as the record's own links are.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const { Backup } = await import("../../src/studios/world/data/Backup.js");
const { WorldFile } = await import("../../src/studios/world/data/WorldFile.js");
const { LinkTransfer } = await import("../../src/studios/world/app/LinkTransfer.js");
const { LINK_KINDS, LINK_LIMITS, MAP_TYPES, WorldRecord } = await import("../../src/kernel/worlds/WorldRecord.js");

const map = JSON.parse(readFileSync(new URL("./fixtures/fwmb_eldoria.json", import.meta.url), "utf8"));
// The layer kinds as MapKinds registers them, by what a link's name reads of each
const KINDS = [
    { type: MAP_TYPES.GEOLOGY, transfer: { part: () => "geology" } },
    { type: MAP_TYPES.UNDERGROUND, transfer: { part: (entry, index) => `underground-${entry.card?.number ?? index + 1}` } },
    { type: MAP_TYPES.AERIAL, transfer: { part: () => "aerial" } },
];
/** A world of a Surface map, two Underground maps (numbered out of depth order) and an Aerial map, its maps' ids starting `at`. */
const worldOf = (at, extra = {}) => ({
    id: `${at}world`,
    name: "Eldoria",
    settings: {},
    maps: [
        { id: `${at}s`, type: MAP_TYPES.SURFACE },
        { id: `${at}deep`, type: MAP_TYPES.UNDERGROUND, number: 1, band: { top: 2, bottom: 4 } },
        { id: `${at}top`, type: MAP_TYPES.UNDERGROUND, number: 2, band: { top: 0.5, bottom: 2 } },
        { id: `${at}sky`, type: MAP_TYPES.AERIAL, sky: { bottom: 1, top: 2 } },
    ],
    ...extra,
});
const LINKS = (at) =>
    WorldRecord.validLinks(worldOf(at), [
        { id: "hand1", kind: LINK_KINDS.CAVE_MOUTH, x: 10, y: 20, upper: `${at}s`, lower: `${at}top`, name: "Kineley Delve", seat: true },
        { id: "s1_2", kind: LINK_KINDS.SHAFT, x: 30, y: 40, upper: `${at}top`, lower: `${at}deep`, place: "pin1", generated: { kind: "link", key: "k1", edited: true } },
        { id: "ai1", kind: LINK_KINDS.SKY_ANCHOR, x: 50.5, y: 60, upper: `${at}sky`, lower: `${at}s`, visibility: "gm", generated: { kind: "link", key: "i1" } },
    ]);
const REMOVED = ["ai2", "g7", "m1_1"];
const source = () => worldOf("a", { links: LINKS("a"), removedLinks: REMOVED });
const fileOf = (options) => JSON.parse(JSON.stringify(WorldFile.write({ name: "Eldoria", mapId: "as", file: { name: "Eldoria", ...structuredClone(map) }, version: "5.0.0", ...options })));

test("a world file carries its links and the deleted ones, each end on its map's new id as it arrives", () => {
    assert.equal(LINKS("a").length, 3);
    const file = fileOf({ links: LinkTransfer.gather(source(), "as", KINDS) });
    assert.deepEqual(file.world.links.map((link) => [link.upper, link.lower]), [["as", "as-underground-2"], ["as-underground-2", "as-underground-1"], ["as-aerial", "as"]], "named as the file's maps are");
    const read = WorldFile.read(file);
    const arrived = LinkTransfer.arrive(worldOf("b"), read.world, read.maps[0].id, KINDS);
    assert.deepEqual(arrived, { links: LINKS("b"), removedLinks: REMOVED });
});

test("a backup carries them in its world records, the same way", () => {
    const world = source();
    const { links: _links, removedLinks: _removed, ...rest } = world;
    const bytes = Backup.pack({ maps: [{ id: "as", name: "Eldoria", parentId: null, file: structuredClone(map) }], assets: new Map(), worlds: [{ ...rest, ...LinkTransfer.gather(world, "as", KINDS) }], app: "web", version: "5.0.0" });
    const [kept] = Backup.read(bytes).worlds;
    assert.deepEqual(LinkTransfer.arrive(worldOf("b"), kept, "as", KINDS), { links: LINKS("b"), removedLinks: REMOVED });
});

test("a link to a map that didn't arrive is left out; a world with none, and a file from before, add nothing", () => {
    const sent = LinkTransfer.gather(source(), "as", KINDS);
    const noSky = worldOf("b");
    noSky.maps = noSky.maps.filter((each) => each.type !== MAP_TYPES.AERIAL);
    assert.deepEqual(LinkTransfer.arrive(noSky, sent, "as", KINDS).links.map((link) => link.id), ["hand1", "s1_2"]);
    assert.deepEqual(LinkTransfer.gather(worldOf("a"), "as", KINDS), {});
    const plain = fileOf({});
    assert.ok(!("links" in plain.world) && !("removedLinks" in plain.world));
    assert.deepEqual(LinkTransfer.arrive(worldOf("b"), WorldFile.read(plain).world, "as", KINDS), {});
});

test("input safety: arriving links are checked as the record's own, whatever the file holds", () => {
    const good = LinkTransfer.gather(source(), "as", KINDS).links[0];
    const hostile = [null, 7, "x", [], { ...good, id: "<x>" }, { ...good, id: "h2", kind: "door" }, { ...good, id: "h3", lower: "as-underground-1" }, { ...good, id: "h4", lower: "bdeep" }, { ...good, id: "h5", upper: { evil: 1 } }, { ...good, id: "h6", x: "far" }, { ...good, id: "h7", name: "<b>Delve</b>", seat: "yes" }];
    const file = fileOf({});
    file.world.links = hostile;
    file.world.removedLinks = ["<x>", 3, "zz", "g1", "g1"];
    const got = LinkTransfer.arrive(worldOf("b"), WorldFile.read(file).world, "as", KINDS);
    assert.deepEqual(got.links.map((link) => [link.id, link.name, link.seat]), [["h7", "bDelve/b", undefined]]);
    assert.deepEqual(got.removedLinks, ["g1"]);
    for (const wrong of ["x", { length: 9 }, 4, null]) {
        file.world.links = wrong;
        file.world.removedLinks = wrong;
        assert.deepEqual(LinkTransfer.arrive(worldOf("b"), WorldFile.read(file).world, "as", KINDS), {});
    }
    file.world.links = Array.from({ length: LINK_LIMITS.MAX + 50 }, (_, index) => ({ ...good, id: `n${index}` }));
    assert.equal(LinkTransfer.arrive(worldOf("b"), WorldFile.read(file).world, "as", KINDS).links.length, LINK_LIMITS.MAX);
});
