// The web studio in a headless browser (Chromium, unless asked for another), for the tutorial runner: the site served from the working
// copy, a browser at the tutorial's fixed studio size and theme, and the waits and coordinates the
// actions need. Nothing here knows about tutorial pages; see run.mjs.
import { existsSync } from "node:fs";
import { serveWeb } from "../../../scripts/serve-web.mjs";

/** The studio size every tutorial screenshot is taken at (CSS pixels, device scale 1). */
export const STUDIO_SIZE = Object.freeze({ width: 1600, height: 1000 });

/** The theme the screenshots are taken in: dark, teal. */
const THEME = Object.freeze({ themeMode: "dark", themeHue: "teal" });

/**
 * How long the map must stay settled before it counts as settled: longer than the longest
 * debounce between an edit and the refresh it asks for (the canvas refresh's, 2 s), so a refresh
 * still waiting on its timer is not mistaken for none.
 */
const SETTLE_MS = 2500;
/** The shorter wait for a check: longer than the terrain's own debounce, so its refresh has been asked for. */
export const QUICK_SETTLE_MS = 1000;
const POLL_MS = 100;

/** Regions of the studio a screenshot can be cropped to, by name. */
export const REGIONS = Object.freeze({
    rail: '[data-region="toolbar"]',
    panel: '[data-region="context"]',
    bar: '[data-region="editToolbar"]',
    map: ".fwmb-map-preview",
    inspector: "dialog.fwmb-inspector[open]",
    dialog: "dialog.fwmb-overlay-modal[open]",
});

/**
 * The browsers the checks can play in: the variable that names each one's executable, and what each
 * is started with.
 *
 * - **Firefox:** it puts an "open or save?" question before a download of the picture kinds it can
 *   show itself (WebP, as Export saves), even where it draws no window, so nothing can answer it and
 *   the download and the click that asked for it wait for good. Emptying its list of those kinds makes it
 *   save them, as it does every other file. Only Playwright's Firefox does this: a reader's saves them.
 * - **wholePixels:** the pointer stands on whole pixels there (see aimPointer).
 */
const BROWSERS = Object.freeze({
    chromium: { variable: "FWMB_CHROMIUM", launch: { args: ["--use-gl=swiftshader", "--enable-unsafe-swiftshader"] }, wholePixels: false },
    firefox: { variable: "FWMB_FIREFOX", launch: { firefoxUserPrefs: { "browser.download.viewableInternally.enabledTypes": "" } }, wholePixels: true },
    webkit: { variable: "FWMB_WEBKIT", launch: {}, wholePixels: true },
});

/**
 * Playwright and one of its browsers: the repository's own Playwright, with its browser, or the
 * executable named by the browser's variable (FWMB_CHROMIUM, FWMB_FIREFOX, FWMB_WEBKIT).
 *
 * @param {"chromium"|"firefox"|"webkit"} name
 * @returns {Promise<{name: string, type: object, executablePath: string}|{reason: string}>}
 */
export async function findBrowser(name) {
    let type;
    try {
        ({ [name]: type } = await import("playwright"));
    } catch {
        return { reason: "Playwright is not installed" };
    }
    const { variable } = BROWSERS[name];
    const executablePath = process.env[variable] || type.executablePath();
    if (!executablePath || !existsSync(executablePath)) return { reason: `no ${name} for Playwright here (run npx playwright install ${name}, or set ${variable})` };
    return { name, type, executablePath };
}

/** Playwright's Chromium, which the tutorial and its pictures are played in (see findBrowser). */
export const findChromium = () => findBrowser("chromium");

/**
 * A seeded stand-in for the page's random numbers, installed before the studio's own scripts.
 * Map seeds come from the tutorial, but ids (a land mask's, a saved map's) and the odd random
 * choice come from Math.random and crypto; seeding both makes a rerun give the same ids, so the
 * checkpoints and screenshots are rewritten byte for byte where the renderer allows.
 */
function seededRandomScript(seed) {
    return `(() => {
        let state = ${seed >>> 0} || 1;
        const next = () => {
            state = (state + 0x6d2b79f5) >>> 0;
            let t = state;
            t = Math.imul(t ^ (t >>> 15), t | 1);
            t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
            return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
        };
        Math.random = next;
        crypto.getRandomValues = (array) => {
            for (let i = 0; i < array.length; i++) array[i] = Math.floor(next() * 4294967296);
            return array;
        };
        crypto.randomUUID = () => "10000000-1000-4000-8000-100000000000".replace(/[018]/g, (c) => (c ^ (Math.floor(next() * 256) & (15 >> (c / 4)))).toString(16));
    })();`;
}

/**
 * Starts the site and a browser.
 *
 * @param {{name: string, type: object, executablePath: string}} found - From findBrowser.
 * @returns {Promise<{url: string, name: string, browser: object, close: () => Promise<void>}>}
 */
export async function startStudioHost({ name, type, executablePath }) {
    const { server, url } = await serveWeb(0);
    const browser = await type.launch({ executablePath, ...BROWSERS[name].launch });
    return {
        url,
        name,
        browser,
        close: async () => {
            await browser.close();
            await new Promise((done) => server.close(done));
        },
    };
}

/**
 * Gives the studio the exact point a click was aimed at, in the browsers whose pointer stands on
 * whole pixels (up to half a pixel off, which on a large map is a map pixel or more): the point is
 * told to the page before each move, and an event within two pixels of it reads as being there.
 */
async function aimPointer(context, page) {
    await context.addInitScript(() => {
        for (const [field, axis] of [["clientX", 0], ["clientY", 1], ["pageX", 0], ["pageY", 1], ["x", 0], ["y", 1]]) {
            const own = Object.getOwnPropertyDescriptor(MouseEvent.prototype, field) ?? Object.getOwnPropertyDescriptor(UIEvent.prototype, field);
            if (!own?.get) continue;
            Object.defineProperty(MouseEvent.prototype, field, {
                ...own,
                get() {
                    const at = own.get.call(this);
                    const aimed = globalThis.__aimed?.[axis];
                    return aimed !== undefined && Math.abs(at - aimed) < 2 ? aimed : at;
                },
            });
        }
    });
    for (const kind of ["move", "click", "dblclick"]) {
        const act = page.mouse[kind].bind(page.mouse);
        page.mouse[kind] = async (x, y, options) => {
            await page.evaluate((point) => void (globalThis.__aimed = point), [x, y]);
            return act(x, y, options);
        };
    }
}

/**
 * A fresh page on the studio (its own storage, so no map saved by another page is listed), in
 * the tutorial's theme, with seeded random numbers, and waits until Worlds, which the studio opens
 * on, is ready.
 *
 * @param {{url: string, name: string, browser: object}} host - From startStudioHost.
 * @param {{seed?: number, timeout?: number, initScript?: string}} [options] - initScript runs
 *     before the studio's own scripts (an investigation's stand-in for a browser setting).
 * @returns {Promise<{context: object, page: object}>}
 */
export async function openStudio(host, { seed = 1, timeout = 180000, initScript = null } = {}) {
    const context = await host.browser.newContext({ viewport: STUDIO_SIZE, deviceScaleFactor: 1, colorScheme: "dark", reducedMotion: "reduce", acceptDownloads: true });
    await context.addInitScript((theme) => {
        for (const [key, value] of Object.entries(theme)) localStorage.setItem(`fwmb.${key}`, JSON.stringify(value));
    }, THEME);
    await context.addInitScript(seededRandomScript(seed));
    if (initScript) await context.addInitScript(initScript);
    const page = await context.newPage();
    if (BROWSERS[host.name].wholePixels) await aimPointer(context, page);
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    page.fwmbErrors = errors;
    await page.goto(host.url);
    await page.waitForFunction(() => globalThis.fwmbStudio?.root && document.querySelector(".fwmb-worlds"), null, { timeout });
    await settle(page, { timeout, settleMs: QUICK_SETTLE_MS });
    return { context, page };
}

/**
 * Closes what a map from an earlier version opens with, one dialogue after another, for a page that
 * works on the map as it was saved: the notice that it is now a world, and the offer to update its
 * terrain. Escape is each one's way out, and changes nothing on the map.
 */
export async function closeOpeningNotices(page) {
    const notice = page.locator("dialog.fwmb-overlay-modal[open]");
    for (let i = 0; i < 5; i++) {
        const shown = await notice.first().waitFor({ timeout: 5000 }).then(() => true, () => false);
        if (!shown) return;
        const which = await notice.first().elementHandle();
        await page.keyboard.press("Escape");
        await page.waitForFunction((dialog) => !dialog.isConnected || !dialog.open, which, { timeout: 30000 });
    }
}

/**
 * Waits until the map has settled: no terrain, climate or feature refresh running or waiting, no
 * work overlay or a settlement map's drawing line showing, for SETTLE_MS together (or a shorter time, for a check that takes no
 * screenshots and only needs each step to be done before the next).
 */
export async function settle(page, { timeout = 180000, settleMs = SETTLE_MS } = {}) {
    await page.waitForFunction(
        ({ settleMs, pollMs }) =>
            new Promise((resolve) => {
                let quietSince = performance.now();
                const tick = () => {
                    const studio = globalThis.fwmbStudio;
                    // The Aerial map's islands, drawn a while after it is shown
                    const skyDue = studio?.mapType === "aerial" && !studio.inWorld && !studio.inSettlement && studio.activeTool !== "manage" && !studio.canvasEngine?.skyShown;
                    const working = !studio || skyDue || studio.refreshing || studio.processingTasks > 0 || !!document.querySelector(".fwmb-processing-overlay:not(.fwmb-hidden), .fwmb-drawline:not(.fwmb-hidden)");
                    if (working) quietSince = performance.now();
                    if (performance.now() - quietSince >= settleMs) resolve(true);
                    else setTimeout(tick, pollMs);
                };
                tick();
            }),
        { settleMs, pollMs: POLL_MS },
        { timeout },
    );
}

/**
 * Where a map pixel is on the screen, at its centre (so the studio, which floors a click's map
 * position, reads back exactly this pixel), and whether a click there reaches the map rather than
 * an overlay, a panel or the edge of the window (covering names what is in the way).
 *
 * @returns {Promise<{x: number, y: number, onMap: boolean, covering: string|null, scale: number}>}
 */
export function mapToScreen(page, x, y) {
    return page.evaluate(
        ([mapX, mapY]) => {
            const engine = globalThis.fwmbStudio.canvasEngine;
            const canvas = engine.app.canvas ?? engine.app.view;
            const rect = canvas.getBoundingClientRect();
            const stage = engine.stage;
            const screenX = rect.left + stage.x + (mapX + 0.5) * stage.scale.x;
            const screenY = rect.top + stage.y + (mapY + 0.5) * stage.scale.y;
            const inside = screenX >= 0 && screenY >= 0 && screenX < innerWidth && screenY < innerHeight;
            const hit = inside ? document.elementFromPoint(screenX, screenY) : null;
            const covering = hit && hit !== canvas ? (hit.closest("[class]")?.className ?? hit.tagName) : null;
            return { x: screenX, y: screenY, onMap: hit === canvas, covering, scale: stage.scale.x };
        },
        [x, y],
    );
}
