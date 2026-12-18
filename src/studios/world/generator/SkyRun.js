import { FILRODENSWMB } from "../../../config.js";

/**
 * The Aerial map's run (Layers 4b), in the generation worker: the module's own run
 * (Pipeline.runGenerator) on the Aerial map's terrain, its payload the Surface map's in shape
 * (GeneratorInput) with `sky`, wrapped in what only the sky does: **the world's ages as the sky
 * takes them** (plan §8, question 6). Each event kind says whether it reaches the sky
 * (GENERATOR.SKY.EVENTS): a people's event when its people lives in the sky (an invasion,
 * migration or colonisation only when it lives only there: a people of the ground does those
 * where the event was set); a plague, a famine (islands farm) and a trade boom always; a disaster
 * when its place lies under an island; a realm's event (collapse, civil war, union, trade war)
 * when a realm of the Aerial map holds its place, found by a pass without it first, as BandRun
 * finds a band's.
 *
 * `payload.sky`: `livesInSky` and `onlyInSky`, the culture ids living in the sky and only there.
 * The result carries `sky.events` (each event kept or dropped, and why).
 */
export async function runSky(payload, options, runGenerator) {
    const sky = payload.sky;
    const made = skyAges(payload.settings.ages ?? [], { livesInSky: new Set(sky.livesInSky), onlyInSky: new Set(sky.onlyInSky), landAt: (place) => landAt(payload, place) });
    const pass = (ages) => runGenerator({ ...payload, sky: { ...sky, pass: true }, settings: { ...payload.settings, ages } }, options);
    let ages = made.ages;
    let result = await pass(ages);
    // The realms' events: kept where a realm of the sky holds their place, then the run again with them
    if (made.pending.length && result.ages.run === result.ages.asked) {
        const held = holdEvents(made, { result, ages, payload });
        if (held.some((age, k) => age.events.length !== ages[k].events.length)) {
            ages = held;
            result = await pass(ages);
        }
    }
    result.sky = { events: { kept: made.kept, dropped: made.dropped } };
    return result;
}

/**
 * The world's ages as the sky takes them: each event kept by the table, the realms' events waiting
 * (`pending`) for the pass that finds the realms of the sky. An event of a place that names none
 * stays on the ground.
 * @param {object[]} ages
 * @param {{livesInSky: Set<string>, onlyInSky: Set<string>, landAt: function({x: number, y: number}): boolean}} options
 * @returns {{ages: object[], kept: object[], dropped: object[], pending: object[]}}
 */
export function skyAges(ages, { livesInSky, onlyInSky, landAt: isLand }) {
    const table = FILRODENSWMB.GENERATOR.SKY.EVENTS;
    const kept = [];
    const dropped = [];
    const pending = [];
    const out = ages.map((age, index) => ({
        ...age,
        events: (age.events ?? []).flatMap((event) => {
            const rule = table[event.kind] ?? "never";
            const note = (list, why) => list.push({ age: index, kind: event.kind, why });
            if (rule === "always") return note(kept, "always"), [event];
            if (rule === "never") return note(dropped, "never"), [];
            if (rule === "culture") return livesInSky.has(event.culture) ? (note(kept, "livesInSky"), [event]) : (note(dropped, "livesBelow"), []);
            if (rule === "only") return onlyInSky.has(event.culture) ? (note(kept, "onlyInSky"), [event]) : (note(dropped, livesInSky.has(event.culture) ? "bothWorlds" : "livesBelow"), []);
            if (!event.place) return note(dropped, "noPlace"), [];
            if (rule === "held") return pending.push({ age: index, event }), [];
            if (rule === "under") return isLand(event.place) ? (note(kept, "underIsland"), [event]) : (note(dropped, "notUnderIsland"), []);
            return note(dropped, "never"), [];
        }),
    }));
    return { ages: out, kept, dropped, pending };
}

/**
 * The realms' events after a pass without them: each kept where a realm of the sky, in its age,
 * holds the model cell at its place; else dropped. Returns the ages with them added.
 */
function holdEvents(made, { result, ages, payload }) {
    const out = ages.map((age) => ({ ...age, events: [...age.events] }));
    const last = out.length - 1;
    for (const { age, event } of made.pending) {
        const realm = age === last ? result.modelCells?.realm : result.history?.[age]?.realm;
        const cell = cellAt(payload, event.place);
        if (!realm || cell < 0 || !(realm[cell] >= 0)) {
            made.dropped.push({ age, kind: event.kind, why: "notHeld" });
            continue;
        }
        made.kept.push({ age, kind: event.kind, why: "held" });
        out[age].events.push(event);
    }
    return out;
}

/** The model cell under a map point, or -1 off the map. */
function cellAt(payload, { x, y }) {
    const [px, py] = [Math.floor(x), Math.floor(y)];
    if (px < 0 || py < 0 || px >= payload.width || py >= payload.height) return -1;
    return payload.modelOf[py * payload.width + px];
}

/** Whether a map point stands on an island of the sky: its height above the map's sea of cloud. */
function landAt(payload, { x, y }) {
    const [px, py] = [Math.floor(x), Math.floor(y)];
    if (px < 0 || py < 0 || px >= payload.width || py >= payload.height) return false;
    return payload.elevation[py * payload.width + px] > payload.seaLevel;
}
