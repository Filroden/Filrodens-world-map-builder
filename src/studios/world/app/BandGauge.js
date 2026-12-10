import { niceDistance } from "../../../kernel/data/MapUnit.js";
import { mapUnitOf } from "../data/MapScale.js";
import { BAND_LIMITS } from "../../../kernel/worlds/WorldRecord.js";
import { platform } from "../../../platform/index.js";
import { RangeTrack } from "../../../shell/RangeTrack.js";
import { BAND_KEY_KM, MapStack, bandDepth } from "./MapStack.js";

/** A grip dragged snaps to about this many km (a round number of the world's unit; see stepKm). */
const DRAG_STEP = 0.1;
/** An arrow key moves a grip about this far (km); Page Up and Page Down, PAGE_STEP. */
const KEY_STEP = BAND_KEY_KM;
const PAGE_STEP = 0.1;
/** Depths are kept to the metre, as the band's record keeps them (WorldRecord.band). */
const metre = (value) => Math.round(value * 1000) / 1000;
/** Events the gauge has handled already (a dialogue drawn inside the studio is bound twice). */
const HANDLED = new WeakSet();

/** A depth (km) as a number in the world's unit, at the arrow key's step (see MapStack.bandDepth). */
function number(unit, km) {
    return bandDepth(unit, km);
}

/** The free depth a band lies in, or the first a band fits in when it lies in none. */
function slotOf(slots, band) {
    const usable = slots.filter((slot) => slot.usable);
    return usable.find((slot) => slot.top <= band.top + 1e-6 && band.bottom <= slot.bottom + 1e-6) ?? usable[0] ?? null;
}

/**
 * The depth gauge (Sub B2a2b1; board Sb9 C, without Top and Bottom fields): the map stack's
 * underground part made live, in **Add a map…** and an Underground map's **Map setup**, in place of
 * the band's fields and the list of bands taken.
 *
 * - The world's other bands are drawn solid and named; the first 0.2 under the datum and any free
 *   depth thinner than 0.2 are hatched and can't be chosen; every other free depth is a **slot**, a
 *   button. In Map setup the map's own band is free for itself, so the depths either side of it
 *   are one slot.
 * - **Choosing a slot** (a click, or Tab to it and Enter) moves the band there, keeping its
 *   thickness where it fits, else filling the slot.
 * - The band's **two grips** are vertical sliders (RangeTrack's downward axis), held to the slot
 *   and to the least thickness: dragged they snap to DRAG_STEP; an arrow key moves one KEY_STEP
 *   (Arrow Down deeper), Page Up and Page Down PAGE_STEP, Home and End to the slot's edges. Each
 *   reads its depth for assistive technology; the band's row reads the two.
 *
 * Its value is a hidden input ("top,bottom"), changed (a `change` event) when a drag ends, a key
 * moves a grip or a slot is chosen: in Map setup it writes the map's draft (UndergroundPanel), so
 * nothing is remade until Remake caverns…; in Add a map… it is read when the map is added.
 */
export const BandGauge = Object.freeze({
    DRAG_STEP,
    KEY_STEP,
    PAGE_STEP,

    /**
     * What map-stack.hbs reads to draw the gauge.
     * @param {object} app - The studio (the world's Underground maps and unit).
     * @param {object} options
     * @param {{top: number, bottom: number}} options.band - The band shown.
     * @param {string} options.name - What the band's row is called (the map's name, or the one it will go by).
     * @param {string|null} [options.exceptId] - The map whose own band this is (Map setup).
     * @param {string} [options.input] - The hidden input's attributes: `name` (Add a map…) or `field` (Map setup's data-underground-field).
     * @param {boolean} [options.disabled] - Read only (view only, a regional world's carried map).
     */
    context(app, { band, name, exceptId = null, input = { name: "band" }, disabled = false }) {
        const { i18n } = platform;
        const unit = mapUnitOf(app.uiState);
        const maps = app.underground?.ordered ?? [];
        const slots = app.underground?.freeSlots?.(exceptId) ?? [];
        const slot = slotOf(slots, band);
        const rows = [MapStack.nearSurface(unit)];
        for (const map of maps) {
            if (map.id === exceptId) continue;
            rows.push({ kind: "taken", icon: "underground", name: map.names.short, where: MapStack.short(map.band, unit), thin: map.band.bottom - map.band.top < MapStack.NAMED_KM, ...MapStack.place(map.band.top, map.band.bottom), tooltip: `${map.names.full} · ${i18n.format("FILRODENSWMB.UI.UndergroundBandDown", { top: number(unit, map.band.top), bottom: number(unit, map.band.bottom), unit: unit.name })}` });
        }
        for (const gap of slots) {
            const words = i18n.format("FILRODENSWMB.UI.StackBandShort", { top: number(unit, gap.top), bottom: number(unit, gap.bottom), unit: unit.name });
            if (!gap.usable) {
                rows.push({ kind: "hatch", ...MapStack.place(gap.top, gap.bottom), tooltip: i18n.format("FILRODENSWMB.UI.GaugeTooThin", { depths: words, thick: number(unit, BAND_LIMITS.MIN_KM), unit: unit.name }) });
                continue;
            }
            const on = !!slot && slot.top === gap.top && slot.bottom === gap.bottom;
            rows.push({ kind: "slot", on, thin: gap.bottom - gap.top < MapStack.NAMED_KM, slot: `${gap.top},${gap.bottom}`, label: i18n.format("FILRODENSWMB.UI.GaugeFree", { depths: words }), ...MapStack.place(gap.top, gap.bottom), tooltip: on ? i18n.format("FILRODENSWMB.UI.GaugeSlotChosen", { depths: words }) : i18n.format("FILRODENSWMB.UI.GaugeSlotChoose", { depths: words }) });
        }
        return {
            gauge: true,
            disabled,
            label: i18n.localize("FILRODENSWMB.UI.GaugeLabel"),
            aboveNote: i18n.localize("FILRODENSWMB.UI.GaugeAbove"),
            ticks: MapStack.ticks(unit),
            rows,
            unit,
            slot: slot ? { top: slot.top, bottom: slot.bottom } : { top: BAND_LIMITS.TOP_KM, bottom: BAND_LIMITS.BOTTOM_KM },
            band: {
                name,
                top: band.top,
                bottom: band.bottom,
                reading: MapStack.short(band, unit),
                ...MapStack.place(band.top, band.bottom),
                topAt: MapStack.place(band.top, band.top).at,
                bottomAt: MapStack.place(band.bottom, band.bottom).at,
                topText: BandGauge.edgeText(band.top, unit),
                bottomText: BandGauge.edgeText(band.bottom, unit),
            },
            input,
            minThick: BAND_LIMITS.MIN_KM,
            hint: i18n.format("FILRODENSWMB.UI.GaugeHint", { top: number(unit, BAND_LIMITS.TOP_KM), bottom: number(unit, BAND_LIMITS.BOTTOM_KM), thick: number(unit, BAND_LIMITS.MIN_KM), unit: unit.name }),
        };
    },

    /** A grip's depth for assistive technology: "2 km down". */
    edgeText(value, unit) {
        return platform.i18n.format("FILRODENSWMB.UI.GaugeEdgeValue", { depth: number(unit, value), unit: unit.name });
    },

    /**
     * A grip moved to a value: held inside the slot and at least the least thickness from the other
     * grip, kept to the metre.
     * @param {[number, number]} band - [top, bottom].
     * @param {0|1} edge - The top (0) or the bottom (1).
     * @param {number} value
     * @param {{top: number, bottom: number}} slot
     * @returns {[number, number]}
     */
    moveEdge([top, bottom], edge, value, slot) {
        const thick = BAND_LIMITS.MIN_KM;
        if (edge === 0) return [metre(Math.min(Math.max(value, slot.top), bottom - thick)), bottom];
        return [top, metre(Math.max(Math.min(value, slot.bottom), top + thick))];
    },

    /**
     * The band moved into a slot: at its top, as thick as before where that fits, else filling it.
     * @param {[number, number]} band
     * @param {{top: number, bottom: number}} slot
     * @returns {[number, number]}
     */
    intoSlot([top, bottom], slot) {
        const thick = bottom - top;
        return [slot.top, metre(Math.min(slot.bottom, slot.top + thick))];
    },

    /**
     * A step of about `km` as a round number of the world's unit (1, 2 or 5 × 10ⁿ), in km: grips
     * move in the unit, as every control does (the Units track).
     * @param {number} km
     * @param {number} [unitKm=1]
     */
    stepKm(km, unitKm = 1) {
        return niceDistance(km / unitKm) * unitKm;
    },

    /** A value dragged or keyed, snapped to a step of the world's unit (DRAG_STEP's by default), kept to the metre. */
    snap(value, unitKm = 1, step = DRAG_STEP) {
        const each = BandGauge.stepKm(step, unitKm);
        return metre(Math.round(value / each) * each);
    },

    /**
     * Listens on a container for its gauges: their grips' drags and keys, and their slots.
     * @param {HTMLElement} root
     */
    bind(root) {
        root.addEventListener("pointerdown", (event) => {
            const grip = event.target.closest?.("[data-band-gauge] [data-band-edge]");
            const gauge = grip?.closest("[data-band-gauge]");
            if (!gauge || HANDLED.has(event) || gauge.hasAttribute("data-disabled")) return;
            HANDLED.add(event);
            grip.focus?.();
            const edge = Number(grip.dataset.bandEdge);
            const before = valueOf(gauge).join(",");
            RangeTrack.dragEdge(event, grip, gauge.querySelector("[data-band-track]"), {
                min: 0,
                max: MapStack.DEPTH_KM,
                axis: "y",
                set: (value) => write(gauge, BandGauge.moveEdge(valueOf(gauge), edge, BandGauge.snap(value, unitOfGauge(gauge).km), slotOfGauge(gauge))),
                onEnd: () => {
                    if (valueOf(gauge).join(",") !== before) commit(gauge);
                },
            });
        });
        root.addEventListener("keydown", (event) => {
            const grip = event.target.closest?.("[data-band-gauge] [data-band-edge]");
            const gauge = grip?.closest("[data-band-gauge]");
            if (!gauge || HANDLED.has(event) || gauge.hasAttribute("data-disabled")) return;
            const edge = Number(grip.dataset.bandEdge);
            const slot = slotOfGauge(gauge);
            const band = valueOf(gauge);
            const unitKm = unitOfGauge(gauge).km;
            const keyed = RangeTrack.stepKey(event, band[edge], { min: slot.top, max: slot.bottom, step: BandGauge.stepKm(KEY_STEP, unitKm), pageStep: BandGauge.stepKm(PAGE_STEP, unitKm), axis: "y" });
            if (keyed === null) return;
            // On the unit's own steps, but for the slot's edges (Home and End)
            const value = keyed === slot.top || keyed === slot.bottom ? keyed : BandGauge.snap(keyed, unitKm, KEY_STEP);
            HANDLED.add(event);
            event.preventDefault();
            event.stopPropagation();
            const moved = BandGauge.moveEdge(band, edge, value, slot);
            if (moved.join(",") === band.join(",")) return;
            write(gauge, moved);
            commit(gauge);
        });
        root.addEventListener("click", (event) => {
            const button = event.target.closest?.("[data-band-gauge] [data-gauge-slot]");
            const gauge = button?.closest("[data-band-gauge]");
            if (!gauge || HANDLED.has(event)) return;
            HANDLED.add(event);
            event.preventDefault();
            if (gauge.hasAttribute("data-disabled") || button.getAttribute("aria-pressed") === "true") return;
            const [top, bottom] = button.dataset.gaugeSlot.split(",").map(Number);
            const slot = { top, bottom };
            // The slot chosen, the others offered again (a dialogue is not drawn again; Map setup is)
            for (const other of gauge.querySelectorAll("[data-gauge-slot]")) other.setAttribute("aria-pressed", String(other === button));
            gauge.dataset.slotTop = String(top);
            gauge.dataset.slotBottom = String(bottom);
            write(gauge, BandGauge.intoSlot(valueOf(gauge), slot));
            commit(gauge);
        });
    },
});

/** The gauge's band as [top, bottom], from its hidden input. */
function valueOf(gauge) {
    const [top, bottom] = (gauge.querySelector("[data-gauge-value]")?.value ?? "").split(",").map(Number);
    return [top, bottom];
}

/** The world's unit the gauge reads in (map-stack.hbs writes it). */
function unitOfGauge(gauge) {
    const km = Number(gauge.dataset.unitKm);
    return { name: gauge.dataset.unit ?? "", km: km > 0 ? km : 1 };
}

function slotOfGauge(gauge) {
    return { top: Number(gauge.dataset.slotTop), bottom: Number(gauge.dataset.slotBottom) };
}

/** Draws the band at a new value: its row, its grips and what they read, and the hidden input. */
function write(gauge, [top, bottom]) {
    const unit = unitOfGauge(gauge);
    const input = gauge.querySelector("[data-gauge-value]");
    if (input) input.value = `${top},${bottom}`;
    const place = MapStack.place(top, bottom);
    const row = gauge.querySelector("[data-gauge-band]");
    if (row) {
        row.style.setProperty("--at", place.at);
        row.style.setProperty("--size", place.size);
    }
    const reading = gauge.querySelector("[data-gauge-reading]");
    if (reading) reading.textContent = MapStack.short({ top, bottom }, unit);
    const slot = slotOfGauge(gauge);
    for (const grip of gauge.querySelectorAll("[data-band-edge]")) {
        const value = Number(grip.dataset.bandEdge) === 0 ? top : bottom;
        grip.style.setProperty("--at", MapStack.place(value, value).at);
        grip.setAttribute("aria-valuemin", String(slot.top));
        grip.setAttribute("aria-valuemax", String(slot.bottom));
        grip.setAttribute("aria-valuenow", String(value));
        grip.setAttribute("aria-valuetext", BandGauge.edgeText(value, unit));
    }
}

/** Tells the form the band changed. */
function commit(gauge) {
    const input = gauge.querySelector("[data-gauge-value]");
    if (!input) return;
    const PageEvent = gauge.ownerDocument?.defaultView?.Event ?? Event;
    input.dispatchEvent(new PageEvent("change", { bubbles: true }));
}
