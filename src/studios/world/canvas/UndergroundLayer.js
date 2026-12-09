import { Tunnels } from "../layers/Tunnels.js";
import { UndergroundFloor } from "../layers/UndergroundFloor.js";

/**
 * An Underground map on the canvas: its floor (its biomes and shores, dark water deepening towards
 * its middle, the rock between; see UndergroundFloor) and its tunnels as lines, drawn over the
 * Surface map's terrain, which shows faded beneath with Show the surface (or not at all). The
 * floor is two images, the rock between the caverns beneath the tunnels and the caverns and dark
 * water over them, so a tunnel runs through the rock and under a cavern's edge rather than over it
 * (Ken, 2026-12-04). Show's Caverns, Dark water and Tunnels hide their parts, the floor and water
 * hidden drawn as the rock (so a tunnel then runs on to its cavern's middle). Its own container in
 * the stage, so the Surface map's layers are untouched by it.
 *
 * **Tunnels are drawn as routes** (Sub B2a2b2b2): each with its class's Tunnel style (see
 * TunnelStyles), its colour, thickness and stroke in map pixels and its outline one pixel wider
 * beneath, as the Surface map's routes are drawn, so they scale with the zoom and an export draws
 * them as the canvas does. Since Sub B2b1 they are the map document's routes on its band's mesh, each
 * in its own style, drawn with a keyed meander for the camera's scale (see Tunnels.drawnLine).
 */
export class UndergroundLayer {
    #pixi;
    /** The rock between the caverns, beneath the tunnels. */
    #floor;
    /** The caverns and dark water, over the tunnels. */
    #caverns;
    #tunnels;
    /** What the floor's pixels were last drawn from (the floor, whether the surface shows, its parts shown). */
    #drawn = null;
    /** What the tunnels were last drawn from (the network, the frame, the styles' lines). */
    #drawnTunnels = null;
    #path;
    #map = null;

    /**
     * @param {object} pixi - The PIXI namespace.
     * @param {object} container - The canvas layer that holds it.
     * @param {(graphics: object, points: {x: number, y: number}[], stroke: string, thickness: number) => void} path -
     *     Draws a line in a stroke (solid, dashed or dotted) as the Surface map's routes are drawn.
     */
    constructor(pixi, container, path) {
        this.#pixi = pixi;
        this.#path = path;
        this.container = container;
        this.#floor = new pixi.Sprite();
        this.#tunnels = new pixi.Graphics();
        this.#caverns = new pixi.Sprite();
        this.#edit = new pixi.Graphics();
        container.addChild(this.#floor, this.#tunnels, this.#caverns, this.#edit);
    }

    /** The Caverns tool's overlay (see drawEdit), over everything else. */
    #edit;
    /** What the overlay shows now (see drawEdit), drawn again when the camera's scale changes. */
    #editing = null;
    /** The camera's scale (screen pixels per map pixel), for the overlay's handles. */
    #scale = 1;

    /**
     * The Caverns tool's overlay (Sub B2b2), in map pixels, its lines and handles a fixed size on
     * screen: the chosen cavern's outline over its fractured wall, its points as handles (one hot)
     * and its heart; the outline of a cavern being drawn (its points, and a dashed line on to the
     * pointer and back to its first point) or a stroke being traced; a cavern moved or scaled drawn
     * where it will go over a dashed outline of where it was, with the resize box's corners. Null
     * clears it.
     * @param {{outline?: number[], handles?: boolean, hot?: number, heart?: number[], ghost?: number[], box?: boolean,
     *          draft?: number[], pointer?: number[], stroke?: number[], ring?: number[]}|null} edit
     */
    drawEdit(edit) {
        this.#editing = edit;
        const g = this.#edit;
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

    /**
     * Draws an Underground map, or clears it (null).
     * @param {{floor: object, frame: object, surface: boolean, show?: {caverns: boolean, water: boolean, tunnels: boolean}, routes?: object[], mesh?: object, seed?: number, stamp?: number, lineOf?: function(object): object}|null} map
     *     `routes` its tunnels on its band's `mesh`, `seed` their meander's, `lineOf` a tunnel's line
     *     (its colour, thickness, stroke and outline; see TunnelStyles.lineOf).
     */
    draw(map) {
        this.#map = map;
        if (!map) {
            this.#drawn = null;
            for (const sprite of [this.#floor, this.#caverns]) {
                if (sprite.texture && sprite.texture !== this.#pixi.Texture.EMPTY) sprite.texture.destroy(true);
                sprite.texture = this.#pixi.Texture.EMPTY;
            }
            this.#tunnels.clear();
            this.#drawnTunnels = null;
            this.drawEdit(null);
            return;
        }
        const show = { caverns: true, water: true, tunnels: true, test: false, ...(map.show ?? {}) };
        const drawn = this.#drawn;
        if (drawn?.floor !== map.floor || drawn.surface !== map.surface || drawn.caverns !== show.caverns || drawn.water !== show.water || drawn.test !== show.test) {
            const pixels = {};
            for (const [sprite, part] of [[this.#floor, "rock"], [this.#caverns, "caverns"]]) {
                const old = sprite.texture;
                pixels[part] = UndergroundFloor.pixels(map.floor, { surface: map.surface, caverns: show.caverns, water: show.water, part, test: show.test });
                sprite.texture = this.#pixi.Texture.fromBuffer(pixels[part], map.frame.width, map.frame.height);
                if (old && old !== this.#pixi.Texture.EMPTY) old.destroy(true);
            }
            this.#drawn = { floor: map.floor, surface: map.surface, caverns: show.caverns, water: show.water, test: show.test, pixels };
        }
        this.#tunnels.visible = show.tunnels;
        this.#drawTunnels();
    }

    /**
     * Draws again the part of the floor a biome stroke under way has painted (Sub B2b4), from the
     * floor shown (which the stroke changes in place), into the pixels already drawn, without making
     * new textures.
     * @param {{minX: number, minY: number, maxX: number, maxY: number}} bounds
     */
    refreshFloor(bounds) {
        const drawn = this.#drawn;
        if (!drawn?.pixels || !bounds) return;
        const show = { surface: drawn.surface, caverns: drawn.caverns, water: drawn.water, test: drawn.test, bounds };
        for (const [sprite, part] of [[this.#floor, "rock"], [this.#caverns, "caverns"]]) {
            UndergroundFloor.pixels(drawn.floor, { ...show, part, out: drawn.pixels[part] });
            sprite.texture.baseTexture.update();
        }
    }

    /**
     * The camera's scale (screen pixels per map pixel): the tunnels' meander is drawn for it (see
     * Tunnels.drawnLine), so they are drawn again when it crosses a power of two.
     * @param {number} scale
     */
    setScale(scale) {
        if (scale !== this.#scale) {
            this.#scale = scale;
            if (this.#editing) this.drawEdit(this.#editing);
        }
        const step = Math.max(0, Math.round(Math.log2(Math.max(1, scale))));
        if (step === this.#scaleStep) return;
        this.#scaleStep = step;
        if (this.#map) this.#drawTunnels();
    }

    #scaleStep = 0;

    /**
     * The tunnels as lines in map pixels (Sub B2b1: the map document's routes on its band's mesh),
     * each in its own style (its quick style's line, or its own), with its outline beneath (every
     * outline first, so where tunnels meet at a cavern no outline crosses a line), its line given the
     * meander for the camera's scale. Drawn again only when the routes, the styles' lines or the
     * scale's power of two change.
     */
    #drawTunnels() {
        const map = this.#map;
        const all = map.routes ?? [];
        // Those the view shows (StudioCanvas's visibility filters, `shows`), drawn again when they change
        const routes = map.shows ? all.filter(map.shows) : all;
        const lineOf = map.lineOf ?? ((route) => FALLBACK[route.class === "main" ? "main" : "side"]);
        const lines = routes.map((route) => lineOf(route));
        const key = JSON.stringify(lines);
        const drawn = this.#drawnTunnels;
        if (drawn?.routes === all && drawn.filters === map.filters && drawn.stamp === map.stamp && drawn.version === map.version && drawn.key === key && drawn.step === this.#scaleStep) return;
        this.#drawnTunnels = { routes: all, filters: map.filters, stamp: map.stamp, version: map.version, key, step: this.#scaleStep };
        const graphics = this.#tunnels;
        graphics.clear();
        if (!map.mesh) return;
        const scale = 2 ** this.#scaleStep;
        const courses = routes.map((route, k) => ({ line: lines[k], points: Tunnels.drawnLine(route, map.mesh, { scale, seed: map.seed ?? 0 }).map(([x, y]) => ({ x, y })) }));
        const lineStyle = (width, colour) => graphics.lineStyle({ width, color: colour, alpha: 1, cap: this.#pixi.LINE_CAP?.ROUND ?? "round", join: this.#pixi.LINE_JOIN?.ROUND ?? "round" });
        for (const { line, points } of courses) {
            if (!line.outline || points.length < 2) continue;
            lineStyle(line.thickness + OUTLINE_PX, OUTLINE);
            this.#path(graphics, points, line.style, line.thickness);
        }
        for (const { line, points } of courses) {
            if (points.length < 2) continue;
            lineStyle(line.thickness, hexToInt(line.color));
            this.#path(graphics, points, line.style, line.thickness);
        }
    }
}

/** The Caverns tool's overlay (see drawEdit): its colour, and its sizes in screen pixels. */
const EDIT = Object.freeze({ COLOUR: 0xffd36e, LINE_PX: 2, HANDLE_PX: 9, CORNER_PX: 11, HEART_PX: 5, RING_PX: 9, DASH_PX: 6, GHOST_ALPHA: 0.55, HALO_ALPHA: 0.55 });

/** A route's outline, as the Surface map's: black, this much wider than its line (see StudioCanvas#drawMeshRoute). */
const OUTLINE = 0x000000;
const OUTLINE_PX = 1;

/** The Tunnel styles' seeds' lines, for a map drawn without them (see TunnelStyles.lines). */
const FALLBACK = Object.freeze({
    main: Object.freeze({ color: "#e9dcc0", thickness: 2, style: "solid", outline: true }),
    side: Object.freeze({ color: "#d2c4a6", thickness: 1.25, style: "solid", outline: true }),
});

/** "#rrggbb" as a packed integer (an unreadable colour as white). */
function hexToInt(hex) {
    const value = Number.parseInt(String(hex ?? "").replace(/^#/, ""), 16);
    return Number.isFinite(value) ? value : 0xffffff;
}
