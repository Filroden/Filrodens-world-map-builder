import { Frame } from "../layers/Frame.js";
import { Realm } from "../layers/Realm.js";
import { UndergroundFloor } from "../layers/UndergroundFloor.js";

/**
 * The tunnels as they are drawn until B2a2b2b gives them the reserved Tunnel style: a main tunnel and
 * a side tunnel's width in screen pixels (redrawn at each zoom, so they keep their width), colour
 * and alpha, with a dark casing under each so they read over the floor and the rock alike.
 */
const TUNNEL = Object.freeze({
    main: Object.freeze({ width: 2, colour: 0xe9dcc0, alpha: 0.95 }),
    side: Object.freeze({ width: 1.25, colour: 0xd2c4a6, alpha: 0.8 }),
    CASING_PX: 1.5,
    CASING: 0x14110e,
    CASING_ALPHA: 0.7,
});

/**
 * An Underground map on the canvas: its floor as an image (its biomes and shores shaded by their
 * low relief, dark water deepening towards its middle, the rock between; see UndergroundFloor), and
 * its tunnels as lines, drawn over the Surface map's terrain, which shows faded beneath with Show
 * the surface (or not at all). Show's Caverns, Dark water and Tunnels hide their parts, the floor
 * and water hidden drawn as the rock. Its own container in the stage, so the Surface map's layers
 * are untouched by it.
 */
export class UndergroundLayer {
    #pixi;
    #floor;
    #tunnels;
    /** What the floor's pixels were last drawn from (the floor, whether the surface shows, its parts shown). */
    #drawn = null;
    #scale = 1;
    #map = null;

    /**
     * @param {object} pixi - The PIXI namespace.
     * @param {object} container - The canvas layer that holds it.
     */
    constructor(pixi, container) {
        this.#pixi = pixi;
        this.container = container;
        this.#floor = new pixi.Sprite();
        this.#tunnels = new pixi.Graphics();
        container.addChild(this.#floor, this.#tunnels);
    }

    /**
     * Draws an Underground map, or clears it (null).
     * @param {{floor: object, network: object, frame: object, surface: boolean, show?: {caverns: boolean, water: boolean, tunnels: boolean}}|null} map
     */
    draw(map) {
        this.#map = map;
        if (!map) {
            this.#drawn = null;
            this.#floor.texture?.destroy(true);
            this.#floor.texture = this.#pixi.Texture.EMPTY;
            this.#tunnels.clear();
            return;
        }
        const show = { caverns: true, water: true, tunnels: true, ...(map.show ?? {}) };
        const drawn = this.#drawn;
        if (drawn?.floor !== map.floor || drawn.surface !== map.surface || drawn.caverns !== show.caverns || drawn.water !== show.water) {
            const old = this.#floor.texture;
            const pixels = UndergroundFloor.pixels(map.floor, { surface: map.surface, caverns: show.caverns, water: show.water });
            this.#floor.texture = this.#pixi.Texture.fromBuffer(pixels, map.frame.width, map.frame.height);
            if (old && old !== this.#pixi.Texture.EMPTY) old.destroy(true);
            this.#drawn = { floor: map.floor, surface: map.surface, caverns: show.caverns, water: show.water };
        }
        this.#tunnels.visible = show.tunnels;
        this.#drawTunnels();
    }

    /** The camera's zoom: tunnels are redrawn so they keep their screen width. */
    setScale(scale) {
        if (scale === this.#scale) return;
        this.#scale = scale;
        if (this.#map) this.#drawTunnels();
    }

    /** The tunnels as lines in map pixels, each course refined for the frame's zoom (see Realm.course), with their casing. */
    #drawTunnels() {
        const graphics = this.#tunnels;
        graphics.clear();
        const map = this.#map;
        if (!map || this.#tunnels.visible === false) return;
        const { network, frame } = map;
        const courses = network.tunnels.map((tunnel) => ({ style: TUNNEL[tunnel.class] ?? TUNNEL.side, points: Realm.course(network, tunnel, frame.zoom).map(([x, y]) => Frame.fromRoot(frame, x, y)) }));
        const scale = this.#scale || 1;
        const stroke = (width, colour, alpha) => graphics.lineStyle({ width: width / scale, color: colour, alpha, cap: "round", join: "round" });
        for (const pass of ["casing", "line"]) {
            for (const { style, points } of courses) {
                if (pass === "casing") stroke(style.width + 2 * TUNNEL.CASING_PX, TUNNEL.CASING, TUNNEL.CASING_ALPHA);
                else stroke(style.width, style.colour, style.alpha);
                graphics.moveTo(points[0].x, points[0].y);
                for (let k = 1; k < points.length; k++) graphics.lineTo(points[k].x, points[k].y);
            }
        }
    }
}
