/**
 * The pointer of a tool that paints with a brush on the map (FA4c, 2.2 and 2.9): Rock and
 * deposits' Paint and Erase, an Underground map's Biomes and Influences. One object per tool and
 * studio, as the canvas's pointer tool (StudioCanvas.pointerToolProvider), reading the tool's
 * state on every event:
 * - **down** gives the tool's own press first (`press`: Select and Place on Rock and deposits),
 *   then Alt+click, or a click with **Pick from the map** pressed (PaintPick), to pick what is
 *   painted (`pick`, where the tool has one), else begins a stroke
 *   (`begin`) and paints its first stamp;
 * - **move** shows the ring and paints on while a stroke is under way;
 * - **up** ends it (`end`), the tool's one undo step;
 * - **hover** shows the brush's ring at its size, the pointer the ring while it fits one and a
 *   crosshair under a ring too large for that (as on the Surface map), or the tool's own pointer
 *   where it isn't brushing (`cursor`).
 * A stroke whose release never arrived (the tool, the mode or the map changed) ends with `cancel`,
 * keeping what it painted.
 */
import { PaintPick } from "./PaintPick.js";

export class PaintPointer {
    /**
     * @param {object} app
     * @param {object} spec
     * @param {(app: object) => number} spec.size - The brush's radius in map pixels.
     * @param {(app: object) => boolean} spec.stroking - Whether a stroke is under way.
     * @param {(app: object, x: number, y: number, event: object) => boolean} spec.begin - Begins a stroke; whether it began.
     * @param {(app: object, x: number, y: number) => void} spec.extend - Paints the stroke on to a point.
     * @param {(app: object) => void} spec.end - Ends it, one undo step.
     * @param {(app: object) => boolean} [spec.brushing] - Whether the mode paints (else the ring is hidden); always, if not given.
     * @param {(app: object, x: number, y: number, event: object) => boolean} [spec.press] - The tool's own press; whether it took it.
     * @param {(app: object, x: number, y: number) => void} [spec.pick] - Alt+click: what is painted becomes what is under the pointer.
     * @param {(app: object) => boolean} [spec.picks] - Whether Alt+click picks in this mode; always, if not given.
     * @param {(app: object, x: number, y: number) => string} [spec.cursor] - The pointer where it isn't brushing.
     * @returns {{down: Function, move: Function, up: Function, hover: Function, doubleClick: Function, leave: Function, cancel: Function}}
     */
    static make(app, spec) {
        const brushing = () => spec.brushing?.(app) ?? true;
        const hover = (x, y) => {
            const engine = app.canvasEngine;
            if (!engine) return;
            const brush = brushing();
            engine.updateBrushCursor(x, y, spec.size(app), brush);
            const canvas = engine.app?.canvas ?? engine.app?.view;
            const cursor = brush ? engine.brushCursorCss("crosshair") : (spec.cursor?.(app, x, y) ?? "default");
            if (canvas && canvas.style.cursor !== cursor) canvas.style.cursor = cursor;
        };
        const end = () => {
            if (spec.stroking(app)) spec.end(app);
        };
        return {
            down: (x, y, event) => {
                if (spec.press?.(app, x, y, event)) return;
                if (!brushing()) return;
                if (spec.pick && (spec.picks?.(app) ?? true) && PaintPick.takes(app, event)) return void spec.pick(app, x, y);
                if (spec.begin(app, x, y, event)) spec.extend(app, x, y);
            },
            move: (x, y) => {
                hover(x, y);
                if (spec.stroking(app)) spec.extend(app, x, y);
            },
            up: end,
            hover,
            doubleClick: () => {},
            leave: () => app.canvasEngine?.updateBrushCursor(null, null, 0, false),
            cancel: end,
        };
    }
}
