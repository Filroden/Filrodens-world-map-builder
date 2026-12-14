/**
 * A dialogue drawn inside the studio: a <dialog> element appended to a host element (the studio's
 * root), in one of two placements:
 *
 * - "modal": centred over a scrim that covers the studio, so nothing behind it can be used until
 *   the dialogue is closed.
 * - "docked": a panel along the end edge of the studio, with no scrim, so the map and the rest of
 *   the studio stay usable while it is open.
 *
 * The <dialog> is opened with show(), never showModal(). showModal() moves the dialogue into the
 * browser's top layer, above everything else on the page: in Foundry that includes the tooltip
 * element, other windows and the notification area, so tooltips inside the dialogue would not
 * appear and no other window could be raised above it. With show(), the dialogue stays inside the
 * studio's own element and stacks with the window it belongs to; the modal placement supplies its
 * own scrim, and focus is kept inside the dialogue by hand (both of which the top layer would have
 * done).
 *
 * The dialogue's content is wrapped in a <form>, which the buttons' callbacks read from. A button
 * press resolves open()'s promise with the button's callback result (its action when it has no
 * callback); closing the dialogue any other way (Escape, the close control, or the host going away)
 * resolves it with the `dismissed` value.
 *
 * Buttons are drawn in the order given. By convention the negative choices come first and the
 * positive one last, so in a left-to-right language it sits on the right; the button row follows
 * the text direction, so a right-to-left language mirrors it.
 *
 * A modal dialogue opens centred (by CSS) and can be moved by dragging its header, within the
 * host. The first move or resize fixes its position as an offset in the host, so from then on a
 * resize grows the dialogue from its fixed corner with the pointer, instead of around its centre.
 *
 * A docked dialogue (the inspector, see Inspector) is part of the studio rather than in front of
 * it: Tab moves through it and on to the rest of the studio as the page's own order has it,
 * instead of being kept inside, and it can be given a header that names what it shows (a swatch
 * and a kind beside the title), updated while it is open. `Overlay.show()` returns the open
 * dialogue itself, for a caller that keeps it open and updates it; `Overlay.open()` returns only
 * the promise of how it closed.
 */

import { nameFilePickers } from "./aria.js";

/** What Tab moves between: the controls a keyboard user can reach. */
const FOCUSABLE = 'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/** Single-line fields in which Enter confirms the dialogue (as it submits a form in a page). */
const ENTER_SUBMITS = new Set(["text", "number", "search", "email", "url", "tel", "password"]);

/** How near a bottom corner (in pixels) a press counts as taking hold of the resize handle. */
const RESIZE_CORNER = 18;

/** The space (in pixels) a placed dialogue leaves below itself when it can, as the CSS does. */
const EDGE_GAP = 16;

/** The dialogues open in each host, so they can all be dismissed when the host goes away. */
const openByHost = new WeakMap();

/** Gives each dialogue's title a unique id for aria-labelledby. */
let titleCount = 0;

/**
 * @typedef {object} OverlayButton
 * @property {string} action - Identifies the button; open() resolves with it when there is no callback.
 * @property {string} label - The button's text (already localised).
 * @property {string} [icon] - An icon class shown before the label.
 * @property {boolean} [default] - The button Enter presses; also styled as the primary button.
 * @property {"positive"|"caution"|"negative"} [tone] - What the button does, which picks its colour:
 *     positive goes ahead, negative gives something up (No, Cancel, Discard), and caution steps
 *     back without losing anything when a negative choice sits beside it. Without one, the button
 *     takes the accent colour.
 * @property {(form: HTMLFormElement, overlay: Overlay) => unknown} [callback] - Reads the result from the dialogue's form.
 * @property {boolean} [stays] - Pressing the button runs its callback and leaves the dialogue open
 *     (the export's Export image, which draws in the dialogue and closes it when done).
 * @property {boolean} [start] - In a split footer, the button sits at the start (Cancel).
 * @property {boolean} [primary] - In a split footer, the primary without being the default (a
 *     confirmation's non-destructive action, whose default stays Cancel).
 */

export class Overlay {
    /**
     * Opens a dialogue in `host`.
     *
     * @param {object} options
     * @param {HTMLElement} options.host - The element the dialogue is drawn in (the studio's root).
     * @param {"modal" | "docked"} [options.placement]
     * @param {string} options.title - The heading (already localised).
     * @param {string} [options.icon] - An icon class shown before the title.
     * @param {string | HTMLElement} options.content - The body: HTML or an element.
     * @param {OverlayButton[]} [options.buttons]
     * @param {string[]} [options.classes] - Classes added to the <dialog> element.
     * @param {boolean} [options.resizable] - Whether the dialogue can be resized by its corner.
     * @param {string} [options.closeLabel] - The close control's accessible name.
     * @param {unknown} [options.dismissed] - What closing without a button resolves with.
     * @param {(element: HTMLDialogElement) => void} [options.onRender] - Runs once the dialogue is in the page.
     * @param {{swatch?: string|null, subtitle?: string|null, mark?: {kind: string, icon: string, label: string, tooltip?: string}|null}} [options.header] - A swatch before the
     *     title, a line naming what the dialogue shows after it, and a state mark after that (the inspector's header).
     * @param {"field" | "dialogue" | "none"} [options.focus] - Where focus goes on opening: the first
     *     field (the default), the dialogue itself, so a key pressed next types into nothing, or
     *     nowhere: it stays where it was (a docked dialogue opened by work on the map).
     * @param {"split"} [options.footer] - Board N1's footer: the buttons marked `start` (Cancel) at
     *     the start with any start line after them, the rest at the end, each as wide as its label.
     * @param {string} [options.footerStart] - A line of text at the footer's start (an estimate).
     * @returns {Promise<unknown>}
     */
    static open(options) {
        return Overlay.show(options).closed;
    }

    /**
     * Opens a dialogue as open() does, returning the dialogue itself; its `closed` promise resolves
     * as open()'s would.
     *
     * @param {object} options - As for open().
     * @returns {Overlay}
     */
    static show(options) {
        let resolve;
        const closed = new Promise((done) => (resolve = done));
        const overlay = new Overlay(options, resolve);
        overlay.closed = closed;
        overlay.#show(options.onRender, options.focus);
        return overlay;
    }

    /** Resolves with how the dialogue closed (see open()). Set by show(). */
    closed = null;

    /**
     * Closes every dialogue open in `host` (or only those in one placement), each resolving with its
     * `dismissed` value. For a host that is about to go away, so no caller is left waiting on a
     * dialogue that has gone with it, and for an editor that is only ever open once (a docked
     * editor replacing the one before).
     *
     * @param {HTMLElement} host
     * @param {"modal" | "docked" | null} [placement] - Only dialogues in this placement; null for all.
     */
    static dismissAll(host, placement = null) {
        for (const overlay of [...(openByHost.get(host) ?? [])]) {
            if (!placement || overlay.#placement === placement) overlay.dismiss();
        }
    }

    #host;
    #placement;
    #buttons;
    #dismissed;
    #resolve;
    #dialog;
    #scrim = null;
    #previousFocus = null;

    /** Whether the dialogue has been moved or resized, so its position is fixed (see #place). */
    #placed = false;

    /** Keeps a placed dialogue inside the host when the host changes size. */
    #hostObserver = null;

    #footer;
    #footerStart;

    constructor({ host, placement = "modal", title, icon, content, buttons = [], classes = [], resizable = false, closeLabel = "Close", dismissed = null, header = null, footer = null, footerStart = null }, resolve) {
        this.#host = host;
        this.#placement = placement;
        this.#buttons = buttons;
        this.#dismissed = dismissed;
        this.#resolve = resolve;
        this.#footer = footer;
        this.#footerStart = footerStart;
        this.#dialog = this.#build({ title, icon, content, classes, resizable, closeLabel });
        this.#adoptStartItem();
        if (header) this.setHeader({ title, ...header });
    }

    /** The dialogue's form (its body), which holds the content. */
    get body() {
        return this.#dialog.querySelector(".fwmb-overlay-body");
    }

    /**
     * Updates the header: the title, the swatch and the line after the title that name what the
     * dialogue shows, and a state mark after them (an inspected pin's Entered). A part left out
     * keeps what it shows; null removes it.
     *
     * `standIn` marks the title as a stand-in for a name the thing has not got (an unnamed route's
     * kind and ends, FA5c), drawn muted.
     *
     * @param {{title?: string, standIn?: boolean, swatch?: string|null, subtitle?: string|null, mark?: {kind: string, icon: string, label: string, tooltip?: string}|null}} parts
     */
    setHeader({ title, standIn, swatch, subtitle, mark }) {
        const header = this.#dialog.querySelector(".fwmb-overlay-header");
        const heading = header.querySelector("h2");
        const doc = this.#host.ownerDocument;
        if (title !== undefined) heading.textContent = title ?? "";
        if (title !== undefined || standIn !== undefined) heading.classList.toggle("fwmb-name--stand-in", standIn === true);
        if (swatch !== undefined) {
            let chip = header.querySelector(".fwmb-chip-swatch");
            if (swatch && !chip) {
                chip = doc.createElement("span");
                chip.className = "fwmb-chip-swatch";
                chip.setAttribute("aria-hidden", "true");
                header.prepend(chip);
            }
            if (swatch) chip.style.setProperty("--swatch", swatch);
            else chip?.remove();
        }
        if (subtitle !== undefined) {
            let line = header.querySelector(".fwmb-kind");
            if (subtitle && !line) {
                line = doc.createElement("span");
                line.className = "fwmb-kind";
                heading.after(line);
            }
            if (subtitle) {
                line.textContent = subtitle;
                // The line is cut short with an ellipsis in a narrow inspector, so it carries itself in full
                line.title = subtitle;
            } else line?.remove();
        }
        if (mark !== undefined) {
            header.querySelector(".fwmb-overlay-mark")?.remove();
            if (mark) {
                const badge = doc.createElement("span");
                badge.className = `fwmb-state-mark fwmb-state-mark--${mark.kind} fwmb-overlay-mark`;
                if (mark.tooltip) badge.dataset.tooltip = mark.tooltip;
                const glyph = doc.createElement("span");
                glyph.className = `fwmb-icon fwmb-icon--${mark.icon}`;
                glyph.setAttribute("aria-hidden", "true");
                badge.append(glyph, doc.createTextNode(mark.label));
                header.querySelector(".fwmb-overlay-close").before(badge);
            }
        }
    }

    /** A footer button's element, by its action (null if there is none). */
    button(action) {
        return this.#dialog.querySelector(`.fwmb-overlay-footer [data-overlay-action="${CSS.escape(action)}"]`);
    }

    /** Sets the footer's start line (a split footer's estimate); empty hides it. */
    setFooterStart(text) {
        // Only the footer's own line: a start item adopted from the content is left as it is
        const line = this.#dialog.querySelector(".fwmb-overlay-footer > span.fwmb-start");
        if (!line) return;
        line.textContent = text ?? "";
        line.hidden = !text;
    }

    /** Closes the dialogue, resolving with `value` (a dialogue whose button stays open closes itself). */
    close(value) {
        this.#close(value);
    }

    /** The dialogue's element (null once it has closed). */
    get element() {
        return this.#dialog.isConnected ? this.#dialog : null;
    }

    #build({ title, icon, content, classes, resizable, closeLabel }) {
        const doc = this.#host.ownerDocument;
        const dialog = doc.createElement("dialog");
        dialog.classList.add("fwmb-overlay", `fwmb-overlay-${this.#placement}`, ...classes);
        if (resizable) dialog.classList.add("fwmb-overlay-resizable");

        const titleId = `fwmb-overlay-title-${++titleCount}`;
        dialog.setAttribute("aria-labelledby", titleId);
        dialog.append(this.#buildHeader(doc, titleId, title, icon, closeLabel), this.#buildBody(doc, content), this.#buildFooter(doc));
        return dialog;
    }

    #buildHeader(doc, titleId, title, icon, closeLabel) {
        const header = doc.createElement("header");
        header.className = "fwmb-overlay-header";
        if (icon) {
            const glyph = doc.createElement("i");
            glyph.className = icon;
            header.append(glyph);
        }

        const heading = doc.createElement("h2");
        heading.id = titleId;
        heading.textContent = title ?? "";

        const close = doc.createElement("button");
        close.type = "button";
        close.className = "fwmb-overlay-close";
        close.dataset.overlayAction = "close";
        close.setAttribute("aria-label", closeLabel);
        close.dataset.tooltip = closeLabel;
        close.innerHTML = '<i class="fwmb-icon fwmb-icon--cancel"></i>';

        header.append(heading, close);
        return header;
    }

    /**
     * The content, inside a form. The form is laid out by the module's own stylesheet alone (see
     * .fwmb-overlay-body): it carries none of Foundry's form classes, whose flex rules would size
     * the fields in ways the module's grid and stacked rows do not expect, so a dialogue looks the
     * same in Foundry and on the web. The body scrolls with the module's own scrollbar.
     */
    #buildBody(doc, content) {
        const form = doc.createElement("form");
        form.className = "fwmb-overlay-body fwmb-scrollable";
        form.method = "dialog";
        if (typeof content === "string") form.innerHTML = content;
        else if (content) form.append(content);
        // The body scrolls up and down only. It hides any sideways overflow, but focusing a field
        // that reaches past its edge still scrolls it sideways (hidden overflow can be scrolled by
        // script and by focus), which would cut off the start of every row; that scroll is undone.
        form.addEventListener("scroll", () => {
            if (form.scrollLeft !== 0) form.scrollLeft = 0;
        });
        return form;
    }

    /**
     * A split footer's start line is the content's own `.fwmb-start` when it has one (a setting such
     * as Ask each time, or Save world when it finishes), moved into the footer after the way out.
     */
    #adoptStartItem() {
        if (this.#footer !== "split") return;
        const item = this.#dialog.querySelector(".fwmb-overlay-body .fwmb-start");
        const line = this.#dialog.querySelector(".fwmb-overlay-footer > .fwmb-start");
        if (!item || !line) return;
        line.replaceWith(item);
    }

    #buildFooter(doc) {
        const footer = doc.createElement("footer");
        footer.className = "fwmb-overlay-footer";
        const split = this.#footer === "split";
        if (split) footer.classList.add("fwmb-overlay-footer--split");
        // In a split footer the start buttons (Cancel) come first, then the start line, then a gap
        // that pushes the rest to the end
        const ordered = split ? [...this.#buttons.filter((button) => button.start), "line", null, ...this.#buttons.filter((button) => !button.start)] : this.#buttons;
        for (const button of ordered) {
            if (button === "line") {
                const line = doc.createElement("span");
                line.className = "fwmb-start fwmb-hint";
                line.textContent = this.#footerStart ?? "";
                line.hidden = !this.#footerStart;
                footer.append(line);
                continue;
            }
            if (button === null) {
                const gap = doc.createElement("span");
                gap.className = "fwmb-overlay-gap";
                footer.append(gap);
                continue;
            }
            const element = doc.createElement("button");
            element.type = "button";
            element.className = "fwmb-btn";
            element.dataset.overlayAction = button.action;
            if (button.default) element.dataset.overlayDefault = "";
            if (this.#isPrimary(button, split)) element.classList.add("fwmb-btn--primary");
            const tone = this.#toneOf(button, split);
            if (tone) element.dataset.tone = tone;
            // In a split footer the way out (Cancel) is plain: no icon
            if (button.icon && !(split && button.start)) {
                const glyph = doc.createElement("i");
                glyph.className = button.icon;
                element.append(glyph);
            }
            element.append(doc.createTextNode(button.label));
            footer.append(element);
        }
        footer.hidden = this.#buttons.length === 0;
        return footer;
    }

    /**
     * Board N1's rule for a split footer (S0 step 8a; `claude/note-dialogue-style.md`): one primary,
     * the default (or a button marked `primary`) among those at the end; the way out at the start is
     * never primary, even when it is the default (Enter and the opening focus then go to it, which
     * keeps a destructive dialogue from acting on Enter).
     */
    #isPrimary(button, split) {
        if (!split) return !!button.default;
        return !button.start && !!(button.primary ?? button.default);
    }

    /**
     * Tones are v4's: in a split footer only a destructive action that is the dialogue's one action
     * keeps its negative tone (Delete, Discard), every other button is plain or the primary.
     */
    #toneOf(button, split) {
        if (!split) return button.tone ?? null;
        const end = this.#buttons.filter((candidate) => !candidate.start);
        return button.tone === "negative" && !button.start && end.length === 1 ? "negative" : null;
    }

    #show(onRender, focus = "field") {
        this.#previousFocus = this.#host.ownerDocument.activeElement;
        if (this.#placement === "modal") {
            this.#scrim = this.#host.ownerDocument.createElement("div");
            this.#scrim.className = "fwmb-overlay-scrim";
            this.#host.append(this.#scrim);
        }
        // A docked panel is a column of the studio's body, beside the map (the frame's world bar
        // runs above it); a modal one stands over the whole frame
        const column = this.#placement === "docked" ? this.#host.querySelector(":scope > .fwmb-studio-body") : null;
        (column ?? this.#host).append(this.#dialog);
        this.#dialog.addEventListener("click", this.#onClick);
        this.#dialog.addEventListener("keydown", this.#onKeydown);
        this.#dialog.addEventListener("submit", this.#onSubmit);
        if (this.#placement === "modal") this.#makeMovable();
        this.#dialog.show();

        if (!openByHost.has(this.#host)) openByHost.set(this.#host, new Set());
        openByHost.get(this.#host).add(this);

        nameFilePickers(this.#dialog);
        onRender?.(this.#dialog);
        if (focus === "none") {
            this.#dialog.tabIndex = -1;
            this.#previousFocus?.focus?.({ preventScroll: true });
        } else if (focus === "dialogue") {
            this.#dialog.tabIndex = -1;
            this.#dialog.focus();
        } else this.#focusFirst();
    }

    /** Focus goes to the first field, or failing that the default button (or the primary), then any control. */
    #focusFirst() {
        const field = this.#dialog.querySelector(".fwmb-overlay-body :is(input, select, textarea):not([disabled], [type='hidden'])");
        const footer = this.#dialog.querySelector(".fwmb-overlay-footer");
        const target = field ?? footer?.querySelector("[data-overlay-default]") ?? footer?.querySelector(".fwmb-btn--primary") ?? this.#dialog.querySelector(FOCUSABLE);
        target?.focus();
    }

    /** Lets the header move the dialogue, and a resize start from where the dialogue is. */
    #makeMovable() {
        this.#dialog.querySelector(".fwmb-overlay-header").addEventListener("pointerdown", this.#onHeaderPointerDown);
        this.#dialog.addEventListener("pointerdown", this.#onCornerPointerDown);
        const ResizeObserver = this.#host.ownerDocument.defaultView?.ResizeObserver;
        if (!ResizeObserver) return;
        this.#hostObserver = new ResizeObserver(() => {
            if (this.#placed) this.#moveTo(this.#dialog.offsetLeft, this.#dialog.offsetTop);
        });
        this.#hostObserver.observe(this.#host);
    }

    /** Fixes the dialogue where it is now, as an offset in the host, instead of centring it. */
    #place() {
        if (this.#placed) return;
        const box = this.#dialog.getBoundingClientRect();
        const host = this.#host.getBoundingClientRect();
        this.#placed = true;
        this.#dialog.classList.add("fwmb-overlay-placed");
        this.#moveTo(box.left - host.left - this.#host.clientLeft, box.top - host.top - this.#host.clientTop);
    }

    /**
     * Moves a placed dialogue to an offset in the host, kept inside the host. Its size is limited
     * to the space between there and the host's far edges (leaving a gap below where there is
     * room), but never below its current size, so moving it never squeezes it.
     */
    #moveTo(left, top) {
        const { offsetWidth: width, offsetHeight: height } = this.#dialog;
        const { clientWidth: hostWidth, clientHeight: hostHeight } = this.#host;
        const x = Math.min(Math.max(0, left), Math.max(0, hostWidth - width));
        const y = Math.min(Math.max(0, top), Math.max(0, hostHeight - height));
        Object.assign(this.#dialog.style, {
            left: `${x}px`,
            top: `${y}px`,
            maxWidth: `${hostWidth - x}px`,
            maxHeight: `${Math.min(hostHeight - y, Math.max(height, hostHeight - y - EDGE_GAP))}px`,
        });
    }

    /** Dragging the header (but not its close control) moves the dialogue with the pointer. */
    #onHeaderPointerDown = (event) => {
        if (event.button !== 0 || event.target.closest("button")) return;
        event.preventDefault();
        this.#place();

        const header = event.currentTarget;
        const start = { x: event.clientX, y: event.clientY, left: this.#dialog.offsetLeft, top: this.#dialog.offsetTop };
        const onMove = (move) => this.#moveTo(start.left + move.clientX - start.x, start.top + move.clientY - start.y);
        const onEnd = () => {
            header.removeEventListener("pointermove", onMove);
            header.removeEventListener("pointerup", onEnd);
            header.removeEventListener("pointercancel", onEnd);
        };
        header.setPointerCapture?.(event.pointerId);
        header.addEventListener("pointermove", onMove);
        header.addEventListener("pointerup", onEnd);
        header.addEventListener("pointercancel", onEnd);
    };

    /**
     * A press on a bottom corner of a resizable dialogue is the browser's resize handle taking
     * hold. The dialogue is placed first, so the resize moves only the corner being dragged.
     */
    #onCornerPointerDown = (event) => {
        if (this.#placed || !this.#dialog.classList.contains("fwmb-overlay-resizable")) return;
        const box = this.#dialog.getBoundingClientRect();
        const nearBottom = box.bottom - event.clientY <= RESIZE_CORNER;
        const nearSide = box.right - event.clientX <= RESIZE_CORNER || event.clientX - box.left <= RESIZE_CORNER;
        if (nearBottom && nearSide) this.#place();
    };

    #onClick = (event) => {
        const control = event.target.closest?.("[data-overlay-action]");
        if (!control || !this.#dialog.contains(control)) return;
        event.preventDefault();
        if (control.dataset.overlayAction === "close") this.dismiss();
        else this.#press(control.dataset.overlayAction);
    };

    /** A submit (Enter in a lone field) counts as the default button; the form never submits itself. */
    #onSubmit = (event) => {
        event.preventDefault();
        this.#pressDefault();
    };

    /**
     * Keys pressed in a modal dialogue belong to it, so none of them travel on to the page. In Foundry
     * this matters: its keybindings listen on the window and act on any key whose target is not a
     * text field (Tab cycles through tokens on the canvas, Escape closes the top window), and they
     * cancel the browser's own handling when they do. The studio's own shortcuts (undo and redo)
     * stay out of the dialogue too. The dialogue moves focus itself, so Tab works the same whatever
     * has focus and whatever else on the page listens for it.
     */
    #onKeydown = (event) => {
        // A docked dialogue is part of the studio, whose own key handling (which leaves alone keys
        // typed into a field, and keeps Tab from Foundry) takes the keys it does not use: Undo and
        // Redo work with focus in the inspector, as anywhere else in the studio
        if (this.#placement !== "docked" || event.key === "Escape") event.stopPropagation();
        if (event.key === "Escape") {
            event.preventDefault();
            this.dismiss();
        } else if (event.key === "Tab") {
            // A docked dialogue is part of the studio: Tab goes on past it in the page's order
            if (this.#placement === "docked") return;
            event.preventDefault();
            this.#moveFocus(event.shiftKey ? -1 : 1);
        } else if (event.key === "Enter" && Overlay.#enterSubmits(event.target)) {
            event.preventDefault();
            this.#pressDefault();
        }
    };

    static #enterSubmits(target) {
        return target?.localName === "input" && ENTER_SUBMITS.has(target.type);
    }

    /** Moves focus to the next (or, with step -1, previous) control, wrapping at either end. */
    #moveFocus(step) {
        const focusable = [...this.#dialog.querySelectorAll(FOCUSABLE)].filter((element) => !element.closest("[hidden]") && element.getClientRects().length > 0);
        if (focusable.length === 0) return;
        const current = focusable.indexOf(this.#host.ownerDocument.activeElement);
        // Nothing in the dialogue focused yet: Tab starts at the first control, Shift+Tab at the last
        let start = current;
        if (current === -1) start = step > 0 ? -1 : 0;
        focusable[(start + step + focusable.length) % focusable.length].focus();
    }

    #pressDefault() {
        const button = this.#buttons.find((candidate) => candidate.default) ?? this.#buttons[0];
        if (button) this.#press(button.action);
    }

    #press(action) {
        const button = this.#buttons.find((candidate) => candidate.action === action);
        if (!button) return;
        if (this.button(action)?.disabled) return;
        const form = this.#dialog.querySelector(".fwmb-overlay-body");
        if (button.stays) {
            button.callback?.(form, this);
            return;
        }
        this.#close(button.callback ? button.callback(form, this) : action);
    }

    /** Closes the dialogue as Escape would, resolving with its `dismissed` value. */
    dismiss() {
        this.#close(this.#dismissed);
    }

    /**
     * Focus goes to the host when the dialogue held it and what had it before has gone (the row of
     * an object an undo took away), so the studio's keys (another Ctrl+Z) still reach the studio
     * rather than the page.
     */
    #focusHost() {
        if (!this.#host.hasAttribute("tabindex")) this.#host.tabIndex = -1;
        this.#host.focus({ preventScroll: true });
    }

    /** Removes the dialogue (and its scrim), returns focus to where it was and resolves with `value`. */
    #close(value) {
        if (!this.#dialog.isConnected) return;
        const hadFocus = this.#dialog.contains(this.#dialog.ownerDocument.activeElement);
        this.#dialog.removeEventListener("click", this.#onClick);
        this.#dialog.removeEventListener("keydown", this.#onKeydown);
        this.#dialog.removeEventListener("submit", this.#onSubmit);
        this.#hostObserver?.disconnect();
        this.#dialog.close();
        this.#dialog.remove();
        this.#scrim?.remove();
        openByHost.get(this.#host)?.delete(this);

        // Focus goes back where it was only when it was in the dialogue (or has gone nowhere): a
        // docked dialogue opened without focus (the inspector, from a list's row) may close as the
        // reader moves on to another row, and taking focus back would undo that move
        const doc = this.#dialog.ownerDocument;
        const lost = !doc.activeElement || doc.activeElement === doc.body;
        if (hadFocus || lost) {
            if (this.#previousFocus?.isConnected && typeof this.#previousFocus.focus === "function") this.#previousFocus.focus();
            else if (hadFocus) this.#focusHost();
        }
        this.#resolve(value);
    }
}
