import { FILRODENSWMB } from "../../config.js";

/**
 * A report's sheet, for every map type's Report (the settlement map's, the Surface map's, the
 * Geology map's): the map part on paper with a margin round it, edged in ink, and beside it a
 * column of boxes, each edged in ink too, at the column's top.
 *
 * **The column's size.** Its boxes are laid out at the least size: SIDE_PX across (more where the
 * legend needs it, below), with their own heights. On a larger map part the column grows with
 * everything in it, the margin and gaps too (its factor), until it takes SIDE_SHARE of the sheet's
 * width or would be taller than the map part. So its words keep their proportion to the map at
 * every scale and area, and never look small beside a large one.
 *
 * **The legend** is the column's last box. Its height depends on how many columns its entries take
 * (see MapLegend), so it is given as a function of the room it has: in one column when the whole
 * column fits beside the map part at the least size, else folded into as many columns as the room
 * beside the map part needs, the column widening (never growing taller). Only where even that is
 * taller than the map part (a very small one) does the sheet grow taller, the map centred on it.
 *
 * **Right to left,** the column is on the map part's left.
 *
 * **Its look** is always light (REPORT_STYLE, FA2 11.8): the paper, the column and its boxes, so a
 * report reads on paper whatever the theme or the map's look; each studio's map part (and the
 * settlement map's inset) keeps the look it is drawn in.
 *
 * Pure: `layout` is arithmetic and `draw` paints on the 2D context it is given.
 */
const SHEET = () => FILRODENSWMB.EXPORT_PNG.REPORT;

/** The sheet's paper and ink, for every map type's Report. */
export const REPORT_STYLE = Object.freeze({ paper: "#faf6ec", ink: "#2a2620" });

export const ReportSheet = Object.freeze({
    /**
     * How much the column grows beside a map part: 1 at the least, up to SIDE_SHARE of the sheet's
     * width, but never taller than the map part.
     * @param {{width: number, height: number}} part
     * @param {number} side - The column's width at the least size.
     * @param {number} column - The column's height at the least size.
     */
    factor(part, side, column) {
        const { GAP_PX, MARGIN_PX, SIDE_SHARE } = SHEET();
        // The column's share of the sheet: side × f = share × (part + f × (2 × MARGIN + GAP + side))
        const room = side - SIDE_SHARE * (2 * MARGIN_PX + GAP_PX + side);
        const byShare = room > 0 ? (SIDE_SHARE * part.width) / room : Infinity;
        const byHeight = part.height / column;
        return Math.max(1, Math.min(byShare, byHeight));
    },

    /**
     * The sheet laid out: the map part, and beside it the column's boxes in order, in pixels.
     * @param {{width: number, height: number}} part - The map part.
     * @param {object} column
     * @param {Array<{id: string, height: number}>} column.boxes - The boxes above the legend, their
     *     heights at the least size.
     * @param {((room: number) => {width: number, height: number})|null} [column.legend] - The
     *     legend box's size at the least size, given the height it may take (Infinity: as it
     *     likes, in one column).
     * @param {boolean} [column.rtl] - The column on the map part's left.
     * @returns {{factor: number, side: number, width: number, height: number, below: false,
     *     map: object, boxes: Object<string, {x: number, y: number, width: number, height: number}>,
     *     legend: {width: number, height: number}|null}} Every box in sheet pixels, and the
     *     legend's size at the least size as it was laid out.
     */
    layout(part, { boxes = [], legend = null, rtl = false } = {}) {
        const { SIDE_PX, GAP_PX, MARGIN_PX } = SHEET();
        const above = boxes.reduce((sum, box) => sum + box.height, 0) + GAP_PX * Math.max(0, boxes.length - (legend ? 0 : 1));
        let key = legend ? legend(Infinity) : null;
        // Folded when the whole column would be taller than the map part at the least size
        if (key && above + key.height > part.height) key = legend(Math.max(0, part.height - above));
        const side = Math.max(SIDE_PX, key?.width ?? 0);
        const height = above + (key?.height ?? 0);
        const factor = ReportSheet.factor(part, side, Math.max(1, height));
        const grow = (px) => Math.round(px * factor);
        const margin = grow(MARGIN_PX);
        const gap = grow(GAP_PX);
        const width = grow(side);
        const inner = Math.max(part.height, Math.round(height * factor));
        const columnX = rtl ? margin : margin + part.width + gap;
        const mapX = rtl ? margin + width + gap : margin;
        const placed = {};
        let y = margin;
        for (const box of [...boxes, ...(key ? [{ id: "legend", height: key.height }] : [])]) {
            placed[box.id] = { x: columnX, y, width, height: grow(box.height) };
            y += grow(box.height) + gap;
        }
        return {
            factor,
            side: width,
            width: 2 * margin + part.width + gap + width,
            height: 2 * margin + inner,
            below: false,
            map: { x: mapX, y: margin + Math.round((inner - part.height) / 2), ...part },
            boxes: placed,
            legend: key,
        };
    },

    /**
     * Draws the sheet: the paper, the map part, each box drawn at the least size and scaled up with
     * the column, and the ink round the map part and every box.
     * @param {CanvasRenderingContext2D} ctx - Of a canvas of the layout's size.
     * @param {object} layout - See layout.
     * @param {{map: CanvasImageSource, boxes: Object<string, (ctx: CanvasRenderingContext2D, box: object) => void>}} parts
     *     Each box's drawing, given its box at the least size from its own origin.
     * @param {{paper: string, ink: string}} style
     */
    draw(ctx, layout, parts, style) {
        const factor = layout.factor ?? 1;
        ctx.save();
        ctx.fillStyle = style.paper;
        ctx.fillRect(0, 0, layout.width, layout.height);
        ctx.drawImage(parts.map, layout.map.x, layout.map.y);
        for (const [id, box] of Object.entries(layout.boxes)) {
            const draw = parts.boxes?.[id];
            if (!draw) continue;
            ctx.save();
            ctx.translate(box.x, box.y);
            ctx.scale(factor, factor);
            draw(ctx, { x: 0, y: 0, width: box.width / factor, height: box.height / factor });
            ctx.restore();
        }
        ctx.strokeStyle = style.ink;
        ctx.lineWidth = Math.max(1, Math.round(factor));
        for (const box of [layout.map, ...Object.values(layout.boxes)]) ctx.strokeRect(box.x + 0.5, box.y + 0.5, box.width - 1, box.height - 1);
        ctx.restore();
    },

    /**
     * A heading box's lines (a World studio map's: the world, the map, the area), wrapped to the
     * box's width at the least size.
     * @param {Array<{text: string, kind: "heading"|"sub"|"text"}>} lines
     * @param {{heading: string, text: string}} fonts - The font families.
     * @param {(font: string) => (text: string) => number} measure
     * @returns {{rows: object[], height: number}}
     */
    headingRows(lines, fonts, measure) {
        const { SIDE_PX, PAD_PX, TYPE } = SHEET();
        const width = SIDE_PX - 2 * PAD_PX;
        const rows = [];
        for (const line of lines) {
            const font = line.kind === "heading" ? `700 ${TYPE.heading}px ${fonts.heading}` : `${line.kind === "sub" ? "italic " : ""}400 ${TYPE.sub}px ${fonts.text}`;
            const height = line.kind === "heading" ? TYPE.heading * 1.35 : TYPE.line;
            for (const text of wrapText(line.text, width, measure(font))) rows.push({ text, font, height });
        }
        return { rows, height: Math.ceil(2 * PAD_PX + rows.reduce((sum, row) => sum + row.height, 0)) };
    },

    /** Draws a heading box's rows in its box (at the least size), right-aligned right to left. */
    drawHeading(ctx, rows, box, { ink, rtl = false }) {
        const { PAD_PX } = SHEET();
        ctx.save();
        ctx.fillStyle = ink;
        ctx.textBaseline = "alphabetic";
        ctx.textAlign = rtl ? "right" : "left";
        const x = rtl ? box.x + box.width - PAD_PX : box.x + PAD_PX;
        let y = box.y + PAD_PX;
        for (const row of rows) {
            ctx.font = row.font;
            ctx.fillText(row.text, x, y + row.height * 0.72);
            y += row.height;
        }
        ctx.restore();
    },
});

/** The words of a line split to fit a width (a word wider than it stays whole on its own line). */
export function wrapText(text, width, measure) {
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
    return lines.length ? lines : [""];
}
