// The same settings make the same map in Chromium, Firefox and WebKit, to the last digit.
//
// JavaScript leaves each browser to work out Math.hypot, sin, pow and the like in its own way, so a map
// made with them can differ from one browser to another: a town once had other buildings in Firefox,
// and a settlement map made in Chrome read as Out of date there. What makes a map takes them from
// src/kernel/util/ExactMath.js instead. Here one of each kind of map (tests/support/every-map.mjs) is
// made in Node and in each browser, and every part of it is the same.
//
// Then the tutorial's page 17 is played to its end in Firefox and WebKit, as the tutorial's own test
// plays it in Chromium: the Surface, Geology, Underground and Aerial maps exported together, Coverpor's
// settlement map (made in Chromium) opened and its report saved, and the world saved. Coverpor does
// not read as Out of date, nor does Gazinb.
//
// Needs Playwright's browsers (npx playwright install, or FWMB_CHROMIUM, FWMB_FIREFOX and
// FWMB_WEBKIT); one that isn't there is skipped, saying so. FWMB_BROWSER=0 skips it all.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { after, before, describe, test } from "node:test";
import { everyMap } from "../support/every-map.mjs";
import { findBrowser, startStudioHost } from "../tutorial/lib/studio.mjs";
import { loadPages, ROOT, runPage } from "../tutorial/run.mjs";

const off = process.env.FWMB_BROWSER === "0" ? { reason: "FWMB_BROWSER=0" } : null;
const browsers = [];
for (const name of ["chromium", "firefox", "webkit"]) browsers.push({ name, found: off ?? (await findBrowser(name)) });
const any = browsers.some(({ found }) => !found.reason);

/** How long a browser may take to make every map, and to play the page. */
const TIMEOUT = 20 * 60 * 1000;

const page17 = (await loadPages()).find((page) => page.number === 17);

/** The maps made in Node, which the browsers' are compared with. */
let expected;
before(async () => {
    if (any) expected = await everyMap((path) => readFile(join(ROOT, path), "utf8"));
});

for (const { name, found } of browsers) {
    describe(`in ${name}`, { skip: found.reason ?? false }, () => {
        let host;
        before(async () => {
            host = await startStudioHost(found);
        });
        after(async () => {
            await host?.close();
        });

        test("every map is the same as Node's, to the last digit", { timeout: TIMEOUT }, async () => {
            const context = await host.browser.newContext();
            const page = await context.newPage();
            // An empty page on the site, so that the module's files load as they do in the studio
            await page.route("**/blank.html", (route) => route.fulfill({ contentType: "text/html", body: "<!doctype html><title>Every map</title>" }));
            await page.goto(`${host.url}blank.html`);
            const made = await page.evaluate(async () => {
                const { everyMap: make } = await import("/tests/support/every-map.mjs");
                return make(async (path) => (await fetch(`/${path}`)).text());
            });
            await context.close();
            const parts = Object.keys(expected);
            assert.ok(parts.length > 60, `${parts.length} parts made`);
            assert.deepEqual(Object.keys(made), parts);
            assert.deepEqual(
                parts.filter((part) => made[part] !== expected[part]),
                [],
                `these differ between Node and ${name}`,
            );
        });

        // Chromium plays it with the rest of the tutorial (tutorial.test.mjs)
        if (name === "chromium") return;
        test("the tutorial's page 17 plays to its end, and settlement maps made in Chromium aren't out of date", { timeout: TIMEOUT }, async () => {
            let marks = null;
            await runPage(host, page17, {
                atEnd: async (page) => {
                    marks = await page.evaluate(async () => {
                        const { SettlementMaps } = await import("/src/studios/world/app/SettlementMaps.js");
                        return SettlementMaps.overview(globalThis.fwmbStudio).map((card) => `${card.name}: ${card.marks.map((mark) => mark.label).join(", ") || "no mark"}`);
                    });
                },
            });
            assert.deepEqual(marks, ["Coverpor: no mark", "Gazinb: no mark"]);
        });
    });
}
