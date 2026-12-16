import { FILRODENSWMB } from "../../../config.js";
import { LINK_KINDS } from "../../../kernel/worlds/WorldRecord.js";
import { platform } from "../../../platform/index.js";
import { DetailLevel } from "./DetailLevel.js";
import { LinkStyles } from "./LinkStyles.js";
import { WorldLinks } from "./WorldLinks.js";

/**
 * A settlement's ways out (B3c; the carried item "Links and settlements underground"): the world's
 * links that belong to a settlement pin on the map in view, read by both maps' drawing, the pin's
 * inspector and Inspect, through one rule:
 *
 * - **Its ways out** are the links with an end on the map in view that stand in its place: on an
 *   Underground map, a link in its cavern (the pin's record names its cavern; see BandGeneration)
 *   or the gate the run gave it (`link.place`); on either map, a link whose icon overlaps the
 *   pin's (a cave mouth placed by hand beside a town on the Surface map).
 * - **Its badges:** a way out whose icon overlaps the pin's is drawn as a small badge on the pin's
 *   shoulder instead of at its own point, its name left to the pin's, while the two overlap;
 *   apart, each is drawn at its own point. Not while the Links tool is open, which moves links
 *   by their own points.
 * - **A link's detail level** on a map whose kind registers one (an Underground map's
 *   `links.detailLevel`, LINKS.DETAIL_LEVEL): a way out shows with its settlement, any other link
 *   from that level; on the Surface map every link shows at every level, as before.
 *
 * Only pins the map draws count (Show's Routes and pins, the detail level, the Visibility filters).
 */

const LOOK = FILRODENSWMB.LINKS.LOOK;
const BADGE = FILRODENSWMB.LINKS.BADGE;

/** A pin's drawn size in map pixels (as StudioCanvas draws its sprite). */
function pinSize(app, pin) {
    const { PIN_PX, UNIT } = FILRODENSWMB.SYMBOLS;
    return PIN_PX * UNIT * (app.canvasEngine?.symbolSizeScale ?? 1) * (pin.scale || FILRODENSWMB.PINS.DEFAULT_SCALE);
}

/** A link's drawn size in map pixels. */
function linkSize(app) {
    return app.canvasEngine?.linkSize?.(LOOK.SCALE) ?? 0;
}

/** Whether a pin is a settlement (the tiers people live in: not a castle, a ruin, a mine or what an age left). */
function isSettlement(app, pin) {
    return !!pin?.icon && WorldLinks.isSettlementPin(app, pin);
}

/** The settlement pins the map draws now. */
function drawnSettlements(app) {
    const engine = app.canvasEngine;
    if (engine?.isLayerShown && !engine.isLayerShown("infrastructure")) return [];
    return DetailLevel.shown(app).pins.filter((pin) => isSettlement(app, pin) && (engine?.isDrawn ? engine.isDrawn(pin.visibility) : pin.visibility !== "none"));
}

/** The cavern record id under a map point of the Underground map in view, or null. */
function cavernAt(app, x, y) {
    const map = app.undergroundShown;
    if (!map?.exists || !map.mask) return null;
    const frame = map.frame?.();
    const px = Math.floor(x);
    const py = Math.floor(y);
    if (!frame || px < 0 || py < 0 || px >= frame.width || py >= frame.height) return null;
    const index = map.mask[py * frame.width + px];
    return index >= 0 ? (map.network?.nodes?.[index]?.record?.id ?? null) : null;
}

/** Whether two icons of these sizes, at these points, overlap. */
function overlap(a, b, sizeA, sizeB) {
    return Math.hypot(a.x - b.x, a.y - b.y) < (sizeA + sizeB) / 2;
}

export const WaysOut = Object.freeze({
    /**
     * Whether a link stands in a pin's place (see the rule above), its point given on the map in view.
     * @param {object} app
     * @param {object} pin
     * @param {object} link
     * @param {{x: number, y: number}} at - The link's point in map pixels.
     */
    belongs(app, pin, link, at) {
        if (link.place && link.place === pin.id) return true;
        const cavern = pin.generated?.cavern;
        if (cavern && cavernAt(app, at.x, at.y) === cavern) return true;
        return overlap(pin, at, pinSize(app, pin), linkSize(app));
    },

    /**
     * A settlement pin's ways out on the map in view: each link, nearest first.
     * @returns {object[]} The links (none for a pin that is not a settlement, or on the Geology map).
     */
    of(app, pin) {
        const here = WorldLinks.here(app);
        if (!here || !isSettlement(app, pin)) return [];
        const frame = WorldLinks.frame(app);
        return WorldLinks.on(app, here)
            .map((link) => ({ link, at: WorldLinks.toMap(app, link, frame) }))
            .filter(({ link, at }) => WaysOut.belongs(app, pin, link, at))
            .sort((a, b) => Math.hypot(a.at.x - pin.x, a.at.y - pin.y) - Math.hypot(b.at.x - pin.x, b.at.y - pin.y))
            .map(({ link }) => link);
    },

    /**
     * A pin's ways out as the inspector and Inspect list them: each link's id, name, what it is and
     * where it leads, and its icon and Go to the other end's words.
     */
    rows(app, pin) {
        const { i18n } = platform;
        const here = WorldLinks.here(app);
        return WaysOut.of(app, pin).map((link) => {
            const other = WorldLinks.mapName(app, WorldLinks.otherEnd(link, here));
            const kind = i18n.localize(link.kind === LINK_KINDS.SHAFT ? "FILRODENSWMB.UI.LinkKindShaft" : "FILRODENSWMB.UI.LinkKindCaveMouth");
            return {
                id: link.id,
                name: WorldLinks.nameOf(link),
                line: i18n.format("FILRODENSWMB.UI.LinkRowTo", { kind, map: other }),
                icon: LinkStyles.iconOf(link, here),
                goLabel: i18n.format("FILRODENSWMB.UI.LinkGoToOtherEndNamed", { map: other }),
            };
        });
    },

    /**
     * Where each drawn link goes (see LinkTool.refresh): links that are a drawn settlement's ways
     * out and overlap its icon, as badges on its shoulder; the rest at their own points. On a map
     * whose kind gives links a detail level, those neither a drawn settlement's way out nor at
     * that level are left out.
     * @param {object} app
     * @param {{id: string, x: number, y: number, link: object}[]} links - Each link's point on the map in view.
     * @param {{badges?: boolean}} [options] - Without badges (the Links tool open), every link at its point.
     * @returns {Map<string, {x: number, y: number, scale: number, pin: object}|null>} Each link shown:
     *     its badge, or null for its own point; a link left out is not in it.
     */
    placed(app, links, { badges = true } = {}) {
        const out = new Map();
        const settlements = drawnSettlements(app);
        const ownLevel = app.definition?.mapKindFor?.(app.mapType)?.links?.detailLevel;
        const levelShows = !Number.isFinite(ownLevel) || DetailLevel.current(app) >= ownLevel;
        const size = linkSize(app);
        const onPin = new Map();
        for (const entry of links) {
            const mine = settlements.filter((pin) => WaysOut.belongs(app, pin, entry.link, entry));
            if (!mine.length && !levelShows) continue;
            // Its badge on the settlement whose icon it overlaps: its own place's (a gate's), else the nearest
            const near = (pin) => (pin.id === entry.link.place ? -1 : Math.hypot(pin.x - entry.x, pin.y - entry.y));
            const over = badges ? mine.filter((pin) => overlap(pin, entry, pinSize(app, pin), size)).sort((a, b) => near(a) - near(b))[0] : null;
            if (!over) {
                out.set(entry.id, null);
                continue;
            }
            // A pin's badges go round its shoulder, the first top right
            const count = onPin.get(over.id) ?? 0;
            onPin.set(over.id, count + 1);
            const radius = pinSize(app, over) / 2 + (size * BADGE.SCALE * BADGE.OUT) / 2;
            const angle = BADGE.FIRST_ANGLE + count * BADGE.STEP_ANGLE;
            out.set(entry.id, { x: over.x + radius * Math.cos(angle), y: over.y - radius * Math.sin(angle), scale: LOOK.SCALE * BADGE.SCALE, pin: over });
        }
        return out;
    },
});
