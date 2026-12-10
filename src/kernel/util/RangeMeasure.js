import { niceDistance, stepPlaces } from "../data/MapUnit.js";

/**
 * Controls that take a measure, stepping in the world's unit (the Units track; Ken, 2026-12-10):
 * one helper for every slider and number field whose setting is a distance, a height or a speed,
 * so none is reworked by hand and no saved scale changes.
 *
 * A control is described as it is stored (its range, step and value in km, map pixels or the
 * elevation's 0 to 1) and by how a stored value becomes the one shown in the unit:
 * `shown = stored × scale + offset` (1 / km in one unit for km; km a pixel / km in one unit for
 * map pixels; 10 / km in one unit for an elevation as a height, with −sea level × that as the
 * offset for an absolute elevation). `control` gives the control's shown range and value and a
 * round step (1, 2 or 5 × 10ⁿ in the unit: the stored step converted and rounded, so a world in
 * km steps as it always has), and the precision it shows, which is its step's.
 *
 * A slider (the shared-range partial's `measure`) works as a curved one does (RangeCurve): its
 * position is the shown value and `data-value` the stored one, which is what is read and saved.
 * The stored value is kept, to the last digit, for as long as the slider sits at its position;
 * only a move works out a new one. A number field takes the same range and step, and its handler
 * stores `stored(value, scale, offset)`.
 *
 * No host calls and no platform import (the shell's dialogues read sliders, and the platform
 * imports them), so it is tested in Node.
 */
export class RangeMeasure {
    /** Significant figures a worked-out stored value keeps (enough, with no binary tail). */
    static #FIGURES = 12;
    /** A hair, so a range end on a step is not rounded past it. */
    static #EPS = 1e-9;

    /**
     * A control in the unit shown.
     * @param {{min: number, max: number, step: number, value: number, scale?: number, offset?: number}} control - As stored.
     * @returns {{min: number, max: number, step: number, value: number, display: string, places: number, measure: {scale: number, offset: number, stored: number, places: number}}}
     */
    static control({ min, max, step, value, scale = 1, offset = 0 }) {
        // A map with no scale yet reads as stored
        if (!Number.isFinite(scale) || scale === 0) scale = 1;
        const shown = (stored) => stored * scale + offset;
        const shownStep = niceDistance(Math.abs(step * scale));
        const places = stepPlaces(shownStep);
        const round = (number) => Number(number.toFixed(places));
        let low = shown(min);
        let high = shown(max);
        if (low > high) [low, high] = [high, low];
        // Inwards to a step, so every position the control can take is a value the setting allows
        low = round(Math.ceil(low / shownStep - RangeMeasure.#EPS) * shownStep);
        high = round(Math.floor(high / shownStep + RangeMeasure.#EPS) * shownStep);
        const position = Number(shown(Number(value)).toPrecision(RangeMeasure.#FIGURES));
        return {
            min: low,
            max: high,
            step: shownStep,
            value: position,
            display: RangeMeasure.format(position, places),
            places,
            measure: { scale, offset, stored: Number(value), places },
        };
    }

    /**
     * A stored value from one shown.
     * @param {number} shown
     * @param {number} [scale=1]
     * @param {number} [offset=0]
     * @returns {number}
     */
    static stored(shown, scale = 1, offset = 0) {
        return Number(((Number(shown) - offset) / scale).toPrecision(RangeMeasure.#FIGURES));
    }

    /** Whether an input is a measured control. */
    static isMeasured(input) {
        return input?.dataset?.measureScale !== undefined && Number.isFinite(Number.parseFloat(input.dataset.measureScale));
    }

    /** A measured input's scale and offset. */
    static #terms(input) {
        return { scale: Number.parseFloat(input.dataset.measureScale), offset: Number.parseFloat(input.dataset.measureOffset) || 0 };
    }

    /**
     * A measured slider's stored value, after it has moved: the stored value while the slider still
     * sits at that value's position (within half a step), or the value of its new position.
     * @param {HTMLInputElement} input
     * @returns {number}
     */
    static settle(input) {
        const { scale, offset } = RangeMeasure.#terms(input);
        const position = Number.parseFloat(input.value);
        const stored = Number.parseFloat(input.dataset.value);
        const step = Number.parseFloat(input.step) || 1;
        const value = Number.isFinite(stored) && Math.abs(stored * scale + offset - position) < step / 2 ? stored : RangeMeasure.stored(position, scale, offset);
        input.dataset.value = String(value);
        return value;
    }

    /**
     * Moves a measured slider to a stored value, as a double-click reset or Revert changes does: its
     * position goes to the value's, and its stored value is the one asked for.
     * @param {HTMLInputElement} input
     * @param {number} stored
     */
    static setValue(input, stored) {
        const { scale, offset } = RangeMeasure.#terms(input);
        input.dataset.value = String(stored);
        input.value = String(Number(stored) * scale + offset);
    }

    /**
     * A shown value as a control writes it: with its step's decimal places, in the reader's
     * language, and in words where the control has its own (Sea level's "Raised by …"; see `words`).
     * @param {number} value
     * @param {number} places
     * @param {{up: string, down: string, zero: string}|null} [words] - Each with `{value}` for the number.
     * @returns {string}
     */
    static format(value, places, words = null) {
        const number = (amount) => new Intl.NumberFormat(globalThis.document?.documentElement?.lang || undefined, { maximumFractionDigits: places }).format(amount);
        if (!words) return number(Number(value.toFixed(places)) || 0);
        const rounded = Number(value.toFixed(places));
        if (rounded === 0) return words.zero;
        return (rounded > 0 ? words.up : words.down).replace("{value}", number(Math.abs(rounded)));
    }

    /**
     * What a measured slider shows at its position.
     * @param {HTMLInputElement} input
     * @returns {string}
     */
    static shown(input) {
        const places = Number.parseInt(input.dataset.measurePlaces, 10) || 0;
        let words;
        try {
            words = input.dataset.measureWords ? JSON.parse(input.dataset.measureWords) : null;
        } catch {
            words = null;
        }
        return RangeMeasure.format(Number.parseFloat(input.value) || 0, places, words);
    }
}
