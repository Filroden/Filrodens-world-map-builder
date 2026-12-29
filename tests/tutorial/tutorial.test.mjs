// Every tutorial page still runs: each page's steps are played in the web studio from the map it
// starts from (the page before's checkpoint in samples/tutorial), with no screenshots and nothing
// written. A change to the interface that breaks a step fails here, naming the step.
//
// Needs Chromium for Playwright (npx playwright install chromium, or FWMB_CHROMIUM); skipped,
// saying so, without it. The pages are slow (a few minutes each, up to twenty for the generated
// ones, since every step waits for the map to settle as a reader would);
// FWMB_TUTORIAL_CONCURRENCY plays several at once. They are skipped unless FWMB_TUTORIAL=1.
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { after, before, describe, test } from "node:test";
import { pageStem } from "./lib/emit.mjs";
import { findChromium, startStudioHost } from "./lib/studio.mjs";
import { CHAPTERS } from "./lib/chapters.mjs";
import { loadPages, PATHS, runPage } from "./run.mjs";

const pages = await loadPages();
// Played when asked for, not with every npm test: they take many minutes. Play them after any
// change to a control they use, and before every release.
const EXCLUDED = "the tutorial's pages take many minutes: FWMB_TUTORIAL=1 plays them";
const found = process.env.FWMB_TUTORIAL !== "1" ? { reason: EXCLUDED } : await findChromium();
const skip = found.reason ?? false;

let host;
before(async () => {
    if (!skip) host = await startStudioHost(found);
});
after(async () => {
    await host?.close();
});

test("the tutorial's pages are numbered from 1 with no gaps, each starting from the last saved world before it", () => {
    pages.forEach((page, index) => {
        assert.equal(page.number, index + 1, `${page.source} is page ${page.number}`);
        if (index === 0) assert.equal(page.start ?? null, null, "page 1 makes its map");
        // A page that changes nothing writes no checkpoint, so the page after starts where it did
        else assert.equal(page.start, pageStem(pages.slice(0, index).findLast((each) => each.checkpoint !== false)), `${page.source} starts from the last checkpoint before it`);
        assert.ok(page.steps.length > 0 && page.steps.every((step) => step.id), `${page.source}: every step has an id`);
    });
});

test("every page is in a chapter, and the chapters run in order", () => {
    let last = 1;
    for (const page of pages) {
        assert.ok(CHAPTERS[page.chapter - 1], `${page.source} is in chapter ${page.chapter}`);
        assert.ok(page.chapter === last || page.chapter === last + 1, `${page.source} is in chapter ${page.chapter}, after chapter ${last}`);
        last = page.chapter;
    }
});

// One page at a time by default: the generated pages keep the browser's main thread busy for
// long stretches, and two at once on a small machine can starve each other past their waits
const concurrency = Math.max(1, Number(process.env.FWMB_TUTORIAL_CONCURRENCY) || 1);

describe("each tutorial page runs", { skip, concurrency }, () => {
    for (const page of pages) {
        test(`${pageStem(page)}: ${page.title}`, { timeout: 60 * 60 * 1000 }, async () => {
            if (page.start) assert.ok(existsSync(join(PATHS.checkpoints, `${page.start}.json`)), `its start, samples/tutorial/${page.start}.json, is missing: run npm run tutorial:build`);
            await runPage(host, page);
        });
    }
});
