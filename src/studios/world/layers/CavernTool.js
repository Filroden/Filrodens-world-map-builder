import { Measure } from "../../../kernel/data/Measure.js";
import { RangeMeasure } from "../../../kernel/util/RangeMeasure.js";
import { mapUnitOf } from "../data/MapScale.js";
import { platform } from "../../../platform/index.js";
import { Inspector } from "../app/Inspector.js";
import { UndergroundStudio } from "../app/UndergroundStudio.js";
import { Caverns } from "./Caverns.js";
import { CavernRemake } from "./CavernRemake.js";
import { MIN_POLYGON_NODES, PolygonNodes } from "./PolygonNodes.js";

/**
 * The Caverns tool, an Underground map's (Shape, after Map setup; Sub B2b2, boards Sb7 and Sb7c):
 * its bar, its panel, its pointer on the map. Drawing a cavern borrows from two tools the reader
 * knows: a Guided map's land masks and the Surface map's routes.
 *
 * Editing is started and stopped with the state block (**Shaping**), as on every editing tool, so a
 * pan or a click to read a cavern never moves its points. **Select** works with editing off too, as
 * pins' does (FA4c, decision 65): a click chooses a cavern (within PICK_PX on screen, so one a pixel
 * across can be chosen at world zoom) and opens it in the inspector, a click on empty map lets go.
 * While shaping, the bar's modes:
 * - **Select:** the chosen cavern's points show as handles. Drag a point to move it, Shift+click
 *   its outline to add one there, Ctrl+click a point to remove it.
 * - **Draw:** click its points (right-click, Enter or a double-click finishes it, Backspace or
 *   Ctrl+click on a point takes one back, Escape or Ctrl+click on empty map abandons it), or drag
 *   its outline in one stroke, kept to a few points by the bar's **Detail**, as a route's stroke
 *   is. A cavern drawn by hand is never joined by the generator: its tunnels are the reader's to
 *   draw in Routes.
 * - **Move:** drag a cavern to move it whole.
 * - **Resize:** drag a corner of the chosen cavern's box to scale it about its heart.
 * - **Ctrl+click** on a cavern removes it in Select, Move and Resize (FA4c §10, 6); **Delete** (the
 *   inspector, or the Delete key) removes the chosen cavern. A generated one stays deleted when the
 *   caverns are remade. Escape never lets go of the chosen cavern (FA4c §10, 5).
 *
 * Every edit is one step of the map's undo history (UndergroundStudio.record) and marks a generated
 * cavern edited; a moved, resized or reshaped cavern's generated tunnels follow it unless locked
 * (UndergroundMap.reshapeCavern). The tool's state (the chosen cavern, a draft, a drag) is the map
 * in view's, so switching maps never carries a half-drawn cavern across.
 */

/** The bar's modes, in order, with their icons. */
const MODES = Object.freeze([
    { value: "select", icon: "select", label: "FILRODENSWMB.UI.ModeSelect", tooltip: "FILRODENSWMB.UI.CavernModeSelect" },
    { value: "draw", icon: "edit", label: "FILRODENSWMB.UI.ModeDraw", tooltip: "FILRODENSWMB.UI.CavernModeDraw" },
    { value: "move", icon: "open-with", label: "FILRODENSWMB.UI.ModeMove", tooltip: "FILRODENSWMB.UI.CavernModeMove" },
    { value: "resize", icon: "fullscreen", label: "FILRODENSWMB.UI.ModeResize", tooltip: "FILRODENSWMB.UI.CavernModeResize" },
]);
export const CAVERN_MODES = Object.freeze(MODES.map((mode) => mode.value));
/** How near the pointer must be to a cavern, a point or a side to take it, in screen pixels. */
const PICK_PX = 8;
/** A press that moves less than this (screen pixels) before it is let go is a click, not a stroke or a drag. */
const DRAG_PX = 4;
/** A stroke keeps a bend this far (in screen pixels a Detail step) from the line between its neighbours. */
const DETAIL_PX = 4;
/** Draw's Detail: its range and default (as a route's stroke). */
export const CAVERN_DETAIL = Object.freeze({ MIN: 1, MAX: 10, DEFAULT: 2 });
/** How far Zoom to frames a cavern: this share of its size around it. */
const ZOOM_MARGIN = 0.5;
/** A stroke's point is kept once the pointer has moved this far (screen pixels) since the last. */
const STROKE_STEP_PX = 2;

/** The tool's working state on a map (chosen cavern, draft, drag), kept on the map. */
const STATE = new WeakMap();

const localize = (key) => platform.i18n.localize(key);

export class CavernTool {
    /** The tool's id. */
    static ID = "undergroundCaverns";

    /** The bar's mode. */
    static mode(app) {
        const mode = app.uiState.cavernMode;
        return CAVERN_MODES.includes(mode) ? mode : "select";
    }

    /** Sets the bar's mode (a draft or drag left is dropped); every mode edits once shaping is on. */
    static setMode(app, mode) {
        app.uiState.cavernMode = CAVERN_MODES.includes(mode) ? mode : "select";
        const state = CavernTool.#state(app);
        if (state) {
            state.draft = null;
            state.drag = null;
        }
        CavernTool.refresh(app);
        return true;
    }

    /** The bar's modes (see MapStudio#barModeGroups). */
    static toolbarModes(app) {
        const current = this.mode(app);
        return MODES.map((mode) => ({ ...mode, active: mode.value === current }));
    }

    /** Draw's Detail (the bar's), held to its range. */
    static detail(app) {
        const value = Number(app.uiState.cavernDetail);
        return Number.isFinite(value) ? Math.min(CAVERN_DETAIL.MAX, Math.max(CAVERN_DETAIL.MIN, value)) : CAVERN_DETAIL.DEFAULT;
    }

    /** What the bar shows besides its modes (see toolbar-undergroundCaverns.hbs). */
    static barContext(app) {
        const map = app.undergroundShown;
        const state = CavernTool.#state(app);
        const chosen = state?.chosen ? map?.cavern(state.chosen) : null;
        return {
            drawing: this.mode(app) === "draw",
            detail: { value: this.detail(app), min: CAVERN_DETAIL.MIN, max: CAVERN_DETAIL.MAX },
            chosen: chosen ? CavernTool.nameOf(chosen) : null,
            draftPoints: state?.draft ? state.draft.length / 2 : 0,
        };
    }

    /** A cavern's name as the panel, bar and inspector give it: its own, or by kind ("A cavern", "A cavern drawn by hand"). */
    static nameOf(record) {
        if (record.name) return record.name;
        return localize(record.generated ? "FILRODENSWMB.UI.CavernUnnamed" : "FILRODENSWMB.UI.CavernUnnamedHand");
    }

    // ------------------------------------------------------------------ the panel

    /**
     * The panel's context (see tools-undergroundCaverns.hbs): the Terrain card (moved here from Map
     * setup: Cavern fracture, Water level and Lakes, applied at once), what the map holds of the
     * reader's, and how the modes work.
     */
    static panel(app, terrain) {
        const map = app.undergroundShown;
        if (!map?.exists) return { making: true, line: localize("FILRODENSWMB.UI.UndergroundMaking") };
        const lang = platform.i18n.lang;
        const number = (value) => value.toLocaleString(lang);
        const own = map.caverns.filter((record) => !record.generated || record.generated.edited || record.generated.locked);
        const hand = own.filter((record) => !record.generated).length;
        return {
            id: map.id,
            readOnly: app.viewOnly || map.carried,
            carried: map.carried ? localize("FILRODENSWMB.UI.UndergroundCarriedLine") : null,
            terrain,
            holds: [
                { label: localize("FILRODENSWMB.UI.UndergroundCaverns"), value: number(map.caverns.length) },
                { label: localize("FILRODENSWMB.UI.CavernsYours"), value: own.length ? platform.i18n.format("FILRODENSWMB.UI.CavernsYoursValue", { count: number(own.length), edited: number(own.length - hand), hand: number(hand) }) : localize("FILRODENSWMB.UI.UndergroundEditsNone") },
                { label: localize("FILRODENSWMB.UI.CavernsDeleted"), value: map.removed.length ? platform.i18n.format("FILRODENSWMB.UI.CavernsDeletedValue", { count: number(map.removed.length) }) : localize("FILRODENSWMB.UI.UndergroundEditsNone") },
            ],
        };
    }

    // ------------------------------------------------------------------ the chosen cavern

    /** The cavern chosen on the map in view (its id), or null. */
    static chosen(app) {
        return CavernTool.#state(app)?.chosen ?? null;
    }

    /** Chooses a cavern (opening it in the inspector), or none. */
    static choose(app, id, { open = true } = {}) {
        const state = CavernTool.#state(app);
        if (!state) return;
        state.chosen = id && app.undergroundShown.cavern(id) ? id : null;
        if (state.chosen && open) void CavernEditor.open(app, state.chosen, { keepFocus: true });
        else if (!state.chosen && Inspector.current(app)?.kind.id === CavernEditor.KIND.id) Inspector.close(app);
        CavernTool.refresh(app);
        app.view?.render(["editToolbar"]);
    }

    /** Zoom to a cavern. */
    static zoomTo(app, id) {
        const map = app.undergroundShown;
        const record = map?.cavern(id);
        if (!record) return;
        const [x0, y0, x1, y1] = PolygonNodes.bounds(map.toMap(record.points));
        const m = Math.max(x1 - x0, y1 - y0) * ZOOM_MARGIN + 1;
        app.canvasEngine?.zoomToFeature([{ x: x0 - m, y: y0 - m }, { x: x1 + m, y: y1 + m }]);
    }

    /** Deletes a cavern, one undo step. */
    static async remove(app, id) {
        const map = app.undergroundShown;
        const record = map?.cavern(id);
        if (!record) return false;
        const done = await map.removeCavern(id);
        if (!done) return false;
        CavernTool.#record(app, map, done, "FILRODENSWMB.UI.CavernUndoDelete", record);
        CavernTool.choose(app, null);
        return true;
    }

    /** One of the map's edits recorded as an undo step and shown. */
    static #record(app, map, done, key, record) {
        UndergroundStudio.record(map, done, key, { name: record ? CavernTool.nameOf(record) : "" }, undefined, CavernTool.stepBounds(map, done, record?.id ?? done.id));
        app.showUnsaved?.();
        app.undergroundChanged();
        CavernTool.refresh(app);
    }

    /**
     * The map pixels a cavern's step changed, for Undo and Redo to outline (Sub B2b4): its outline
     * as it was and as it is now (a move, a resize, a delete or one drawn), or null for none.
     */
    static stepBounds(map, done, id) {
        let box = null;
        for (const caverns of [done.before?.caverns ?? [], map.caverns]) {
            const record = caverns.find((each) => each.id === id);
            if (!record) continue;
            const points = map.toMap(record.points);
            for (let k = 0; k < points.length; k += 2) {
                const [x, y] = [points[k], points[k + 1]];
                box = box ? { minX: Math.min(box.minX, x), minY: Math.min(box.minY, y), maxX: Math.max(box.maxX, x), maxY: Math.max(box.maxY, y) } : { minX: x, minY: y, maxX: x, maxY: y };
            }
        }
        return box;
    }

    // ------------------------------------------------------------------ the pointer

    /**
     * The canvas's pointer tool while the Caverns tool is shaping (see StudioCanvas.pointerToolProvider):
     * one object per studio, whose methods read the mode on every event.
     */
    static tool(app) {
        app.cavernPointerTool ??= {
            down: (x, y, event) => void this.#down(app, x, y, event),
            move: (x, y, event) => this.#move(app, x, y, event),
            up: (x, y, event) => void this.#up(app, x, y, event),
            hover: (x, y, event) => this.#hover(app, x, y, event),
            doubleClick: () => void this.finishDraft(app),
            leave: () => {},
        };
        return app.cavernPointerTool;
    }

    /** Drops a drag or a draft under way (the tool or the map changed), keeping the chosen cavern. */
    static cancel(app) {
        const state = CavernTool.#state(app);
        if (!state) return;
        state.drag = null;
        state.draft = null;
        state.stroke = null;
        CavernTool.refresh(app);
    }

    /**
     * Enter, Backspace, Escape and Delete while shaping: a draft finished, its last point taken back
     * or abandoned; the chosen cavern deleted. Escape never lets go of it (FA4c §10, 5).
     * @returns {boolean} Whether the key was the tool's.
     */
    static handleKey(app, event) {
        const state = CavernTool.#state(app);
        if (!state || !app.uiState.isEditMode) return false;
        if (state.draft) {
            if (event.key === "Enter") return (void this.finishDraft(app), true);
            if (event.key === "Backspace" || ((event.ctrlKey || event.metaKey) && event.key === "z")) {
                state.draft = state.draft.length > 2 ? state.draft.slice(0, -2) : null;
                CavernTool.refresh(app);
                app.view?.render(["editToolbar"]);
                return true;
            }
            if (event.key === "Escape") return (CavernTool.cancel(app), app.view?.render(["editToolbar"]), true);
        }
        // Delete removes the chosen cavern in Move and Resize; Select never removes (Ken's FA4c tests, A)
        if (state.chosen && CavernTool.mode(app) !== "select" && (event.key === "Delete" || event.key === "Backspace")) return (void CavernTool.remove(app, state.chosen), true);
        return false;
    }

    /** Whether a cavern is being drawn point by point. */
    static hasDraft(app) {
        return !!CavernTool.#state(app)?.draft;
    }

    /** Finishes the cavern being drawn point by point (right-click, Enter, a double-click), if it has enough points. */
    static async finishDraft(app) {
        const state = CavernTool.#state(app);
        if (!state?.draft) return false;
        const points = state.draft;
        state.draft = null;
        state.pointer = null;
        if (points.length < 2 * MIN_POLYGON_NODES) {
            CavernTool.refresh(app);
            return true;
        }
        await CavernTool.#add(app, points);
        return true;
    }

    /** Adds a cavern drawn by hand, one undo step, and chooses it. */
    static async #add(app, points) {
        const map = app.undergroundShown;
        const done = await map.addCavern(points);
        if (!done) return CavernTool.refresh(app);
        CavernTool.#record(app, map, done, "FILRODENSWMB.UI.CavernUndoDraw", null);
        CavernTool.choose(app, done.id);
    }

    static async #down(app, x, y, event) {
        const map = app.undergroundShown;
        const state = CavernTool.#state(app);
        if (!map?.exists || !state) return;
        const reach = PICK_PX / CavernTool.#scale(app);
        const mode = this.mode(app);
        const ctrl = !!(event?.ctrlKey || event?.metaKey);
        // Its caverns can't be changed: view only, busy, or its parent's (a regional world)
        const fixed = app.viewOnly || map.busy || map.carried;
        // Editing off, or a map whose caverns can't be changed: Select chooses and lets go, Ctrl+click
        // too, nothing more (Select never removes, and removing is editing's: Ken's FA4c tests, A)
        if (!app.uiState.isEditMode || fixed) {
            if (mode === "select") CavernTool.choose(app, CavernTool.cavernAt(app, x, y, reach)?.id ?? null);
            return;
        }
        if (mode === "draw") {
            if (ctrl) return CavernTool.#ctrlDraft(app, state, x, y, reach);
            state.press = { x, y, moved: false };
            state.stroke = [x, y];
            return;
        }
        state.press = { x, y, moved: false };
        const chosen = state.chosen ? map.cavern(state.chosen) : null;
        const points = chosen ? map.toMap(chosen.points) : null;
        if (mode === "select" && chosen) {
            const node = PolygonNodes.nodeAt(points, x, y, reach);
            if (ctrl && node >= 0) {
                const next = PolygonNodes.remove(points, node);
                if (next) await CavernTool.#reshape(app, chosen, next, {}, "FILRODENSWMB.UI.CavernUndoReshape");
                return;
            }
            if (event?.shiftKey) {
                const side = PolygonNodes.sideAt(points, x, y, reach);
                if (side) {
                    state.drag = { kind: "node", id: chosen.id, index: side.index, from: PolygonNodes.insert(points, side.index, side.x, side.y), inserted: true };
                    state.drag.points = state.drag.from;
                    CavernTool.refresh(app);
                    return;
                }
            }
            if (node >= 0) {
                state.drag = { kind: "node", id: chosen.id, index: node, from: points, points };
                return;
            }
        }
        if (mode === "resize" && chosen) {
            const corners = PolygonNodes.corners(points);
            const corner = PolygonNodes.nodeAt(corners, x, y, reach * 1.5);
            if (corner >= 0) {
                const heart = map.toMap(Caverns.heartOf(chosen));
                state.drag = { kind: "resize", id: chosen.id, from: points, points, heart, start: Math.max(1e-6, Math.hypot(x - heart[0], y - heart[1])), factor: 1 };
                return;
            }
        }
        // Otherwise the cavern under the pointer is chosen (and in Move, picked up); Ctrl+click removes
        // it in Move and Resize, never in Select, which only chooses (Ken's FA4c tests, A)
        const hit = CavernTool.cavernAt(app, x, y, reach);
        if (ctrl && mode !== "select") {
            state.press = null;
            if (hit) await CavernTool.remove(app, hit.id);
            return;
        }
        if (hit && hit.id !== state.chosen) CavernTool.choose(app, hit.id);
        else if (!hit && mode !== "move") CavernTool.choose(app, null);
        if (hit && mode === "move") {
            const from = map.toMap(hit.points);
            state.drag = { kind: "move", id: hit.id, from, points: from, start: [x, y], dx: 0, dy: 0 };
        }
    }

    /**
     * Ctrl+click in Draw (FA4c §10, 5 and 6): on one of the draft's points it takes that point back;
     * anywhere else it abandons the draft, as Escape does.
     */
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
        CavernTool.refresh(app);
        app.view?.render(["editToolbar"]);
    }

    static #move(app, x, y) {
        const state = CavernTool.#state(app);
        if (!state?.press) return this.#hover(app, x, y);
        const scale = CavernTool.#scale(app);
        if (!state.press.moved && Math.hypot(x - state.press.x, y - state.press.y) * scale >= DRAG_PX) state.press.moved = true;
        const drag = state.drag;
        if (state.stroke && state.press.moved && !state.draft) {
            const last = state.stroke.slice(-2);
            if (Math.hypot(x - last[0], y - last[1]) * scale >= STROKE_STEP_PX) state.stroke.push(x, y);
            CavernTool.refresh(app);
            return;
        }
        if (!drag) return this.#hover(app, x, y);
        if (drag.kind === "node") drag.points = PolygonNodes.move(drag.from, drag.index, x, y);
        else if (drag.kind === "move") {
            drag.dx = x - drag.start[0];
            drag.dy = y - drag.start[1];
            drag.points = PolygonNodes.translate(drag.from, drag.dx, drag.dy);
        } else if (drag.kind === "resize") {
            drag.factor = Math.max(0.05, Math.hypot(x - drag.heart[0], y - drag.heart[1]) / drag.start);
            drag.points = PolygonNodes.scale(drag.from, drag.heart[0], drag.heart[1], drag.factor);
        }
        CavernTool.refresh(app);
    }

    static async #up(app, x, y) {
        const map = app.undergroundShown;
        const state = CavernTool.#state(app);
        if (!map || !state) return;
        const press = state.press;
        state.press = null;
        const mode = this.mode(app);
        if (mode === "draw") {
            const stroke = state.stroke;
            state.stroke = null;
            // A Ctrl+click took a point back or abandoned the draft: nothing more
            if (!press) return;
            // A stroke drawn in one go becomes a cavern; a click adds a point to the draft
            if (press?.moved && stroke && !state.draft) {
                const tolerance = (CavernTool.detail(app) * DETAIL_PX) / CavernTool.#scale(app);
                const points = PolygonNodes.fromStroke(stroke, tolerance);
                if (points.length >= 2 * MIN_POLYGON_NODES) await CavernTool.#add(app, points);
                else CavernTool.refresh(app);
                return;
            }
            state.draft = [...(state.draft ?? []), x, y];
            CavernTool.refresh(app);
            app.view?.render(["editToolbar"]);
            return;
        }
        const drag = state.drag;
        state.drag = null;
        if (!drag) return CavernTool.refresh(app);
        const record = map.cavern(drag.id);
        if (!record || (!press?.moved && !drag.inserted)) return CavernTool.refresh(app);
        if (drag.kind === "node") await CavernTool.#reshape(app, record, drag.points, {}, drag.inserted ? "FILRODENSWMB.UI.CavernUndoReshape" : "FILRODENSWMB.UI.CavernUndoReshape");
        else if (drag.kind === "move") await CavernTool.#reshape(app, record, drag.points, { dx: drag.dx, dy: drag.dy }, "FILRODENSWMB.UI.CavernUndoMove");
        else if (drag.kind === "resize") await CavernTool.#reshape(app, record, drag.points, { scale: drag.factor }, "FILRODENSWMB.UI.CavernUndoResize");
    }

    static #hover(app, x, y) {
        const state = CavernTool.#state(app);
        const engine = app.canvasEngine;
        const canvas = engine?.app?.canvas ?? engine?.app?.view;
        if (state?.draft) {
            state.pointer = [x, y];
            CavernTool.refresh(app);
        }
        if (!canvas) return;
        const mode = this.mode(app);
        const over = mode === "draw" ? null : CavernTool.cavernAt(app, x, y, PICK_PX / CavernTool.#scale(app));
        const cursor = mode === "draw" ? "crosshair" : over ? (mode === "move" ? "move" : "pointer") : "default";
        if (canvas.style.cursor !== cursor) canvas.style.cursor = cursor;
    }

    /** Makes a reshape, move or resize the map's, one undo step. */
    static async #reshape(app, record, points, how, key) {
        const map = app.undergroundShown;
        const done = await map.reshapeCavern(record.id, points, how);
        if (!done) return CavernTool.refresh(app);
        CavernTool.#record(app, map, done, key, record);
        if (Inspector.shows(app, CavernEditor.KIND.id, record.id)) void CavernEditor.open(app, record.id, { keepFocus: true });
    }

    /**
     * The cavern under a map point, or within `reach` (map pixels) of one: the one it lies deepest in.
     * @returns {object|null}
     */
    static cavernAt(app, x, y, reach = 0) {
        const map = app.undergroundShown;
        if (!map?.exists) return null;
        const frame = map.frame();
        const rx = frame.originX + x / frame.zoom;
        const ry = frame.originY + y / frame.zoom;
        return CavernRemake.cavernAt(map.caverns, rx, ry, reach / frame.zoom);
    }

    /** The camera's scale (screen pixels per map pixel). */
    static #scale(app) {
        return app.canvasEngine?.stage?.scale?.x || 1;
    }

    /** The tool's state on the map in view (made on first use), or null off an Underground map. */
    static #state(app) {
        const map = app.undergroundShown;
        if (!map) return null;
        let state = STATE.get(map);
        if (!state) {
            state = { chosen: null, draft: null, drag: null, stroke: null, press: null, pointer: null };
            STATE.set(map, state);
        }
        return state;
    }

    /**
     * Draws the tool's overlay as the state is now (see UndergroundLayer.drawEdit): the chosen
     * cavern's outline (where a drag would put it), its handles in Select, its box in Resize, and a
     * draft or stroke. Cleared off the tool.
     */
    static refresh(app) {
        const layer = app.canvasEngine?.undergroundLayer;
        if (!layer) return;
        const map = app.undergroundShown;
        const state = CavernTool.#state(app);
        if (!map?.exists || !state || app.activeTool !== CavernTool.ID) return layer.drawEdit(null);
        const chosen = state.chosen ? map.cavern(state.chosen) : null;
        if (state.chosen && !chosen) state.chosen = null;
        const mode = this.mode(app);
        const editing = !!app.uiState.isEditMode;
        const edit = {};
        if (chosen) {
            const drag = state.drag?.id === chosen.id ? state.drag : null;
            edit.outline = drag?.points ?? map.toMap(chosen.points);
            if (drag && drag.kind !== "node") edit.ghost = drag.from;
            edit.handles = editing && mode === "select";
            edit.hot = drag?.kind === "node" ? drag.index : undefined;
            edit.box = editing && mode === "resize";
            const heart = map.toMap(Caverns.heartOf(chosen));
            edit.heart = drag?.kind === "move" ? [heart[0] + drag.dx, heart[1] + drag.dy] : heart;
            // A cavern too small to see at this zoom is ringed
            const [x0, y0, x1, y1] = PolygonNodes.bounds(edit.outline);
            if (Math.max(x1 - x0, y1 - y0) * CavernTool.#scale(app) < 2 * PICK_PX) edit.ring = edit.heart;
        }
        if (state.draft) {
            edit.draft = state.draft;
            edit.pointer = state.pointer;
        }
        if (state.stroke?.length >= 4) edit.stroke = state.stroke;
        layer.drawEdit(Object.keys(edit).length ? edit : null);
    }
}

/**
 * A cavern on an Underground map in the inspector (inspector-cavern.hbs; boards Sb7 and Sb7c):
 * its name and area; its water (from Water level and Lakes, or the reader's: dry, a dark lake,
 * drowned) and its lowest point above the band's bottom; the biomes its floor holds (the world's
 * rules', and what the Biomes tool painted; Sub B2b4); how it was made, with Lock; Zoom to
 * and Delete. Each field applies when committed, one undo step of the map.
 */
export class CavernEditor {
    /** @returns {Promise<boolean>} */
    static open(app, id, options) {
        return Inspector.open(app, this.KIND, { id }, options);
    }

    static KIND = Inspector.register(
        Object.freeze({
            id: "cavern",
            icon: "cave",
            template: "modules/filrodens-world-map-builder/templates/world/parts/inspector-cavern.hbs",
            find: (app, { id }) => app.undergroundShown?.cavern(id) ?? null,
            header: (app, record) => ({ title: CavernTool.nameOf(record), subtitle: CavernEditor.#kindLine(app, record) }),
            opened: (app, record) => {
                if (CavernTool.chosen(app) !== record.id) CavernTool.choose(app, record.id, { open: false });
            },
            closed: (app) => CavernTool.refresh(app),
            context: (app, record) => CavernEditor.context(app, record),
            apply: (app, record, _ref, form) => CavernEditor.#apply(app, record, form),
            actions: {
                zoom: (app, record) => CavernTool.zoomTo(app, record.id),
                delete: (app, record) => CavernTool.remove(app, record.id),
                lock: (app, record) => CavernEditor.#change(app, record, { locked: !record.generated?.locked }),
            },
        }),
    );

    /** Its kind by its water as the map draws it now ("Cavern with a dark lake"). */
    static #kindLine(app, record) {
        const map = app.undergroundShown;
        const index = map?.caverns.indexOf(record) ?? -1;
        const kind = index >= 0 ? map.waters()[index]?.kind : "cavern";
        return localize({ lake: "FILRODENSWMB.UI.UndergroundCavernLake", sea: "FILRODENSWMB.UI.UndergroundCavernSea", drowned: "FILRODENSWMB.UI.UndergroundDrowned" }[kind] ?? "FILRODENSWMB.UI.UndergroundCavern");
    }

    /** The inspector's context. */
    static context(app, record) {
        const { i18n } = platform;
        const map = app.undergroundShown;
        const index = map.caverns.indexOf(record);
        const water = map.waters()[index];
        const floor = map.floor();
        const kinds = floor?.kinds ?? [];
        // The biomes its dry floor holds, most first
        const counts = new Map();
        if (floor) for (let pixel = 0; pixel < floor.classes.length; pixel++) if (map.mask[pixel] === index && kinds[floor.classes[pixel]]?.group === "floor") counts.set(floor.classes[pixel], (counts.get(floor.classes[pixel]) ?? 0) + 1);
        const total = [...counts.values()].reduce((sum, n) => sum + n, 0);
        const holds = [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, HOLDS_SHOWN).map(([value, n]) => ({ name: kindName(kinds[value]), share: i18n.format("FILRODENSWMB.UI.CavernShare", { share: Math.max(1, Math.round((100 * n) / total)) }) }));
        const unit = mapUnitOf(app.uiState);
        const height = (km) => Measure.distanceValue(unit, km);
        const bandWater = (map.file.band.bottom - map.file.band.top) * map.file.settings.waterLevel;
        const waterLine = {
            cavern: i18n.localize("FILRODENSWMB.UI.CavernWaterDry"),
            lake: i18n.format("FILRODENSWMB.UI.CavernWaterLake", { height: height(map.lowestKm(record) + (water.share * (record.floorM - record.ceilingM)) / 1000), unit: unit.name }),
            sea: i18n.localize("FILRODENSWMB.UI.CavernWaterSea"),
            drowned: i18n.localize("FILRODENSWMB.UI.CavernWaterDrowned"),
        }[water.kind];
        return {
            cavern: {
                name: record.name ?? "",
                placeholder: CavernTool.nameOf({ ...record, name: null }),
                // Typed in the world's unit, stepping in it (see RangeMeasure)
                area: CavernEditor.areaField(unit, map.areaKm2(record)),
                across: Measure.distanceValue(unit, 2 * Math.sqrt(map.areaKm2(record) / Math.PI)),
                lowest: CavernEditor.lowestField(unit, map.lowestKm(record), map.file.band.bottom - map.file.band.top),
            },
            water: [{ value: "", label: "FILRODENSWMB.UI.CavernWaterFromSettings" }, { value: "dry", label: "FILRODENSWMB.UI.CavernWaterChoiceDry" }, { value: "lake", label: "FILRODENSWMB.UI.CavernWaterChoiceLake" }, { value: "drowned", label: "FILRODENSWMB.UI.CavernWaterChoiceDrowned" }].map((choice) => ({ ...choice, selected: (record.water ?? "") === choice.value })),
            waterLine,
            bandWater: i18n.format("FILRODENSWMB.UI.CavernBandWater", { height: height(bandWater), unit: unit.name }),
            units: { area: Measure.areaUnit(unit), lowest: unit.name, across: unit.name },
            holds,
            generated: record.generated ? { edited: record.generated.edited, locked: record.generated.locked } : null,
            // A generated cavern's Generated section, with Lock (FA4d, 10.4: the shared one, as pins'); one drawn by hand has none
            madeRows: record.generated ? [{ label: localize("FILRODENSWMB.UI.UndergroundMade"), value: localize(record.generated.edited ? "FILRODENSWMB.UI.UndergroundMadeEdited" : "FILRODENSWMB.UI.UndergroundMadeGenerated") }] : null,
            readOnly: app.viewOnly || map.carried,
        };
    }

    /** The Area field: the cavern's area in the world's unit squared, stepping 1 km² converted and rounded. */
    static areaField(unit, km2) {
        const control = RangeMeasure.control({ min: 1, max: AREA_MAX_KM2, step: 1, value: km2, scale: 1 / (unit.km * unit.km) });
        return { ...control, value: Number(control.value.toFixed(control.places)) };
    }

    /** The Lowest point field: above the band's bottom, in the world's unit, stepping 0.01 km converted and rounded. */
    static lowestField(unit, km, thickKm) {
        const control = RangeMeasure.control({ min: 0, max: thickKm, step: LOWEST_STEP_KM, value: km, scale: 1 / unit.km });
        return { ...control, value: Number(control.value.toFixed(control.places)) };
    }

    /** Reads the form and applies what changed, one undo step: a figure typed in the unit, kept unless it differs from the shown one. */
    static #apply(app, record, form) {
        const elements = form.elements;
        const map = app.undergroundShown;
        const unit = mapUnitOf(app.uiState);
        const fields = {};
        if (elements.cavernName) fields.name = elements.cavernName.value;
        if (elements.cavernWater) fields.water = elements.cavernWater.value || null;
        const typedArea = Number(elements.cavernArea?.value);
        const area = CavernEditor.areaField(unit, map.areaKm2(record));
        if (Number.isFinite(typedArea) && typedArea > 0 && Math.abs(typedArea - area.value) >= area.step / 2) fields.areaKm2 = RangeMeasure.stored(typedArea, area.measure.scale);
        const typedLowest = Number(elements.cavernLowest?.value);
        const lowest = CavernEditor.lowestField(unit, map.lowestKm(record), map.file.band.bottom - map.file.band.top);
        if (Number.isFinite(typedLowest) && Math.abs(typedLowest - lowest.value) >= lowest.step / 2) fields.lowestKm = RangeMeasure.stored(typedLowest, lowest.measure.scale);
        return CavernEditor.#change(app, record, fields);
    }

    /** Applies a cavern's fields as one undo step; whether anything changed. */
    static async #change(app, record, fields) {
        const map = app.undergroundShown;
        const done = await map?.changeCavern(record.id, fields);
        if (!done) return false;
        const key = fields.areaKm2 ? "FILRODENSWMB.UI.CavernUndoResize" : fields.locked !== undefined && Object.keys(fields).length === 1 ? "FILRODENSWMB.UI.CavernUndoLock" : "FILRODENSWMB.UI.CavernUndoChange";
        UndergroundStudio.record(map, done, key, { name: CavernTool.nameOf(record) }, undefined, CavernTool.stepBounds(map, done, record.id));
        app.showUnsaved?.();
        app.undergroundChanged();
        CavernTool.refresh(app);
        return true;
    }
}

/** The inspector lists at most this many of a cavern's biomes. */
const HOLDS_SHOWN = 5;
/** A lowest point typed this close to the cavern's own (km) is no change. */
/** The Lowest point field's step, before it is converted to the world's unit (km). */
const LOWEST_STEP_KM = 0.01;
/** The Area field's top (km²): any cavern the inspector can hold. */
const AREA_MAX_KM2 = 1e9;

/** A biome's name: a world's own by its name, a built-in by its label. */
function kindName(kind) {
    if (!kind) return "";
    if (kind.custom) return kind.name || localize("FILRODENSWMB.UI.UndergroundBiomeUnnamed");
    return kind.label ? localize(kind.label) : "";
}
