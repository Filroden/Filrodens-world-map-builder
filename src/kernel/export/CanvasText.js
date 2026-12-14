/**
 * The words and colours an exported picture is drawn with (FA5b, FA1 11.1: built three times,
 * the World studio's report sheet and legends and a settlement map's report): text wrapped to a
 * width, a measurer for a font on a 2D context, and a colour with alpha. Pure but for the canvas
 * the measurer makes, so both studios and their tests use the same ones.
 */

/** Without a context that measures (a test's stand-in), about half an em a letter. */
const GUESS_EM = 0.52;

/**
 * The words of a line split to fit a width (a word wider than it stays whole on its own line).
 * @param {string} text
 * @param {number} width
 * @param {(text: string) => number} measure
 * @returns {string[]} At least one line (an empty one for no words).
 */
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

/**
 * A measuring function: (font) => (text) => width, from a 2D context (or a fresh one), or a guess
 * where there is none.
 * @param {CanvasRenderingContext2D|null} [context]
 * @returns {(font: string) => (text: string) => number}
 */
export function textMeasurer(context = null) {
    const ctx = context ?? globalThis.document?.createElement?.("canvas")?.getContext?.("2d") ?? null;
    const guess = (font, text) => String(text).length * (Number.parseFloat(/(\d+(\.\d+)?)px/.exec(font)?.[1]) || 16) * GUESS_EM;
    return (font) => (text) => {
        if (!ctx) return guess(font, text);
        ctx.font = font;
        const width = ctx.measureText?.(text)?.width;
        return Number.isFinite(width) ? width : guess(font, text);
    };
}

/**
 * A colour with alpha: "#rrggbb" or "rgb(…)" as rgba (anything else as it is).
 * @param {string} colour
 * @param {number} alpha
 * @returns {string}
 */
export function withAlpha(colour, alpha) {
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
