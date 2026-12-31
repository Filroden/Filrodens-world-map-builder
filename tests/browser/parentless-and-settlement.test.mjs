// Two ways out that Ken's tests found shut (the code review's first sitting), in the real studio:
// - a regional world with no parent left (samples/tutorial/18-a-regional-world.json, brought in
//   without the world it was cut from) is a world of its own: Generate isn't held by the parent's
//   run, and an Underground and an Aerial map of its own can be made once those it was cut with go;
// - Open world…, on the world's bar, opens Worlds from a settlement map (samples/tutorial/
//   16-a-settlement-map.json).
//
// Needs Chromium for Playwright (npx playwright install chromium, or FWMB_CHROMIUM); skipped,
// saying so, without it. FWMB_BROWSER=0 skips it for a quick run.
import { join } from "node:path";
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { closeOpeningNotices, findChromium, settle, startStudioHost } from "../tutorial/lib/studio.mjs";
import { openMap, PATHS } from "../tutorial/run.mjs";

const found = process.env.FWMB_BROWSER === "0" ? { reason: "FWMB_BROWSER=0" } : await findChromium();
const skip = found.reason ?? false;
const WAIT_MS = 180000;

let host;

before(async () => {
    if (!skip) host = await startStudioHost(found);
});

after(async () => {
    await host?.close();
});

const opened = async (checkpoint, seed) => {
    const { browserPage: page } = await openMap(host, { file: join(PATHS.checkpoints, `${checkpoint}.json`), seed });
    await settle(page, { timeout: WAIT_MS });
    await closeOpeningNotices(page);
    return page;
};

test("a regional world with no parent left: Generate is its own, and it adds an Underground and an Aerial map", { skip }, async () => {
    const page = await opened("18-a-regional-world", 1801);
    const state = await page.evaluate(async () => {
        const app = globalThis.fwmbStudio;
        const { Generation } = await import("/src/studios/world/app/Generation.js");
        // As a map released with its world open or saved: it still names the map it was cut from
        app.currentParentId ??= "goneAAAAAAAAAAAA";
        const own = Generation.heldByParent(app);
        const world = app.world;
        app.world = { ...world, held: true, parentWorldId: "goneAAAAAAAAAAAA" };
        const held = [Generation.heldByParent(app), app.aerial.addRefusal(), app.underground.made[0].makeable];
        app.world = world;
        return { parent: [world.held, world.parentWorldId], own, held, run: !!app.parentRun, carried: app.underground.made[0].carried };
    });
    assert.deepEqual(state.parent, [false, null], "brought in as a world of its own");
    assert.ok(state.run && state.carried, "with what it was cut with");
    assert.equal(state.own, false, "Generate is not held");
    assert.equal(state.held[0], true, "while under its parent it is");
    assert.equal(state.held[2], false);

    // What it was cut with goes, and its own are made
    const made = await page.evaluate(async () => {
        const app = globalThis.fwmbStudio;
        for (const map of [...app.underground.made]) app.underground.remove(map.id);
        if (app.aerial.made) app.aerial.remove(app.aerial.made.id);
        const under = await app.underground.add({ band: app.underground.nextBand() });
        const sky = app.aerial.addRefusal() ? null : await app.aerial.add();
        const frame = under?.frame();
        const inside = (cavern) => {
            const [x, y] = cavern.heart ?? cavern.points;
            return x >= frame.originX - 1 && x <= frame.originX + frame.width / frame.zoom + 1 && y >= frame.originY - 1 && y <= frame.originY + frame.height / frame.zoom + 1;
        };
        return { zoom: frame?.zoom, exists: under?.exists, carried: under?.carried, stale: under?.stale, caverns: under?.caverns.length, routes: under?.routes.length, inside: under?.caverns.every(inside), sky: sky?.summary ?? app.aerial.addRefusal(), skyExists: sky?.exists };
    });
    assert.ok(made.zoom > 1, "a crop");
    assert.ok(made.exists && !made.carried && !made.stale, JSON.stringify(made));
    assert.ok(made.caverns > 0 && made.routes > 0 && made.inside, JSON.stringify(made));
    assert.ok(made.skyExists && made.sky.islands > 0, JSON.stringify(made));
});

test("Open world… opens Worlds from a settlement map", { skip }, async () => {
    const page = await opened("16-a-settlement-map", 1601);
    const id = await page.evaluate(() => globalThis.fwmbStudio.world.settlements[0]?.id ?? null);
    assert.ok(id, "the world has a settlement map");
    await page.evaluate(async (settlement) => {
        const { SettlementMaps } = await import("/src/studios/world/app/SettlementMaps.js");
        await SettlementMaps.open(globalThis.fwmbStudio, settlement);
    }, id);
    await page.waitForFunction(() => globalThis.fwmbStudio.inSettlement, null, { timeout: WAIT_MS });
    await page.locator('.fwmb-worldbar-files [data-action="changeTool"][data-tool="manage"]').click();
    await page.waitForFunction(() => globalThis.fwmbStudio.activeTool === "manage", null, { timeout: 20000 });
    assert.equal(await page.evaluate(() => globalThis.fwmbStudio.inSettlement), false, "the settlement map is left");
    await page.locator('[data-list-query="worlds"]').waitFor({ state: "visible", timeout: 20000 });
});
