/**
 * Each map's own Cartography (FA4d; §8 question 9): its scale bar and border settings, which the
 * Cartography tool, the canvas and an export read, and where its decorations are kept. Every map
 * type registers `cartography` on its kind (see MapKinds):
 *
 * - `settings(app)`: the object read and written by the `cartography*` keys of the UI state (the
 *   Surface map's is the UI state itself; a layer map's its own, see `settings` below);
 * - `decorations(app)`, optional: the map holding its decorations as `decorations`, for a map that
 *   is not a document (the Geology map). A map that is a document keeps them in its document's
 *   `mapDecorations`, as the Surface map and an Underground map do;
 * - `changed(app)`, optional: marks the map in view changed by its Cartography, so a save writes it.
 *
 * A layer map's settings are an object whose prototype is the UI state: its own `cartography*`
 * keys are the map's, and everything else (the world's unit and scale, the Cartography tool's
 * mode) reads through to the UI state, so the scale bar measures the world as the Surface map's
 * does. A new layer map, or one saved before it had settings, starts with the Surface map's scale
 * bar and border as they are when it is first shown; its decorations start empty.
 */

/** The saved field of each `cartography*` key of the UI state (a Surface map's `params.cartography`, a layer map's file). */
export const CARTOGRAPHY_FIELDS = Object.freeze({
    scaleEnable: "cartographyScaleEnable",
    scaleMatchWorld: "cartographyScaleMatchWorld",
    scaleInterval: "cartographyScaleInterval",
    scaleValue: "cartographyScaleValue",
    scaleMajorTicks: "cartographyScaleMajorTicks",
    scaleMinorTicks: "cartographyScaleMinorTicks",
    scaleX: "cartographyScaleX",
    scaleY: "cartographyScaleY",
    borderEnable: "cartographyBorderEnable",
    borderStyle: "cartographyBorderStyle",
    borderColor: "cartographyBorderColor",
});

const KEYS = Object.freeze(Object.values(CARTOGRAPHY_FIELDS));

export class MapCartography {
    /** Whether a UI state key is one of a map's own Cartography settings. */
    static isKey(key) {
        return KEYS.includes(key);
    }

    /**
     * A layer map's settings: its saved fields over the Surface map's as they are now (a field it
     * lacks takes the Surface map's), each an own key, reading the rest through to the UI state.
     * @param {object|null} saved - Its file's `cartography`, or null for none.
     * @param {object} uiState
     * @returns {object}
     */
    static settings(saved, uiState) {
        const settings = Object.create(uiState);
        // Defined, not assigned: the UI state may be a settings view (the Aerial map's, see
        // MapSettings.view), which takes a plain assignment for itself and writes it to the world's
        for (const [field, key] of Object.entries(CARTOGRAPHY_FIELDS)) Object.defineProperty(settings, key, { value: saved && saved[field] !== undefined ? saved[field] : uiState[key], writable: true, enumerable: true, configurable: true });
        return settings;
    }

    /**
     * The settings as saved: each field by its file name. `scaleMatchWorld` is kept as true or
     * false, as the Surface map's params keep it.
     * @param {object} settings - The UI state, or a layer map's settings.
     * @returns {object}
     */
    static fields(settings) {
        const out = Object.fromEntries(Object.entries(CARTOGRAPHY_FIELDS).map(([field, key]) => [field, settings[key]]));
        out.scaleMatchWorld = out.scaleMatchWorld === true;
        return out;
    }

    /** The settings as the Cartography tool's fields read them: a plain copy of the `cartography*` keys. */
    static keys(settings) {
        return Object.fromEntries(KEYS.map((key) => [key, settings[key]]));
    }
}

/**
 * A layer map's Cartography (FA4d): its settings, made when first read (over the Surface map's as
 * they are then, see MapCartography.settings), and the fields its file keeps of them. The map keeps
 * its decorations itself (the Geology map's `decorations`, an Underground map's document's).
 */
export class LayerCartography {
    /**
     * @param {object} app - The studio, whose UI state the settings read through to.
     * @param {object|null} saved - Its file's `cartography`, or null.
     */
    constructor(app, saved = null) {
        this.#app = app;
        this.#saved = saved ?? null;
    }

    #app;
    #saved;
    #settings = null;

    /** Its settings (see MapCartography.settings). */
    get settings() {
        return (this.#settings ??= MapCartography.settings(this.#saved, this.#app?.uiState ?? {}));
    }

    /**
     * What its file keeps (see LayerFile.cartographyOf): its settings once it has any, and its
     * decorations when there are some.
     * @param {object[]} decorations
     * @returns {{cartography?: object, decorations?: object[]}}
     */
    fileFields(decorations) {
        const fields = {};
        const cartography = this.#settings ? MapCartography.fields(this.#settings) : this.#saved;
        if (cartography) fields.cartography = cartography;
        if (decorations?.length) fields.decorations = decorations;
        return fields;
    }
}
