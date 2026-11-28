import { CLASSES, KINDS } from "../layers/Geology.js";

/**
 * The rock classes' colours, in CLASSES' order after water (the Geology map's palette): warm,
 * earthy and distinct from the biome colours, so the Geology map never reads as the Surface map.
 */
export const ROCK_COLOURS = Object.freeze({
    sedimentary: "#c8b48a",
    limestone: "#e0d4b2",
    metamorphic: "#968ca5",
    granite: "#b07a6a",
    volcanic: "#7a4a3a",
    alluvium: "#a8b07a",
});
/** Water, drawn when the surface isn't shown beneath (a quiet slate, so the rock reads first). */
const WATER_COLOUR = "#3c4a5a";

/** The deposits' symbols, as the Geology map's key shows them: ◆ ore, ▲ stone, ✦ gems, ■ salt. */
export const DEPOSIT_SYMBOLS = Object.freeze({ ore: "◆", stone: "▲", gems: "✦", salt: "■" });

/** A deposit's symbol size and outline, in screen pixels (redrawn at each zoom, so they keep their size). */
const SYMBOL = Object.freeze({ RADIUS_PX: 4.5, OUTLINE_PX: 1.5, FILL: 0xffffff, OUTLINE: 0x1a1a1a });
/** The rock's opacity over the surface when the surface is shown beneath it. */
const ROCK_OVER_SURFACE = 0.72;
/** Each pixel's four bytes (RGBA). */
const CHANNELS = 4;
const OPAQUE = 255;
const HEX_RADIX = 16;
/** Shapes: a 4-point star's inner radius as a share of its outer; the triangle's height over its half base. */
const STAR_INNER = 0.42;
const STAR_POINTS = 8;
const TRIANGLE_RISE = 1.15;

/**
 * The Geology map on the canvas: its rock as an image in the palette and its deposits as symbols,
 * drawn over the Surface map's terrain (which shows faded beneath with Show the surface, or not at
 * all). Its own container in the stage, so the Surface map's layers are untouched by it.
 */
export class GeologyLayer {
    #pixi;
    #rock;
    #deposits;
    #raster = null;
    #list = [];
    #scale = 1;

    /**
     * @param {object} pixi - The PIXI namespace.
     * @param {object} container - The canvas layer that holds it.
     */
    constructor(pixi, container) {
        this.#pixi = pixi;
        this.container = container;
        this.#rock = new pixi.Sprite();
        this.#deposits = new pixi.Graphics();
        container.addChild(this.#rock, this.#deposits);
    }

    /**
     * Draws a Geology map, or clears it (null).
     * @param {{raster: Uint8Array, deposits: object[], width: number, height: number}|null} made
     * @param {{surface: boolean, rock: boolean, deposits: boolean}} show
     */
    draw(made, show) {
        if (!made) {
            this.#raster = null;
            this.#list = [];
            this.#rock.texture?.destroy(true);
            this.#rock.texture = this.#pixi.Texture.EMPTY;
            this.#deposits.clear();
            return;
        }
        if (made.raster !== this.#raster || this.#surfaceShown !== show.surface) {
            this.#raster = made.raster;
            this.#surfaceShown = show.surface;
            const old = this.#rock.texture;
            this.#rock.texture = this.#pixi.Texture.fromBuffer(GeologyLayer.pixels(made.raster, show.surface), made.width, made.height);
            if (old && old !== this.#pixi.Texture.EMPTY) old.destroy(true);
        }
        this.#list = made.deposits;
        this.setShow(show);
    }

    #surfaceShown = null;

    /** Which parts show, and the rock's opacity (more see-through over the surface). */
    setShow({ surface, rock, deposits }) {
        this.#rock.visible = rock;
        this.#rock.alpha = surface ? ROCK_OVER_SURFACE : 1;
        this.#deposits.visible = deposits;
        this.#drawDeposits();
    }

    /** The camera's zoom: symbols are redrawn so they keep their screen size. */
    setScale(scale) {
        if (scale === this.#scale) return;
        this.#scale = scale;
        this.#drawDeposits();
    }

    /**
     * The rock raster as RGBA pixels: each class in its colour; water in its colour, or clear when
     * the surface shows beneath (its own sea then reads through).
     * @param {Uint8Array} raster
     * @param {boolean} surfaceShown
     * @returns {Uint8Array}
     */
    static pixels(raster, surfaceShown) {
        const table = GeologyLayer.#table(surfaceShown);
        const out = new Uint8Array(raster.length * CHANNELS);
        for (let pixel = 0; pixel < raster.length; pixel++) out.set(table[raster[pixel]] ?? table[0], pixel * CHANNELS);
        return out;
    }

    /** The RGBA of each class, water first. */
    static #table(surfaceShown) {
        const rgba = (hex, alpha = OPAQUE) => {
            const value = Number.parseInt(hex.slice(1), HEX_RADIX);
            return [(value >> 16) & OPAQUE, (value >> 8) & OPAQUE, value & OPAQUE, alpha];
        };
        return CLASSES.map((name) => (name === "water" ? rgba(WATER_COLOUR, surfaceShown ? 0 : OPAQUE) : rgba(ROCK_COLOURS[name])));
    }

    #drawDeposits() {
        const g = this.#deposits;
        g.clear();
        if (!g.visible || !this.#list.length) return;
        const r = SYMBOL.RADIUS_PX / this.#scale;
        g.lineStyle(SYMBOL.OUTLINE_PX / this.#scale, SYMBOL.OUTLINE, 1);
        for (const deposit of this.#list) {
            g.beginFill(SYMBOL.FILL, 1);
            GeologyLayer.#shape(g, deposit.kind, deposit.x, deposit.y, r);
            g.endFill();
        }
    }

    /** One deposit's symbol (see DEPOSIT_SYMBOLS). */
    static #shape(g, kind, x, y, r) {
        if (kind === KINDS[0]) g.drawPolygon([x, y - r, x + r, y, x, y + r, x - r, y]);
        else if (kind === KINDS[1]) g.drawPolygon([x, y - r * TRIANGLE_RISE, x + r, y + r * 0.85, x - r, y + r * 0.85]);
        else if (kind === KINDS[2]) g.drawPolygon(GeologyLayer.#star(x, y, r));
        else g.drawRect(x - r * 0.85, y - r * 0.85, r * 1.7, r * 1.7);
    }

    /** A four-point star's corners. */
    static #star(x, y, r) {
        const points = [];
        for (let k = 0; k < STAR_POINTS; k++) {
            const radius = k % 2 === 0 ? r * 1.2 : r * STAR_INNER;
            const angle = (k * Math.PI) / (STAR_POINTS / 2) - Math.PI / 2;
            points.push(x + radius * Math.cos(angle), y + radius * Math.sin(angle));
        }
        return points;
    }
}
