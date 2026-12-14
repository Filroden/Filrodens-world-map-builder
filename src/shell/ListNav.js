import { ListWindow } from "./ListWindow.js";

/**
 * The keys of the panel's lists (a `[data-list-nav]` listbox of `[data-list-item]` rows, and the
 * Regions lists, which use the same marks): each list is one tab stop, Up and Down move through its
 * rows (and its add row), Page Up and Page Down a list's height, Home and End go to the first and last, Enter opens the row (as a click
 * does: its inspector or its dialogue). Moving never opens anything, so the reader can arrow
 * through a list and open what they want. A row's own controls (visibility, Zoom to, its menu…) keep
 * their own tab stops, so Tab goes from the list's row through its controls to the next list.
 *
 * Every key the lists take stops there: in Foundry the window's keys would otherwise pan the scene
 * behind the studio (see MapStudio's keydown).
 */
export class ListNav {
    /** The rows and add buttons of a list on the page, in order. */
    static items(list) {
        return [...list.querySelectorAll("[data-list-item]")];
    }

    /**
     * A list's rows by index, and how many: a windowed list's every row, on the page or not (see
     * ListWindow), else the items on the page.
     * @returns {{count: number, at: (index: number) => Element|null, indexOf: (item: Element) => number}}
     */
    static #rowsOf(list) {
        const count = ListWindow.count(list);
        if (count !== null) return { count, at: (index) => ListWindow.rowAt(list, index), indexOf: (item) => ListWindow.indexOf(list, item) };
        const items = this.items(list);
        return { count: items.length, at: (index) => items[index] ?? null, indexOf: (item) => items.indexOf(item) };
    }

    /**
     * After a redraw: each list has one tab stop among its rows (the row the template marked, else
     * its selected row, else its first). A windowed list's stop is among the rows on the page.
     * @param {ParentNode} root - Where the lists are, or one list.
     */
    static settle(root) {
        const lists = root.matches?.("[data-list-nav]") ? [root] : root.querySelectorAll("[data-list-nav]");
        for (const list of lists) {
            const items = [...list.querySelectorAll("[data-list-item]")];
            if (!items.length) continue;
            const stops = items.filter((item) => item.getAttribute("tabindex") === "0");
            // A windowed list may bring back a row that was its stop before: one stop is kept
            const kept = stops.find((item) => item === list.ownerDocument.activeElement) ?? stops[0];
            for (const extra of stops) if (extra !== kept) extra.tabIndex = -1;
            if (!stops.length) {
                const stop = items.find((item) => item.getAttribute("aria-selected") === "true") ?? items[0];
                for (const item of items) item.tabIndex = item === stop ? 0 : -1;
            }
        }
    }

    /**
     * A key on a list's row. Returns whether it was the list's, so the studio leaves it alone.
     * @param {KeyboardEvent} event
     * @returns {boolean}
     */
    static handleKey(event) {
        if (event.altKey || event.ctrlKey || event.metaKey) return false;
        // A windowed list holds the focus itself while its focused row is scrolled out of view
        // (see ListWindow): the keys act on that row, brought back first
        const held = ListWindow.focused(event.target);
        if (held) ListWindow.reveal(event.target, held);
        const item = held ?? event.target;
        if (!item?.matches?.("[data-list-item]")) return false;
        const list = item.closest("[data-list-nav], .fwmb-region-list");
        if (!list) return false;
        const rows = this.#rowsOf(list);
        const index = rows.indexOf(item);
        const moveTo = (to) => {
            const row = rows.at(to);
            if (row?.matches?.("[data-list-item]")) this.moveTo(list, row);
        };
        switch (event.key) {
            case "ArrowDown":
                if (index < rows.count - 1) moveTo(index + 1);
                return true;
            case "ArrowUp":
                if (index > 0) moveTo(index - 1);
                return true;
            case "PageDown":
                moveTo(Math.min(rows.count - 1, index + this.#page(list, item)));
                return true;
            case "PageUp":
                moveTo(Math.max(0, index - this.#page(list, item)));
                return true;
            case "Home":
                moveTo(0);
                return true;
            case "End":
                moveTo(rows.count - 1);
                return true;
            case "Enter":
                // An add button is a button: the browser presses it
                if (item.localName === "button") return false;
                item.click();
                return true;
            default:
                return false;
        }
    }

    /** How many rows Page Up and Page Down move: one fewer than the list shows, at least one. */
    static #page(list, item) {
        const height = ListWindow.rowHeight(list) || item.offsetHeight;
        return height > 0 ? Math.max(1, Math.floor(list.clientHeight / height) - 1) : 10;
    }

    /** Makes an item its list's tab stop and focuses it. */
    static moveTo(list, item) {
        if (!item.isConnected) ListWindow.reveal(list, item);
        for (const other of list.querySelectorAll('[data-list-item][tabindex="0"]')) if (other !== item) other.tabIndex = -1;
        item.tabIndex = 0;
        item.focus();
        item.scrollIntoView?.({ block: "nearest" });
    }
}
