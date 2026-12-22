/**
 * Foundry VTT's implementation of the platform services (see ../index.js for what each provides).
 *
 * Every service reaches Foundry's globals inside its methods, never while this file loads, so
 * importing it on another host (or in a Node test that stubs only some globals) is harmless.
 */
import { FILRODENSWMB } from "../../config.js";
import { labelFontList } from "../../kernel/data/fonts.js";
import { createOverlayDialogs } from "../../shell/dialogs.js";
import * as store from "./store.js";
import { foundryAssets } from "./assets.js";
import { foundryWorldLocks } from "./worldLocks.js";

/** Offered when Foundry's font list is not available yet. */

const i18n = {
    localize: (key) => game.i18n.localize(key),
    format: (key, data) => game.i18n.format(key, data),
    /** Falls back to English while Foundry's localisation is still starting up. */
    get lang() {
        return game?.i18n?.lang || "en";
    },
};

/** The studio's dialogues are drawn inside the studio, the same in Foundry as on any other host. */
const dialogs = createOverlayDialogs({ localize: (key) => i18n.localize(key) });

/**
 * Notifications. The studio's messages are plain text, already localised and often holding a name
 * the user typed or a file brought in, so each is escaped and shown as text. Foundry would
 * otherwise treat the message as HTML (cleaned, but still markup), as the web host never does.
 */
const asText = (options) => ({ ...options, clean: false });
const notify = {
    info: (text, options) => ui.notifications.info(foundry.utils.escapeHTML(String(text)), asText(options)),
    warn: (text, options) => ui.notifications.warn(foundry.utils.escapeHTML(String(text)), asText(options)),
    error: (text, options) => ui.notifications.error(foundry.utils.escapeHTML(String(text)), asText(options)),
};

const utils = {
    randomID: () => foundry.utils.randomID(),
    deepClone: (value) => foundry.utils.deepClone(value),
    debounce: (fn, delay) => foundry.utils.debounce(fn, delay),
    mergeObject: (target, source, options) => foundry.utils.mergeObject(target, source, options),
    escapeHtml: (text) => Handlebars.escapeExpression(text),
    readForm: (form) => new foundry.applications.ux.FormDataExtended(form).object,
};

const templates = {
    render: (path, context) => foundry.applications.handlebars.renderTemplate(path, context),
};

const fonts = {
    // The vendored label fonts, then the world's own (Foundry's core fonts and any the world adds)
    list: () => labelFontList(CONFIG.fontFamilies ?? []),
};

/** The module's world settings, by the key under the module's namespace. */
const settings = {
    register: (key, config) => game.settings.register(FILRODENSWMB.ID, key, config),
    get: (key) => game.settings.get(FILRODENSWMB.ID, key),
    set: (key, value) => game.settings.set(FILRODENSWMB.ID, key, value),
};


const moduleInfo = {
    get version() {
        return game.modules.get(FILRODENSWMB.ID)?.version || "unknown";
    },
    host: "foundry",
    get hostVersion() {
        return game.version ?? "unknown";
    },
};

/**
 * Grids for the grid data export, from Foundry's own grid classes. FWMB only uses the odd-offset
 * hex variants (HEXODDR for "hexR", HEXODDQ for "hexC"), so `even` is always false; `columns`
 * selects flat-top, column-offset hexes ("hexC") over pointy-top, row-offset ones ("hexR").
 */
const grid = {
    create({ type, size }) {
        if (type === "square") return new foundry.grid.SquareGrid({ size });
        return new foundry.grid.HexagonalGrid({ size, columns: type === "hexC", even: false });
    },
};

/**
 * The studio's window. The window attaches itself when it mounts the studio (and detaches when it
 * closes), and the studio's title goes to whichever window is attached; saved map ids are shown
 * whole, since Foundry's are short.
 */
export const foundryFrame = {
    idLength: undefined,
    window: null,
    attach(application) {
        this.window = application;
        return () => {
            if (this.window === application) this.window = null;
        };
    },
    setTitle(text) {
        this.window?.setTitle(text);
    },
};

/**
 * Exporting a map to a Foundry scene. The exporter is loaded when it is first used, which keeps
 * it out of the start-up path; the studio hands it the images, the grid cell data and the journal
 * pages it has made.
 */
const scene = {
    available: true,
    /** Makes the scene from what the studio worked out (see SceneExporter's SceneExport). */
    async run(config) {
        const { SceneExporter } = await import("./SceneExporter.js");
        return SceneExporter.run(config);
    },
    /** Pictures put in the journal named as a scene, with no scene made (see SceneExporter.pages). */
    async pages(config) {
        const { SceneExporter } = await import("./SceneExporter.js");
        return SceneExporter.pages(config);
    },
    /** The area and scale the scene of this name was made with, or null (see SceneExporter.previous). */
    async previous(name) {
        const { SceneExporter } = await import("./SceneExporter.js");
        return SceneExporter.previous(name);
    },
};

export const foundryPlatform = Object.freeze({ i18n, notify, utils, templates, fonts, dialogs, settings, store, assets: foundryAssets, module: moduleInfo, grid, scene, frame: foundryFrame, worldLocks: foundryWorldLocks, keeping: Object.freeze({ available: false }) });
