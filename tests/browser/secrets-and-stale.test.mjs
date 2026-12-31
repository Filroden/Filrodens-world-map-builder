// What only the drawn canvas and a whole save show, on the tutorial's world with every kind of map
// (samples/tutorial/08-the-world-above.json):
// - a GM only deposit is not in the players' picture of the Geology map, and is on screen again after it;
// - the GM overlay of an Underground map and of the Aerial map holds only what players must not see:
//   it is clear but for a GM only tunnel, so it never covers the scene;
// - a save with only an Underground map changed tells the regional worlds the world holds, whose
//   crops are fingerprinted with every map in them.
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
let page;

before(async () => {
    if (skip) return;
    host = await startStudioHost(found);
    ({ browserPage: page } = await openMap(host, { file: join(PATHS.checkpoints, "08-the-world-above.json"), seed: 8101 }));
    await settle(page, { timeout: WAIT_MS });
    await closeOpeningNotices(page);
    // The map drawn at half its size for a pass, as its pixels; and how many of them are not clear
    await page.evaluate(() => {
        globalThis.__drawn = async (pass, prepare = () => {}) => {
            const app = globalThis.fwmbStudio;
            const engine = app.canvasEngine;
            engine.setRenderPass(pass ?? "normal");
            prepare();
            await new Promise((done) => setTimeout(done, 300));
            const canvas = await engine.drawExport({ x: 0, y: 0, width: engine.mapWidth, height: engine.mapHeight }, 0.5, { pass });
            engine.setRenderPass("normal");
            prepare();
            return canvas.getContext("2d").getImageData(0, 0, canvas.width, canvas.height).data;
        };
        globalThis.__painted = (data) => {
            let count = 0;
            for (let at = 3; at < data.length; at += 4) if (data[at] > 0) count++;
            return count / (data.length / 4);
        };
    });
});

after(async () => {
    await host?.close();
});

const show = async (id) => {
    await page.evaluate((map) => globalThis.fwmbStudio.showLayer(map), id);
    await settle(page, { timeout: WAIT_MS });
};
const idOf = (type) => page.evaluate((wanted) => {
    const app = globalThis.fwmbStudio;
    return wanted === "geology" ? app.geology.mapId : wanted === "aerial" ? app.aerial.made.id : app.underground.ordered[0].id;
}, type);

test("a GM only deposit is not in the players' picture of the Geology map, and is on screen again after it", { skip }, async () => {
    await page.evaluate(() => globalThis.fwmbStudio.showGeology());
    await settle(page, { timeout: WAIT_MS });
    const got = await page.evaluate(async () => {
        const app = globalThis.fwmbStudio;
        const { deposits } = app.geology.made;
        const kept = deposits.map((deposit) => deposit.visibility);
        const same = (a, b) => a.every((value, at) => value === b[at]);
        const open = await globalThis.__drawn("player");
        for (const deposit of deposits) deposit.visibility = "gm";
        const secret = await globalThis.__drawn("player");
        const onScreen = await globalThis.__drawn(null);
        deposits.splice(0, deposits.length, ...[]);
        const none = await globalThis.__drawn("player");
        return { deposits: kept.length, differs: !same(open, secret), secretIsNone: same(secret, none), backOnScreen: !same(onScreen, none) };
    });
    assert.ok(got.deposits > 0);
    assert.deepEqual({ ...got, deposits: 0 }, { deposits: 0, differs: true, secretIsNone: true, backOnScreen: true });
});

test("a save with only an Underground map changed tells the regional worlds its world holds", { skip }, async () => {
    const got = await page.evaluate(async () => {
        const app = globalThis.fwmbStudio;
        const { platform } = await import("/src/platform/index.js");
        const { RegionalRecord } = await import("/src/kernel/worlds/RegionalRecord.js");
        const { WorldRecord } = await import("/src/kernel/worlds/WorldRecord.js");
        await app.saveCurrentMap();
        const parentId = app.world.id;
        const child = WorldRecord.create({ id: "heldChild0000001", name: "Held", parentWorldId: parentId, held: true });
        child.regional = RegionalRecord.create({ parentSettingsRevision: 1, maps: [{ mapId: "childMap00000001", sourceMapId: app.currentSaveId, size: { width: 1000, height: 1000 }, zoom: 4, crop: { parent: { x: 0, y: 0, width: app.mapWidth / 2, height: app.mapHeight / 2 }, root: null }, cropFingerprint: "aaaaaaaa" }] });
        await platform.store.saveWorld(child);
        const printOf = async () => (await platform.store.loadWorld(parentId)).childFingerprints?.[child.id]?.childMap00000001 ?? null;
        const before = await printOf();
        await app.saveCurrentMap();
        const unchanged = await printOf();
        app.underground.ordered[0].changed = true;
        const surfaceClean = !app.isDirty || app.underground.changed;
        await app.saveCurrentMap();
        return { before, unchanged, after: await printOf(), surfaceClean };
    });
    assert.deepEqual([got.before, got.unchanged, got.surfaceClean], [null, null, true]);
    assert.match(got.after ?? "", /^[0-9a-f]{8}$/);
});

test("the GM overlay of an Underground map holds only its GM only tunnels, and the Aerial map's is clear", { skip }, async () => {
    await page.evaluate(() => {
        const engine = globalThis.fwmbStudio.canvasEngine;
        const draw = engine.showUnderground.bind(engine);
        engine.showUnderground = (map) => {
            if (map) globalThis.__underground = map;
            return draw(map);
        };
    });
    await show(await idOf("underground"));
    const under = await page.evaluate(async () => {
        const app = globalThis.fwmbStudio;
        const [map] = app.underground.ordered;
        // Its tunnels drawn again by who sees them, as an export's pass does (MapStudio's #drawScene)
        const engine = app.canvasEngine;
        const drawn = () => {
            app._repaintVectors();
            engine.showUnderground(globalThis.__underground);
        };
        const clear = globalThis.__painted(await globalThis.__drawn("gm", drawn));
        const player = globalThis.__painted(await globalThis.__drawn("player", drawn));
        for (const route of map.routes) route.visibility = "gm";
        globalThis.__underground = { ...globalThis.__underground, version: "gm" };
        const tunnels = globalThis.__painted(await globalThis.__drawn("gm", drawn));
        return { clear, player, tunnels };
    });
    assert.ok(under.player > 0.9, "the players' picture is the whole map");
    assert.equal(under.clear, 0, "nothing on it is GM only");
    assert.ok(under.tunnels > 0 && under.tunnels < 0.3, `its GM only tunnels, and nothing round them (${under.tunnels})`);
    await show(await idOf("aerial"));
    const sky = await page.evaluate(async () => ({ gm: globalThis.__painted(await globalThis.__drawn("gm", () => globalThis.fwmbStudio._repaintVectors())), player: globalThis.__painted(await globalThis.__drawn("player", () => globalThis.fwmbStudio._repaintVectors())) }));
    assert.ok(sky.player > 0.9);
    assert.equal(sky.gm, 0);
    assert.deepEqual(page.fwmbErrors, []);
});
