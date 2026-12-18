import { LINK_KINDS } from "../../../kernel/worlds/WorldRecord.js";
import { platform } from "../../../platform/index.js";
import { Frame } from "../layers/Frame.js";
import { Islands } from "../layers/Islands.js";
import { VectorHistory } from "./VectorHistory.js";
import { WorldLinks } from "./WorldLinks.js";

/** How near its island's heart an anchor stands to count as never moved by the reader, in root pixels. */
const AT_HEART_PX = 0.5;

/**
 * The Aerial map's land masks as the shared mask acts make and change them (Layers 4c), registered
 * on its kind (`masks`) and read by Map setup's **Random mask** and **Random map** and by MaskTool,
 * never by the map type's name. Built apart from the Surface map's random shapes because what they
 * make is the layer's own: islands (rules.md: the making of a layer is its own).
 *
 * - **Random map** (Ken's answer 1) adds a scatter of islands with their islets, by the map's
 *   Island spacing, Island size and Lift and its painted lift, from a draw of its own (not the
 *   map's seed); never one whose heart is on land already, never in place of one. They are the
 *   reader's own (no row in the islands table), so Remake islands… keeps them; **each island gets
 *   a sky anchor at its heart**, the reader's own link too (no `generated`), so Remake keeps both.
 * - **Random mask** (Ken's answer 2) adds one island of about Island size in open sky with Land
 *   chosen, or with Sky or Coast only a shape a third of an island's size over one of its islands.
 * - **An island's anchor follows it** (Ken's answer 4): moved or resized, an anchor still at its
 *   heart moves to the new heart; reshaped by its points, it moves only once its foot is off the
 *   island; removed, an anchor still at its heart goes with it. An anchor the reader moved stays.
 *   An island's anchor is the sky anchor whose id is `a` and the island's id (the generator's, and
 *   Random map's).
 *
 * Each act is one undo step of the Aerial map's document: its masks and the world's links together.
 */
export const AerialIslands = Object.freeze({
    /** Whether the map in view's random acts may run: its Aerial map made and not held by a regional world's cut. */
    can(app) {
        const map = app.aerialShown;
        return !!map?.exists && !map.file?.carried && !app.viewOnly;
    },

    /**
     * Random map: the scatter added as one undo step, with an anchor under each island.
     * @returns {number} The islands added (0: none had room, and the reader is told so).
     */
    randomMap(app) {
        if (!AerialIslands.can(app)) return 0;
        const map = app.aerialShown;
        const records = Islands.scatter({ frame: frameOf(app), seed: platform.utils.randomID(), settings: map.file.settings, painted: map.painted(), masks: app.landMasks ?? [] });
        if (!records.length) {
            platform.notify.info(platform.i18n.localize("FILRODENSWMB.UI.AerialRandomNoRoom"));
            return 0;
        }
        let number = islandCount(app);
        let islandNumber = number;
        const masks = [];
        const byRecord = new Map();
        for (const record of records) {
            if (record.kind === "island") islandNumber = ++number;
            const mask = maskOf(record, islandNumber);
            byRecord.set(record.id, mask);
            masks.push(mask);
        }
        const islands = records.filter((record) => record.kind === "island").map((record) => byRecord.get(record.id));
        addIslands(app, masks, islands);
        return islands.length;
    },

    /**
     * Random mask: with Land, one island in open sky and its anchor; with Sky or Coast only
     * (`operation` "subtract" or "settings"), a shape over an island. One undo step.
     * @param {"add"|"subtract"|"settings"} operation
     * @returns {object|null} The mask added, or null (no room, or no island to cut into: the reader is told).
     */
    randomMask(app, operation) {
        if (!AerialIslands.can(app)) return null;
        const map = app.aerialShown;
        const seed = platform.utils.randomID();
        if (operation === "add") {
            const record = Islands.one({ frame: frameOf(app), seed, settings: map.file.settings, masks: app.landMasks ?? [] });
            if (!record) {
                platform.notify.info(platform.i18n.localize("FILRODENSWMB.UI.AerialRandomNoRoom"));
                return null;
            }
            const mask = maskOf(record, islandCount(app) + 1);
            addIslands(app, [mask], [mask]);
            return mask;
        }
        const points = Islands.bite({ seed, masks: app.landMasks ?? [] });
        if (!points) {
            platform.notify.info(platform.i18n.localize("FILRODENSWMB.UI.AerialRandomNoIsland"));
            return null;
        }
        const mask = app.newLandMask(operation, points);
        addIslands(app, [mask], []);
        return mask;
    },

    /**
     * An island's anchor after its mask changed (MaskTool), moved in the same undo step: the links
     * entry for that step (VectorHistory.links), or null when its anchor stays.
     * @param {object} app
     * @param {{id: string, points: object[]}|null} mask - The mask now (null: removed).
     * @param {Array<{x: number, y: number}>} from - Its outline before.
     * @param {"move"|"resize"|"node"|"remove"} how
     * @returns {object|null}
     */
    follow(app, mask, from, how, id = mask?.id) {
        if (!app.aerialShown?.exists || app.aerialShown.file?.carried || !(from?.length >= 3)) return null;
        const before = WorldLinks.all(app);
        const anchor = before.find((link) => link.id === `a${id}` && link.kind === LINK_KINDS.SKY_ANCHOR);
        if (!anchor) return null;
        const frame = WorldLinks.frame(app);
        const foot = WorldLinks.toMap(app, anchor, frame);
        const heartBefore = Islands.heartOf(from);
        const was = WorldLinks.toRoot(app, heartBefore.x, heartBefore.y, frame);
        const atHeart = Math.hypot(anchor.x - was.x, anchor.y - was.y) <= AT_HEART_PX;
        let after;
        if (how === "remove") {
            if (!atHeart) return null;
            after = before.filter((link) => link !== anchor);
        } else {
            const off = !Islands.inside(mask.points, foot.x, foot.y);
            if (how === "node" ? !off : !atHeart) return null;
            const heart = Islands.heartOf(mask.points);
            const root = WorldLinks.toRoot(app, heart.x, heart.y, frame);
            const moved = { ...anchor, x: root.x, y: root.y };
            moved.reading = WorldLinks.readingOf(app, moved);
            after = WorldLinks.asLinks(app, before.map((link) => (link === anchor ? moved : link)));
        }
        WorldLinks.replace(app, after);
        return VectorHistory.links(before, after);
    },
});

/** The world's frame for the islands: the map's size and scale. */
function frameOf(app) {
    const frame = Frame.of({ mapWidth: app.mapWidth, mapHeight: app.mapHeight, world: app.worldState?.world ?? null });
    return { width: frame.width, height: frame.height, kmPerPx: frame.kmPerPx };
}

/** The islands the map holds now (its land masks), for a new island's number. */
function islandCount(app) {
    return (app.landMasks ?? []).filter((mask) => mask.operation === "add").length;
}

/** A record as one of the reader's own land masks: a new id (never a generated island's), named as the generator names them. */
function maskOf(record, number) {
    const key = record.kind === "island" ? "FILRODENSWMB.UI.AerialIslandName" : "FILRODENSWMB.UI.AerialIsletName";
    return { id: platform.utils.randomID(), name: platform.i18n.format(key, { number }), operation: "add", points: record.points };
}

/** Masks added after the map's, with a sky anchor at each island's heart, as one undo step; the land shaped again. */
function addIslands(app, masks, islands) {
    const snapshot = VectorHistory.snapshot(app);
    const before = WorldLinks.all(app);
    app.landMasks.push(...masks);
    const ids = WorldLinks.maps(app);
    if (islands.length && ids.surface && ids.aerial) {
        const frame = WorldLinks.frame(app);
        const surface = WorldLinks.surfaceNow(app);
        const anchors = islands.map((mask) => {
            const heart = Islands.heartOf(mask.points);
            const root = WorldLinks.toRoot(app, heart.x, heart.y, frame);
            const link = { id: `a${mask.id}`, kind: LINK_KINDS.SKY_ANCHOR, x: root.x, y: root.y, upper: ids.aerial, lower: ids.surface, place: null, generated: null };
            return { ...link, name: WorldLinks.nameFor(app, link, surface), reading: WorldLinks.readingOf(app, link, surface) };
        });
        WorldLinks.replace(app, WorldLinks.asLinks(app, [...before, ...anchors]));
    }
    VectorHistory.push(app, VectorHistory.composite([snapshot, VectorHistory.links(before, WorldLinks.all(app))]));
    app.landMasksChanged(true);
}
