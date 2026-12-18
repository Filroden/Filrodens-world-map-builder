import { platform } from "../../../platform/index.js";
import { LayerHistory } from "../layers/LayerHistory.js";
import { PaintPointer } from "../tools/PaintPointer.js";
import { PaintSession } from "../tools/PaintSession.js";
import { PaintStrokes } from "../tools/PaintStrokes.js";

/** The Aerial map's own steps' ledger (AerialStudio.LEDGER; not imported, as AerialStudio reaches this module through the kind). */
const LEDGER = "aerial";

/** What a lift stroke paints, its code in the paint (as AerialMap.painted reads them), its bar label and tooltip. */
const KINDS = Object.freeze([
    Object.freeze({ value: "raise", code: 1, label: "FILRODENSWMB.UI.AerialLiftRaise", tooltip: "FILRODENSWMB.UI.AerialLiftRaiseHint" }),
    Object.freeze({ value: "lower", code: 2, label: "FILRODENSWMB.UI.AerialLiftLower", tooltip: "FILRODENSWMB.UI.AerialLiftLowerHint" }),
    Object.freeze({ value: "erase", code: 0, label: "FILRODENSWMB.UI.AerialLiftErase", tooltip: "FILRODENSWMB.UI.AerialLiftEraseHint" }),
]);
/** The painted lift drawn over the map while the brush is chosen: one overlay pixel for this many map pixels a side. */
const OVERLAY_STEP = 4;
/** The overlay's colours by code, [r, g, b, a]: raised a pale gold, lowered a slate blue, faint enough to see the islands through. */
const OVERLAY_COLOURS = Object.freeze({ 1: [255, 214, 102, 90], 2: [70, 96, 150, 90] });
/** Each studio's stroke under way: its session and the paint it stamps. */
const STROKES = new WeakMap();

/**
 * The Aerial map's **lift brush** (Layers 4c, Ken's answer 3): Map setup's **Lift** mode beside
 * the masks' modes, registered on its kind (`masks.lift`) and read by MaskTool and the scene tool's
 * MapTools entry, never by the map type's name. Its bar chooses **Raise lift**, **Lower lift** or
 * **Erase**; a stroke is painted with the shared brush (PaintPointer, PaintSession, the bar's Size)
 * into the map's lift strokes (its file's `strokes`, `lift` "raise" or "lower", null to erase),
 * which Islands.build reads as painted lift. A stroke is one undo step of the map's own history,
 * and like a setting it is made by **Remake islands…** (and read by **Random map** at once). While
 * the mode is chosen the painted lift is drawn faintly over the map.
 */
export const AerialLift = Object.freeze({
    /** Map setup's mode, after the masks' (see MaskTool.toolbarModes). */
    MODE: Object.freeze({ value: "lift", icon: "brush", label: "FILRODENSWMB.UI.ModeLift", tooltip: "FILRODENSWMB.UI.MaskModeLift" }),

    /** What the bar paints (`uiState.aerialLiftKind`, of the session): raise unless set. */
    kind(app) {
        const kind = app.uiState.aerialLiftKind;
        return KINDS.some((entry) => entry.value === kind) ? kind : "raise";
    },

    /** The bar's choice of what to paint (see toolbar-scene.hbs). */
    kinds(app) {
        const kind = AerialLift.kind(app);
        return KINDS.map((entry) => ({ value: entry.value, text: platform.i18n.localize(entry.label), tooltip: platform.i18n.localize(entry.tooltip), selected: entry.value === kind }));
    },

    /** Whether it may paint now: its map made, not held by a regional world's cut, not view only, editing on. */
    can(app) {
        const map = app.aerialShown;
        return !!map?.exists && !map.file?.carried && map.makeable !== false && !app.viewOnly && !!app.uiState.isEditMode;
    },

    /** The brush's pointer on the canvas (PaintPointer, the painting tools' shared pointer), one per studio. */
    tool(app) {
        app.aerialLiftPointer ??= PaintPointer.make(app, {
            size: (app) => PaintStrokes.size(app.uiState.brushSize),
            brushing: (app) => AerialLift.can(app),
            stroking: (app) => STROKES.has(app),
            begin: (app) => beginStroke(app),
            extend: (app, x, y) => extendStroke(app, x, y),
            end: (app) => endStroke(app),
        });
        return app.aerialLiftPointer;
    },

    /** Ends a stroke whose release never arrived (the mode, tool or map changed), keeping it. */
    cancel(app) {
        if (STROKES.has(app)) endStroke(app);
    },

    /**
     * Draws the painted lift over the map while `on`, or takes it away (see StudioCanvas.drawLiftPaint).
     * @param {object} app
     * @param {boolean} on
     */
    overlay(app, on) {
        const engine = app.canvasEngine;
        if (!engine?.drawLiftPaint) return;
        const map = app.aerialShown;
        if (!on || !map) return engine.drawLiftPaint(null);
        const width = app.mapWidth;
        const height = app.mapHeight;
        const strokes = map.file.strokes ?? [];
        if (!strokes.length) return engine.drawLiftPaint(null);
        const paint = PaintStrokes.paint(strokes, width, height, codeOf);
        const columns = Math.max(1, Math.ceil(width / OVERLAY_STEP));
        const rows = Math.max(1, Math.ceil(height / OVERLAY_STEP));
        const rgba = new Uint8ClampedArray(columns * rows * 4);
        for (let row = 0; row < rows; row++) {
            for (let column = 0; column < columns; column++) {
                const colour = OVERLAY_COLOURS[paint[Math.min(height - 1, row * OVERLAY_STEP) * width + Math.min(width - 1, column * OVERLAY_STEP)]];
                if (colour) rgba.set(colour, (row * columns + column) * 4);
            }
        }
        engine.drawLiftPaint({ rgba, columns, rows, width, height });
    },
});

/** A lift stroke's code (see KINDS; AerialMap.painted reads the same). */
function codeOf(stroke) {
    return stroke.lift === "raise" ? 1 : stroke.lift === "lower" ? 2 : 0;
}

/** A stroke begun: what the bar paints, at the bar's Size, stamped onto the paint of the strokes so far. */
function beginStroke(app) {
    if (!AerialLift.can(app)) return false;
    const kind = AerialLift.kind(app);
    const width = app.mapWidth;
    const height = app.mapHeight;
    const session = new PaintSession("lift", kind === "erase" ? null : kind, PaintStrokes.size(app.uiState.brushSize));
    const paint = PaintStrokes.paint(app.aerialShown.file.strokes ?? [], width, height, codeOf);
    STROKES.set(app, { session, paint, code: KINDS.find((entry) => entry.value === kind).code, width, height });
    return true;
}

/** The stroke under way taken on to a point. */
function extendStroke(app, x, y) {
    const stroke = STROKES.get(app);
    if (stroke) stroke.session.extend(x, y, stroke.code, stroke.paint, stroke.width, stroke.height);
}

/**
 * The stroke ended: added to the map's lift strokes as one step of its own history (its file as it
 * was), drafted so Remake islands… is offered, and the overlay drawn again.
 */
function endStroke(app) {
    const stroke = STROKES.get(app);
    STROKES.delete(app);
    const map = app.aerialShown;
    if (!stroke?.session.painted || !map) return;
    const before = map.snapshot();
    map.file = { ...map.file, strokes: [...(map.file.strokes ?? []), stroke.session.stroke] };
    map.redraft({ lift: true });
    map.changed = true;
    map.stamp++;
    const key = stroke.code === 0 ? "FILRODENSWMB.UI.AerialUndoLiftErase" : "FILRODENSWMB.UI.AerialUndoLift";
    LayerHistory.record(map, { type: "refresh", snapshot: before, label: { key } }, LEDGER);
    app.showUnsaved?.();
    AerialLift.overlay(app, true);
    app.view?.render(["context"]);
}
