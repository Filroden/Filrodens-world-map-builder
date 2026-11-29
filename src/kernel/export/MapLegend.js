import { FILRODENSWMB } from "../../config.js";

/**
 * A map's legend, as a box in a report's column (see ReportSheet): its heading ("Legend"), then
 * each section with its title and entries. Every map type describes what its legend holds (the
 * description below); this lays it out and draws it, at the report's least size (the sheet scales
 * it up with the column).
 *
 * **The description** is data, not a drawing:
 *
 *     {
 *       sections: [{
 *         title,                                   // "Biomes", "Rock", "Population"
 *         entries: [
 *           { kind: "swatch", colour, label },     // a colour and a name
 *           { kind: "symbol", glyph, colour, label }, // a glyph in a colour (null: the ink) and a name
 *           { kind: "ramp", colours, ticks: [{ at, label }] }, // colours along a scale, ticks at 0 to 1
 *           { kind: "line", width, colour, dashed, label },    // a line's width (px at 1×), colour (null: the ink) and dash
 *         ],
 *         note,                                    // optional: a short line under the section ("people per km²")
 *       }],
 *     }
 *
 * **The box** is as wide as the report's column and its entries are one column, where the room
 * beside the map part allows. Where it doesn't, they fold into more columns, each as wide as its
 * widest entry (at least half the box), and the box widens; a section's title is never left at a
 * column's foot, and a column holds a title and LEAST_ROWS entries at least. Its words are the report's (TYPE): titles as the information block's, in capitals
 * over a rule, the body and its rows, notes in the foot's size.
 *
 * Pure but for drawing: `layout` measures with the function it is given, so it runs in tests;
 * `draw` paints on a 2D context.
 */

const SHEET = () => FILRODENSWMB.EXPORT_PNG.REPORT;

/** The legend's own sizes at the report's least size, beside the report's TYPE. */
export const LEGEND = Object.freeze({
    HEADING: 22,
    HEADING_ROW: 32,
    TITLE_GAP: 10,
    MARK_SHARE: 0.85,
    MARK_GAP: 9,
    LINE_SAMPLE: 40,
    RAMP_HEIGHT: 14,
    TICK: 13,
    TICK_ROW: 22,
    LEAST_ROWS: 3,
    RULE_ALPHA: 0.35,
    OUTLINE_ALPHA: 0.6,
    NOTE_ALPHA: 0.75,
});

/** The module's own fonts, a World studio map's legend's (a settlement map's is its look's face). */
export const LEGEND_FONTS = Object.freeze({ heading: '"Sora", "Atkinson Hyperlegible", sans-serif', text: '"Atkinson Hyperlegible", sans-serif', figures: '"Barlow Semi Condensed", "Atkinson Hyperlegible", sans-serif' });

const ELLIPSIS = "…";
/** About half an em a letter, where nothing can measure text (a test's stand-in). */
const GUESS_EM = 0.52;

/** A measuring function: (font) => (text) => width, from a 2D context, or a guess where there is none. */
export function legendMeasurer(context = null) {
    const ctx = context ?? globalThis.document?.createElement?.("canvas")?.getContext?.("2d") ?? null;
    const guess = (font, text) => String(text).length * (Number.parseFloat(/(\d+(\.\d+)?)px/.exec(font)?.[1]) || 16) * GUESS_EM;
    return (font) => (text) => {
        if (!ctx) return guess(font, text);
        ctx.font = font;
        const width = ctx.measureText?.(text)?.width;
        return Number.isFinite(width) ? width : guess(font, text);
    };
}

/** The words of a note split to fit a width. */
function wrap(text, width, measure) {
    const lines = [];
    let line = "";
    for (const word of String(text ?? "").split(/\s+/).filter(Boolean)) {
        const next = line ? `${line} ${word}` : word;
        if (line && measure(next) > width) {
            lines.push(line);
            line = word;
        } else line = next;
    }
    if (line) lines.push(line);
    return lines;
}

/** A colour with alpha: "#rrggbb" or "rgb(…)" as rgba (anything else as it is). */
function faded(colour, alpha) {
    const hex = /^#([0-9a-f]{6})$/i.exec(String(colour ?? ""));
    if (hex) {
        const n = Number.parseInt(hex[1], 16);
        return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`;
    }
    const rgb = /^rgba?\(([^)]+)\)$/i.exec(String(colour ?? ""));
    if (!rgb) return colour;
    const [r, g, b] = rgb[1].split(",").map((part) => Number.parseFloat(part));
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

/** The fonts of a legend's parts, from its families. */
function fontsOf(fonts) {
    const { TYPE } = SHEET();
    return {
        heading: `700 ${LEGEND.HEADING}px ${fonts.heading}`,
        title: `700 ${TYPE.title}px ${fonts.text}`,
        text: `400 ${TYPE.body}px ${fonts.text}`,
        tick: `500 ${LEGEND.TICK}px ${fonts.figures ?? fonts.text}`,
        note: `italic 400 ${TYPE.foot}px ${fonts.text}`,
        family: fonts.text,
    };
}

export class MapLegend {
    /**
     * Whether a description holds anything to draw (a legend with nothing in it has no box).
     * @param {object|null} description
     */
    static isEmpty(description) {
        return !description?.sections?.some((section) => section.entries?.length);
    }

    /**
     * The box laid out at the report's least size.
     * @param {object} description - See the class comment.
     * @param {object} options
     * @param {string} options.heading - The box's heading ("Legend").
     * @param {number} [options.room] - The box's greatest height (Infinity: in one column).
     * @param {{heading: string, text: string, figures?: string}} [options.fonts] - Font families.
     * @param {Function} [options.measure] - See legendMeasurer.
     * @returns {{width: number, height: number, heading: string, fonts: object, columns: {x: number, width: number, items: object[]}[]}|null}
     *     Null when the description is empty.
     */
    static layout(description, { heading, room = Infinity, fonts = LEGEND_FONTS, measure = legendMeasurer() }) {
        if (MapLegend.isEmpty(description)) return null;
        const { SIDE_PX, PAD_PX } = SHEET();
        const fontSet = fontsOf(fonts);
        const inner = SIDE_PX - 2 * PAD_PX;
        const items = MapLegend.#items(description, fontSet, measure);
        const top = PAD_PX + LEGEND.HEADING_ROW;
        // A column holds a title and a few entries at least: beside a very short map part the
        // sheet grows taller rather than spread one entry a column across a strip
        const least = SHEET().TYPE.line + LEGEND.TITLE_GAP + LEGEND.LEAST_ROWS * SHEET().TYPE.line;
        const space = room === Infinity ? Infinity : Math.max(least, room - top - PAD_PX);
        const one = MapLegend.#fill(items, inner, measure, fontSet);
        const columns = one.used <= space ? [one.column] : MapLegend.#fold(items, space, inner, measure, fontSet);
        let x = PAD_PX;
        for (const column of columns) {
            column.x = x;
            x += column.width + PAD_PX;
        }
        const tallest = Math.max(...columns.map((column) => column.used));
        for (const column of columns) delete column.used;
        return { width: Math.max(SIDE_PX, Math.ceil(x)), height: Math.ceil(top + tallest + PAD_PX), heading, fonts: fontSet, columns };
    }

    /**
     * Draws a laid-out box's contents (the sheet draws its edge) at a place, at the least size. In
     * a right-to-left language the columns run from the right and each mark stands at its line's
     * right end.
     * @param {CanvasRenderingContext2D} ctx
     * @param {object} layout - See layout.
     * @param {{x: number, y: number, width: number, ink: string, rtl?: boolean}} place
     */
    static draw(ctx, layout, { x, y, width, ink, rtl = false }) {
        if (!layout) return;
        const { PAD_PX } = SHEET();
        ctx.save();
        ctx.textBaseline = "middle";
        ctx.fillStyle = ink;
        ctx.font = layout.fonts.heading;
        ctx.textAlign = rtl ? "right" : "left";
        ctx.fillText(layout.heading ?? "", rtl ? x + width - PAD_PX : x + PAD_PX, y + PAD_PX + LEGEND.HEADING / 2);
        const top = y + PAD_PX + LEGEND.HEADING_ROW;
        for (const column of layout.columns) {
            const left = rtl ? x + width - column.x - column.width : x + column.x;
            for (const item of column.items) MapLegend.#drawItem(ctx, item, { left, top, width: column.width, rtl, ink, fonts: layout.fonts });
        }
        ctx.restore();
    }

    // ------------------------------------------------------------------ laying out

    /** Every item in order: each section's title, its entries and its note, with the width each wants. */
    static #items(description, fonts, measure) {
        const { TYPE } = SHEET();
        const items = [];
        for (const section of description.sections) {
            if (!section.entries?.length) continue;
            const title = String(section.title ?? "").toLocaleUpperCase();
            items.push({ type: "title", text: title, height: TYPE.line + LEGEND.TITLE_GAP, gapBefore: items.length ? LEGEND.TITLE_GAP : 0, wants: measure(fonts.title)(title), keepWithNext: true });
            for (const entry of section.entries) items.push(MapLegend.#entryItem(entry, fonts, measure));
            if (section.note) items.push({ type: "note", text: section.note, wants: 0 });
        }
        return items;
    }

    /** One entry as an item: a ramp takes its bar and ticks; any other a row with its mark. */
    static #entryItem(entry, fonts, measure) {
        const { TYPE } = SHEET();
        if (entry.kind === "ramp") return { type: "ramp", entry, height: LEGEND.RAMP_HEIGHT + LEGEND.TICK_ROW + LEGEND.TITLE_GAP / 2, wants: 0 };
        const mark = entry.kind === "line" ? LEGEND.LINE_SAMPLE : TYPE.body * LEGEND.MARK_SHARE;
        return { type: "entry", entry, height: TYPE.line, wants: mark + LEGEND.MARK_GAP + measure(fonts.text)(entry.label ?? ""), mark };
    }

    /** An item's height in a column of a width (a note's from its wrapped lines). */
    static #heightOf(item, width, measure, fonts) {
        if (item.type !== "note") return item.height;
        const { TYPE } = SHEET();
        return Math.max(1, wrap(item.text, width, measure(fonts.note)).length) * TYPE.foot * 1.6;
    }

    /** The items in one column of a width. */
    static #fill(items, width, measure, fonts) {
        const column = { x: 0, width, used: 0, items: [] };
        for (const item of items) MapLegend.#place(column, item, measure, fonts);
        return { column, used: column.used };
    }

    /** An item put at the foot of a column (a note's lines wrapped to the column's width). */
    static #place(column, item, measure, fonts) {
        const gap = column.used ? (item.gapBefore ?? 0) : 0;
        const height = MapLegend.#heightOf(item, column.width, measure, fonts);
        const placed = { ...item, y: column.used + gap, height };
        if (item.type === "note") placed.lines = wrap(item.text, column.width, measure(fonts.note));
        column.items.push(placed);
        column.used += gap + height;
    }

    /**
     * The items folded into columns as tall as the room: each column as wide as its widest item, at
     * least half the box's inner width; a column ends when the next item would not fit, a title
     * going on with the entry after it.
     */
    static #fold(items, space, inner, measure, fonts) {
        const { PAD_PX } = SHEET();
        const least = (inner - PAD_PX) / 2;
        const widthOf = (item) => Math.min(inner, Math.max(least, item.wants));
        const columns = [];
        let column = null;
        const start = (width) => {
            column = { x: 0, width, used: 0, items: [] };
            columns.push(column);
        };
        start(least);
        items.forEach((item, index) => {
            const next = items[index + 1];
            const width = Math.max(column.width, widthOf(item));
            const needs = MapLegend.#heightOf(item, width, measure, fonts) + (column.used ? (item.gapBefore ?? 0) : 0) + (item.keepWithNext && next ? MapLegend.#heightOf(next, width, measure, fonts) : 0);
            if (column.items.length && column.used + needs > space) start(least);
            column.width = Math.max(column.width, widthOf(item));
            MapLegend.#place(column, item, measure, fonts);
        });
        return columns;
    }

    // ------------------------------------------------------------------ drawing

    static #drawItem(ctx, item, place) {
        const { left, top, width, rtl, ink, fonts } = place;
        const y = top + item.y;
        const textX = (offset) => (rtl ? left + width - offset : left + offset);
        ctx.fillStyle = ink;
        ctx.textAlign = rtl ? "right" : "left";
        if (item.type === "title") {
            ctx.font = fonts.title;
            ctx.fillText(MapLegend.#fit(ctx, item.text, width), textX(0), y + item.height / 2 - LEGEND.TITLE_GAP / 2);
            ctx.fillStyle = faded(ink, LEGEND.RULE_ALPHA);
            ctx.fillRect(left, y + item.height - LEGEND.TITLE_GAP / 2 - 1, width, 1);
            return;
        }
        if (item.type === "note") {
            const { TYPE } = SHEET();
            ctx.font = fonts.note;
            ctx.globalAlpha = LEGEND.NOTE_ALPHA;
            (item.lines ?? []).forEach((line, k) => ctx.fillText(line, textX(0), y + (k + 0.5) * TYPE.foot * 1.6));
            ctx.globalAlpha = 1;
            return;
        }
        if (item.type === "ramp") return MapLegend.#drawRamp(ctx, item.entry, { left, y, width, rtl, ink, fonts });
        MapLegend.#drawEntry(ctx, item, { left, y, width, rtl, ink, fonts, textX });
    }

    /** A swatch, symbol or line sample, then its name. */
    static #drawEntry(ctx, item, { left, y, width, rtl, ink, fonts, textX }) {
        const { TYPE } = SHEET();
        const { entry, mark } = item;
        const middle = y + TYPE.line / 2;
        const markLeft = rtl ? left + width - mark : left;
        if (entry.kind === "swatch") {
            ctx.fillStyle = entry.colour;
            ctx.fillRect(markLeft, middle - mark / 2, mark, mark);
            ctx.strokeStyle = faded(ink, LEGEND.OUTLINE_ALPHA);
            ctx.lineWidth = 1;
            ctx.strokeRect(markLeft + 0.5, middle - mark / 2 + 0.5, mark - 1, mark - 1);
        } else if (entry.kind === "symbol") {
            ctx.font = `700 ${Math.round(mark * 1.15)}px ${fonts.family}`;
            ctx.textAlign = "center";
            // The symbol as the map draws it: its fill, outlined in the ink
            ctx.lineWidth = 2;
            ctx.strokeStyle = ink;
            ctx.strokeText(entry.glyph ?? "", markLeft + mark / 2, middle);
            ctx.fillStyle = entry.colour ?? ink;
            ctx.fillText(entry.glyph ?? "", markLeft + mark / 2, middle);
            ctx.textAlign = rtl ? "right" : "left";
        } else if (entry.kind === "line") {
            ctx.strokeStyle = entry.colour ?? ink;
            ctx.lineWidth = Math.max(1, (entry.width ?? 2) * 1.5);
            ctx.setLineDash(entry.dashed ? [6, 4] : []);
            ctx.beginPath();
            ctx.moveTo(markLeft, middle);
            ctx.lineTo(markLeft + mark, middle);
            ctx.stroke();
            ctx.setLineDash([]);
        }
        ctx.fillStyle = ink;
        ctx.font = fonts.text;
        const offset = mark + LEGEND.MARK_GAP;
        ctx.fillText(MapLegend.#fit(ctx, entry.label ?? "", width - offset), textX(offset), middle);
    }

    /** A ramp's bar (its colours along the reading direction) and its ticks under it. */
    static #drawRamp(ctx, entry, { left, y, width, rtl, ink, fonts }) {
        const colours = entry.colours ?? [];
        if (colours.length) {
            const gradient = ctx.createLinearGradient(rtl ? left + width : left, 0, rtl ? left : left + width, 0);
            colours.forEach((colour, k) => gradient.addColorStop(colours.length === 1 ? 0 : k / (colours.length - 1), colour));
            ctx.fillStyle = gradient;
            ctx.fillRect(left, y, width, LEGEND.RAMP_HEIGHT);
        }
        ctx.strokeStyle = faded(ink, LEGEND.OUTLINE_ALPHA);
        ctx.lineWidth = 1;
        ctx.strokeRect(left + 0.5, y + 0.5, width - 1, LEGEND.RAMP_HEIGHT - 1);
        ctx.fillStyle = ink;
        ctx.font = fonts.tick;
        const ticks = entry.ticks ?? [];
        ticks.forEach((tick, k) => {
            const at = Math.min(1, Math.max(0, tick.at ?? 0));
            const tx = rtl ? left + width * (1 - at) : left + width * at;
            // The first and last ticks keep inside the bar's ends
            if (k === 0) ctx.textAlign = rtl ? "right" : "left";
            else if (k === ticks.length - 1) ctx.textAlign = rtl ? "left" : "right";
            else ctx.textAlign = "center";
            ctx.fillText(tick.label ?? "", tx, y + LEGEND.RAMP_HEIGHT + LEGEND.TICK_ROW / 2);
        });
    }

    /** A text cut to a width with an ellipsis, in the context's font. */
    static #fit(ctx, text, width) {
        const measured = (value) => ctx.measureText?.(value)?.width ?? 0;
        if (measured(text) <= width) return text;
        let kept = text;
        while (kept.length > 1 && measured(`${kept}${ELLIPSIS}`) > width) kept = kept.slice(0, -1);
        return `${kept}${ELLIPSIS}`;
    }

    /**
     * Waits for the fonts a legend and a heading box are drawn in, so a report never draws in a
     * fallback face (a face not used on screen yet may not be loaded).
     * @param {string[]} fonts - CSS font strings.
     */
    static async fontsReady(fonts) {
        const set = globalThis.document?.fonts;
        if (!set?.load) return;
        await Promise.all(fonts.map((font) => set.load(font).catch(() => null)));
    }
}
