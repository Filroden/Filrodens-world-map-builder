import { cleanUnit } from "../../../kernel/data/MapUnit.js";
import { BAND_LIMITS, WorldRecord } from "../../../kernel/worlds/WorldRecord.js";
import { platform } from "../../../platform/index.js";

/** The depth the stack's underground part runs to: the deepest a band can reach. */
const DEPTH_KM = BAND_LIMITS.BOTTOM_KM;
/** Every how many kilometres (of the world's unit) the depth is marked. */
const TICK_KM = 2;
/** Percent, for a depth's place down the underground part. */
const PERCENT = 100;
/** A band thinner than this (in the world's unit) is too thin for its name: its tooltip has it. */
const NAMED_KM = 0.6;

/** A depth as its place down the underground part, as a CSS percentage. */
const at = (km) => `${Number(((km / DEPTH_KM) * PERCENT).toFixed(3))}%`;

/** A depth in words, in the world's unit (a label only: 1 km is 1 of whatever the unit is). */
function number(value) {
    return value.toLocaleString(platform.i18n.lang, { maximumFractionDigits: 2 });
}

/**
 * The map stack (Sub B2a2b1; board Sb10, all three): every map of the world from top to bottom, one
 * drawing (templates/world/parts/map-stack.hbs) used in three places, and, live, as the depth gauge
 * (BandGauge; board Sb9 C):
 *
 * - **the world overview**, beside the map cards: a map chosen selects its card and inspector, as
 *   a card does;
 * - **the world bar's stack button**, after the layer switcher's +: a popover on every map, a map
 *   chosen switching to it, as a segment does;
 * - **the folded switcher** (where the switcher becomes one menu): World and the map in view, whose
 *   menu is the stack.
 *
 * From the top: the Aerial map dashed (in a later update), the Surface map, the datum's line, the
 * Geology map (the rock at the surface, no depth of its own), then the Underground maps **to
 * scale**, 0 to 10 below the datum, the first 0.2 hatched (no band starts there). The map in view
 * (or the card chosen) takes the secondary accent, as the switcher's current segment does; each
 * map keeps its own marks. Depths are in the world's unit, a label only.
 */
export const MapStack = Object.freeze({
    DEPTH_KM,
    TICK_KM,
    NAMED_KM,

    /**
     * A depth's place down the stack's underground part, as CSS percentages.
     * @param {number} top
     * @param {number} bottom
     * @returns {{at: string, size: string}}
     */
    place(top, bottom) {
        return { at: at(top), size: at(bottom - top) };
    },

    /**
     * The depth marks down the underground part, every TICK_KM, in the world's unit.
     * @param {string} unit
     * @returns {{at: string, label: string}[]}
     */
    ticks(unit) {
        const marks = [];
        for (let km = TICK_KM; km <= DEPTH_KM + 1e-9; km += TICK_KM) marks.push({ at: at(km), label: `${number(km)} ${unit}` });
        return marks;
    },

    /** The depths no band can take (the first BAND_LIMITS.TOP_KM under the datum), hatched. */
    nearSurface(unit) {
        return { kind: "hatch", ...MapStack.place(0, BAND_LIMITS.TOP_KM), tooltip: platform.i18n.format("FILRODENSWMB.UI.StackNearSurface", { depth: number(BAND_LIMITS.TOP_KM), unit }) };
    },

    /** "0.5–2 km", a band's depths short, in the world's unit. */
    short(band, unit) {
        return platform.i18n.format("FILRODENSWMB.UI.StackBandShort", { top: number(band.top), bottom: number(band.bottom), unit });
    },

    /**
     * The stack as a picker (the overview, the popover, the folded menu).
     * @param {object} app - The studio (for the world's unit).
     * @param {object[]} maps - The world's maps, each as the layer switcher's segment gives it (its
     *   id, mapId, icon, full name, current, action, disabled, tooltip and marks, and an Underground
     *   map's band), or as the overview's card does (see WorldOverview), with its `type`.
     * @param {{menu?: boolean, select?: boolean}} [options] - In a menu (its rows menu items), or
     *   choosing a card in the overview (selectMapCard) rather than switching map.
     * @returns {object} What map-stack.hbs reads.
     */
    context(app, maps, { menu = false, select = false } = {}) {
        const { i18n } = platform;
        const unit = cleanUnit(app.uiState?.mapUnit);
        const row = (map, where, short = false) => ({
            id: map.id,
            icon: map.icon,
            // An Underground map named short, as its segment is ("the Deeps"), in full in its tooltip
            name: (short && map.short) || (map.full ?? map.name),
            where,
            current: !!map.current,
            disabled: !!map.disabled,
            // Switching map, as the segment does; or choosing its card, as a card does
            action: select ? (map.disabled ? null : "selectMapCard") : map.action ?? null,
            mapId: select ? null : map.mapId ?? null,
            map: select ? map.id : null,
            marks: map.marks ?? [],
            tooltip: map.tooltip ?? [map.full ?? map.name, where].filter(Boolean).join(" · "),
        });
        const surface = maps.find((map) => map.type === "surface");
        const geology = maps.find((map) => map.type === "geology");
        const underground = maps.filter((map) => map.type === "underground" && WorldRecord.band(map.band));
        const rows = underground.map((map) => {
            const band = WorldRecord.band(map.band);
            const where = i18n.format("FILRODENSWMB.UI.UndergroundBandDown", { top: number(band.top), bottom: number(band.bottom), unit });
            return { ...row(map, MapStack.short(band, unit), true), kind: "map", ...MapStack.place(band.top, band.bottom), thin: band.bottom - band.top < NAMED_KM, tooltip: map.tooltip ?? `${map.full ?? map.name} · ${where}` };
        });
        return {
            menu,
            label: i18n.localize("FILRODENSWMB.UI.StackLabel"),
            aerial: { icon: "public", name: i18n.localize("FILRODENSWMB.UI.LayerAerialFull"), where: i18n.localize("FILRODENSWMB.UI.StackAerialWhere"), tooltip: i18n.localize("FILRODENSWMB.UI.AddMapAerialLater") },
            above: surface ? [row(surface, i18n.localize("FILRODENSWMB.UI.StackSurfaceWhere"))] : [],
            under: geology ? [row(geology, i18n.localize("FILRODENSWMB.UI.StackGeologyWhere"))] : [],
            ticks: MapStack.ticks(unit),
            rows: [MapStack.nearSurface(unit), ...rows],
        };
    },
});
