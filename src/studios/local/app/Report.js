/**
 * A settlement map's report: drawing
 * on the main thread's 2D context over the worker's picture, in the map's look (its paper, ink and
 * face); pure but for its config, so it lives here rather than in render/ (which the worker loads).
 *
 * - **The sheet:** the map part, and beside it a column holding the parent map inset over the
 *   information block, then the household view's legend while one is on (`layout`), on the sheet
 *   every map's report is laid out on (see ReportSheet): the column grows with everything in it
 *   to SIDE_SHARE of the sheet's width, so it keeps its proportion beside a great city. The boxes
 *   are laid out and drawn at the least size and scaled with the column.
 * - **The information block:** its rows worked out first (`blockRows`, wrapped to the block's
 *   width), so the sheet's size is known before anything is drawn; then drawn (`drawBlock`).
 * - **The inset:** the box of the owning map it shows (`insetBox`; the map the pin is on, its
 *   kind's picture, L-under c), and over the World studio's picture of it the frame, the country
 *   cells and the ways food comes in and goes out (`drawInset`); the places are named by the map's
 *   own labels.
 * - **A place with levels** (L-under c) has a sheet per level, each the same size: the same
 *   heading and levels' section on each, then that level's households, ways and figures.
 */
import { FILRODENSWMB } from "../../../config.js";
import { textMeasurer, withAlpha, wrapText } from "../../../kernel/export/CanvasText.js";
import { ReportSheet } from "../../../kernel/export/ReportSheet.js";

const REPORT = () => FILRODENSWMB.LOCAL.EXPORT.REPORT;

/** A text's width in the context's font (guessed where the context can't measure). */
function textWidth(ctx, text) {
    return textMeasurer(ctx)(ctx.font ?? "16px serif")(text);
}

export const Report = Object.freeze({
    // ------------------------------------------------------------------ the sheet

    /**
     * The sheet's layout (see ReportSheet, every map's report): the map part, and beside it the
     * inset over the block and, while a household view is on, its legend, in pixels, with the
     * column's factor.
     * @param {{width: number, height: number}} part - The map part.
     * @param {number} blockHeight - The information block's height at the least size.
     * @param {((room: number) => object)|null} [legend] - The legend box laid out in a height (see
     *     MapLegend.layout), or null with no household view.
     * @param {{rtl?: boolean}} [options]
     */
    layout(part, blockHeight, legend = null, { rtl = false } = {}) {
        const { INSET_PX } = REPORT();
        const sheet = ReportSheet.layout(part, { boxes: [{ id: "inset", height: INSET_PX }, { id: "block", height: blockHeight }], legend, rtl });
        return { ...sheet, inset: sheet.boxes.inset, block: sheet.boxes.block, legendBox: sheet.boxes.legend ?? null };
    },

    /**
     * The sheet drawn: the paper, the map part, the inset, the block and the legend, each edged in ink.
     * @param {CanvasRenderingContext2D} ctx - Of a canvas of the layout's size.
     * @param {object} layout
     * @param {{map: CanvasImageSource, inset: (ctx, box) => void, block: (ctx, box) => void, legend?: (ctx, box) => void}} parts
     * @param {object} style
     */
    drawSheet(ctx, layout, parts, style) {
        ReportSheet.draw(ctx, layout, { map: parts.map, boxes: { inset: parts.inset, block: parts.block, legend: parts.legend } }, style);
    },

    // ------------------------------------------------------------------ the information block

    /**
     * The information block's rows, wrapped to its width: the heading, the sections before the
     * households (a place's levels, the settlement's totals over them, the same on every level's
     * sheet; L-under c), the totals, the cultures, the trade groups, the supply in a normal year,
     * the sections after (the level's ways up and down, a mine's figures, the Setting) and the foot.
     * @param {object} words
     * @param {string} words.heading - "Castford".
     * @param {string} words.sub - "market town of 2,900 people".
     * @param {object|null} words.panel - Households.js panelOf, or null where no one lives (a mine's level).
     * @param {{totals: string, cultures: string, trades: string, supply: string}} words.titles
     * @param {string|null} [words.standIn] - The supply's stand-in line, if it is one.
     * @param {string|null} [words.none] - The line in place of the households where no one lives.
     * @param {Array<{title: string, rows?: Array<{label: string, value: string, current?: boolean}>, lines?: string[]}>} [words.before]
     * @param {Array<{title: string, rows?: Array<{label: string, value: string, current?: boolean}>, lines?: string[]}>} [words.after]
     * @param {string} words.foot - "Seed … · kept …".
     * @param {string} face - The look's face.
     * @param {(font: string) => (text: string) => number} measure
     */
    blockRows({ heading, sub, panel, titles, standIn = null, none = null, before = [], after = [], foot }, face, measure) {
        const { SIDE_PX, PAD_PX, TYPE } = REPORT();
        const width = SIDE_PX - 2 * PAD_PX;
        const body = `${TYPE.body}px ${face}`;
        const rows = [];
        const text = (value, font = body, kind = "text") => {
            for (const line of wrapText(value, kind === "swatch" ? width - TYPE.body * 1.3 : width, measure(font))) rows.push({ kind, text: line, font, height: TYPE.line });
        };
        // The heading and its line under it, as every map's report heads its box (ReportSheet)
        const head = [{ kind: "heading", text: heading }, { kind: "sub", text: sub }];
        rows.push(...ReportSheet.headingRows(head, { heading: face, text: face }, measure, { headingWeight: 400 }).rows);
        const title = (value) => rows.push({ kind: "title", text: value, font: `bold ${TYPE.title}px ${face}`, height: TYPE.line + 10 });
        // A section of its own: its title, its label and value pairs (the one in view in bold), its lines
        const section = ({ title: name, rows: pairs = [], lines = [] }) => {
            if (!pairs.length && !lines.length) return;
            title(name);
            for (const pair of pairs) {
                const font = pair.current ? `bold ${TYPE.body}px ${face}` : body;
                // A long value (an island town's ways down) runs on under itself, clear of its label
                const lines = wrapText(pair.value, width - measure(font)(pair.label) - TYPE.body, measure(font));
                lines.forEach((line, index) => rows.push({ kind: "pair", cells: [[index ? "" : pair.label, line]], font, height: TYPE.line }));
            }
            for (const line of lines) text(line);
        };
        before.forEach(section);
        if (!panel) {
            if (none) {
                title(titles.totals);
                text(none, `italic ${TYPE.body}px ${face}`);
            }
            after.forEach(section);
            rows.push({ kind: "rule", height: 18 });
            for (const line of wrapText(foot, width, measure(`italic ${TYPE.foot}px ${face}`))) rows.push({ kind: "text", text: line, font: `italic ${TYPE.foot}px ${face}`, height: TYPE.foot * 1.6 });
            return rows;
        }
        title(titles.totals);
        text(panel.totals.map((total) => `${total.value} ${total.label}`).join(" · "));
        if (panel.country) text(panel.country);
        if (panel.cultures.length) {
            title(titles.cultures);
            for (const culture of panel.cultures) {
                const lines = wrapText(culture.label, width - TYPE.body * 1.3, measure(body));
                lines.forEach((line, index) => rows.push({ kind: "swatch", text: line, colour: index === 0 ? culture.colour : null, font: body, height: TYPE.line }));
            }
        }
        const groups = [...panel.groups, ...(panel.moreGroups ?? [])];
        if (groups.length) {
            title(titles.trades);
            for (let at = 0; at < groups.length; at += 2) rows.push({ kind: "pairs", cells: groups.slice(at, at + 2).map((group) => [group.label, group.count]), font: body, height: TYPE.line });
        }
        if (panel.supply) {
            title(titles.supply);
            if (standIn) text(standIn, `italic ${TYPE.body}px ${face}`);
            for (const row of panel.supply.rows) rows.push({ kind: "pair", cells: [[row.label, row.value]], font: body, height: TYPE.line });
        }
        after.forEach(section);
        rows.push({ kind: "rule", height: 18 });
        for (const line of wrapText(foot, width, measure(`italic ${TYPE.foot}px ${face}`))) rows.push({ kind: "text", text: line, font: `italic ${TYPE.foot}px ${face}`, height: TYPE.foot * 1.6 });
        return rows;
    },

    /** The block's height: its rows and its padding. */
    blockHeight(rows) {
        const { PAD_PX } = REPORT();
        return Math.ceil(2 * PAD_PX + rows.reduce((sum, row) => sum + row.height, 0));
    },

    /** Draws the block's rows in its box, in the map's look. */
    drawBlock(ctx, rows, box, style) {
        const { PAD_PX, TYPE } = REPORT();
        ctx.save();
        ctx.fillStyle = style.paper;
        ctx.fillRect(box.x, box.y, box.width, box.height);
        ctx.textBaseline = "alphabetic";
        const left = box.x + PAD_PX;
        const right = box.x + box.width - PAD_PX;
        const half = (right - left - PAD_PX) / 2;
        let y = box.y + PAD_PX;
        for (const row of rows) {
            const base = y + row.height * 0.72;
            ctx.font = row.font ?? "";
            ctx.fillStyle = style.ink;
            if (row.kind === "heading" || row.kind === "text") ctx.fillText(row.text, left, base);
            else if (row.kind === "title") {
                ctx.fillText(row.text.toLocaleUpperCase(), left, base + 4);
                ctx.fillStyle = withAlpha(style.ink, 0.35);
                ctx.fillRect(left, base + 9, right - left, 1);
            } else if (row.kind === "swatch") {
                const side = TYPE.body * 0.85;
                if (row.colour) {
                    ctx.fillStyle = row.colour;
                    ctx.fillRect(left, base - side + 2, side, side);
                    ctx.strokeStyle = withAlpha(style.ink, 0.6);
                    ctx.strokeRect(left, base - side + 2, side, side);
                }
                ctx.fillStyle = style.ink;
                ctx.fillText(row.text, left + TYPE.body * 1.3, base);
            } else if (row.kind === "pair" || row.kind === "pairs") {
                row.cells.forEach(([label, value], index) => {
                    const start = row.kind === "pair" ? left : left + index * (half + PAD_PX);
                    const end = row.kind === "pair" ? right : start + half;
                    ctx.textAlign = "left";
                    ctx.fillText(label, start, base);
                    ctx.textAlign = "right";
                    ctx.fillText(value, end, base);
                });
                ctx.textAlign = "left";
            } else if (row.kind === "rule") {
                ctx.fillStyle = withAlpha(style.ink, 0.35);
                ctx.fillRect(left, y + row.height / 2, right - left, 1);
            }
            y += row.height;
        }
        ctx.restore();
    },

    // ------------------------------------------------------------------ the inset

    /**
     * The box of the Surface map the inset shows, in its pixels: the frame, its country cells and
     * the ways its food comes and goes along, padded, at least INSET_FRAMES frames across and wide
     * enough not to be drawn past INSET_MAX_SCALE, of the inset's aspect.
     * @param {{x: number, y: number}} at - The settlement (its pin).
     * @param {{width: number, height: number}} frame - The frame in the map's pixels.
     * @param {number[][]} points - The cells' and the ways' points, [x, y].
     */
    insetBox(at, frame, points = []) {
        const { SIDE_PX, INSET_PX, INSET_FRAMES, INSET_PAD, INSET_MAX_SCALE } = REPORT();
        let x0 = at.x - frame.width / 2;
        let x1 = at.x + frame.width / 2;
        let y0 = at.y - frame.height / 2;
        let y1 = at.y + frame.height / 2;
        for (const [x, y] of points) {
            if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
            x0 = Math.min(x0, x);
            x1 = Math.max(x1, x);
            y0 = Math.min(y0, y);
            y1 = Math.max(y1, y);
        }
        const cx = (x0 + x1) / 2;
        const cy = (y0 + y1) / 2;
        let width = Math.max((x1 - x0) * (1 + 2 * INSET_PAD), frame.width * INSET_FRAMES, SIDE_PX / INSET_MAX_SCALE);
        let height = Math.max((y1 - y0) * (1 + 2 * INSET_PAD), frame.height * INSET_FRAMES);
        const aspect = SIDE_PX / INSET_PX;
        if (width / height > aspect) height = width / aspect;
        else width = height * aspect;
        return { x: cx - width / 2, y: cy - height / 2, width, height };
    },

    /**
     * Draws the inset in its box: the World studio's picture of the map, then over it the frame,
     * the country cells (soft dots by what they give), the ways food comes in and goes out (by
     * colour, each line's width by its amount) and a key; or a line saying where the supply lines
     * are when they can't be drawn here. The places are named by the map's own labels.
     * @param {CanvasRenderingContext2D} ctx
     * @param {object} box - The inset's box on the sheet.
     * @param {object} inset
     * @param {CanvasImageSource|null} inset.picture - The map's picture of `inset.area`, drawn at
     *   `inset.density` of its pixels to one of the box's (the column's factor; 1 by default).
     * @param {{x: number, y: number, width: number, height: number}} inset.area - In the map's pixels.
     * @param {number} inset.scale
     * @param {{x: number, y: number}} inset.at - The settlement.
     * @param {{width: number, height: number}} inset.frame - In the map's pixels.
     * @param {{x: number, y: number, amount: number}[]} [inset.cells]
     * @param {{name: string, amount: number, way: number[][]}[]} [inset.ways] - Food coming in.
     * @param {{name: string, amount: number, way: number[][]}|null} [inset.out] - Food sold on.
     * @param {object} style
     * @param {{foodIn: string, soldOn: string, note?: string|null}} words
     */
    drawInset(ctx, box, inset, style, words) {
        const COLOURS = { in: "#2f6c9e", out: "#b0532a", cells: "rgba(78, 128, 60, 0.42)" };
        ctx.save();
        ctx.beginPath();
        ctx.rect(box.x, box.y, box.width, box.height);
        ctx.clip();
        ctx.fillStyle = "#dfe3d2";
        ctx.fillRect(box.x, box.y, box.width, box.height);
        const { picture, area, scale } = inset;
        const density = inset.density ?? 1;
        // The picture centred in the box (a map smaller than the box leaves paper round it)
        const shownW = picture ? picture.width / density : 0;
        const shownH = picture ? picture.height / density : 0;
        const offX = box.x + (picture ? (box.width - shownW) / 2 : 0);
        const offY = box.y + (picture ? (box.height - shownH) / 2 : 0);
        if (picture) ctx.drawImage(picture, offX, offY, shownW, shownH);
        const to = ([x, y]) => [offX + (x - area.x) * scale, offY + (y - area.y) * scale];
        if (area) {
            // The country cells, sized by what they give
            const cells = inset.cells ?? [];
            const most = Math.max(1e-9, ...cells.map((cell) => cell.amount ?? 0));
            ctx.fillStyle = COLOURS.cells;
            for (const cell of cells) {
                const [x, y] = to([cell.x, cell.y]);
                ctx.beginPath();
                ctx.arc(x, y, 2 + 5 * Math.sqrt(Math.max(0, cell.amount ?? 0) / most), 0, Math.PI * 2);
                ctx.fill();
            }
            // The ways, by their amounts
            const lines = [...(inset.ways ?? []).map((way) => ({ ...way, colour: COLOURS.in })), ...(inset.out ? [{ ...inset.out, colour: COLOURS.out }] : [])].filter((way) => way.way?.length > 1);
            const biggest = Math.max(1e-9, ...lines.map((way) => Math.abs(way.amount ?? 0)));
            ctx.lineCap = "round";
            ctx.lineJoin = "round";
            for (const way of lines) {
                ctx.strokeStyle = way.colour;
                ctx.lineWidth = 1.5 + 4.5 * Math.sqrt(Math.abs(way.amount ?? 0) / biggest);
                ctx.beginPath();
                way.way.forEach((point, index) => {
                    const [x, y] = to(point);
                    if (index === 0) ctx.moveTo(x, y);
                    else ctx.lineTo(x, y);
                });
                ctx.stroke();
            }
            // The frame (at least FRAME_MIN_PX across, so a small town's still shows), in ink on a paper edge
            const FRAME_MIN_PX = 12;
            const [cx, cy] = to([inset.at.x, inset.at.y]);
            const fw = Math.max(FRAME_MIN_PX, inset.frame.width * scale);
            const fh = Math.max(FRAME_MIN_PX * 0.75, inset.frame.height * scale);
            ctx.strokeStyle = withAlpha(style.paper, 0.9);
            ctx.lineWidth = 4;
            ctx.strokeRect(cx - fw / 2, cy - fh / 2, fw, fh);
            ctx.strokeStyle = style.ink;
            ctx.lineWidth = 2;
            ctx.strokeRect(cx - fw / 2, cy - fh / 2, fw, fh);
        }
        // The key, or where the supply lines are
        ctx.textBaseline = "middle";
        ctx.font = `14px ${style.font}`;
        const bottom = box.y + box.height - 14;
        if (words.note) {
            const tw = textWidth(ctx, words.note);
            ctx.fillStyle = withAlpha(style.paper, 0.9);
            ctx.fillRect(box.x + 8, bottom - 12, tw + 16, 24);
            ctx.fillStyle = style.ink;
            ctx.fillText(words.note, box.x + 16, bottom);
        } else if ((inset.ways ?? []).length || inset.out) {
            const keys = [
                [COLOURS.in, words.foodIn],
                ...(inset.out ? [[COLOURS.out, words.soldOn]] : []),
            ];
            const widths = keys.map(([, label]) => 26 + textWidth(ctx, label) + 16);
            ctx.fillStyle = withAlpha(style.paper, 0.9);
            ctx.fillRect(box.x + 8, bottom - 12, widths.reduce((a, b) => a + b, 0) + 8, 24);
            let x = box.x + 16;
            keys.forEach(([colour, label], index) => {
                ctx.strokeStyle = colour;
                ctx.lineWidth = 4;
                ctx.beginPath();
                ctx.moveTo(x, bottom);
                ctx.lineTo(x + 20, bottom);
                ctx.stroke();
                ctx.fillStyle = style.ink;
                ctx.fillText(label, x + 26, bottom);
                x += widths[index];
            });
        }
        ctx.restore();
    },
});
