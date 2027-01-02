import { FILRODENSWMB } from "../../config.js";
import * as ExactMath from "../util/ExactMath.js";

/**
 * The world's unit: the name every distance, area and height the studio shows is written in, how
 * many kilometres one of it is, and the smaller unit settlement maps measure in (the Units track).
 *
 * The model measures in kilometres behind the scenes (see Schema.effectiveKmPerPx), and nothing
 * saved is ever converted: a figure is worked out in km and shown divided by the unit's size. The
 * size defaults to 1, so a world that never sets it reads its figures as it always has, under its
 * own name for the unit ("leagues" of one kilometre each, until the user says a league is 4.8).
 * World maps measure in the unit alone, with decimals; settlement maps in the smaller unit, metres
 * unless the user names their own once the unit is renamed (Ken, 2026-12-10).
 *
 * The words are Measure's (kernel/data/Measure.js); this file has no host calls and never imports
 * the platform, since the shell's sliders read it and the platform imports the shell's dialogues.
 * It is tested in Node.
 */

const UNIT = FILRODENSWMB.MAP_UNIT;

/** Decimal places shown for a value in its unit, by its size: whole numbers from 10, one from 1, two below. */
const WHOLE_FROM = 10;
const TENTHS_FROM = 1;
const DECIMAL_BASE = 10;
/** Kilometres in a metre: settlement maps' smaller unit when the user names none. */
const KM_PER_METRE = 0.001;

/**
 * A unit name made usable: trimmed text, or the default when there is none.
 * @param {*} value
 * @returns {string}
 */
export function cleanUnit(value) {
    const text = typeof value === "string" ? value.trim() : "";
    return text || UNIT.DEFAULT;
}

/**
 * Kilometres in one unit made usable: a number within the field's range, or 1.
 * @param {*} value
 * @returns {number}
 */
export function cleanUnitKm(value) {
    const number = typeof value === "string" && !value.trim() ? Number.NaN : Number(value);
    return Number.isFinite(number) && number >= UNIT.KM_RANGE.MIN && number <= UNIT.KM_RANGE.MAX ? number : 1;
}

/**
 * How many of the smaller unit make one unit, made usable: a number within the field's range, or
 * null when none is set.
 * @param {*} value
 * @returns {number|null}
 */
export function cleanSmallPer(value) {
    const number = typeof value === "string" && !value.trim() ? Number.NaN : Number(value);
    return Number.isFinite(number) && number >= UNIT.SMALL_PER_RANGE.MIN && number <= UNIT.SMALL_PER_RANGE.MAX ? number : null;
}

/**
 * A world's unit, from the studio's state (or anything holding the same keys): its name, the
 * kilometres in one of it, whether it is renamed from the default, and the smaller unit with the
 * kilometres in one of that. The smaller unit is the user's own only while the unit is renamed
 * and both its name and its count are set; otherwise metres, worked out exactly whatever the unit.
 *
 * @param {{mapUnit?: string, mapUnitKm?: number, mapSmallUnit?: string, mapSmallUnitPer?: number}|null} state
 * @returns {{name: string, km: number, renamed: boolean, small: {name: string, km: number}}}
 */
export function unitOf(state) {
    const name = cleanUnit(state?.mapUnit);
    const km = cleanUnitKm(state?.mapUnitKm);
    const renamed = name !== UNIT.DEFAULT;
    const smallName = typeof state?.mapSmallUnit === "string" ? state.mapSmallUnit.trim() : "";
    const per = cleanSmallPer(state?.mapSmallUnitPer);
    const small = renamed && smallName && per !== null ? { name: smallName, km: km / per } : { name: UNIT.SMALL_DEFAULT, km: KM_PER_METRE };
    return Object.freeze({ name, km, renamed, small: Object.freeze(small) });
}

/**
 * How many of the smaller unit make one unit when the user names none: metres, so 1,000 for a
 * kilometre, 4,800 for a league of 4.8 km (World setup's placeholder).
 * @param {number} km - Kilometres in one unit.
 * @returns {number}
 */
export function metresIn(km) {
    return Number((cleanUnitKm(km) / KM_PER_METRE).toPrecision(12));
}

/**
 * The unit a saved map uses: its own, or, for a map saved before it had a unit, its scale bar's
 * units text, whatever it says ("Miles", the bar's old built-in text, included). That text
 * labelled a hand-set bar, and the map keeps that bar (its Match world scale stays off), so
 * keeping the text keeps the bar reading as the user made it; whether "Miles" was chosen or left
 * as it was cannot be told. Nothing is changed, so `converted` is always false.
 *
 * @param {object} payload - A map's data as saved.
 * @returns {{unit: string, converted: boolean}}
 */
export function unitFromSaved(payload) {
    if (typeof payload?.mapUnit === "string" && payload.mapUnit.trim()) return { unit: payload.mapUnit.trim(), converted: false };
    return { unit: cleanUnit(payload?.params?.cartography?.scaleUnits), converted: false };
}

/**
 * The decimal places a value in its unit is shown with: none from 10, one from 1, two below (the
 * one precision rule every readout follows).
 * @param {number} value
 * @returns {number}
 */
export function placesFor(value) {
    const size = Math.abs(value);
    if (size >= WHOLE_FROM) return 0;
    if (size >= TENTHS_FROM) return 1;
    return 2;
}

/**
 * The decimal places a control's step has (two for 0.05, none for 5): what a control shows its
 * value with (Ken, 2026-12-10: a control shows the precision of its own step).
 * @param {number} step
 * @returns {number}
 */
export function stepPlaces(step) {
    if (!(step > 0)) return 0;
    let places = 0;
    while (places < UNIT.MAX_STEP_PLACES && Math.abs(Math.round(step * ExactMath.pow(DECIMAL_BASE, places)) - step * ExactMath.pow(DECIMAL_BASE, places)) > 1e-9 * ExactMath.pow(DECIMAL_BASE, places)) places++;
    return places;
}

/**
 * The round number nearest to a given one: 1, 2 or 5 (UNIT.NICE_STEPS) times a power of ten,
 * compared on a logarithmic scale so that, say, 3.3 rounds to 5 rather than 2 only when it is
 * proportionally closer. Used for the scale bar's tick and a control's step, in whatever unit
 * they are shown in.
 * @param {number} value - Greater than 0.
 * @returns {number}
 */
export function niceDistance(value) {
    if (!(value > 0)) return UNIT.NICE_STEPS[0];
    const power = Math.floor(ExactMath.log10(value));
    let best = null;
    // The steps of this decade and the first of the next, so 8 can round up to 10
    for (const exponent of [power, power + 1]) {
        for (const step of UNIT.NICE_STEPS) {
            const candidate = step * ExactMath.pow(DECIMAL_BASE, exponent);
            const distance = Math.abs(ExactMath.log(candidate / value));
            if (best === null || distance < best.distance) best = { candidate, distance };
        }
    }
    return Number(best.candidate.toPrecision(1));
}

/**
 * The scale bar's major tick when it matches the world's scale: the round distance in the unit
 * nearest to what the bar's own interval measures, and the interval in pixels that measures
 * exactly that. The bar's interval is kept as the length the user wants a tick to be, so the drawn
 * tick stays close to it whatever the map's scale.
 * @param {number} kmPerPx
 * @param {number} intervalPx - The bar's interval as set.
 * @param {number} [unitKm=1] - Kilometres in one unit.
 * @returns {{value: number, intervalPx: number}}
 */
export function worldScaleTick(kmPerPx, intervalPx, unitKm = 1) {
    const value = niceDistance((intervalPx * kmPerPx) / unitKm);
    return { value, intervalPx: (value * unitKm) / kmPerPx };
}
