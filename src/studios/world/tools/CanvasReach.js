import { FILRODENSWMB } from "../../../config.js";
import * as ExactMath from "../../../kernel/util/ExactMath.js";

/**
 * How the canvas tools measure the pointer on screen (FA5c, FA1 3.5): one camera scale, one drag
 * threshold and one reach for taking a shape, a point or a line, so links, caverns, masks and routes
 * are as easy to hit and to drag as each other. A tool whose mark is drawn larger than the reach (a
 * link's icon, a route's waypoint handle) keeps that size as its floor.
 */
export class CanvasReach {
    /** How near the pointer must be, in screen pixels, to take a shape, a point or a side. */
    static get PICK_PX() {
        return FILRODENSWMB.UI.CANVAS_PICK_PX;
    }

    /** The camera's scale: screen pixels per map pixel. */
    static scale(app) {
        return app?.canvasEngine?.stage?.scale?.x || 1;
    }

    /** A distance on screen, in map pixels at the current zoom. */
    static toMap(app, screenPx) {
        return screenPx / CanvasReach.scale(app);
    }

    /** The pick reach in map pixels at the current zoom. */
    static pick(app) {
        return CanvasReach.toMap(app, CanvasReach.PICK_PX);
    }

    /**
     * Whether a press has moved far enough on screen to be a drag rather than a click: a
     * press-and-release below the threshold (either half of a double-click) moves nothing.
     * @param {{x: number, y: number}} from - Where the press began, in map pixels.
     */
    static dragged(app, from, x, y) {
        return ExactMath.hypot(x - from.x, y - from.y) * CanvasReach.scale(app) >= FILRODENSWMB.UI.NODE_DRAG_THRESHOLD_PX;
    }
}
