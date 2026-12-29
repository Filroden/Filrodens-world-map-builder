// The worlds the wiki's pictures start from, each made once a run and kept as a file in the
// temporary folder, which every shot that starts from it then imports.
//
// A checkpoint of the version 4 tutorial opens as version 5 opens it: its notice is closed, its Geology map
// made, and a run made by older rules is made again (Peoples and realms › Generate), so no
// picture shows a map marked Out of date. LAYERED is the finished world with every kind of map: a
// people below and one above, an Underground and an Aerial map with their own towns, and three
// settlement maps. A checkpoint of the tutorial as it is now is named by its path, and opened as it is.
import { existsSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { runActions } from "./actions.mjs";
import { settle } from "./studio.mjs";

/** Where the made worlds are kept. FWMB_KEEP_WORLDS=1 uses those an earlier run made (while a shot is being written). */
const FOLDER = join(tmpdir(), "fwmb-picture-worlds");
const KEEP = process.env.FWMB_KEEP_WORLDS === "1";

/** The version 4 tutorial's maps, which most of the pictures start from. */
const V4 = fileURLToPath(new URL("../../fixtures/tutorial-v4", import.meta.url));
const ROOT = fileURLToPath(new URL("../../..", import.meta.url));

/** The layered world's name among the starts. */
export const LAYERED = "layered";

const PANEL = '[data-region="context"]';
const INSPECTOR = "dialog.fwmb-inspector[open]";
const DIALOG = "dialog.fwmb-overlay-modal[open]";
/** A run on every map takes minutes in software rendering. */
const RUN_MS = 600000;

/**
 * A world's own seed for the page's random numbers. Each needs a different one: a world opened with
 * the seed that made it would be given the ids it already holds, and a file with an id twice is refused.
 */
const seedOf = (start) => [...start].reduce((sum, letter) => sum * 31 + letter.charCodeAt(0), 7) >>> 0;

const made = new Map();

/** Answers whatever dialogue is open with its last button, or by choosing a guard's "this map only" first. */
async function answer(page) {
    const guard = page.locator('dialog.fwmb-guard-dialog[open] input[name="guardChoice"][value="only"]');
    if (await guard.count()) await guard.evaluate((radio) => radio.click());
    await page.locator(`${DIALOG} [data-overlay-action]`).last().click();
}

/** Runs Peoples and realms on the map in view, agreeing to whatever it asks. */
async function generate(page) {
    await runActions(page, { id: "generate", action: [{ do: "tool", tool: "generate" }, { do: "settle" }, { do: "click", target: `${PANEL} [data-action="generateWorld"]` }] });
    await page.waitForTimeout(1500);
    if (await page.locator(DIALOG).count()) await answer(page);
    await settle(page, { timeout: RUN_MS });
}

/** Saves the open world and writes its file. */
async function exportTo(page, path) {
    await runActions(page, { id: "export", action: [{ do: "click", target: '[data-action="saveMap"]' }, { do: "settle" }, { do: "click", target: ".fwmb-world-menu" }] });
    const download = page.waitForEvent("download", { timeout: RUN_MS });
    await page.locator('[data-action="exportOpenWorld"]').filter({ visible: true }).click();
    await (await download).saveAs(path);
}

/** Adds a people who live only on one kind of map ("underground" or "aerial"). */
async function addPeople(page, name, lives) {
    await runActions(page, {
        id: `people ${name}`,
        action: [
            { do: "click", target: ".fwmb-layers > .fwmb-layer--world" },
            { do: "tool", tool: "worldCultures" },
            { do: "click", target: `${PANEL} [data-action="addCulture"]` },
            { do: "set", field: `${PANEL} [data-culture-naming]`, value: name, commit: "Enter" },
            { do: "set", field: `${INSPECTOR} input[name="cultureLives"][value="${lives}"]`, value: true },
            { do: "set", field: `${INSPECTOR} input[name="cultureLives"][value="surface"]`, value: false },
            { do: "settle" },
        ],
    });
}

/** Shows one of the world's maps from the layer switcher, by the start of its name. */
const showMap = (page, name) => runActions(page, { id: `show ${name}`, action: [{ do: "click", target: `.fwmb-layers .fwmb-layer[aria-label^="${name}"]` }, { do: "settle" }] });

/** Adds a map ("underground" or "aerial") from the layer switcher, and runs Peoples and realms on it. */
async function addMap(page, kind) {
    await runActions(page, {
        id: `add ${kind}`,
        action: [
            { do: "click", target: ".fwmb-layers > .fwmb-layer--add" },
            { do: "waitForDialog" },
            { do: "click", target: `${DIALOG} label:has(input[name="kind"][value="${kind}"])` },
            { do: "click", target: `${DIALOG} [data-overlay-action="add"]` },
            { do: "settle" },
        ],
    });
    await generate(page);
}

/** The settlement maps the layered world holds, by the start of their map's name. */
export const SETTLEMENTS = Object.freeze({ "Surface map": "Cleomerling", Underground: "Snaven", "Aerial map": "Mosshand" });

/** Opens a pin of the map in view in the inspector, and draws the four versions of its settlement map. */
export const versionsOf = (name) => [
    { do: "tool", tool: "infrastructure" },
    { do: "set", field: 'input[name="listSearch-pin"]', value: name },
    { do: "click", target: `.fwmb-list-item[data-type="pin"]:has(.fwmb-name:text-is("${name}"))` },
    { do: "click", target: `${INSPECTOR} [data-inspector-action="makeSettlementMap"]` },
    {
        do: "expect",
        check: () => {
            const versions = [...document.querySelectorAll(".fwmb-version[data-state]")];
            return versions.length > 0 && versions.every((version) => version.dataset.state === "ready");
        },
        message: "every version is drawn",
        within: RUN_MS,
    },
];

/** Keeps the version chosen, and waits for its map. */
export const keepVersion = [
    { do: "click", target: '[data-local="keep"]' },
    { do: "expect", check: () => !!document.querySelector(".fwmb-settlement-canvas"), message: "the settlement map shows", within: RUN_MS },
    { do: "settle" },
];

/** Makes the world a start names, unless this run has already, and returns its file. */
export async function worldFile(host, start, openMap, log = () => {}) {
    if (start.endsWith(".json")) return join(ROOT, start);
    if (made.has(start)) return made.get(start);
    const path = join(FOLDER, `${start}.json`);
    if (!(KEEP && existsSync(path))) {
        mkdirSync(FOLDER, { recursive: true });
        const started = performance.now();
        const from = start === LAYERED ? { file: await worldFile(host, "10-finishing-and-sharing", openMap, log) } : { file: join(V4, `${start}.json`) };
        const { context, browserPage: page } = await openMap(host, { ...from, seed: seedOf(start) });
        try {
            if (start === LAYERED) await addLayers(page);
            else {
                // The notice that a version 4 map is now a world, then the offer to upgrade its terrain
                await page.locator(DIALOG).first().waitFor({ timeout: 30000 }).catch(() => {});
                for (let i = 0; i < 3 && (await page.locator(DIALOG).count()); i++) {
                    await answer(page);
                    await page.waitForTimeout(1500);
                    await settle(page, { timeout: RUN_MS });
                }
                const surface = '.fwmb-layers .fwmb-layer[aria-label^="Surface map"]';
                if (await page.locator(`${surface} .fwmb-state-mark--stale, ${surface} .fwmb-state-mark--older`).count()) await generate(page);
            }
            await exportTo(page, path);
        } catch (error) {
            const failed = join(FOLDER, `${start}-failed.png`);
            await page.screenshot({ path: failed }).catch(() => {});
            throw new Error(`the world "${start}": ${error.message}\n  (the studio at the failure: ${failed})`, { cause: error });
        } finally {
            await context.close();
        }
        log(`  made the world "${start}" (${((performance.now() - started) / 1000).toFixed(0)} s)`);
    }
    made.set(start, path);
    return path;
}

/** The finished world's other maps and their peoples. */
async function addLayers(page) {
    await addPeople(page, "Deepfolk", "underground");
    await addPeople(page, "Skyfolk", "aerial");
    // The peoples are read by every run, so the Surface map's is made again before the others read it
    await showMap(page, "Surface map");
    await generate(page);
    await addMap(page, "underground");
    await addMap(page, "aerial");
    for (const [map, name] of Object.entries(SETTLEMENTS)) {
        await showMap(page, map);
        await runActions(page, { id: `settlement ${name}`, action: [...versionsOf(name), ...keepVersion, { do: "click", target: '[data-local="backToPin"]' }, { do: "settle" }, { do: "set", field: 'input[name="listSearch-pin"]', value: "" }] });
    }
    // The Aerial map's card is given its picture by a save with it in view
    await showMap(page, "Aerial map");
    await runActions(page, { id: "save", action: [{ do: "click", target: '[data-action="saveMap"]' }, { do: "settle" }] });
    await showMap(page, "Surface map");
}
