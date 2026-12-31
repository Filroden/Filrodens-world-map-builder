import { Tunnels } from "../layers/Tunnels.js";
import { UndergroundFloor } from "../layers/UndergroundFloor.js";
import { PolygonEditOverlay } from "./PolygonEditOverlay.js";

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
        const edit = new pixi.Graphics();
        this.#overlay = new PolygonEditOverlay(pixi, edit);
        container.addChild(this.#floor, this.#tunnels, this.#caverns, edit);
    }

    /** Its ground, the rock and the caverns with their dark water, which a GM overlay leaves out (StudioCanvas's export). */
    get ground() {
        return [this.#floor, this.#caverns];
    }

    /** The Caverns tool's overlay (see drawEdit, PolygonEditOverlay), over everything else. */
    #overlay;
    /** The camera's scale (screen pixels per map pixel), for the overlay's handles. */
    #scale = 1;

    /**
     * The Caverns tool's overlay (Sub B2b2), in map pixels, its lines and handles a fixed size on
     * screen: the chosen cavern's outline over its fractured wall, its points as handles (one hot)
     * and its heart; the outline of a cavern being drawn (its points, and a dashed line on to the
     * pointer and back to its first point) or a stroke being traced; a cavern moved or scaled drawn
     * where it will go over a dashed outline of where it was, with the resize box's corners. Null
     * clears it. Drawn by PolygonEditOverlay, as the Guided map's land masks are (FA4c).
     * @param {{outline?: number[], handles?: boolean, hot?: number, heart?: number[], ghost?: number[], box?: boolean,
     *          draft?: number[], pointer?: number[], stroke?: number[], ring?: number[]}|null} edit
     */
    drawEdit(edit) {
        this.#overlay.draw(edit);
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
            this.#overlay.setScale(scale);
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
