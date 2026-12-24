// The web version's check for a newer version on the server (newerVersion.js), brought from 4.3.1.
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join, sep } from "node:path";
import { after, test } from "node:test";
import { fileURLToPath } from "node:url";
import { Window } from "happy-dom";
import { isNewer, watchForNewerVersion } from "../../src/platform/web/newerVersion.js";

const window = new Window({ url: "http://localhost/site/" });
after(() => window.happyDOM.close());

const ROOT = fileURLToPath(new URL("../..", import.meta.url));

test("versions compare number by number, and anything else is never newer", () => {
    assert.ok(isNewer("5.0.0", "4.3.1"));
    assert.ok(isNewer("4.10.0", "4.9.9"));
    assert.ok(isNewer("4.3.2", "4.3.1"));
    for (const other of ["4.3.1", "4.3.0", "3.9.9", "", null, undefined, "next"]) assert.equal(isNewer(other, "4.3.1"), false, String(other));
});

test("the server is looked at as the page is returned to, at most every ten minutes, and a newer version said once", async () => {
    const doc = window.document;
    const MINUTE = 60000;
    let time = 0;
    let served = async () => ({ version: "4.3.1" });
    let reads = 0;
    const shown = [];
    const watch = watchForNewerVersion({ version: "4.3.1", read: () => (reads++, served()), show: (version) => shown.push(version), doc, now: () => time });
    const lookAfter = async (minutes) => {
        time += minutes * MINUTE;
        await watch.look();
    };
    await lookAfter(1);
    assert.equal(reads, 0, "the page has only just been loaded");
    await lookAfter(10);
    await lookAfter(9);
    assert.equal(reads, 1);
    served = async () => {
        throw new TypeError("offline");
    };
    await lookAfter(10);
    served = async () => ({ version: "4.3.0" });
    await lookAfter(10);
    assert.deepEqual(shown, [], "nothing offline, for the same version, or for one gone back to");
    served = async () => ({ version: "5.0.0" });
    await lookAfter(10);
    await lookAfter(10);
    assert.deepEqual(shown, ["5.0.0"]);
    served = async () => ({ version: "5.0.1" });
    time += 10 * MINUTE;
    window.dispatchEvent(new window.Event("focus"));
    await new Promise((done) => setTimeout(done, 0));
    assert.deepEqual(shown, ["5.0.0", "5.0.1"], "a later one still is said, and returning to the page is enough");
    watch.stop();
    const before = reads;
    await lookAfter(60);
    assert.equal(reads, before, "stopped, it looks no more");
});

test("nothing outside the web version's own files reaches the check", () => {
    const WEB = `src${sep}platform${sep}web${sep}`;
    const scripts = readdirSync(join(ROOT, "src"), { recursive: true }).filter((name) => name.endsWith(".js")).map((name) => join("src", name));
    for (const path of [...scripts, "main.js"]) {
        if (path.startsWith(WEB)) continue;
        assert.doesNotMatch(readFileSync(join(ROOT, path), "utf8"), /web\/newerVersion\.js/, path);
    }
});
