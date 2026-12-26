/**
 * Draws the studio's regions (the toolbar, the context panel, the map and the edit toolbar) from
 * their Handlebars templates, and routes clicks on [data-action] elements to the studio's action
 * handlers. It takes over the two jobs a Foundry ApplicationV2 window did for each of its parts,
 * so the same studio can run inside a Foundry window or straight in a web page.
 *
 * Each region's template renders one root element, which becomes the region's element: the
 * region's classes are added to it, as ApplicationV2 added a part's classes to its root. A region
 * is drawn into a placeholder the first time and updated in place after that: the newly rendered
 * HTML is compared with what is on the page and only the differences are applied (idiomorph). The
 * elements themselves persist, so focus, the caret, a value half-typed into a field and scroll
 * positions all survive a redraw, where replacing the region's HTML would lose them. Two
 * consequences for the code around it:
 *
 * - Listeners belong on the root (delegated), not on elements inside a region. A redraw keeps an
 *   element only while it still matches; a listener bound directly to one can be lost when the
 *   template's structure changes, or duplicated if it is bound again after each redraw.
 * - Anything a template does not write (a class or attribute set from code) is removed when its
 *   region is redrawn, exactly as a fresh render would. Elements marked data-morph-ignore (the
 *   map canvas) are never touched.
 *
 * Redraws are queued and merged: however many times render() is called in one task, the
 * templates run once per region and the page is updated once, in a microtask, with every region
 * asked for. Callers need not order or batch their calls.
 *
 * The view also keeps every slider inside the root (the studio's and any dialogue's drawn inside
 * it) in step with its value display and filled track, and returns a slider carrying data-default
 * to that value on double-click (see RangeDisplay).
 *
 * Nothing here touches the host's globals: the template renderer and the context builder are
 * passed in.
 */
import { Idiomorph } from "../../vendor/idiomorph/idiomorph.esm.js";
import { RangeCurve } from "../kernel/util/RangeCurve.js";
import { RangeDisplay } from "../kernel/util/RangeDisplay.js";
import { ListWindow } from "./ListWindow.js";
import { StudioHold } from "./StudioHold.js";
import { nameFilePickers } from "./aria.js";

/** Elements carrying this attribute are never changed or removed by a redraw. */
const MORPH_IGNORE_ATTRIBUTE = "data-morph-ignore";

/**
 * A list whose rows are drawn by version (see ListQuery): its template draws it empty, naming its
 * rows (data-list-rows) and their version; the rows are put in from listRows only when the version
 * changes, and left alone otherwise.
 */
const LIST_VERSION_ATTRIBUTE = "data-list-version";
const LIST_ROWS_ATTRIBUTE = "data-list-rows";

/** Marks a region's element (and its placeholder before the first draw) with the region's id. */
const REGION_ATTRIBUTE = "data-region";

/**
 * @typedef {object} RegionSpec
 * @property {string} template - The template that draws the region (one root element).
 * @property {string[]} [classes] - Classes added to the region's root element.
 * @property {boolean} [once] - Drawn on the first render only (the map: its canvas is never rebuilt).
 * @property {string} [slot] - Where to create the region's placeholder when it has none yet: a
 *     selector within the root, whose element gets the placeholder as its first child. Without a
 *     slot the placeholder must already be in the root (`[data-region="<id>"]`).
 */

export class StudioView {
    /** @type {HTMLElement} */
    #root;

    /** @type {Record<string, RegionSpec>} */
    #regions;

    /** @type {(path: string, context: object) => Promise<string>} */
    #renderTemplate;

    /** @type {(regionId: string) => Promise<object> | object} */
    #buildContext;

    /** @type {Record<string, (event: Event, target: HTMLElement) => unknown>} */
    #actions;

    /** The object the action handlers run as. */
    #controller;

    /** @type {(error: unknown, action: string) => void} */
    #onError;

    /** @type {(regions: string[]) => void} */
    #afterRender;

    /** Regions asked for since the last flush, or null when none is queued. */
    #pending = null;

    /** Resolves when the queued flush has run; every render() call that joined it gets this. */
    #flushed = null;
    /** The last redraw asked for, which the next waits on (see render). */
    #drawing = Promise.resolve();

    /** Regions drawn at least once. */
    #drawn = new Set();

    /** @type {(list: string) => string} */
    #listRows;

    /** @type {(list: HTMLElement) => void} */
    #settleList;

    /** The version of the rows each versioned list on the page holds. */
    #listVersions = new WeakMap();

    #destroyed = false;

    /** Holds the studio while work reads its map (see StudioHold). */
    #hold;

    /**
     * @param {object} options
     * @param {HTMLElement} options.root - The element the regions live in; also where clicks are listened for.
     * @param {Record<string, RegionSpec>} options.regions - By region id, in drawing order.
     * @param {(path: string, context: object) => Promise<string>} options.renderTemplate
     * @param {(regionId: string) => Promise<object> | object} options.buildContext
     * @param {Record<string, Function>} options.actions - data-action name → handler `(event, target)`.
     * @param {object} options.controller - `this` for the handlers.
     * @param {(regions: string[]) => void} [options.afterRender] - Runs after each redraw with the
     *     regions that were drawn, for updates made straight to the page.
     * @param {(list: string) => string} [options.listRows] - The HTML of a versioned list's rows, by
     *     the name its data-list-rows gives.
     * @param {(list: HTMLElement) => void} [options.settleList] - Marks a versioned list's rows just
     *     scrolled onto the page as afterRender marks those already there (see ListWindow).
     * @param {(error: unknown, action: string) => void} [options.onError] - Told an error an action
     *     handler threw or rejected with, so no press fails in silence. Without it the error is the page's.
     */
    constructor({ root, regions, renderTemplate, buildContext, actions, controller, afterRender = () => {}, listRows = () => "", settleList = () => {}, onError = null }) {
        this.#root = root;
        this.#regions = regions;
        this.#renderTemplate = renderTemplate;
        this.#buildContext = buildContext;
        this.#actions = actions;
        this.#controller = controller;
        this.#afterRender = afterRender;
        this.#listRows = listRows;
        this.#settleList = settleList;
        this.#onError = onError;

        this.#hold = new StudioHold(root);
        root.addEventListener("click", this.#onClick);
        root.addEventListener("input", this.#onSliderInput);
        root.addEventListener("dblclick", this.#onSliderDoubleClick);
    }

    /** The element the regions live in. */
    get root() {
        return this.#root;
    }

    /**
     * Holds the studio while work reads its map, or ends the hold (see StudioHold): every control
     * that would change the map or what it shows waits, with `reason` as its tooltip, except the
     * actions `allowed`.
     * @param {{reason: string, allowed?: Iterable<string>}|null} hold
     */
    hold(hold) {
        if (!this.#destroyed) this.#hold.set(hold);
    }

    /** Whether the studio is held (see hold). */
    get held() {
        return this.#hold.held;
    }

    /**
     * Asks for regions to be redrawn. Calls made in the same task are merged into one redraw.
     *
     * @param {string[]} [regions] - Region ids; every region when omitted.
     * @returns {Promise<void>} Resolves once the page has been updated.
     */
    render(regions = Object.keys(this.#regions)) {
        if (this.#destroyed) return Promise.resolve();
        if (!this.#pending) {
            this.#pending = new Set();
            // After the redraw under way, if any: each builds its contexts when it starts, so one
            // started later never lands before (and under) one started earlier
            this.#flushed = this.#drawing.catch(() => {}).then(() => this.#flush());
            this.#drawing = this.#flushed;
        }
        for (const id of regions) {
            if (!this.#regions[id]) throw new Error(`StudioView: unknown region "${id}"`);
            this.#pending.add(id);
        }
        return this.#flushed;
    }

    /** Resolves once every redraw asked for so far has landed (or failed). */
    get settled() {
        return this.#drawing.catch(() => {});
    }

    /** Draws every queued region, in the order the regions were declared. */
    async #flush() {
        const queued = this.#pending;
        this.#pending = null;
        this.#flushed = null;
        if (this.#destroyed) return;

        const ids = Object.keys(this.#regions).filter((id) => queued.has(id) && !(this.#regions[id].once && this.#drawn.has(id)));

        // Every template is rendered before the page changes, so it changes in one go
        const rendered = await Promise.all(ids.map(async (id) => ({ id, html: await this.#renderTemplate(this.#regions[id].template, await this.#buildContext(id)) })));
        if (this.#destroyed) return;

        // Regions are placed in order, so a region whose slot is inside another (the edit toolbar
        // in the map) finds it once that region has been drawn
        for (const { id, html } of rendered) this.#place(id, html);
        this.#drawn = new Set([...this.#drawn, ...ids]);

        RangeDisplay.syncAllFills(this.#root);
        nameFilePickers(this.#root);
        this.#afterRender(ids);
    }

    /** Puts a region's newly rendered HTML on the page: into its placeholder, or over its current element. */
    #place(id, html) {
        const current = this.#regionElement(id);
        if (!current) throw new Error(`StudioView: nowhere to draw region "${id}"`);

        const next = this.#toRegionElement(id, html);
        Idiomorph.morph(current, next, {
            morphStyle: "outerHTML",
            // A value being typed (or a slider being dragged) is the newest value; the one the
            // template rendered a moment earlier would overwrite it. Idiomorph keeps the focused
            // element's children as well as its value (a textarea's text is a child), so this is
            // asked for only while a field has focus: a focused button (a toggle just clicked) must
            // still have its icon redrawn.
            ignoreActiveValue: StudioView.#isField(current.ownerDocument.activeElement),
            callbacks: {
                beforeNodeMorphed: (oldNode, newNode) => StudioView.#allowMorph(oldNode, newNode),
                beforeNodeRemoved: (oldNode) => !StudioView.#isIgnored(oldNode),
            },
        });
        this.#fillLists(this.#regionElement(id));
    }

    /**
     * Puts their rows into the region's versioned lists whose version has changed (or that are new
     * on the page), in one go: comparing thousands of rows one by one would take seconds. Only the
     * rows in view are on the page (see ListWindow). A list keeps its scroll position, and the row
     * that had focus gets it back.
     */
    #fillLists(region) {
        for (const list of region.querySelectorAll(`[${LIST_VERSION_ATTRIBUTE}]`)) {
            const version = list.getAttribute(LIST_VERSION_ATTRIBUTE);
            if (this.#listVersions.get(list) === version) continue;
            const focused = list.ownerDocument.activeElement;
            const focusedId = list.contains(focused) ? focused.closest("[data-id]")?.dataset.id : null;
            ListWindow.fill(list, this.#listRows(list.getAttribute(LIST_ROWS_ATTRIBUTE)) ?? "", this.#settleList);
            if (focusedId) {
                const row = ListWindow.find(list, focusedId);
                if (row && !row.isConnected) ListWindow.reveal(list, row);
                row?.focus({ preventScroll: true });
            }
            this.#listVersions.set(list, version);
        }
    }

    /** The region's element, or its placeholder, creating the placeholder in its slot if needed. */
    #regionElement(id) {
        const existing = this.#root.querySelector(`[${REGION_ATTRIBUTE}="${id}"]`);
        if (existing) return existing;

        const slot = this.#regions[id].slot ? this.#root.querySelector(this.#regions[id].slot) : null;
        if (!slot) return null;
        const placeholder = slot.ownerDocument.createElement("div");
        placeholder.setAttribute(REGION_ATTRIBUTE, id);
        slot.prepend(placeholder);
        return placeholder;
    }

    /** Parses a region's HTML and marks its root element as the region (id and classes). */
    #toRegionElement(id, html) {
        const template = this.#root.ownerDocument.createElement("template");
        template.innerHTML = html.trim();
        const element = template.content.firstElementChild;
        if (!element || template.content.childElementCount !== 1) throw new Error(`StudioView: region "${id}" must render exactly one root element`);

        element.setAttribute(REGION_ATTRIBUTE, id);
        element.classList.add(...(this.#regions[id].classes ?? []));
        return element;
    }

    /** Whether an element holds a value the user may be editing (see #place). */
    static #isField(element) {
        return !!element && ["input", "textarea", "select"].includes(element.localName);
    }

    static #isIgnored(node) {
        return node.nodeType === Node.ELEMENT_NODE && node.hasAttribute(MORPH_IGNORE_ATTRIBUTE);
    }

    /**
     * Whether idiomorph may update an element itself. Ignored elements are left alone. A custom
     * element (a name with a hyphen, such as Foundry's <file-picker>) builds its own children when
     * it is added to the page, which the template never writes, so morphing its children would
     * strip them: only its attributes are brought up to date, and its value through its property
     * (custom inputs read the value attribute once, when they are created).
     */
    static #allowMorph(oldNode, newNode) {
        if (StudioView.#isIgnored(oldNode)) return false;
        if (StudioView.#isVersionedList(oldNode, newNode)) return StudioView.#morphList(oldNode, newNode);
        if (oldNode.nodeType !== Node.ELEMENT_NODE || !oldNode.localName.includes("-")) return true;
        StudioView.#syncCustomElement(oldNode, newNode);
        return false;
    }

    /** Whether both elements are a list drawn by version (data-list-version; see ListQuery). */
    static #isVersionedList(oldNode, newNode) {
        return oldNode.nodeType === Node.ELEMENT_NODE && oldNode.hasAttribute(LIST_VERSION_ATTRIBUTE) && newNode.nodeType === Node.ELEMENT_NODE && newNode.hasAttribute(LIST_VERSION_ATTRIBUTE);
    }

    /** A versioned list's own attributes are brought up to date; its rows are #fillLists' to change. */
    static #morphList(oldList, newList) {
        StudioView.#syncAttributes(oldList, newList);
        return false;
    }

    static #syncAttributes(oldElement, newElement) {
        for (const { name, value } of [...newElement.attributes]) if (oldElement.getAttribute(name) !== value) oldElement.setAttribute(name, value);
        for (const { name } of [...oldElement.attributes]) if (!newElement.hasAttribute(name) && name !== REGION_ATTRIBUTE) oldElement.removeAttribute(name);
    }

    static #syncCustomElement(oldElement, newElement) {
        for (const { name, value } of [...newElement.attributes]) {
            if (oldElement.getAttribute(name) === value) continue;
            oldElement.setAttribute(name, value);
            if (name === "value" && "value" in oldElement) oldElement.value = value;
        }
        for (const { name } of [...oldElement.attributes]) {
            if (!newElement.hasAttribute(name) && name !== REGION_ATTRIBUTE) oldElement.removeAttribute(name);
        }
    }

    /**
     * Action dispatch, as ApplicationV2 did it: the nearest [data-action] ancestor of a click names
     * the handler, which is called with the event and that element. The browser's own handling of
     * the click goes ahead (a checkbox still ticks). Clicks inside a dialogue drawn in the root are
     * left to the dialogue.
     */
    #onClick = (event) => {
        const target = event.target.closest?.("[data-action]");
        if (!target || !this.#root.contains(target) || target.closest("dialog")) return;
        this.act(event, target);
    };

    /**
     * Runs the studio's own action an element names, as a click on it in the studio does. For a
     * dialogue whose content carries the studio's actions (the notice block in the inspector), as
     * the studio leaves clicks inside dialogues to them.
     * @param {Event} event
     * @param {HTMLElement} target - The [data-action] element.
     */
    act(event, target) {
        if (this.#hold.refuses(target.dataset.action)) return;
        const { action } = target.dataset;
        const handler = this.#actions[action];
        if (!handler) return;
        if (!this.#onError) {
            handler.call(this.#controller, event, target);
            return;
        }
        try {
            const done = handler.call(this.#controller, event, target);
            if (typeof done?.catch === "function") done.catch((error) => this.#onError(error, action));
        } catch (error) {
            this.#onError(error, action);
        }
    }

    /** Keeps a slider's value display and filled track in step as it moves. */
    #onSliderInput = (event) => {
        if (StudioView.#isRange(event.target)) RangeDisplay.sync(event.target);
    };

    /**
     * Returns a slider carrying data-default to that value. The input event it sends updates the
     * display and track (above) and reaches whatever listens for changes, as a drag would; the
     * change event that follows commits it, as letting go of a drag would (fields that save only
     * when let go, such as the Generate panel's). Sliders without data-default are left to the
     * studio. A curved or measured slider's data-default is its stored value (see RangeCurve.put).
     */
    #onSliderDoubleClick = (event) => {
        const target = event.target;
        if (!StudioView.#isRange(target)) return;
        if (target.dataset.default === undefined || RangeCurve.read(target) === target.dataset.default) return;
        RangeCurve.put(target, target.dataset.default);
        // The slider's own page's events (a popped-out window has its own)
        const PageEvent = target.ownerDocument.defaultView?.Event ?? Event;
        target.dispatchEvent(new PageEvent("input", { bubbles: true }));
        target.dispatchEvent(new PageEvent("change", { bubbles: true }));
    };

    static #isRange(element) {
        return element?.localName === "input" && element.type === "range";
    }

    /** Stops listening and drops any queued redraw. */
    destroy() {
        this.#destroyed = true;
        this.#hold.destroy();
        this.#root.removeEventListener("click", this.#onClick);
        this.#root.removeEventListener("input", this.#onSliderInput);
        this.#root.removeEventListener("dblclick", this.#onSliderDoubleClick);
    }
}
