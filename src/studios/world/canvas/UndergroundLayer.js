import { Frame } from "../layers/Frame.js";
import { Realm } from "../layers/Realm.js";

/**
 * An Underground map's colours (Sub B2a2a), fixed until B2b brings the floor's biomes from the
 * world's Biomes table: the floor of a dry cavern, an underground lake (a dark lake, the water
 * table's too) and an underground sea, and the rock between them, drawn see-through over the
 * surface when it is shown beneath and solid when it is not.
 */
export const UNDERGROUND_COLOURS = Object.freeze({
    cavern: Object.freeze([0x9a, 0x8c, 0x74]),
    lake: Object.freeze([0x35, 0x5d, 0x7a]),
    sea: Object.freeze([0x22, 0x40, 0x5e]),
    rock: Object.freeze([0x26, 0x22, 0x1e]),
});

/** The rock's alpha over the surface shown beneath, and solid. */
const ROCK_ALPHA = Object.freeze({ OVER_SURFACE: 150, SOLID: 255 });
/** The caverns' and dark water's alpha. */
const OPEN_ALPHA = 255;
/** Each pixel's four bytes (RGBA). */
const CHANNELS = 4;
/**
 * The tunnels as they are drawn until B2a2b gives them the reserved Tunnel style: a main tunnel and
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
 * An Underground map on the canvas: its caverns, dark water and rock as an image, and its tunnels
 * as lines, drawn over the Surface map's terrain, which shows faded beneath with Show the surface
 * (or not at all). Its own container in the stage, so the Surface map's layers are untouched by it.
 */
export class UndergroundLayer {
    #pixi;
    #floor;
    #tunnels;
    /** What the floor's pixels were last drawn from (the mask, the network, whether the surface shows). */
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
     * @param {{mask: Int32Array, network: object, frame: object, surface: boolean}|null} map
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
        const drawn = this.#drawn;
        if (drawn?.mask !== map.mask || drawn.network !== map.network || drawn.surface !== map.surface) {
            const old = this.#floor.texture;
            const pixels = UndergroundLayer.pixels(map.mask, map.network, map.surface);
            this.#floor.texture = this.#pixi.Texture.fromBuffer(pixels, map.frame.width, map.frame.height);
            if (old && old !== this.#pixi.Texture.EMPTY) old.destroy(true);
            this.#drawn = { mask: map.mask, network: map.network, surface: map.surface };
        }
        this.#drawTunnels();
    }

    /** The camera's zoom: tunnels are redrawn so they keep their screen width. */
    setScale(scale) {
        if (scale === this.#scale) return;
        this.#scale = scale;
        if (this.#map) this.#drawTunnels();
    }

    /**
     * An Underground map's floor as RGBA pixels: each cavern in its kind's colour, the rock between
     * them see-through over the surface shown beneath, or solid.
     * @param {Int32Array} mask - The cavern under each pixel, or -1 for rock (see Realm.mask).
     * @param {object} network
     * @param {boolean} surfaceShown
     * @returns {Uint8Array}
     */
    static pixels(mask, network, surfaceShown) {
        const pixels = new Uint8Array(mask.length * CHANNELS);
        const kinds = network.nodes.map((node) => UNDERGROUND_COLOURS[node.kind] ?? UNDERGROUND_COLOURS.cavern);
        const rock = UNDERGROUND_COLOURS.rock;
        const rockAlpha = surfaceShown ? ROCK_ALPHA.OVER_SURFACE : ROCK_ALPHA.SOLID;
        for (let pixel = 0; pixel < mask.length; pixel++) {
            const cavern = mask[pixel];
            const colour = cavern >= 0 ? kinds[cavern] : rock;
            const at = pixel * CHANNELS;
            pixels[at] = colour[0];
            pixels[at + 1] = colour[1];
            pixels[at + 2] = colour[2];
            pixels[at + 3] = cavern >= 0 ? OPEN_ALPHA : rockAlpha;
        }
        return pixels;
    }

    /** The tunnels as lines in map pixels, each course refined for the frame's zoom (see Realm.course), with their casing. */
    #drawTunnels() {
        const graphics = this.#tunnels;
        graphics.clear();
        const map = this.#map;
        if (!map) return;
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
