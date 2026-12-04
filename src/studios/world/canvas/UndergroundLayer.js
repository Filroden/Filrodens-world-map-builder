import { Frame } from "../layers/Frame.js";
import { Realm } from "../layers/Realm.js";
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
 * them as the canvas does. Their courses (Realm.course at the frame's zoom, as Inspect reads them)
 * are made once for the network and the frame.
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
    /** The tunnels' courses in map pixels, with the network and frame they were made for. */
    #courses = null;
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
        container.addChild(this.#floor, this.#tunnels, this.#caverns);
    }

    /**
     * Draws an Underground map, or clears it (null).
     * @param {{floor: object, network: object, frame: object, surface: boolean, show?: {caverns: boolean, water: boolean, tunnels: boolean}, tunnels?: {main: object, side: object}}|null} map
     *     `tunnels`: each class's line (TunnelStyles.lines), its colour, thickness, stroke and outline.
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
            return;
        }
        const show = { caverns: true, water: true, tunnels: true, ...(map.show ?? {}) };
        const drawn = this.#drawn;
        if (drawn?.floor !== map.floor || drawn.surface !== map.surface || drawn.caverns !== show.caverns || drawn.water !== show.water) {
            for (const [sprite, part] of [[this.#floor, "rock"], [this.#caverns, "caverns"]]) {
                const old = sprite.texture;
                const pixels = UndergroundFloor.pixels(map.floor, { surface: map.surface, caverns: show.caverns, water: show.water, part });
                sprite.texture = this.#pixi.Texture.fromBuffer(pixels, map.frame.width, map.frame.height);
                if (old && old !== this.#pixi.Texture.EMPTY) old.destroy(true);
            }
            this.#drawn = { floor: map.floor, surface: map.surface, caverns: show.caverns, water: show.water };
        }
        this.#tunnels.visible = show.tunnels;
        this.#drawTunnels();
    }

    /**
     * The tunnels as lines in map pixels, each in its class's Tunnel style with its outline beneath
     * (every outline first, so where tunnels meet at a cavern no outline crosses a line), drawn again
     * only when the network, the frame or a style's line changes.
     */
    #drawTunnels() {
        const map = this.#map;
        const lines = map.tunnels ?? FALLBACK;
        const key = JSON.stringify(lines);
        const frame = map.frame;
        const at = frameKey(frame);
        const drawn = this.#drawnTunnels;
        if (drawn?.network === map.network && drawn.at === at && drawn.key === key) return;
        this.#drawnTunnels = { network: map.network, at, key };
        const graphics = this.#tunnels;
        graphics.clear();
        const courses = this.#coursesOf(map.network, frame).map(({ tunnelClass, points }) => ({ line: lines[tunnelClass] ?? lines.side, points }));
        const lineStyle = (width, colour) => graphics.lineStyle({ width, color: colour, alpha: 1, cap: this.#pixi.LINE_CAP?.ROUND ?? "round", join: this.#pixi.LINE_JOIN?.ROUND ?? "round" });
        for (const { line, points } of courses) {
            if (!line.outline) continue;
            lineStyle(line.thickness + OUTLINE_PX, OUTLINE);
            this.#path(graphics, points, line.style, line.thickness);
        }
        for (const { line, points } of courses) {
            lineStyle(line.thickness, hexToInt(line.color));
            this.#path(graphics, points, line.style, line.thickness);
        }
    }

    /** Each tunnel's class and course in map pixels at the frame (see Realm.course), made once for the network and the frame. */
    #coursesOf(network, frame) {
        const kept = this.#courses;
        const at = frameKey(frame);
        if (kept?.network === network && kept.at === at) return kept.courses;
        const courses = network.tunnels.map((tunnel) => ({ tunnelClass: tunnel.class === "main" ? "main" : "side", points: Realm.course(network, tunnel, frame.zoom).map(([x, y]) => Frame.fromRoot(frame, x, y)) }));
        this.#courses = { network, at, courses };
        return courses;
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

/** A frame by its values (a fresh Frame is given at every draw). */
function frameKey(frame) {
    return `${frame.originX},${frame.originY},${frame.zoom},${frame.width},${frame.height}`;
}

/** "#rrggbb" as a packed integer (an unreadable colour as white). */
function hexToInt(hex) {
    const value = Number.parseInt(String(hex ?? "").replace(/^#/, ""), 16);
    return Number.isFinite(value) ? value : 0xffffff;
}
