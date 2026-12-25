// A stylesheet read as its rules, for the tests that ask what it holds: which selectors are written
// twice, which icons and classes have a rule. Only what the module's own sheets use: comments,
// strings, url(), at-rules that hold rules (@media, @container, @supports) and ones that hold none.

/** The text with each comment's characters replaced by spaces, so every place keeps its line. */
export function withoutComments(css) {
    return css.replace(/\/\*[\s\S]*?\*\//g, (comment) => comment.replace(/[^\r\n]/g, " "));
}

/** A text split at a character, but not inside brackets or a string. */
function splitOutside(text, separator) {
    const parts = [];
    let depth = 0;
    let quote = null;
    let from = 0;
    for (let i = 0; i < text.length; i++) {
        const c = text[i];
        if (quote) {
            if (c === "\\") i++;
            else if (c === quote) quote = null;
        } else if (c === '"' || c === "'") quote = c;
        else if (c === "(" || c === "[") depth++;
        else if (c === ")" || c === "]") depth--;
        else if (c === separator && depth === 0) {
            parts.push(text.slice(from, i));
            from = i + 1;
        }
    }
    parts.push(text.slice(from));
    return parts.map((part) => part.trim()).filter(Boolean);
}

/** A selector as it is compared: single spaces, none beside brackets, one way of writing combinators. */
export function plainSelector(selector) {
    return selector
        .replace(/\s+/g, " ")
        .replace(/\s*([>~+,])\s*(?![^[]*\])/g, " $1 ")
        .replace(/ , /g, ", ")
        .replace(/\(\s+/g, "(")
        .replace(/\s+\)/g, ")")
        .trim();
}

/**
 * Every style rule of a sheet, in order.
 *
 * @param {string} css
 * @returns {{selectors: string[], within: string, line: number, start: number, end: number,
 *     declarations: {property: string, value: string}[]}[]} `within` is the at-rules around it ("" at
 *     the top); `start` and `end` are its place in the text, from its selector to its closing brace.
 */
export function cssRules(css) {
    const text = withoutComments(css);
    const rules = [];
    const lineStarts = [0];
    for (let i = 0; i < text.length; i++) if (text[i] === "\n") lineStarts.push(i + 1);
    const lineOf = (at) => {
        let low = 0;
        let high = lineStarts.length - 1;
        while (low < high) {
            const mid = (low + high + 1) >> 1;
            if (lineStarts[mid] <= at) low = mid;
            else high = mid - 1;
        }
        return low + 1;
    };
    /** The place of the brace that closes the one at `open`. */
    const closing = (open) => {
        let depth = 0;
        let quote = null;
        for (let i = open; i < text.length; i++) {
            const c = text[i];
            if (quote) {
                if (c === "\\") i++;
                else if (c === quote) quote = null;
            } else if (c === '"' || c === "'") quote = c;
            else if (c === "{") depth++;
            else if (c === "}" && --depth === 0) return i;
        }
        throw new Error(`css-rules: a brace opened on line ${lineOf(open)} is never closed`);
    };
    const read = (from, to, within) => {
        let at = from;
        while (at < to) {
            const open = text.indexOf("{", at);
            const semicolon = text.indexOf(";", at);
            if (open < 0 || open >= to) return;
            // An at-rule that holds nothing (@charset, @import)
            if (semicolon >= 0 && semicolon < open) {
                at = semicolon + 1;
                continue;
            }
            const close = closing(open);
            const head = text.slice(at, open);
            const start = at + (head.length - head.trimStart().length);
            const name = head.trim().replace(/\s+/g, " ");
            if (/^@(media|container|supports|layer)\b/.test(name)) read(open + 1, close, within ? `${within} | ${name}` : name);
            else if (!name.startsWith("@")) {
                const body = text.slice(open + 1, close);
                if (body.includes("{")) throw new Error(`css-rules: a rule nested in another on line ${lineOf(start)}`);
                const declarations = splitOutside(body, ";").map((each) => {
                    const colon = each.indexOf(":");
                    return { property: each.slice(0, colon).trim(), value: each.slice(colon + 1).trim().replace(/\s+/g, " ") };
                });
                rules.push({ selectors: splitOutside(name, ",").map(plainSelector), within, line: lineOf(start), start, end: close + 1, declarations });
            }
            at = close + 1;
        }
    };
    read(0, text.length, "");
    return rules;
}

/** The classes a selector names. */
export function selectorClasses(selector) {
    return [...selector.replace(/"[^"]*"|'[^']*'/g, "").matchAll(/\.(-?[_a-zA-Z][\w-]*)/g)].map(([, name]) => name);
}
