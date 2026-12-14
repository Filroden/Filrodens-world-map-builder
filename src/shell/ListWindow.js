/**
 * A long list drawn only where it is seen (PF): a versioned list (see StudioView and ListQuery)
 * knows every row, but only the rows in view, and a few either side, are on the page; a spacer
 * above and below them keeps the list's scroll height and its scrollbar as they would be with every
 * row there. A map's run makes thousands of pins and routes: with every row on the page each change
 * laid out tens of thousands of elements, and `content-visibility: auto` on the rows, which spared
 * that, had the browser check every row against the view at each frame the map drew.
 *
 * Each row is a listbox's option, its HTML starting `<div role="option"` (the list-rows templates):
 * the rows' HTML is cut there and a row becomes an element only when it is first wanted, so a list
 * of thousands is never parsed whole. HTML not cut so is parsed whole, one row per top element.
 *
 * The rows are one height, so where each sits is worked out from the first two drawn. A row
 * scrolled into view gets the marks of the rows already shown (the row in the inspector, Mass
 * Edit's ticks, the list's tab stop) from `settle`. A list that cannot be measured yet (hidden, or
 * a DOM without layout) shows its first rows, and is drawn again once it has a size.
 */

/** Rows drawn beyond each edge of the view, so a key or a short scroll never reaches an undrawn row. */
const OVERSCAN = 12;
/** Rows a list shows before it can be measured. */
const UNMEASURED = 60;
/** Where each row's HTML starts (see the list-rows templates). */
const ROW_START = '<div role="option"';

export class ListWindow {
    /** Each windowed list's state, by its element. */
    static #lists = new WeakMap();

    /**
     * Gives a list its rows (from their HTML), keeping its scroll position.
     * @param {HTMLElement} list
     * @param {string} html - Every row, in order.
     * @param {(list: HTMLElement) => void} [settle] - Marks the rows just put on the page.
     */
    static fill(list, html, settle = () => {}) {
        let state = this.#lists.get(list);
        if (!state) {
            state = { rows: [], first: 0, last: 0, stride: 0, gap: 0, settle, frame: 0, spacers: [this.#spacer(list), this.#spacer(list)] };
            this.#lists.set(list, state);
            this.#watch(list, state);
        }
        const scrollTop = list.scrollTop;
        for (let index = state.first; index < state.last; index++) this.#detach(state.rows[index]);
        Object.assign(state, { rows: this.#cut(list, html), first: 0, last: 0, settle });
        this.#draw(list, state, scrollTop);
    }

    /** How many rows a list has, on the page or not; null for a list not drawn here. */
    static count(list) {
        return this.#lists.get(list)?.rows.length ?? null;
    }

    /** A list's row at an index, as an element (on the page or not), or null. */
    static rowAt(list, index) {
        const state = this.#lists.get(list);
        return state && index >= 0 && index < state.rows.length ? this.#element(list, state, index) : null;
    }

    /** The height of a row with the gap after it, or 0 before the list can be measured. */
    static rowHeight(list) {
        return this.#lists.get(list)?.stride ?? 0;
    }

    /**
     * The row that had focus when it was scrolled off the page, while the list holds the focus in
     * its place (see #keepFocus), or null.
     * @param {Element} list
     */
    static focused(list) {
        const state = this.#lists.get(list);
        return state?.focused && list.ownerDocument.activeElement === list ? state.focused : null;
    }

    /** A row's index in its list, or -1. */
    static indexOf(list, row) {
        return this.#lists.get(list)?.rows.indexOf(row) ?? -1;
    }

    /** The row whose data-id is `id`, as an element (on the page or not), or null. */
    static find(list, id) {
        const state = this.#lists.get(list);
        if (!state) return null;
        const mark = `data-id="${id}"`;
        for (const [index, row] of state.rows.entries()) {
            if (typeof row === "string" ? !row.includes(mark) : row.dataset?.id !== id) continue;
            const element = this.#element(list, state, index);
            if (element.dataset?.id === id) return element;
        }
        return null;
    }

    /**
     * Scrolls a list as little as it must to show a row, and puts that row on the page at once.
     * @param {HTMLElement} list
     * @param {HTMLElement} row
     */
    static reveal(list, row) {
        const state = this.#lists.get(list);
        const index = state?.rows.indexOf(row) ?? -1;
        if (index < 0) return;
        let scrollTop = list.scrollTop;
        if (state.stride > 0) {
            const top = index * state.stride;
            const bottom = top + state.stride - state.gap;
            if (top < scrollTop) scrollTop = top;
            else if (bottom > scrollTop + list.clientHeight) scrollTop = bottom - list.clientHeight;
        }
        this.#draw(list, state, scrollTop, index);
    }

    /** The rows' HTML, one string a row (see ROW_START), or their elements when it is not cut so. */
    static #cut(list, html) {
        let at = html.indexOf(ROW_START);
        if (at >= 0) {
            const pieces = [];
            while (at >= 0) {
                const next = html.indexOf(ROW_START, at + ROW_START.length);
                pieces.push(next < 0 ? html.slice(at) : html.slice(at, next));
                at = next;
            }
            return pieces;
        }
        const template = list.ownerDocument.createElement("template");
        template.innerHTML = html;
        return [...template.content.children];
    }

    /** A row as an element, parsed from its HTML the first time it is wanted. */
    static #element(list, state, index) {
        const row = state.rows[index];
        if (typeof row !== "string") return row;
        const template = list.ownerDocument.createElement("template");
        template.innerHTML = row;
        state.rows[index] = template.content.firstElementChild;
        return state.rows[index];
    }

    /** Takes a row off the page, if it is there. */
    static #detach(row) {
        if (typeof row !== "string") row?.remove();
    }

    /** Draws the list again when it scrolls or changes size, at most once a frame. */
    static #watch(list, state) {
        const view = list.ownerDocument.defaultView;
        const later = () => {
            if (state.frame) return;
            const next = view?.requestAnimationFrame?.bind(view) ?? ((fn) => setTimeout(fn, 0));
            state.frame = next(() => {
                state.frame = 0;
                if (list.isConnected) this.#draw(list, state, list.scrollTop);
            });
        };
        list.addEventListener("scroll", later, { passive: true });
        if (view?.ResizeObserver) new view.ResizeObserver(later).observe(list);
    }

    /**
     * Puts the rows in view on the page (and `keep`, a row that must be there), leaving those
     * already there, then scrolls to `scrollTop`.
     */
    static #draw(list, state, scrollTop, keep = -1) {
        const count = state.rows.length;
        let first;
        let last;
        if (state.stride > 0 && list.clientHeight > 0) {
            first = Math.max(0, Math.floor(scrollTop / state.stride) - OVERSCAN);
            last = Math.min(count, Math.ceil((scrollTop + list.clientHeight) / state.stride) + OVERSCAN);
        } else {
            first = 0;
            last = Math.min(count, UNMEASURED);
        }
        if (keep >= 0 && (keep < first || keep >= last)) {
            first = Math.max(0, keep - OVERSCAN);
            last = Math.min(count, keep + OVERSCAN + 1);
        }
        this.#keepFocus(list, state, first, last);
        const drawn = state.last > state.first && typeof state.rows[state.first] !== "string" && state.rows[state.first].parentNode === list;
        if (first !== state.first || last !== state.last || !drawn) {
            for (let index = state.first; index < state.last; index++) if (!drawn || index < first || index >= last) this.#detach(state.rows[index]);
            // The rows that stay are left where they are (moving one would take its focus away);
            // the others go before and after them
            const overlap = drawn && Math.max(first, state.first) < Math.min(last, state.last);
            const keptFirst = overlap ? Math.max(first, state.first) : last;
            const keptLast = overlap ? Math.min(last, state.last) : last;
            const [top, bottom] = state.spacers;
            const before = overlap ? state.rows[keptFirst] : bottom.parentNode === list ? bottom : null;
            const after = overlap ? state.rows[keptLast - 1].nextSibling : before;
            const fragment = (from, to) => {
                const part = list.ownerDocument.createDocumentFragment();
                for (let index = from; index < to; index++) part.append(this.#element(list, state, index));
                return part;
            };
            list.insertBefore(fragment(first, Math.min(keptFirst, last)), before ?? (top.parentNode === list ? top.nextSibling : null));
            if (overlap) list.insertBefore(fragment(keptLast, last), after);
            state.first = first;
            state.last = last;
            if (!state.stride && this.#measure(state)) return this.#draw(list, state, scrollTop, keep);
            state.settle(list);
            // The row that had focus, back on the page while the list still holds it, takes it again
            if (state.focused?.isConnected && list.ownerDocument.activeElement === list) state.focused.focus({ preventScroll: true });
        }
        this.#pad(list, state);
        if (list.scrollTop !== scrollTop) list.scrollTop = scrollTop;
    }

    /**
     * A focused row about to leave the page (scrolled away with the wheel or Page Down) hands the
     * focus to the list, so the keys stay in it: on a body with nothing focused they would reach
     * the window (Foundry's canvas zooms on Page Down, and pans on the arrows). ListNav's keys then
     * act on that row.
     */
    static #keepFocus(list, state, first, last) {
        const active = list.ownerDocument.activeElement;
        const index = active && active !== list ? state.rows.indexOf(active.closest?.("[data-list-item]") ?? active) : -1;
        if (index < 0) return;
        state.focused = state.rows[index];
        if (index >= first && index < last) return;
        if (!list.hasAttribute("tabindex")) list.tabIndex = -1;
        list.focus({ preventScroll: true });
    }

    /** The height of a row with the gap after it, from the first two on the page; whether it could be measured. */
    static #measure(state) {
        const [a, b] = state.rows.slice(state.first, state.first + 2);
        if (typeof a === "string" || typeof b === "string" || !a?.isConnected || !b?.isConnected) return false;
        const stride = b.offsetTop - a.offsetTop;
        if (!(stride > 0)) return false;
        state.stride = stride;
        state.gap = Math.max(0, stride - a.offsetHeight);
        return true;
    }

    /** A spacer standing in for rows not on the page (see #pad). */
    static #spacer(list) {
        const spacer = list.ownerDocument.createElement("div");
        spacer.setAttribute("aria-hidden", "true");
        spacer.className = "fwmb-list-spacer";
        return spacer;
    }

    /**
     * The spacers above and below the rows on the page, as tall as the rows they stand in for. The
     * list's gap falls between a spacer and its neighbour as between rows, so each is a gap short.
     */
    static #pad(list, state) {
        const [top, bottom] = state.spacers;
        const above = state.stride * state.first - state.gap;
        const below = state.stride * (state.rows.length - state.last) - state.gap;
        if (state.first > 0 && above > 0) {
            top.style.height = `${above}px`;
            if (top.parentNode !== list) list.insertBefore(top, list.firstChild);
        } else top.remove();
        if (state.last < state.rows.length && below > 0) {
            bottom.style.height = `${below}px`;
            if (bottom.parentNode !== list || bottom !== list.lastChild) list.append(bottom);
        } else bottom.remove();
    }
}
