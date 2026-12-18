import { FILRODENSWMB } from "../../../config.js";
import { platform } from "../../../platform/index.js";
import { CanvasTransforms } from "../../../kernel/util/CanvasTransforms.js";
import { MIN_POLYGON_NODES, PolygonNodes } from "../layers/PolygonNodes.js";
import { TerrainVersion } from "../tools/TerrainVersion.js";
import { LandMaskEditor } from "./FeatureEditors.js";
import { Inspector } from "./Inspector.js";
import { MapStateManager } from "./MapStateManager.js";
import { VectorHistory } from "./VectorHistory.js";
import { CanvasReach } from "../tools/CanvasReach.js";
import { Measure } from "../../../kernel/data/Measure.js";

/**
 * A Guided map's land masks on the canvas, in Map setup (the Scene tool; FA4c 3.4, Ken's §10, 7):
 * the Caverns tool's modes, through the same polygon pieces (PolygonNodes, PolygonEditOverlay).
 * **Select** works with editing off too: a click chooses a mask and opens it in the inspector, a
 * click on empty map lets go. While drawing, the bar's modes:
 * - **Select:** the chosen mask's points show as handles. Drag a point to move it, Shift+click its
 *   outline to add one there, Ctrl+click a point to remove it.
 * - **Draw:** click its points (right-click, Enter or a double-click finishes it, Backspace or
 *   Ctrl+click on a point takes one back, Escape or Ctrl+click on empty map abandons it). What it
 *   makes (Land, Ocean or, where masks have coast settings, Coast only) is Draw's own choice on the
 *   bar, kept in `uiState.sceneMode` as before.
 * - **Move:** drag a mask to move it whole (Shift+drag on a point no longer does: one act, one
 *   gesture), kept within the canvas's buffer round the map.
 * - **Resize:** drag a corner of the chosen mask's box to scale it about the box's middle.
 * - **Ctrl+click** on a mask removes it in Select, Move and Resize; **Delete** removes the chosen one.
 * Each change is one undo step of the Surface map (MapStateManager.pushVectorState) and shapes the
 * land again. Escape never lets go of the chosen mask. The chosen mask is the studio's
 * `activeLandMaskId` (the one the state block names); a mask being drawn is the tool's draft, not
 * a mask, until it is finished.
 */

const MODES = Object.freeze([
    { value: "select", icon: "select", label: "FILRODENSWMB.UI.ModeSelect", tooltip: "FILRODENSWMB.UI.MaskModeSelect" },
    { value: "draw", icon: "edit", label: "FILRODENSWMB.UI.ModeDraw", tooltip: "FILRODENSWMB.UI.MaskModeDraw" },
    { value: "move", icon: "open-with", label: "FILRODENSWMB.UI.ModeMove", tooltip: "FILRODENSWMB.UI.MaskModeMove" },
    { value: "resize", icon: "fullscreen", label: "FILRODENSWMB.UI.ModeResize", tooltip: "FILRODENSWMB.UI.MaskModeResize" },
]);
export const MASK_MODES = Object.freeze(MODES.map((mode) => mode.value));
/** What Draw makes, as `uiState.sceneMode` names it, with its bar label and its tooltip. */
const KINDS = Object.freeze([
    { value: "addMask", label: "FILRODENSWMB.UI.ModeLand", tooltip: "FILRODENSWMB.UI.DrawLandMaskHint" },
    { value: "subtractMask", label: "FILRODENSWMB.UI.ModeOcean", tooltip: "FILRODENSWMB.UI.DrawOceanMaskHint" },
    { value: "coastMask", label: "FILRODENSWMB.UI.ModeCoast", tooltip: "FILRODENSWMB.UI.DrawCoastMaskHint", coast: true },
]);

/** The sea's kind on a map of open sky (Layers 4b, Ken's tests): Sky, not Ocean. */
const SKY_KIND = Object.freeze({ value: "subtractMask", label: "FILRODENSWMB.UI.ModeSky", tooltip: "FILRODENSWMB.UI.DrawSkyMaskHint" });

/** The tool's state per studio: the draft's flat points, the pointer, a press and a drag under way. */
const STATE = new WeakMap();

const localize = (key) => platform.i18n.localize(key);
const flat = (points) => points.flatMap((point) => [point.x, point.y]);
const unflat = (points) => {
    const out = [];
    for (let k = 0; k < points.length; k += 2) out.push({ x: points[k], y: points[k + 1] });
    return out;
};

export class MaskTool {
    static ID = "scene";

    /** Whether the map's masks are its tool's: a Guided map. */
    static applies(app) {
        return app.uiState.generationEngine === "guided";
    }

    /** The bar's mode (Select unless set): a mask mode, or a mode the map's kind adds (the Aerial map's Lift, Layers 4c). */
    static mode(app) {
        const mode = app.uiState.maskMode;
        return MASK_MODES.includes(mode) || mode === MaskTool.#masks(app)?.lift?.MODE.value ? mode : "select";
    }

    /** Whether the map's own Lift brush is the mode chosen (the Aerial map's, Layers 4c). */
    static lifting(app) {
        const lift = MaskTool.#masks(app)?.lift;
        return !!lift && app.uiState.maskMode === lift.MODE.value;
    }

    /**
     * Sets the bar's mode (a draft or drag left is dropped); whether editing is on after: every mode
     * but Select starts it, and Select keeps it as it was (its points edited while drawing, a mask
     * only chosen while viewing).
     */
    static setMode(app, mode) {
        MaskTool.cancel(app);
        app.uiState.maskMode = MASK_MODES.includes(mode) || mode === MaskTool.#masks(app)?.lift?.MODE.value ? mode : "select";
        MaskTool.refresh(app);
        return app.uiState.maskMode !== "select" || !!app.uiState.isEditMode;
    }

    /** The bar's modes, for its mode group (see MapTools). */
    static toolbarModes(app) {
        const current = this.mode(app);
        const lift = MaskTool.#masks(app)?.lift?.MODE;
        return [...MODES, ...(lift ? [lift] : [])].map((mode) => ({ ...mode, active: mode.value === current }));
    }

    /** What Draw makes (`uiState.sceneMode`), one the map offers, else Land. */
    static kind(app) {
        const offered = MaskTool.#kinds(app).map((kind) => kind.value);
        return offered.includes(app.uiState.sceneMode) ? app.uiState.sceneMode : "addMask";
    }

    /** A kind chosen on the bar: Draw draws it next. */
    static kindChosen(app) {
        app.uiState.maskMode = "draw";
    }

    /**
     * The kinds this map offers: Coast only where masks have coast settings (see MaskSettings); on a
     * map whose sea is a sea of cloud (the Aerial map's, Layers 4) the sea's kind reads **Sky**.
     */
    static #kinds(app) {
        const sky = app.uiState.cloudSea === true;
        return KINDS.filter((kind) => !kind.coast || TerrainVersion.usesCurrentCoastline(app.uiState)).map((kind) => (sky && kind.value === "subtractMask" ? SKY_KIND : kind));
    }

    /**
     * The map's own masks registration, where its kind has one (`masks`; the Aerial map's, Layers
     * 4c): its Random mask and Random map makers and an island's anchor following it.
     */
    static #masks(app) {
        return app.definition?.mapKindFor?.(app.mapType)?.masks ?? null;
    }

    /** The Lift brush's pointer (the Aerial map's, Layers 4c), or null where the map has none. */
    static liftTool(app) {
        return MaskTool.lifting(app) ? MaskTool.#masks(app).lift.tool(app) : null;
    }

    /** The map's own Random mask and Random map (`random`: `can`, `one`, `map`, `hints`), or null for the Surface map's shapes. */
    static random(app) {
        return MaskTool.#masks(app)?.random ?? null;
    }

    /** What the bar shows besides its modes (see toolbar-scene.hbs): Draw's kind and what it does, and the draft's points or the mask chosen. */
    static barContext(app) {
        const mode = this.mode(app);
        const kind = this.kind(app);
        const state = MaskTool.#state(app);
        const random = MaskTool.random(app);
        return {
            // Random mask and Random map: their tooltips the map's own where its kind makes its own, off where it can't now
            randomHints: { one: random?.hints?.one ?? "FILRODENSWMB.UI.RandomLandMaskHint", map: random?.hints?.map ?? "FILRODENSWMB.UI.RandomLandMapHint" },
            randomOff: !!random && !random.can(app),
            // The Aerial map's Lift brush (Layers 4c): what it paints
            lifting: MaskTool.lifting(app),
            liftKinds: MaskTool.lifting(app) ? MaskTool.#masks(app).lift.kinds(app) : null,
            drawing: mode === "draw",
            kinds: MaskTool.#kinds(app).map((entry) => ({ value: entry.value, text: localize(entry.label), selected: entry.value === kind })),
            // What the kind chosen does, the select's tooltip (Coast only's most of all)
            kindTooltip: localize(MaskTool.#kinds(app).find((entry) => entry.value === kind)?.tooltip ?? KINDS.find((entry) => entry.value === kind).tooltip),
            draftPoints: state.draft ? state.draft.length / 2 : 0,
            draftLine: state.draft ? Measure.counted("FILRODENSWMB.UI.CavernDraftPoints", state.draft.length / 2) : null,
            chosen: MaskTool.chosenMask(app)?.name ?? null,
        };
    }

    // ------------------------------------------------------------------ the chosen mask

    /** The chosen mask, or null. */
    static chosenMask(app) {
        return (app.landMasks ?? []).find((mask) => mask.id === app.activeLandMaskId) ?? null;
    }

    /** Chooses a mask (opening it in the inspector), or lets go (null). */
    static choose(app, id, { open = true } = {}) {
        const mask = (app.landMasks ?? []).find((entry) => entry.id === id) ?? null;
        app.activeLandMaskId = mask?.id ?? null;
        if (mask && open) void LandMaskEditor.open(app, mask.id, { created: true });
        else if (!mask && Inspector.current(app)?.kind.id === LandMaskEditor.KIND.id) Inspector.close(app);
        app._repaintVectors?.();
        MaskTool.refresh(app);
        app.view?.render(["editToolbar", "context"]);
    }

    /** Removes a mask, one undo step; the land is shaped again. */
    static remove(app, id) {
        const index = (app.landMasks ?? []).findIndex((mask) => mask.id === id);
        if (index < 0 || app.viewOnly) return false;
        const follow = MaskTool.#masks(app)?.follow;
        if (!follow) MapStateManager.pushVectorState(app);
        const snapshot = follow ? VectorHistory.snapshot(app) : null;
        const [removed] = app.landMasks.splice(index, 1);
        // An island's anchor goes with it (the Aerial map's, Layers 4c), in the same step
        if (follow) VectorHistory.push(app, VectorHistory.composite([snapshot, follow(app, null, removed.points, "remove", id)]));
        if (app.activeLandMaskId === id) app.activeLandMaskId = null;
        if (Inspector.shows(app, LandMaskEditor.KIND.id, id)) Inspector.close(app);
        app.landMasksChanged(true);
        return true;
    }

    /** A mask's new points, one undo step; the land is shaped again. */
    static #reshape(app, id, points, how = "node") {
        const mask = (app.landMasks ?? []).find((entry) => entry.id === id);
        if (!mask) return;
        const follow = MaskTool.#masks(app)?.follow;
        if (!follow) MapStateManager.pushVectorState(app);
        const snapshot = follow ? VectorHistory.snapshot(app) : null;
        const from = mask.points;
        // The undo snapshot holds a copy, so the mask's own record is changed in place
        mask.points = unflat(points);
        // An island's anchor follows it (the Aerial map's, Layers 4c), in the same step
        if (follow) VectorHistory.push(app, VectorHistory.composite([snapshot, follow(app, mask, from, how)]));
        app.landMasksChanged(true);
        if (Inspector.shows(app, LandMaskEditor.KIND.id, id)) void LandMaskEditor.open(app, id, { created: true, keepFocus: true });
    }

    // ------------------------------------------------------------------ the draft

    /** Whether a mask is being drawn point by point. */
    static hasDraft(app) {
        return !!MaskTool.#state(app).draft;
    }

    /**
     * Finishes the mask being drawn: with enough points it becomes a mask of Draw's kind, one undo
     * step, chosen and opened; with too few it is dropped. Whether a mask was made.
     */
    static finishDraft(app) {
        const state = MaskTool.#state(app);
        const draft = state.draft;
        state.draft = null;
        state.pointer = null;
        if (!draft || draft.length < 2 * MIN_POLYGON_NODES) {
            MaskTool.refresh(app);
            app.view?.render(["editToolbar"]);
            return false;
        }
        MapStateManager.pushVectorState(app);
        const mask = app.newLandMask(app.maskOperation(), unflat(draft));
        app.landMasks.push(mask);
        app.activeLandMaskId = mask.id;
        app.landMasksChanged(true);
        void LandMaskEditor.open(app, mask.id, { created: true });
        return true;
    }

    /** Drops a drag or a draft under way (the tool, the mode or the map changed), keeping the chosen mask. */
    static cancel(app) {
        MaskTool.#masks(app)?.lift?.cancel(app);
        const state = MaskTool.#state(app);
        state.draft = null;
        state.pointer = null;
        state.drag = null;
        state.press = null;
        MaskTool.refresh(app);
    }

    /**
     * Enter, Backspace, Escape and Delete while drawing: a draft finished, its last point taken back
     * or abandoned; the chosen mask deleted. Escape never lets go of it (FA4c §10, 5).
     * @returns {boolean} Whether the key was the tool's.
     */
    static handleKey(app, event) {
        if (!MaskTool.applies(app) || !app.uiState.isEditMode || app.viewOnly || MaskTool.lifting(app)) return false;
        const state = MaskTool.#state(app);
        if (state.draft) {
            if (event.key === "Enter") return (MaskTool.finishDraft(app), true);
            if (event.key === "Escape") return (MaskTool.cancel(app), app.view?.render(["editToolbar"]), true);
            // Ctrl+Z takes a point back too while drawing, as on a cavern
            if (event.key === "Backspace" || ((event.ctrlKey || event.metaKey) && event.key === "z")) {
                state.draft = state.draft.length > 2 ? state.draft.slice(0, -2) : null;
                MaskTool.refresh(app);
                app.view?.render(["editToolbar"]);
                return true;
            }
        }
        // Delete removes the chosen mask in Move and Resize; Select never removes (Ken's FA4c tests, A)
        if (app.activeLandMaskId && MaskTool.mode(app) !== "select" && (event.key === "Delete" || event.key === "Backspace")) return (MaskTool.remove(app, app.activeLandMaskId), true);
        return false;
    }

    // ------------------------------------------------------------------ the pointer

    /** The canvas's pointer tool on a Guided map (see StudioCanvas.pointerToolProvider), one per studio. */
    static tool(app) {
        app.maskPointerTool ??= {
            down: (x, y, event) => this.#down(app, x, y, event),
            move: (x, y) => this.#move(app, x, y),
            up: (x, y) => this.#up(app, x, y),
            hover: (x, y) => this.#hover(app, x, y),
            doubleClick: () => void (MaskTool.hasDraft(app) && MaskTool.finishDraft(app)),
            leave: () => {},
        };
        return app.maskPointerTool;
    }

    static #down(app, x, y, event) {
        if (!MaskTool.applies(app)) return;
        const state = MaskTool.#state(app);
        const reach = CanvasReach.pick(app);
        const mode = this.mode(app);
        const ctrl = !!(event?.ctrlKey || event?.metaKey);
        // Editing off, or view only: Select chooses and lets go, Ctrl+click too; nothing is
        // removed (Select never removes, and removing is editing's: Ken's FA4c tests, A)
        if (!app.uiState.isEditMode || app.viewOnly) {
            if (mode === "select") MaskTool.choose(app, MaskTool.maskAt(app, x, y, reach)?.id ?? null);
            return;
        }
        if (mode === "draw") {
            if (ctrl) return MaskTool.#ctrlDraft(app, state, x, y, reach);
            state.press = { x, y, moved: false };
            return;
        }
        state.press = { x, y, moved: false };
        const chosen = MaskTool.chosenMask(app);
        const points = chosen ? flat(chosen.points) : null;
        if (mode === "select" && chosen) {
            const node = PolygonNodes.nodeAt(points, x, y, reach);
            if (ctrl && node >= 0) {
                state.press = null;
                const next = PolygonNodes.remove(points, node);
                if (next) MaskTool.#reshape(app, chosen.id, next);
                return;
            }
            if (event?.shiftKey) {
                const side = PolygonNodes.sideAt(points, x, y, reach);
                if (side) {
                    const from = PolygonNodes.insert(points, side.index, side.x, side.y);
                    state.drag = { kind: "node", id: chosen.id, index: side.index, from, points: from, inserted: true };
                    MaskTool.refresh(app);
                    return;
                }
            }
            if (node >= 0) {
                state.drag = { kind: "node", id: chosen.id, index: node, from: points, points };
                return;
            }
        }
        if (mode === "resize" && chosen) {
            const corner = PolygonNodes.nodeAt(PolygonNodes.corners(points), x, y, reach * 1.5);
            if (corner >= 0) {
                const [x0, y0, x1, y1] = PolygonNodes.bounds(points);
                const middle = [(x0 + x1) / 2, (y0 + y1) / 2];
                state.drag = { kind: "resize", id: chosen.id, from: points, points, middle, start: Math.max(1e-6, Math.hypot(x - middle[0], y - middle[1])) };
                return;
            }
        }
        // Otherwise the mask under the pointer is chosen (and in Move, picked up); Ctrl+click removes
        // it in Move and Resize, never in Select, which only chooses (Ken's FA4c tests, A)
        const hit = MaskTool.maskAt(app, x, y, reach);
        if (ctrl && mode !== "select") {
            state.press = null;
            if (hit) MaskTool.remove(app, hit.id);
            return;
        }
        if (hit && hit.id !== app.activeLandMaskId) MaskTool.choose(app, hit.id);
        else if (!hit && mode !== "move") MaskTool.choose(app, null);
        if (hit && mode === "move") {
            const mask = MaskTool.chosenMask(app);
            const from = flat(mask.points);
            state.drag = { kind: "move", id: hit.id, from, points: from, shape: CanvasTransforms.beginShapeDrag({ points: mask.points.map((point) => ({ ...point })) }, { x, y }) };
        }
    }

    /** Ctrl+click in Draw: on one of the draft's points it takes that point back; anywhere else it abandons the draft. */
    static #ctrlDraft(app, state, x, y, reach) {
        if (!state.draft) return;
        const node = PolygonNodes.nodeAt(state.draft, x, y, reach);
        if (node >= 0) {
            const next = [...state.draft];
            next.splice(node * 2, 2);
            state.draft = next.length ? next : null;
        } else {
            state.draft = null;
            state.pointer = null;
        }
        MaskTool.refresh(app);
        app.view?.render(["editToolbar"]);
    }

    static #move(app, x, y) {
        const state = MaskTool.#state(app);
        if (!state.press) return this.#hover(app, x, y);
        if (!state.press.moved && CanvasReach.dragged(app, state.press, x, y)) state.press.moved = true;
        const drag = state.drag;
        if (!drag) return this.#hover(app, x, y);
        const [low, high] = MaskTool.#limits(app);
        const clamp = (value, max) => Math.max(low, Math.min(value, max + high));
        if (drag.kind === "node") drag.points = PolygonNodes.move(drag.from, drag.index, clamp(x, app.mapWidth), clamp(y, app.mapHeight));
        else if (drag.kind === "move") {
            // The whole mask kept within the buffer, its outline unchanged at the edge
            const { dx, dy } = CanvasTransforms.moveShape(drag.shape, { x, y }, { minX: low, minY: low, maxX: app.mapWidth + high, maxY: app.mapHeight + high });
            drag.points = PolygonNodes.translate(drag.from, dx, dy);
        } else if (drag.kind === "resize") {
            const factor = Math.max(0.05, Math.hypot(x - drag.middle[0], y - drag.middle[1]) / drag.start);
            drag.points = PolygonNodes.scale(drag.from, drag.middle[0], drag.middle[1], factor);
        }
        MaskTool.refresh(app);
    }

    static #up(app, x, y) {
        const state = MaskTool.#state(app);
        const press = state.press;
        state.press = null;
        if (this.mode(app) === "draw") {
            // A Ctrl+click took a point back or abandoned the draft: nothing more
            if (!press || !app.uiState.isEditMode) return;
            const [low, high] = MaskTool.#limits(app);
            // A click outside the canvas's buffer round the map adds nothing
            if (x < low || y < low || x > app.mapWidth + high || y > app.mapHeight + high) return;
            state.draft = [...(state.draft ?? []), x, y];
            MaskTool.refresh(app);
            app.view?.render(["editToolbar"]);
            return;
        }
        const drag = state.drag;
        state.drag = null;
        if (!drag || (!press?.moved && !drag.inserted)) return MaskTool.refresh(app);
        MaskTool.#reshape(app, drag.id, drag.points, drag.kind);
    }

    static #hover(app, x, y) {
        const state = MaskTool.#state(app);
        if (state.draft) {
            state.pointer = [x, y];
            MaskTool.refresh(app);
        }
        const engine = app.canvasEngine;
        const canvas = engine?.app?.canvas ?? engine?.app?.view;
        if (!canvas) return;
        const mode = this.mode(app);
        const over = mode === "draw" ? null : MaskTool.maskAt(app, x, y, CanvasReach.pick(app));
        const cursor = mode === "draw" && app.uiState.isEditMode ? "crosshair" : over ? (mode === "move" && app.uiState.isEditMode ? "move" : "pointer") : "default";
        if (canvas.style.cursor !== cursor) canvas.style.cursor = cursor;
    }

    // ------------------------------------------------------------------ reading the map

    /** The mask whose outline is nearest a map point within reach, or else the last one drawn that holds it; or null. */
    static maskAt(app, x, y, reach = 0) {
        const masks = app.landMasks ?? [];
        let best = null;
        for (const mask of masks) {
            const points = flat(mask.points ?? []);
            if (points.length < 2 * MIN_POLYGON_NODES) continue;
            const side = PolygonNodes.sideAt(points, x, y, reach);
            if (side && (!best || side.distance < best.distance)) best = { mask, distance: side.distance };
        }
        if (best) return best.mask;
        for (let i = masks.length - 1; i >= 0; i--) if (MaskTool.#contains(masks[i].points ?? [], x, y)) return masks[i];
        return null;
    }

    /** Whether a polygon holds a point (even-odd rule). */
    static #contains(points, x, y) {
        let inside = false;
        for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
            const a = points[i];
            const b = points[j];
            if (a.y > y !== b.y > y && x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
        }
        return inside;
    }

    /** How far past the map a mask may reach: the canvas's buffer, as before. */
    static #limits() {
        const buffer = FILRODENSWMB.UI.CANVAS_BUFFER;
        return [-buffer, buffer];
    }

    static #state(app) {
        let state = STATE.get(app);
        if (!state) {
            state = { draft: null, pointer: null, drag: null, press: null };
            STATE.set(app, state);
        }
        return state;
    }

    /**
     * Draws the tool's overlay as the state is now (see StudioCanvas.drawMaskEdit): the chosen
     * mask's outline, its points as handles in Select while drawing, the resize box in Resize, a
     * mask moved or scaled where it will go over a dashed outline of where it was, and the draft.
     */
    static refresh(app) {
        const engine = app.canvasEngine;
        if (!engine?.drawMaskEdit) return;
        // The painted lift shown while the Aerial map's Lift brush is chosen (Layers 4c), else none
        const lifting = app.activeTool === MaskTool.ID && MaskTool.applies(app) && MaskTool.lifting(app);
        if (lifting) MaskTool.#masks(app).lift.overlay(app, true);
        else engine.drawLiftPaint?.(null);
        if (app.activeTool !== MaskTool.ID || !MaskTool.applies(app)) return engine.drawMaskEdit(null);
        const state = MaskTool.#state(app);
        const editing = !!app.uiState.isEditMode;
        const mode = this.mode(app);
        const chosen = MaskTool.chosenMask(app);
        const edit = {};
        if (chosen?.points?.length >= MIN_POLYGON_NODES) {
            const drag = state.drag?.id === chosen.id ? state.drag : null;
            edit.outline = drag?.points ?? flat(chosen.points);
            if (drag && drag.kind !== "node") edit.ghost = drag.from;
            edit.handles = editing && mode === "select";
            edit.hot = drag?.kind === "node" ? drag.index : undefined;
            edit.box = editing && mode === "resize";
        }
        if (state.draft) {
            edit.draft = state.draft;
            edit.pointer = state.pointer;
        }
        engine.drawMaskEdit(Object.keys(edit).length ? edit : null);
    }
}
