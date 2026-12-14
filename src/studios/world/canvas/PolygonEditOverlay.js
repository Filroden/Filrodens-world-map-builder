/**
 * A polygon's edit overlay on the canvas (Sub B2b2's Caverns tool, since FA4c the Guided map's
 * land masks too), in map pixels, its lines and handles a fixed size on screen: the chosen
 * polygon's outline, its points as handles (one hot) and its heart; the outline of one being drawn
 * (its points, and a dashed line on to the pointer and back to its first point) or a stroke being
 * traced; one moved or scaled drawn where it will go over a dashed outline of where it was, with
 * the resize box's corners; a ring round one too small to see. Drawn again when the camera's scale
 * changes.
 */
export class PolygonEditOverlay {
    #pixi;
    #graphics;
    /** What it shows now (see draw). */
    #editing = null;
    /** The camera's scale (screen pixels per map pixel), for the handles' sizes. */
    #scale = 1;

    /**
     * @param {object} pixi - The PIXI namespace.
     * @param {object} graphics - The PIXI.Graphics it draws into.
     */
    constructor(pixi, graphics) {
        this.#pixi = pixi;
        this.#graphics = graphics;
    }

    /** The camera's scale changed: the handles keep their size on screen. */
    setScale(scale) {
        if (scale === this.#scale) return;
        this.#scale = scale;
        if (this.#editing) this.draw(this.#editing);
    }

    /**
     * Draws the overlay, or clears it (null).
     * @param {{outline?: number[], handles?: boolean, hot?: number, heart?: number[], ghost?: number[], box?: boolean,
     *          draft?: number[], pointer?: number[], stroke?: number[], ring?: number[], colour?: number}|null} edit
     */
    draw(edit) {
        this.#editing = edit;
        const g = this.#graphics;
        g.clear();
        if (!edit) return;
        const px = 1 / Math.max(1e-6, this.#scale);
        const line = (width, colour, alpha = 1) => g.lineStyle({ width: width * px, color: colour, alpha, cap: this.#pixi.LINE_CAP?.ROUND ?? "round", join: this.#pixi.LINE_JOIN?.ROUND ?? "round" });
        const poly = (points, closed = true) => {
            if (points.length < 4) return;
            g.moveTo(points[0], points[1]);
            for (let k = 2; k < points.length; k += 2) g.lineTo(points[k], points[k + 1]);
            if (closed) g.lineTo(points[0], points[1]);
        };
        const dashed = (points, closed = true) => {
            const all = closed ? [...points, points[0], points[1]] : points;
            const dash = EDIT.DASH_PX * px;
            for (let k = 0; k + 3 < all.length; k += 2) {
                const [ax, ay, bx, by] = [all[k], all[k + 1], all[k + 2], all[k + 3]];
                const length = Math.hypot(bx - ax, by - ay);
                for (let t = 0; t < length; t += 2 * dash) {
                    const u = Math.min(length, t + dash);
                    g.moveTo(ax + ((bx - ax) * t) / length, ay + ((by - ay) * t) / length);
                    g.lineTo(ax + ((bx - ax) * u) / length, ay + ((by - ay) * u) / length);
                }
            }
        };
        const square = (x, y, size, colour) => {
            g.lineStyle({ width: 1.5 * px, color: 0x111111, alpha: 1 });
            g.beginFill(colour, 1);
            g.drawRect(x - (size * px) / 2, y - (size * px) / 2, size * px, size * px);
            g.endFill();
        };
        if (edit.ghost) {
            line(EDIT.LINE_PX, 0xffffff, EDIT.GHOST_ALPHA);
            dashed(edit.ghost);
        }
        if (edit.outline) {
            line(EDIT.LINE_PX + 2, 0x000000, EDIT.HALO_ALPHA);
            poly(edit.outline);
            line(EDIT.LINE_PX, EDIT.COLOUR);
            poly(edit.outline);
        }
        if (edit.stroke?.length >= 4) {
            line(EDIT.LINE_PX + 1, 0xffffff, EDIT.GHOST_ALPHA);
            poly(edit.stroke, false);
        }
        if (edit.draft?.length >= 2) {
            line(EDIT.LINE_PX, EDIT.COLOUR);
            poly(edit.draft, false);
            if (edit.pointer) {
                const [x, y] = edit.pointer;
                dashed([edit.draft.at(-2), edit.draft.at(-1), x, y, edit.draft[0], edit.draft[1]], false);
            }
            for (let k = 0; k < edit.draft.length; k += 2) square(edit.draft[k], edit.draft[k + 1], EDIT.HANDLE_PX, 0xffffff);
        }
        if (edit.box && edit.outline) {
            let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
            for (let k = 0; k < edit.outline.length; k += 2) {
                x0 = Math.min(x0, edit.outline[k]);
                x1 = Math.max(x1, edit.outline[k]);
                y0 = Math.min(y0, edit.outline[k + 1]);
                y1 = Math.max(y1, edit.outline[k + 1]);
            }
            line(1, 0xffffff, EDIT.GHOST_ALPHA);
            dashed([x0, y0, x1, y0, x1, y1, x0, y1]);
            for (const [x, y] of [[x0, y0], [x1, y0], [x1, y1], [x0, y1]]) square(x, y, EDIT.CORNER_PX, 0xffffff);
        }
        if (edit.handles && edit.outline) for (let k = 0; k < edit.outline.length; k += 2) square(edit.outline[k], edit.outline[k + 1], EDIT.HANDLE_PX, k / 2 === edit.hot ? EDIT.COLOUR : 0xffffff);
        if (edit.heart) {
            const [x, y] = edit.heart;
            line(1.5, 0xffffff);
            g.drawCircle(x, y, EDIT.HEART_PX * px);
            g.moveTo(x - 2 * EDIT.HEART_PX * px, y);
            g.lineTo(x + 2 * EDIT.HEART_PX * px, y);
            g.moveTo(x, y - 2 * EDIT.HEART_PX * px);
            g.lineTo(x, y + 2 * EDIT.HEART_PX * px);
        }
        if (edit.ring) {
            const [x, y] = edit.ring;
            line(2, EDIT.COLOUR);
            g.drawCircle(x, y, EDIT.RING_PX * px);
        }
    }
}

/**
 * The overlay's colour, and its sizes in screen pixels. The colour is the overlays' secondary
 * accent (--fwmb-overlay-accent-secondary, one value in every theme), as Inspect's held point and
 * every selection on the canvas are (CanvasOverlays; FA5b, 4.14: it was a gold of its own).
 */
const EDIT = Object.freeze({ COLOUR: 0xf2b0ed, LINE_PX: 2, HANDLE_PX: 9, CORNER_PX: 11, HEART_PX: 5, RING_PX: 9, DASH_PX: 6, GHOST_ALPHA: 0.55, HALO_ALPHA: 0.55 });
