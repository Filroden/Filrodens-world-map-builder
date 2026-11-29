import { DepositThinning } from "../layers/DepositThinning.js";
import { DEPOSIT_VISIBILITIES } from "../layers/GeologyFile.js";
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

/**
 * A deposit's symbol size and outline, in screen pixels (redrawn at each zoom, so they keep their
 * size): white for one made from the surface, gold for one placed by hand; a GM-only one drawn
 * paler, as the map draws what players won't see; the one chosen ringed.
 */
const SYMBOL = Object.freeze({ RADIUS_PX: 4.5, OUTLINE_PX: 1.5, FILL: 0xffffff, HAND_FILL: 0xffe08a, OUTLINE: 0x1a1a1a, GM_ALPHA: 0.55, RING_PX: 4, RING: 0xffffff, RING_OUTLINE_PX: 3.5 });
/** The wanted side of the cells deposits are thinned in (see DepositThinning), in rem: about a symbol's width and a half around it. */
const THIN_CELL_REM = 2.5;
/** The root font size when the document has none to read (a test). */
const FALLBACK_REM_PX = 16;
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
    /** The rock's RGBA pixels, kept so a stroke rewrites only the part it painted (see refreshRock). */
    #pixels = null;
    /** Which deposits to draw (the map's Visibility filters; see StudioCanvas.isDrawn), and the one chosen. */
    #isDrawn = () => true;
    #chosen = null;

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
     * @param {{surface: boolean, rock: boolean, deposits: boolean, isDrawn?: (visibility: string) => boolean, chosen?: string|null}} show
     */
    draw(made, show) {
        if (!made) {
            this.#raster = null;
            this.#pixels = null;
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
            this.#pixels = GeologyLayer.pixels(made.raster, show.surface);
            this.#rock.texture = this.#pixi.Texture.fromBuffer(this.#pixels, made.width, made.height);
            if (old && old !== this.#pixi.Texture.EMPTY) old.destroy(true);
        }
        this.#list = made.deposits;
        this.#isDrawn = show.isDrawn ?? (() => true);
        this.#chosen = show.chosen ?? null;
        this.setShow(show);
    }

    /**
     * Draws again the part of the rock a stroke under way has painted, from the raster shown (which
     * the stroke changes in place), without making a new texture.
     * @param {{minX: number, minY: number, maxX: number, maxY: number}} bounds
     * @param {number} width - The map's width.
     */
    refreshRock(bounds, width) {
        const raster = this.#raster;
        const pixels = this.#pixels;
        if (!raster || !pixels || !bounds) return;
        const table = GeologyLayer.#table(this.#surfaceShown);
        const height = raster.length / width;
        for (let y = Math.max(0, bounds.minY); y <= Math.min(height - 1, bounds.maxY); y++) {
            for (let x = Math.max(0, bounds.minX); x <= Math.min(width - 1, bounds.maxX); x++) {
                const pixel = y * width + x;
                pixels.set(table[raster[pixel]] ?? table[0], pixel * CHANNELS);
            }
        }
        this.#rock.texture.baseTexture.update();
    }

    /** The deposits drawn now: those the Visibility filters let through, thinned at the zoom (see DepositThinning). */
    get drawnDeposits() {
        const shown = this.#shown();
        return DepositThinning.thin(shown.deposits, this.#scale, THIN_CELL_REM * GeologyLayer.#remPx(), shown.levels);
    }

    /**
     * The deposits the Visibility filters let through, and their thinning levels, kept until the
     * deposits or the filters change (a zoom only compares levels, so it never works them out again).
     * The levels are worked out over the deposits shown, not all of them, so a hidden deposit never
     * keeps a shown one off the map.
     */
    #shown() {
        const filters = DEPOSIT_VISIBILITIES.map((visibility) => this.#isDrawn(visibility)).join();
        const held = this.#thinned;
        if (held?.list === this.#list && held.filters === filters) return held;
        const deposits = this.#list.filter((deposit) => this.#isDrawn(deposit.visibility ?? "all"));
        this.#thinned = { list: this.#list, filters, deposits, levels: DepositThinning.levels(deposits) };
        return this.#thinned;
    }

    /** The deposits shown and their levels, for the deposits and filters they were worked out for (see #shown). */
    #thinned = null;

    /** The document's root font size in pixels. */
    static #remPx() {
        const root = globalThis.document?.documentElement;
        const size = root ? Number.parseFloat(globalThis.getComputedStyle?.(root)?.fontSize) : Number.NaN;
        return Number.isFinite(size) && size > 0 ? size : FALLBACK_REM_PX;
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
        for (const deposit of this.drawnDeposits) {
            const alpha = (deposit.visibility ?? "all") === "all" ? 1 : SYMBOL.GM_ALPHA;
            if (deposit.id === this.#chosen) {
                g.lineStyle(SYMBOL.RING_OUTLINE_PX / this.#scale, SYMBOL.OUTLINE, 1);
                g.drawCircle(deposit.x, deposit.y, r + SYMBOL.RING_PX / this.#scale);
                g.lineStyle(SYMBOL.OUTLINE_PX / this.#scale, SYMBOL.RING, 1);
                g.drawCircle(deposit.x, deposit.y, r + SYMBOL.RING_PX / this.#scale);
            }
            g.lineStyle(SYMBOL.OUTLINE_PX / this.#scale, SYMBOL.OUTLINE, alpha);
            g.beginFill(deposit.made === "hand" ? SYMBOL.HAND_FILL : SYMBOL.FILL, alpha);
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
