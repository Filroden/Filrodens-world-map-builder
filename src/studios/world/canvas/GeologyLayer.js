import { DepositThinning } from "../layers/DepositThinning.js";
import { DEPOSIT_VISIBILITIES } from "../layers/GeologyFile.js";
import { DEPOSIT_SYMBOLS, GeologyTypes, ROCK_COLOURS, depositSymbolPx } from "../layers/GeologyTypes.js";

export { DEPOSIT_SYMBOLS, ROCK_COLOURS };

/** Water, drawn when the surface isn't shown beneath (a quiet slate, so the rock reads first). */
const WATER_COLOUR = "#3c4a5a";
/** The rock raster's codes: one byte each. */
const CODES = 256;

/**
 * A deposit's symbol size and outline, in screen pixels (redrawn at each zoom, so they keep their
 * size): white for one made from the surface, gold for one placed by hand, a custom type's in its
 * own colour; a GM-only one drawn paler, as the map draws what players won't see; the one chosen
 * ringed. A deposit a place on the Surface map works (U-surface) sits in a dark disc with a white
 * edge (WORKED), so a mine's deposit can be found. One placed by hand is drawn larger (DEPOSIT_SYMBOL_PX) and with a finer outline, since its
 * fill is what tells it apart and at a generated deposit's size the outline leaves little of it
 * showing.
 */
const SYMBOL = Object.freeze({ OUTLINE_PX: 1.5, PLACED_OUTLINE_PX: 1, FILL: 0xffffff, HAND_FILL: 0xffe08a, OUTLINE: 0x1a1a1a, GM_ALPHA: 0.55, RING_PX: 4, RING: 0xffffff, RING_LINE_PX: 1.5, RING_OUTLINE_PX: 3.5 });

/** A worked deposit's disc: its radius as a share of the symbol's, its fill and its edge. */
const WORKED = Object.freeze({ RADIUS: 1.8, FILL: 0x1a1a1a, FILL_ALPHA: 0.8, EDGE: 0xffffff, EDGE_PX: 1.5 });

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
/** A five-point star's inner radius as a share of the symbol's radius, and its corners. */
const STAR5_INNER = 0.55;
const STAR5_POINTS = 10;
/** A cross's arm's half width, as a share of the radius. */
const CROSS_ARM = 0.34;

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
    /** The rock and deposit types the rock's pixels were drawn with (see GeologyTypes.current). */
    #types = null;
    /** Which deposits to draw (the map's Visibility filters; see StudioCanvas.isDrawn), and the one chosen. */
    #isDrawn = () => true;
    #chosen = null;
    /** The ids of the deposits the Surface map's places work (see MineMarks.workedDeposits). */
    #worked = new Set();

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
     * @param {{surface: boolean, rock: boolean, deposits: boolean, isDrawn?: (visibility: string) => boolean, chosen?: string|null, worked?: Set<string>|null}} show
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
        const types = GeologyTypes.current;
        if (made.raster !== this.#raster || this.#surfaceShown !== show.surface || types !== this.#types) {
            this.#raster = made.raster;
            this.#surfaceShown = show.surface;
            this.#types = types;
            const old = this.#rock.texture;
            this.#pixels = GeologyLayer.pixels(made.raster, show.surface, types);
            this.#rock.texture = this.#pixi.Texture.fromBuffer(this.#pixels, made.width, made.height);
            if (old && old !== this.#pixi.Texture.EMPTY) old.destroy(true);
        }
        this.#list = made.deposits;
        this.#isDrawn = show.isDrawn ?? (() => true);
        this.#chosen = show.chosen ?? null;
        this.#worked = show.worked ?? new Set();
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
        const table = GeologyLayer.#table(this.#surfaceShown, this.#types ?? GeologyTypes.current);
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
     * The deposits an image export draws (see StudioCanvas.drawExport): those the Visibility filters
     * let through, thinned at 1× (an export's symbols are their 1× size scaled with the image, so
     * their thinning is 1×'s whatever the scale), as the export's legend lists them.
     * @param {object[]} deposits
     * @param {(visibility: string) => boolean} isDrawn
     * @returns {object[]}
     */
    static exportedDeposits(deposits, isDrawn) {
        const shown = deposits.filter((deposit) => isDrawn(deposit.visibility ?? "all"));
        return DepositThinning.thin(shown, 1, THIN_CELL_REM * GeologyLayer.#remPx(), DepositThinning.levels(shown));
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
     * The rock raster as RGBA pixels: each rock type in the world's colour for it; water in its
     * colour, or clear when the surface shows beneath (its own sea then reads through).
     * @param {Uint8Array} raster
     * @param {boolean} surfaceShown
     * @param {object} [types] - The world's types (GeologyTypes.current when not given).
     * @returns {Uint8Array}
     */
    static pixels(raster, surfaceShown, types = GeologyTypes.current) {
        const table = GeologyLayer.#table(surfaceShown, types);
        const out = new Uint8Array(raster.length * CHANNELS);
        for (let pixel = 0; pixel < raster.length; pixel++) out.set(table[raster[pixel]] ?? table[0], pixel * CHANNELS);
        return out;
    }

    /** The RGBA of each raster code: water first, then each rock type the world has at its code (others as water). */
    static #table(surfaceShown, types) {
        const rgba = (hex, alpha = OPAQUE) => {
            const value = Number.parseInt(hex.slice(1), HEX_RADIX);
            return [(value >> 16) & OPAQUE, (value >> 8) & OPAQUE, value & OPAQUE, alpha];
        };
        const water = rgba(WATER_COLOUR, surfaceShown ? 0 : OPAQUE);
        const table = new Array(CODES).fill(water);
        for (const rock of types.rocks) table[rock.code] = rgba(rock.hex);
        return table;
    }

    #drawDeposits() {
        const g = this.#deposits;
        g.clear();
        if (!g.visible || !this.#list.length) return;
        const types = GeologyTypes.current;
        for (const deposit of this.drawnDeposits) {
            const alpha = (deposit.visibility ?? "all") === "all" ? 1 : SYMBOL.GM_ALPHA;
            const type = types.deposit(deposit.kind);
            const placed = deposit.made === "hand";
            const r = depositSymbolPx(deposit) / this.#scale;
            if (deposit.id === this.#chosen) {
                g.lineStyle(SYMBOL.RING_OUTLINE_PX / this.#scale, SYMBOL.OUTLINE, 1);
                g.drawCircle(deposit.x, deposit.y, r + SYMBOL.RING_PX / this.#scale);
                g.lineStyle(SYMBOL.RING_LINE_PX / this.#scale, SYMBOL.RING, 1);
                g.drawCircle(deposit.x, deposit.y, r + SYMBOL.RING_PX / this.#scale);
            }
            if (this.#worked.has(deposit.id)) {
                g.lineStyle(WORKED.EDGE_PX / this.#scale, WORKED.EDGE, alpha);
                g.beginFill(WORKED.FILL, WORKED.FILL_ALPHA * alpha);
                g.drawCircle(deposit.x, deposit.y, r * WORKED.RADIUS);
                g.endFill();
            }
            g.lineStyle((placed ? SYMBOL.PLACED_OUTLINE_PX : SYMBOL.OUTLINE_PX) / this.#scale, SYMBOL.OUTLINE, alpha);
            g.beginFill(GeologyLayer.#fill(deposit, type), alpha);
            GeologyLayer.#shape(g, type?.shape ?? "circle", deposit.x, deposit.y, r);
            g.endFill();
        }
    }

    /** A deposit's fill: its custom type's colour, else gold for one placed by hand and white for one generated. */
    static #fill(deposit, type) {
        if (type?.hex) return Number.parseInt(type.hex.slice(1), HEX_RADIX);
        return deposit.made === "hand" ? SYMBOL.HAND_FILL : SYMBOL.FILL;
    }

    /** One deposit's symbol, by its type's shape (see DEPOSIT_SHAPES). */
    static #shape(g, shape, x, y, r) {
        switch (shape) {
            case "diamond":
                return g.drawPolygon([x, y - r, x + r, y, x, y + r, x - r, y]);
            case "triangle":
                return g.drawPolygon([x, y - r * TRIANGLE_RISE, x + r, y + r * 0.85, x - r, y + r * 0.85]);
            case "sparkle":
                return g.drawPolygon(GeologyLayer.#star(x, y, r, STAR_POINTS, 1.2, STAR_INNER));
            case "square":
                return g.drawRect(x - r * 0.85, y - r * 0.85, r * 1.7, r * 1.7);
            case "pentagon":
                return g.drawPolygon(GeologyLayer.#polygon(x, y, r * 1.05, 5));
            case "hexagon":
                return g.drawPolygon(GeologyLayer.#polygon(x, y, r * 1.05, 6));
            case "star":
                return g.drawPolygon(GeologyLayer.#star(x, y, r, STAR5_POINTS, 1.25, STAR5_INNER));
            case "cross":
                return g.drawPolygon(GeologyLayer.#cross(x, y, r));
            default:
                return g.drawCircle(x, y, r);
        }
    }

    /** A star's corners: `points` corners, alternately at `outer` and `inner` times the symbol's radius. */
    static #star(x, y, r, points, outer, inner) {
        const corners = [];
        for (let k = 0; k < points; k++) {
            const radius = k % 2 === 0 ? r * outer : r * inner;
            const angle = (k * Math.PI) / (points / 2) - Math.PI / 2;
            corners.push(x + radius * Math.cos(angle), y + radius * Math.sin(angle));
        }
        return corners;
    }

    /** A regular polygon's corners, one at the top. */
    static #polygon(x, y, r, sides) {
        const corners = [];
        for (let k = 0; k < sides; k++) {
            const angle = (k * 2 * Math.PI) / sides - Math.PI / 2;
            corners.push(x + r * Math.cos(angle), y + r * Math.sin(angle));
        }
        return corners;
    }

    /** A plus sign's twelve corners. */
    static #cross(x, y, r) {
        const a = r * CROSS_ARM;
        return [x - a, y - r, x + a, y - r, x + a, y - a, x + r, y - a, x + r, y + a, x + a, y + a, x + a, y + r, x - a, y + r, x - a, y + a, x - r, y + a, x - r, y - a, x - a, y - a];
    }
}
