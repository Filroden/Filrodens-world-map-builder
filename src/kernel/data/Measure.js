import { platform } from "../../platform/index.js";
import { placesFor } from "./MapUnit.js";
import * as ExactMath from "../util/ExactMath.js";

/**
 * Every measure the studio shows, written one way (the Units track): distances, areas, heights,
 * densities and shares, on every map type and on settlement maps. Nothing else writes a
 * unit or rounds a measure for display (tests/ui/measures.test.mjs holds it).
 *
 * Each function takes the world's unit (MapUnit.unitOf) and a value as the model stores it (km,
 * km², metres from the map's sea level, people per km², km a day, a share from 0 to 1), works it
 * out in the user's own unit and writes it with the one precision rule: whole numbers from 10, one
 * decimal place from 1, two below, never more, trailing zeros dropped, in the reader's language's
 * digits and grouping. World maps measure in the unit alone; settlement maps in its smaller unit
 * (`small`). A control shows the precision of its own step instead (see RangeMeasure).
 *
 * The words are the `Measure*` strings, so a measure is one placeholder in any other string.
 */

/** A share as a percentage. */
const PERCENT = 100;
/** Below this many per cent, a share that is not nothing reads "under 1%". */
const UNDER = 0.5;

/** Writes a number with at most `places` decimal places, in the reader's language. */
function written(value, places) {
    if (!Number.isFinite(value)) return "";
    return new Intl.NumberFormat(platform.i18n.lang, { maximumFractionDigits: places }).format(value === 0 ? 0 : value);
}

/** Whether a value written with the rule's precision reads as nothing. */
function readsAsNothing(value) {
    const places = placesFor(value);
    return Math.round(Math.abs(value) * ExactMath.pow(10, places)) === 0;
}

export const Measure = Object.freeze({
    /**
     * A number in the unit it is shown in, with the one precision rule (or `places` when given).
     * @param {number} value
     * @param {number} [places]
     * @returns {string}
     */
    number(value, places = placesFor(value)) {
        return written(value, places);
    },

    /**
     * A distance in the world's unit ("12 leagues", "0.6 km").
     * @param {object} unit - MapUnit.unitOf.
     * @param {number} km
     * @returns {string}
     */
    distance(unit, km) {
        if (!Number.isFinite(km)) return "";
        return platform.i18n.format("FILRODENSWMB.UI.MeasureDistance", { value: Measure.distanceValue(unit, km), unit: unit.name });
    },

    /**
     * A distance already in the world's unit, written with it ("20 leagues"): a scale bar's
     * figure, which the user sets in the unit.
     * @param {object} unit
     * @param {number} value
     * @returns {string}
     */
    inUnit(unit, value) {
        if (!Number.isFinite(value)) return "";
        return platform.i18n.format("FILRODENSWMB.UI.MeasureDistance", { value: Measure.number(value), unit: unit.name });
    },

    /**
     * A range of two numbers already written in the unit, with it once ("0.4–1.2 km").
     * @param {object} unit
     * @param {string} from
     * @param {string} to
     * @returns {string}
     */
    range(unit, from, to) {
        return platform.i18n.format("FILRODENSWMB.UI.MeasureRange", { from, to, unit: unit.name });
    },

    /**
     * A distance's number alone, in the world's unit, for a string that writes one unit after two
     * numbers ("{width} × {height} {unit}"; the unit is `unit.name`).
     * @param {object} unit
     * @param {number} km
     * @returns {string}
     */
    distanceValue(unit, km) {
        return Measure.number(km / unit.km);
    },

    /**
     * An area in the world's unit squared ("3.4 leagues²").
     * @param {object} unit
     * @param {number} km2
     * @returns {string}
     */
    area(unit, km2) {
        if (!Number.isFinite(km2)) return "";
        return platform.i18n.format("FILRODENSWMB.UI.MeasureArea", { value: Measure.areaValue(unit, km2), unit: unit.name });
    },

    /** An area's number alone, in the unit squared. */
    areaValue(unit, km2) {
        return Measure.number(km2 / (unit.km * unit.km));
    },

    /**
     * A height from the map's sea level, the datum, in the world's unit: "1.24 km above the
     * datum", "0.35 km below the datum", or "at the datum" when it reads as nothing.
     * @param {object} unit
     * @param {number} metres - Metres above (or, negative, below) the map's sea level.
     * @returns {string}
     */
    height(unit, metres) {
        if (!Number.isFinite(metres)) return "";
        const shown = Measure.heightIn(unit, metres);
        if (readsAsNothing(shown)) return platform.i18n.localize("FILRODENSWMB.UI.MeasureAtDatum");
        const height = platform.i18n.format("FILRODENSWMB.UI.MeasureDistance", { value: Measure.number(Math.abs(shown)), unit: unit.name });
        return platform.i18n.format(shown > 0 ? "FILRODENSWMB.UI.MeasureAbove" : "FILRODENSWMB.UI.MeasureBelow", { height });
    },

    /**
     * A height on the Aerial map (Layers 4, Ken's answer 4), two figures in one: the ground's height
     * above its band's base, then its height above sea level, both in the world's unit as the
     * Surface map's heights are (Ken, 4a's checkpoint): "0.2 km high · 4.2 km above sea level",
     * each at its own precision.
     * @param {object} unit
     * @param {{base: number}} band - The Aerial map's band, km above the datum.
     * @param {number} metres - The ground's height above its band's base, in metres.
     * @returns {string}
     */
    skyHeight(unit, band, metres) {
        if (!Number.isFinite(metres) || !Number.isFinite(band?.base)) return "";
        const high = platform.i18n.format("FILRODENSWMB.UI.MeasureDistance", { value: Measure.distanceValue(unit, Math.max(0, metres) / 1000), unit: unit.name });
        const above = platform.i18n.format("FILRODENSWMB.UI.MeasureDistance", { value: Measure.distanceValue(unit, band.base + Math.max(0, metres) / 1000), unit: unit.name });
        return platform.i18n.format("FILRODENSWMB.UI.MeasureSkyHeight", { high, above });
    },

    /**
     * A height (or a depth, or a height difference) in the world's unit, as a number: metres
     * divided by the metres in one unit.
     * @param {object} unit
     * @param {number} metres
     * @returns {number}
     */
    heightIn(unit, metres) {
        return metres / 1000 / unit.km;
    },

    /**
     * A length or thickness in metres as a distance in the world's unit ("0.24 km"): the rock
     * above a cavern, a water line above a band's bottom.
     * @param {object} unit
     * @param {number} metres
     * @returns {string}
     */
    metres(unit, metres) {
        return Measure.distance(unit, metres / 1000);
    },

    /**
     * A density per the world's unit squared ("40 per km²", "920 per league²").
     * @param {object} unit
     * @param {number} perKm2
     * @returns {string}
     */
    density(unit, perKm2) {
        if (!Number.isFinite(perKm2)) return "";
        return platform.i18n.format("FILRODENSWMB.UI.MeasurePerArea", { value: Measure.densityValue(unit, perKm2), unit: unit.name });
    },

    /** A density's number alone, per the unit squared. */
    densityValue(unit, perKm2) {
        return Measure.number(perKm2 * unit.km * unit.km);
    },

    /** "{unit}²", the unit an area field is typed in. */
    areaUnit(unit) {
        return platform.i18n.format("FILRODENSWMB.UI.MeasureAreaUnit", { unit: unit.name });
    },

    /**
     * A share as a whole percentage ("57%"), "under 1%" for a share that is not nothing but
     * would read as 0%.
     * @param {number} fraction - 0 to 1.
     * @returns {string}
     */
    share(fraction) {
        if (!Number.isFinite(fraction)) return "";
        const percent = fraction * PERCENT;
        if (percent > 0 && percent < UNDER) return platform.i18n.localize("FILRODENSWMB.UI.MeasureShareUnder");
        return platform.i18n.format("FILRODENSWMB.UI.MeasureShare", { value: written(Math.round(percent), 0) });
    },

    /**
     * A count, with the language's grouping ("7,987").
     * @param {number} count
     * @returns {string}
     */
    count(count) {
        return written(count, 0);
    },

    /**
     * A string with a count in it, in the count's form (FA5c): `${key}One` when there is one ("1
     * tunnel"), `key` otherwise ("2 tunnels"), the count written with the language's grouping.
     * Every key read this way has its One form in en.json (tests/ui/strings.test.mjs).
     * @param {string} key
     * @param {number} count
     * @param {object} [values] - The string's other placeholders.
     * @returns {string}
     */
    counted(key, count, values = {}) {
        return platform.i18n.format(count === 1 ? `${key}One` : key, { ...values, count: written(count, 0) });
    },

    /**
     * A distance on a settlement map, in the world's smaller unit ("350 m", "1,600 m").
     * @param {object} unit
     * @param {number} km
     * @returns {string}
     */
    small(unit, km) {
        if (!Number.isFinite(km)) return "";
        return platform.i18n.format("FILRODENSWMB.UI.MeasureDistance", { value: Measure.smallValue(unit, km), unit: unit.small.name });
    },

    /** A settlement map's distance as a number alone, in the smaller unit. */
    smallValue(unit, km) {
        return Measure.number(km / unit.small.km);
    },

    /**
     * A legend's ticks in the unit shown: as configured when nothing is converted (the scale is 1),
     * else each converted and rounded to one significant figure, so the legend reads round numbers
     * in the user's own unit. Each tick comes back with where it falls as stored.
     * @param {number[]} values - The ticks as stored.
     * @param {number} scale - Shown per stored.
     * @returns {{shown: number, at: number}[]}
     */
    ticks(values, scale) {
        return values.map((value) => {
            if (scale === 1 || value === 0) return { shown: value, at: value };
            const shown = Number((value * scale).toPrecision(1));
            return { shown, at: shown / scale };
        });
    },
});
