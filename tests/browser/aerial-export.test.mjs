// An image exported while the Aerial map is still being made is the Aerial map, not the Surface
// map's land under the Aerial map's pins; and the Processing overlay shows for the whole of the
// making, from the change of map on.
//
// This needs a real browser: the fault was in what the canvas had drawn when the export read it.
// The first time in a session the Aerial map is shown, its mesh is opened and then its terrain
// generated, a few seconds in which the canvas still draws the Surface map's. The world is the
// tutorial's with its land finished (tests/fixtures/tutorial-v4/04-rivers-and-faults.json), with an Aerial
// map added.
//
// Needs Chromium for Playwright (npx playwright install chromium, or FWMB_CHROMIUM); skipped,
// saying so, without it. FWMB_BROWSER=0 skips it for a quick run.
import { join } from "node:path";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { after, before, test } from "node:test";
import { closeOpeningNotices, findChromium, settle, startStudioHost } from "../tutorial/lib/studio.mjs";
import { openMap, PATHS } from "../tutorial/run.mjs";

const found = process.env.FWMB_BROWSER === "0" ? { reason: "FWMB_BROWSER=0" } : await findChromium();
const skip = found.reason ?? false;

/** How long making the map, or drawing an export, may take in SwiftShader on a busy machine. */
const WAIT_MS = 180000;

let host;
let page;

before(async () => {
    if (skip) return;
    host = await startStudioHost(found);
    ({ browserPage: page } = await openMap(host, { file: join(PATHS.v4, "04-rivers-and-faults.json"), seed: 8002 }));
    await settle(page, { timeout: WAIT_MS });
    await closeOpeningNotices(page);
});

after(async () => {
    await host?.close();
});

/** Confirms the export dialogue and returns the image it saves. */
async function confirmed() {
    const download = page.waitForEvent("download", { timeout: WAIT_MS });
    await page.locator("dialog.fwmb-export[open] button.fwmb-btn--primary").last().click({ timeout: WAIT_MS });
    const image = readFileSync(await (await download).path());
    await page.locator("dialog.fwmb-export[open]").waitFor({ state: "detached", timeout: WAIT_MS });
    return image;
}

test("an export asked for while the Aerial map is being made waits for it", { skip }, async () => {
    await page.evaluate(() => globalThis.fwmbStudio.openWorldTool("worldOverview"));
    await page.locator('.fwmb-context-panel [data-action="addMap"]').click();
    await page.locator('dialog[open] label.fwmb-choice:has(input[value="aerial"])').click();

    // Watched from the page itself, frame by frame, so nothing depends on how fast the test is:
    // Export image asked for as soon as the making is under way
    await page.evaluate(() => {
        const app = globalThis.fwmbStudio;
        const seen = (globalThis.__seen = { frames: 0, bare: 0, asked: false, early: false });
        const overlay = () => document.querySelector(".fwmb-processing-overlay");
        const watch = () => {
            if (app.aerialShown?.making) {
                seen.frames++;
                if (!overlay() || overlay().classList.contains("fwmb-hidden")) seen.bare++;
                if (document.querySelector("dialog.fwmb-export[open]")) seen.early = true;
                if (!seen.asked) {
                    seen.asked = true;
                    void app._onExportPng();
                }
            }
            requestAnimationFrame(watch);
        };
        watch();
    });
    await page.locator("dialog[open] footer button").last().click();
    await page.locator("dialog.fwmb-export[open]").waitFor({ timeout: WAIT_MS });

    const seen = await page.evaluate(() => globalThis.__seen);
    assert.ok(seen.asked, "the export was asked for while the map was being made");
    assert.equal(seen.early, false, "the export dialogue opens only once the map is made");
    assert.equal(seen.bare, 0, `the Processing overlay shows for the whole of the making (${seen.frames} frames)`);

    const first = await confirmed();
    await settle(page, { timeout: WAIT_MS });
    await page.evaluate(() => void globalThis.fwmbStudio._onExportPng());
    await page.locator("dialog.fwmb-export[open]").waitFor({ timeout: WAIT_MS });
    const settled = await confirmed();
    assert.ok(first.equals(settled), "the image is the one exported once everything has settled");
    assert.deepEqual(page.fwmbErrors, []);
});
