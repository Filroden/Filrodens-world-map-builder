import { platform } from "../../../platform/index.js";
import { UndergroundStudio } from "../app/UndergroundStudio.js";
import { PaintStrokes } from "../tools/PaintStrokes.js";
import { PaintedAreas } from "../app/PaintedAreas.js";

/**
 * The Biomes tool on an Underground map (Sub B2b4; tool id "undergroundBiomes"): painting the floor's
 * biomes over what the world's rules give, laid out as the Surface map's Biomes tool so a reader
 * finds it where they look (Ken, 2026-12-07): in Shape after Caverns, Paint and Erase on the bar,
 * the brush's size and the biome painted, by where it lies (dry floor, shore).
 *
 * - **Paint** paints the bar's biome, one undo step a stroke on the map painted on; Alt-click takes
 *   the biome under the pointer instead, as the Geology map's Paint takes its rock.
 * - **Erase** puts back what the rules give, as a stroke too.
 * - **Where paint shows:** open floor only, a dry-floor biome on dry floor and a shore biome on
 *   shore (see UndergroundPaint). A whole cavern is painted by brushing over it: the cavern
 *   inspector's Floor choice gave way to this (Ken, 2026-12-07).
 *
 * The strokes are the shared brush's (PaintStrokes), as the Geology map's rock is; the Surface map's
 * Biomes tool paints with BrushEngine (PaintStrokes says why). Each stroke's state is the map's
 * (UndergroundMap.beginStroke), the pointer's object the studio's.
 */

/** The bar's modes, in order, with their icons (the Surface map's Biomes tool's). */
const MODES = Object.freeze([
    { value: "paint", icon: "format-paint", label: "FILRODENSWMB.UI.ModePaint", tooltip: "FILRODENSWMB.UI.UndergroundBiomeModePaint" },
    { value: "erase", icon: "ink-eraser", label: "FILRODENSWMB.UI.ModeErase", tooltip: "FILRODENSWMB.UI.UndergroundBiomeModeErase" },
]);
const MODE_VALUES = Object.freeze(MODES.map((mode) => mode.value));
/** The places a biome lies, in the order the bar lists them. */
const PLACES = Object.freeze([
    { where: "floor", label: "FILRODENSWMB.UI.UndergroundRulesFloorHeading" },
    { where: "shore", label: "FILRODENSWMB.UI.UndergroundRulesShoreHeading" },
]);

const localize = (key) => platform.i18n.localize(key);

/** A biome row's or kind's name (a world's own named by the reader, a built-in one by its string). */
function biomeName(row) {
    if (!row) return "";
    if (row.custom) return row.name || localize("FILRODENSWMB.UI.UndergroundBiomeUnnamed");
    return row.label ? localize(row.label) : "";
}

export class UndergroundBiomeTool {
    /** The tool's id. */
    static ID = "undergroundBiomes";

    /** The bar's mode: paint or erase. */
    static mode(app) {
        const mode = app.uiState.undergroundPaintMode;
        return MODE_VALUES.includes(mode) ? mode : "paint";
    }

    /** Sets the bar's mode; both edit the map. */
    static setMode(app, mode) {
        app.uiState.undergroundPaintMode = MODE_VALUES.includes(mode) ? mode : "paint";
        return true;
    }

    /** The bar's modes, for the bar's mode group (see MapStudio#barModeGroups). */
    static toolbarModes(app) {
        const current = this.mode(app);
        return MODES.map((mode) => ({ ...mode, active: mode.value === current }));
    }

    /** The biome painted next: the bar's, where the world has it, else its first dry-floor biome. */
    static biome(app) {
        const table = app.undergroundShown?.biomeTable() ?? [];
        const chosen = app.uiState.undergroundBrushBiome;
        if (table.some((row) => row.key === chosen)) return chosen;
        return table.find((row) => row.where === "floor")?.key ?? table[0]?.key ?? null;
    }

    /** A biome's name by its key, in the world's table now. */
    static nameOf(app, key) {
        return biomeName((app.undergroundShown?.biomeTable() ?? []).find((row) => row.key === key));
    }

    /**
     * What the bar shows besides its modes (see toolbar-shared-paint.hbs): the brush's size, and the
     * biome painted by place, with Erase standing in while erasing (as the Surface map's bar has it).
     */
    static barContext(app) {
        const table = app.undergroundShown?.biomeTable() ?? [];
        const erasing = this.mode(app) === "erase";
        const biome = this.biome(app);
        return {
            brush: true,
            select: {
                name: "undergroundBrushBiome",
                label: localize("FILRODENSWMB.UI.BrushBiome"),
                placeholder: { value: "", text: localize("FILRODENSWMB.UI.ToolEraseBiome"), selected: erasing },
                groups: PLACES.map((place) => ({
                    label: localize(place.label),
                    options: table.filter((row) => row.where === place.where).map((row) => ({ value: row.key, text: biomeName(row), selected: !erasing && row.key === biome })),
                })).filter((group) => group.options.length),
            },
        };
    }

    /** A biome chosen on the bar: painting it (as the Surface map's bar leaves Erase for Paint). */
    static chosen(app) {
        app.uiState.undergroundPaintMode = "paint";
    }

    // ------------------------------------------------------------------ the panel

    /** The panel's context (see tools-undergroundBiomes.hbs). */
    static panel(app) {
        const map = app.undergroundShown;
        if (!map?.exists) return { making: true, line: localize("FILRODENSWMB.UI.UndergroundMaking") };
        const count = map.strokeCount;
        return {
            id: map.id,
            readOnly: !map.paintable,
            carried: map.carried ? localize("FILRODENSWMB.UI.UndergroundCarriedLine") : null,
            painted: count ? count.toLocaleString(platform.i18n.lang) : localize("FILRODENSWMB.UI.UndergroundEditsNone"),
            biomes: PaintedAreas.rows(map.paintedBiomes, {
                nameOf: (key) => biomeName(map.biomeTable().find((row) => row.key === key)),
                colourOf: (key) => map.biomeTable().find((row) => row.key === key)?.colour ?? null,
                shareKey: "FILRODENSWMB.UI.PaintedShareFloor",
                tinyKey: "FILRODENSWMB.UI.PaintedTinyFloor",
            }),
            places: PLACES.map((place) => ({
                label: localize(place.label),
                biomes: map.biomeTable().filter((row) => row.where === place.where).map((row) => ({ name: biomeName(row), colour: row.colour })),
            })),
        };
    }

    /** Zoom to a biome as painted now (not its strokes, which Erase may have taken back). */
    static zoomTo(app, key) {
        PaintedAreas.zoomTo(app, app.undergroundShown?.paintedBiomes.find((area) => area.key === key)?.bounds);
    }

    // ------------------------------------------------------------------ the pointer

    /**
     * The canvas's pointer tool while the Biomes tool is painting on an Underground map (see
     * StudioCanvas.pointerToolProvider): one object per studio, whose methods read the mode on every event.
     */
    static tool(app) {
        app.undergroundPaintPointer ??= {
            down: (x, y, event) => this.#down(app, x, y, event),
            move: (x, y) => this.#move(app, x, y),
            up: () => this.#up(app),
            hover: (x, y) => this.#hover(app, x, y),
            doubleClick: () => {},
            leave: () => app.canvasEngine?.updateBrushCursor(null, null, 0, false),
        };
        return app.undergroundPaintPointer;
    }

    /** Ends a stroke whose release never arrived (the tool or the map changed), keeping what it painted. */
    static cancel(app) {
        if (app.undergroundShown?.stroking) this.#up(app);
    }

    static #down(app, x, y, event) {
        const map = app.undergroundShown;
        if (!map?.paintable) return;
        const erasing = this.mode(app) === "erase";
        if (!erasing && event?.altKey) {
            this.#pick(app, x, y);
            return;
        }
        if (!map.beginStroke(erasing ? null : this.biome(app), this.#size(app))) return;
        this.#paintTo(app, x, y);
    }

    static #move(app, x, y) {
        this.#hover(app, x, y);
        if (app.undergroundShown?.stroking) this.#paintTo(app, x, y);
    }

    static #up(app) {
        const map = app.undergroundShown;
        const done = map?.endStroke();
        if (!done) return;
        const biome = done.stroke.biome;
        UndergroundStudio.record(map, done, biome ? "FILRODENSWMB.UI.UndergroundUndoPaint" : "FILRODENSWMB.UI.UndergroundUndoErase", biome ? { biome: this.nameOf(app, biome) } : {}, undefined, PaintStrokes.bounds(done.stroke));
        app.showUnsaved?.();
        app.undergroundChanged();
    }

    static #hover(app, x, y) {
        const engine = app.canvasEngine;
        if (!engine) return;
        engine.updateBrushCursor(x, y, this.#size(app), true);
        const canvas = engine.app?.canvas ?? engine.app?.view;
        const cursor = engine.brushCursorCss("none");
        if (canvas && canvas.style.cursor !== cursor) canvas.style.cursor = cursor;
    }

    /** Paints the stroke under way on to a point, and draws the part it changed. */
    static #paintTo(app, x, y) {
        const bounds = app.undergroundShown.extendStroke(x, y);
        if (bounds) app.canvasEngine?.refreshUndergroundFloor(bounds);
    }

    /** Alt-click: the bar's biome becomes the one under the pointer (painted or the rules'). */
    static #pick(app, x, y) {
        const floor = app.undergroundShown.floor();
        const pixel = Math.floor(y) * floor.width + Math.floor(x);
        const kind = floor.kinds[floor.classes[pixel]];
        if (kind?.group !== "floor") return;
        app.uiState.undergroundBrushBiome = kind.key;
        app.view?.render(["editToolbar"]);
    }

    /** The brush's radius (the bar's Size, shared with the other maps' brushes). */
    static #size(app) {
        return PaintStrokes.size(app.uiState.brushSize);
    }
}
