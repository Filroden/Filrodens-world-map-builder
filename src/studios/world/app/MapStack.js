import { niceDistance, stepPlaces } from "../../../kernel/data/MapUnit.js";
import { Measure } from "../../../kernel/data/Measure.js";
import { mapUnitOf } from "../data/MapScale.js";
import { BAND_LIMITS, WorldRecord } from "../../../kernel/worlds/WorldRecord.js";
import { platform } from "../../../platform/index.js";

/** The depth the stack's underground part runs to: the deepest a band can reach. */
const DEPTH_KM = BAND_LIMITS.BOTTOM_KM;
/** About every how many kilometres the depth is marked (a round number of the world's unit). */
const TICK_KM = 2;
/** Percent, for a depth's place down the underground part. */
const PERCENT = 100;
/** A band thinner than this (km) is too thin for its name: its tooltip has it. */
const NAMED_KM = 0.6;
/** A band thinner than this (km) has room for its name only, not where it lies under it (FA5b, 1.2). */
const TWO_LINES_KM = 1.5;

/** A depth as its place down the underground part, as a CSS percentage. */
const at = (km) => `${Number(((km / DEPTH_KM) * PERCENT).toFixed(3))}%`;

/** An arrow key moves a band's edge about this far (km; BandGauge), so its depths are read to this step. */
export const BAND_KEY_KM = 0.01;

/**
 * A band's depth (km) as a number in the world's unit, at the precision of the gauge's arrow-key
 * step, since that is how finely it can be set (Ken, 2026-12-10: a control's value reads at its
 * step's precision wherever it is shown).
 * @param {object} unit - MapUnit.unitOf.
 * @param {number} km
 */
export function bandDepth(unit, km) {
    return Measure.number(km / unit.km, stepPlaces(niceDistance(BAND_KEY_KM / unit.km)));
}

/** A depth (km) as a number in the world's unit (see Measure). */
function number(unit, km) {
    return bandDepth(unit, km);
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
 * From the top: the Aerial map where the world has one (Layers 4), the Surface map, the datum's line, the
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
     * The depth marks down the underground part, every round number of the world's unit nearest
     * TICK_KM, labelled in the unit.
     * @param {object} unit - MapUnit.unitOf.
     * @returns {{at: string, label: string}[]}
     */
    ticks(unit) {
        const marks = [];
        const step = niceDistance(TICK_KM / unit.km);
        for (let value = step; value * unit.km <= DEPTH_KM + 1e-9; value += step) marks.push({ at: at(value * unit.km), label: Measure.inUnit(unit, Number(value.toPrecision(12))) });
        return marks;
    },

    /** The depths no band can take (the first BAND_LIMITS.TOP_KM under the datum), hatched. */
    nearSurface(unit) {
        return { kind: "hatch", ...MapStack.place(0, BAND_LIMITS.TOP_KM), tooltip: platform.i18n.format("FILRODENSWMB.UI.StackNearSurface", { depth: number(unit, BAND_LIMITS.TOP_KM), unit: unit.name }) };
    },

    /** "0.5 to 2 km", a band's depths short, in the world's unit. */
    short(band, unit) {
        return platform.i18n.format("FILRODENSWMB.UI.StackBandShort", { top: number(unit, band.top), bottom: number(unit, band.bottom), unit: unit.name });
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
        const unit = mapUnitOf(app.uiState);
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
        // The Aerial map (Layers 4), above the Surface map, its band in its line
        const aerial = maps.find((map) => map.type === "aerial" && WorldRecord.skyBand(map.sky));
        const geology = maps.find((map) => map.type === "geology");
        const underground = maps.filter((map) => map.type === "underground" && WorldRecord.band(map.band));
        const rows = underground.map((map) => {
            const band = WorldRecord.band(map.band);
            const where = i18n.format("FILRODENSWMB.UI.UndergroundBandDown", { top: number(unit, band.top), bottom: number(unit, band.bottom), unit: unit.name });
            return { ...row(map, MapStack.short(band, unit), true), kind: "map", ...MapStack.place(band.top, band.bottom), thin: band.bottom - band.top < NAMED_KM, oneLine: band.bottom - band.top < TWO_LINES_KM, tooltip: map.tooltip ?? `${map.full ?? map.name} · ${where}` };
        });
        return {
            menu,
            label: i18n.localize("FILRODENSWMB.UI.StackLabel"),
            above: [...(aerial ? [row(aerial, i18n.format("FILRODENSWMB.UI.AerialBandWords", { base: number(unit, aerial.sky.base), top: number(unit, aerial.sky.top), unit: unit.name }), true)] : []), ...(surface ? [row(surface, i18n.localize("FILRODENSWMB.UI.StackSurfaceWhere"))] : [])],
            under: geology ? [row(geology, i18n.localize("FILRODENSWMB.UI.StackGeologyWhere"))] : [],
            ticks: MapStack.ticks(unit),
            rows: [MapStack.nearSurface(unit), ...rows],
        };
    },
});
