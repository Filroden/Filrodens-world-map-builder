import { MapKinds } from "./MapKinds.js";

/** The dash a value shows off the map, or where there is nothing to read. */
const NONE = "–";

/**
 * The information bar over the canvas (map.hbs's `.fwmb-canvas-readout`; FA4d, 10.1): the rows of
 * the map in view, each from its kind's `readout` (see MapKinds), never chosen by a map type's name.
 *
 * A kind's `readout` gives:
 * - `rows`: `[{key, label}]`, its values in order (`key` unique among every kind's: the value's
 *   element is `#fwmb-readout-{key}`; `label` a key);
 * - `at(app, x, y)`: its values at a map point (`{[key]: text}`), or null where it reads nothing;
 * - `also(app, x, y)` (optional): what else it writes under the pointer, given null off the map
 *   (the Surface map's thematic view, History's realm and Travel's day there and back).
 *
 * The bar holds every kind's rows; the ones not of the map in view, and the thematic views' values
 * and legends on a map with no thematic views (its `mapControls`), are marked `data-off`.
 */
export class MapReadout {
    /** The bar's rows for map.hbs: every kind's, by type. */
    static context() {
        return MapKinds.all()
            .filter((kind) => kind.readout)
            .map((kind) => ({ type: kind.type, rows: kind.readout.rows.map((row) => ({ ...row, id: `fwmb-readout-${row.key}` })) }));
    }

    /** The kind whose rows the bar shows: the map in view's, or null. */
    static kindOf(app) {
        const kind = MapKinds.of(app.mapType);
        return kind?.readout ? kind : null;
    }

    /** Marks the rows of the map in view on, every other off (as the map in view changes). */
    static sync(app) {
        const bar = app.root?.querySelector(".fwmb-canvas-readout");
        if (!bar) return;
        const type = MapReadout.kindOf(app)?.type ?? "";
        bar.dataset.reading = type;
        const thematic = !!app.definition?.mapControlsFor?.(type)?.thematic;
        for (const element of bar.querySelectorAll("[data-readout]")) element.toggleAttribute("data-off", element.dataset.readout !== type);
        for (const element of bar.querySelectorAll("[data-readout-thematic]")) element.toggleAttribute("data-off", !thematic);
    }

    /**
     * Writes the map in view's values at a map point (dashes off the map or where it reads nothing).
     * @param {object} app
     * @param {number|null} x - Map pixels, or null off the canvas.
     * @param {number|null} y
     */
    static write(app, x, y) {
        const bar = app.root?.querySelector(".fwmb-canvas-readout");
        const kind = MapReadout.kindOf(app);
        if (!bar || !kind) return;
        const on = x !== null && y !== null && x >= 0 && y >= 0 && x < app.mapWidth && y < app.mapHeight;
        const values = on ? kind.readout.at(app, x, y) : null;
        for (const row of kind.readout.rows) {
            const element = bar.querySelector(`#fwmb-readout-${row.key}`);
            if (element) element.textContent = values?.[row.key] ?? NONE;
        }
        kind.readout.also?.(app, on ? x : null, on ? y : null);
    }
}
