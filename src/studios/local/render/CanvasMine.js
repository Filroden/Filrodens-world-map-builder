/**
 * A mine drawn on a 2D canvas, as a level of a settlement or a map of its own; and a settlement's
 * levels laid over each other (P-towns' V5b `canvas-mine.mjs`, L-under a). Plain JavaScript over a
 * CanvasRenderingContext2D, as CanvasTown.js: no DOM, no Node, so it runs in the worker. Views and
 * styles as there. The words are the caller's where it gives them (`words.link(kind, way)`,
 * `words.sub`, `words.level(level)`), else English, for tests and the board.
 */
import { rgba } from "./Styles.js";
import { placeLabels } from "./CanvasTown.js";

/** A link's words: "stair up", "shaft down", "air up to the surface", in English (see the header). */
function linkText(kind, way, words) {
    if (words?.link) return words.link(kind, way);
    return `${kind === "air" ? "air" : kind} ${way === "surface" ? "up to the surface" : way}`;
}

function poly(ctx, pts, close = true) {
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (let k = 1; k < pts.length; k++) ctx.lineTo(pts[k][0], pts[k][1]);
    if (close) ctx.closePath();
}

function hatch(ctx, style, box, step = 14, angle = 35, width = 2.2) {
    const a = (angle * Math.PI) / 180;
    const t = [Math.cos(a), Math.sin(a)], n = [-t[1], t[0]];
    const c = [(box[0] + box[2]) / 2, (box[1] + box[3]) / 2];
    const reach = Math.hypot(box[2] - box[0], box[3] - box[1]) / 2 + step;
    const o0 = Math.floor((c[0] * n[0] + c[1] * n[1] - reach) / step) * step;
    ctx.strokeStyle = style.rockHatch;
    ctx.lineWidth = width;
    ctx.beginPath();
    for (let o = o0; o <= o0 + 2 * reach + step; o += step) {
        const q = [n[0] * o, n[1] * o];
        const along = (c[0] - q[0]) * t[0] + (c[1] - q[1]) * t[1];
        ctx.moveTo(q[0] + t[0] * (along - reach), q[1] + t[1] * (along - reach));
        ctx.lineTo(q[0] + t[0] * (along + reach), q[1] + t[1] * (along + reach));
    }
    ctx.stroke();
}

/** The title box and scale bar, in pixels: the bar a round length the words choose and write (in the world's smaller unit), as CanvasTown's. */
function furniture(ctx, style, m, title, sub, words) {
    const wPx = ctx.canvas ? ctx.canvas.width : 0, hPx = ctx.canvas ? ctx.canvas.height : 0;
    if (!wPx) return;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    const fs = hPx / 42;
    ctx.font = `${fs * 1.15}px ${style.font}`;
    const tw = Math.max(ctx.measureText(title).width, (ctx.font = `italic ${fs * 0.62}px ${style.font}`, ctx.measureText(sub).width));
    ctx.fillStyle = rgba(style.paper, 0.9);
    ctx.strokeStyle = style.ink;
    ctx.lineWidth = 1;
    ctx.fillRect(fs, fs * 0.8, tw + fs * 1.6, fs * 2.9);
    ctx.strokeRect(fs, fs * 0.8, tw + fs * 1.6, fs * 2.9);
    ctx.fillStyle = style.ink;
    ctx.font = `${fs * 1.15}px ${style.font}`;
    ctx.fillText(title, fs * 1.8, fs * 2.2);
    ctx.font = `italic ${fs * 0.62}px ${style.font}`;
    ctx.fillText(sub, fs * 1.8, fs * 3.2);
    const target = (wPx * m) / 6;
    const pow = 10 ** Math.floor(Math.log10(Math.max(target, 1)));
    const scale = words?.scaleBar?.(target) ?? { metres: [1, 2, 5, 10].map((f) => f * pow).filter((v) => v <= target).pop() ?? pow, text: null };
    const bar = scale.metres;
    const bw = bar / m, bx = fs * 1.2, by = hPx - fs * 1.4;
    ctx.fillStyle = rgba(style.paper, 0.85);
    ctx.fillRect(bx - fs * 0.4, by - fs * 1.4, bw + fs * 3.8, fs * 2);
    ctx.fillStyle = style.ink;
    ctx.fillRect(bx, by - fs * 0.3, bw / 2, fs * 0.3);
    ctx.strokeRect(bx + bw / 2, by - fs * 0.3, bw / 2, fs * 0.3);
    ctx.font = `${fs * 0.55}px ${style.font}`;
    ctx.fillText("0", bx, by - fs * 0.55);
    ctx.fillText(scale.text ?? String(bar), bx + bw - fs * 0.6, by - fs * 0.55);
}

/**
 * Draws a mine: the rock and its grain, the seam of ore through it, the open ways (drifts,
 * crosscuts, haulage ways, pit bottoms) and the worked stopes, rails along the drifts, raises for
 * air; the mountainside before an adit; and the links to the settlement above, or a mine of its
 * own's shafts to the surface.
 * @param options {links, levelIndex, level, name}
 */
export function drawMine(ctx, mine, view, style, { links = null, levelIndex = null, level = null, name = null, words = null } = {}) {
    const m = view.mPerPx;
    const [x0, y0, x1, y1] = view.rect;
    const box = [x0 - 40, y0 - 40, x1 + 40, y1 + 40];
    const w = (metres, minPx = 0.6) => Math.max(metres, minPx * m);
    ctx.save();
    ctx.setTransform(1 / m, 0, 0, 1 / m, -x0 / m, -y0 / m);
    ctx.fillStyle = style.rock;
    ctx.fillRect(box[0], box[1], box[2] - box[0], box[3] - box[1]);
    hatch(ctx, style, box);
    // The seam, a band of ore through the rock
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.strokeStyle = rgba(style.ore, 0.4);
    ctx.lineWidth = mine.seam.width;
    ctx.beginPath();
    poly(ctx, mine.seam.line, false);
    ctx.stroke();
    // The mountainside before an adit, open to the sky
    if (mine.outside) {
        const { u, reach } = mine.outside;
        const v = [-u[1], u[0]];
        const far = Math.hypot(mine.frame.width, mine.frame.height);
        const at = [u[0] * reach, u[1] * reach];
        ctx.fillStyle = style.surface;
        ctx.beginPath();
        poly(ctx, [[at[0] + v[0] * far, at[1] + v[1] * far], [at[0] - v[0] * far, at[1] - v[1] * far], [at[0] - v[0] * far + u[0] * far, at[1] - v[1] * far + u[1] * far], [at[0] + v[0] * far + u[0] * far, at[1] + v[1] * far + u[1] * far]]);
        ctx.fill();
    }
    // The open ways, edged first so they meet without seams
    const floors = [...mine.ways.map((x) => x.poly), ...mine.stopes.map((x) => x.poly), ...mine.pits.map((x) => x.outline)];
    ctx.strokeStyle = style.rockEdge;
    ctx.lineWidth = 5;
    ctx.beginPath();
    for (const f of floors) poly(ctx, f);
    ctx.stroke();
    ctx.fillStyle = style.caveFloor;
    ctx.fill("nonzero");
    // The stopes, worked out between the drifts
    ctx.fillStyle = style.stope;
    ctx.strokeStyle = style.ore;
    ctx.lineWidth = w(1.5, 0.5);
    ctx.setLineDash([3, 2]);
    ctx.beginPath();
    for (const st of mine.stopes) poly(ctx, st.poly);
    ctx.fill();
    ctx.stroke();
    // Rails along the drifts and haulage ways: two rails and their sleepers
    ctx.setLineDash([]);
    ctx.strokeStyle = style.rail;
    ctx.lineWidth = w(0.5, 0.4);
    for (const off of [-0.6, 0.6]) {
        ctx.beginPath();
        for (const way of mine.ways.filter((x) => x.kind !== "crosscut")) poly(ctx, offset(way.points, off), false);
        ctx.stroke();
    }
    ctx.lineWidth = w(1.8, 0.5);
    ctx.setLineDash([0.4, 1.6]);
    ctx.beginPath();
    for (const way of mine.ways.filter((x) => x.kind !== "crosscut")) poly(ctx, way.points, false);
    ctx.stroke();
    ctx.setLineDash([]);
    // Raises for air
    ctx.strokeStyle = style.link;
    ctx.lineWidth = w(1.2, 0.5);
    ctx.beginPath();
    for (const r of mine.raises) {
        ctx.moveTo(r[0] + 4, r[1]);
        ctx.arc(r[0], r[1], 4, 0, Math.PI * 2);
    }
    ctx.stroke();
    ctx.restore();
    // Links, in pixels
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    const hPx = ctx.canvas ? ctx.canvas.height : 1000;
    const s = Math.max(7, hPx / 260);
    const fs = s * 1.5;
    ctx.font = `${fs}px ${style.font}`;
    const marks = links
        ? links.filter((l) => levelIndex == null || l.joins.includes(levelIndex)).map((l) => {
            const other = l.joins.find((j) => j !== levelIndex);
            return { p: l.p, kind: l.kind, text: linkText(l.kind, other === "surface" ? "surface" : other < levelIndex ? "up" : "down", words) };
        })
        : (mine.landings ?? []).map((p) => ({ p, kind: "shaft", text: linkText("shaft", "surface", words) }));
    const items = marks.map((mk) => ({ x: (mk.p[0] - x0) / m, y: (mk.p[1] - y0) / m, s, text: mk.text, kind: mk.kind }));
    const spots = placeLabels(ctx, items, fs);
    for (const [i, it] of items.entries()) {
        const { x, y } = it;
        ctx.fillStyle = style.link;
        ctx.strokeStyle = style.linkEdge;
        ctx.lineWidth = 1.5;
        ctx.fillRect(x - s, y - s, 2 * s, 2 * s);
        ctx.strokeRect(x - s, y - s, 2 * s, 2 * s);
        ctx.beginPath();
        if (it.kind === "shaft") {
            ctx.moveTo(x - s, y - s);
            ctx.lineTo(x + s, y + s);
            ctx.moveTo(x + s, y - s);
            ctx.lineTo(x - s, y + s);
        } else for (let j = 1; j < 4; j++) {
            ctx.moveTo(x - s, y - s + (j * 2 * s) / 4);
            ctx.lineTo(x + s, y - s + (j * 2 * s) / 4);
        }
        ctx.stroke();
        const at = spots[i];
        ctx.textAlign = at.anchor;
        ctx.lineWidth = 3;
        ctx.strokeStyle = style.rock;
        ctx.strokeText(it.text, at.tx, at.ty);
        ctx.fillStyle = style.link;
        ctx.fillText(it.text, at.tx, at.ty);
    }
    ctx.textAlign = "start";
    furniture(ctx, style, m, name ?? mine.name, words?.sub ?? `${level && level !== "Mine" ? `${level} · ` : ""}Mine · ${mine.stats.stopes} stopes`, words);
    ctx.restore();
}

/** A line moved sideways by `d` metres (rails either side of a way's middle). */
function offset(points, d) {
    return points.map((p, k) => {
        const a = points[Math.max(0, k - 1)], b = points[Math.min(points.length - 1, k + 1)];
        const L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
        return [p[0] - ((b[1] - a[1]) / L) * d, p[1] + ((b[0] - a[0]) / L) * d];
    });
}

/** The levels' colours in the overlay (the mine's always the last). */
const STACK = ["#e8c35a", "#5fb3b3", "#a98ad6", "#7fbf6a", "#e08fb0", "#9fb3d9", "#d0674f"];

/**
 * A settlement's levels laid over each other, each its own colour, with the stairs and shafts:
 * where they line up through the rock. A key names each level.
 */
export function drawStack(ctx, place, view, style, { words = null } = {}) {
    const m = view.mPerPx;
    const [x0, y0, x1, y1] = view.rect;
    ctx.save();
    ctx.setTransform(1 / m, 0, 0, 1 / m, -x0 / m, -y0 / m);
    ctx.fillStyle = style.rock;
    ctx.fillRect(x0, y0, x1 - x0, y1 - y0);
    place.levels.forEach((level, i) => {
        // A carved level's cave, an open floor's town, a mine's ways (an Entrance's town before the gate shows as its built ground)
        const cv = level.town?.shore?.cave;
        const shapes = cv
            ? [...cv.chambers.map((c) => c.outline), ...cv.galleries.map((g) => g.poly), ...cv.sides.map((q) => q.outline), ...cv.tunnels.map((t) => t.poly), ...cv.sides.map((q) => q.branchPoly)]
            : level.mine
                ? [...level.mine.ways.map((x) => x.poly), ...level.mine.stopes.map((x) => x.poly), ...level.mine.pits.map((x) => x.outline)]
                : (level.town?.buildings ?? []).map((b) => b.poly);
        const colour = STACK[level.mine ? STACK.length - 1 : i % (STACK.length - 1)];
        ctx.fillStyle = rgba(colour, 0.28);
        ctx.strokeStyle = colour;
        ctx.lineWidth = 1.2 * m;
        for (const sh of shapes.filter((x) => x?.length > 2)) {
            ctx.beginPath();
            poly(ctx, sh);
            ctx.fill();
            ctx.stroke();
        }
    });
    ctx.restore();
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    const marks = place.links.filter((l) => l.kind !== "air");
    const fs = 14;
    ctx.font = `${fs}px ${style.font}`;
    const items = marks.map((l) => ({ x: (l.p[0] - x0) / m, y: (l.p[1] - y0) / m, s: 7, text: `${l.kind} ${l.joins.map((j) => (j === "surface" ? "surface" : (words?.level?.(place.levels[j]) ?? place.levels[j].name).toLowerCase())).join(" to ")}` }));
    const spots = placeLabels(ctx, items, fs);
    for (const [i, it] of items.entries()) {
        ctx.fillStyle = "#ffffff";
        ctx.strokeStyle = "#000000";
        ctx.lineWidth = 1.5;
        ctx.fillRect(it.x - 7, it.y - 7, 14, 14);
        ctx.strokeRect(it.x - 7, it.y - 7, 14, 14);
        const at = spots[i];
        ctx.textAlign = at.anchor;
        ctx.lineWidth = 3;
        ctx.strokeStyle = style.rock;
        ctx.strokeText(it.text, at.tx, at.ty);
        ctx.fillStyle = "#ffffff";
        ctx.fillText(it.text, at.tx, at.ty);
    }
    ctx.textAlign = "start";
    place.levels.forEach((l, i) => {
        ctx.fillStyle = STACK[l.mine ? STACK.length - 1 : i % (STACK.length - 1)];
        ctx.fillRect(20, 20 + i * 24, 16, 16);
        ctx.fillStyle = "#eeeeee";
        ctx.font = `15px ${style.font}`;
        ctx.fillText(words?.level?.(l) ?? l.name, 44, 33 + i * 24);
    });
    ctx.restore();
}
