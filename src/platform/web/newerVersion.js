/**
 * Whether the server has a newer version than the page: a tab can stay open for days, and goes on
 * running the version it was opened with. It reads the module's manifest again as the page is
 * returned to, and every so often while it is on screen, and says once when a newer version is
 * there. The web version only: in Foundry, updates are Foundry's own.
 */

/** The least time between two looks, and how often a page left on screen looks, in milliseconds. */
const LEAST_MS = 10 * 60 * 1000;
const EVERY_MS = 30 * 60 * 1000;

/** A version's numbers ("4.10.0" as [4, 10, 0]), or null when it isn't one. */
function numbersOf(version) {
    const match = /^(\d+)\.(\d+)(?:\.(\d+))?/.exec(String(version ?? ""));
    return match ? match.slice(1).map((part) => Number(part ?? 0)) : null;
}

/** Whether version `a` is later than version `b`, number by number. */
export function isNewer(a, b) {
    const [left, right] = [numbersOf(a), numbersOf(b)];
    if (!left || !right) return false;
    const at = left.findIndex((part, index) => part !== right[index]);
    return at !== -1 && left[at] > right[at];
}

/**
 * @param {object} options
 * @param {string} options.version - The page's own.
 * @param {() => Promise<{version: string}>} options.read - Reads the manifest from the server, past the browser's cache.
 * @param {(version: string) => void} options.show - Says that a newer version is there.
 * @param {Document} [options.doc]
 * @param {() => number} [options.now]
 * @returns {{look: () => Promise<void>, stop: () => void}}
 */
export function watchForNewerVersion({ version, read, show, doc = globalThis.document, now = () => Date.now() }) {
    const view = doc.defaultView;
    // The page has just been loaded, so the first look can wait
    let lookedAt = now();
    let shown = version;
    let stopped = false;

    async function look() {
        if (stopped || doc.visibilityState === "hidden" || now() - lookedAt < LEAST_MS) return;
        lookedAt = now();
        try {
            const found = (await read())?.version;
            if (stopped || !isNewer(found, shown)) return;
            // Closed by the user, it isn't said again unless a later version still arrives
            shown = found;
            show(found);
        } catch {
            // Offline, or an answer that isn't the manifest: the next look will tell
        }
    }

    view.addEventListener("focus", look);
    doc.addEventListener("visibilitychange", look);
    const timer = view.setInterval(look, EVERY_MS);
    return {
        look,
        stop() {
            stopped = true;
            view.removeEventListener("focus", look);
            doc.removeEventListener("visibilitychange", look);
            view.clearInterval(timer);
        },
    };
}
