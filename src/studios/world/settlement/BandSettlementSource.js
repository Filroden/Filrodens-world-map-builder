/**
 * The parent reader of an Underground map (L-under, `l-under-plan.md` §3 and §4, questions 2 and
 * 9): what a band holds, as plain data, for the settlement maps of its places. A band has no terrain,
 * only its caverns, floor, tunnels and run, so its source is its own; the Local studio turns it into
 * a place's input (PlaceInput), as it does a Surface map's SettlementSource.
 *
 * Each of its places (a town the run made, and a mine of its own) is read as the engine takes it:
 * - **its cavern:** its walls by bearing from the place (the cavern's outline, 72 bearings, to
 *   READ_KM), the dark water by bearing where the floor holds any within reach, its floor's biome at
 *   the place, its size and the rock overhead;
 * - **its tunnels:** each tunnel leaving its cavern, by the bearing from the place to where it
 *   leaves, with its class;
 * - **its gate** (a place near the surface, decision 77): the bearing from the place to its gate,
 *   the gate's point on the Surface map and the biome the Surface map shows there, for the full
 *   reading of the land before the gate (LocalInput.readingAt, on the Surface map's source);
 * - **its mine,** cultures, and its run cell's security and main culture;
 * - **its heat** (Layers 2.5c): the band's by its depth, as its cells' temperature (bandHeat).
 *
 * Read on the main thread; only the input made from it goes on to a worker. Nothing here touches
 * Foundry globals or the DOM.
 */
import { UserFigures } from "../app/UserFigures.js";
import { bandHeat } from "../generator/BandCells.js";
import { Caverns } from "../layers/Caverns.js";
import { Frame } from "../layers/Frame.js";
import { Tunnels } from "../layers/Tunnels.js";
import { SettlementSource } from "./SettlementSource.js";
import * as ExactMath from "../../../kernel/util/ExactMath.js";

/** How far (km) a cavern's walls and water are read from a place; beyond it they lie off any map. */
const READ_KM = 8;
/** Bearings read round a place (P-layers' Y2 record: every 5°). */
const BEARINGS = 72;
/** Dark water's kinds as the engine's: a lake, or a dark sea. */
const WATER = Object.freeze({ darkLake: "lake", darkSea: "sea", drowned: "lake" });

export class BandSettlementSource {
    /**
     * An Underground map's settlement source, worked out now.
     * @param {object} app - The World studio's controller.
     * @param {object} map - The band (UndergroundMap), made and run.
     * @param {{surface?: object|null}} [options] - The Surface map's settlement source, for the
     *     land before each gate (its full cell reading); none leaves the town before a gate on the
     *     engine's stand-ins.
     * @returns {object|null} Null while the band is not made.
     */
    static of(app, map, { surface = null } = {}) {
        const network = map?.network;
        const floor = map?.floor?.();
        const mask = map?.mask;
        const mesh = map?.meshSession?.mesh ?? null;
        if (!network || !floor || !mask || !mesh) return null;
        const frame = map.frame();
        const kmPerRootPx = network.kmPerPx;
        const kmPerPx = kmPerRootPx / frame.zoom;
        const run = onBand(app, map, () => SettlementSource.runCells(app));
        const ways = tunnelsOf(map, network, mesh, mask, frame.width);
        const heat = +bandHeat(map.file.band).toFixed(3);
        const places = [];
        for (const pin of map.document.mapPins ?? []) {
            if (!Number.isFinite(pin.x) || !Number.isFinite(pin.y)) continue;
            // A pin placed by hand (L-under b): a town in a cavern on a settlement's or an
            // underground tier's style, or a mine on the mine's; read from the cavern it stands in
            const generated = pin.generated ?? handOf(app, pin);
            if (!generated) continue;
            const index = mask[Math.floor(pin.y) * frame.width + Math.floor(pin.x)];
            const town = generated.kind === "town" && (generated.cavern || (generated.hand && map.caverns[index]));
            if (!town && generated.kind !== "mine") continue;
            const record = town ? (generated.cavern ? map.cavern(generated.cavern) : map.caverns[index]) : (map.caverns[index] ?? null);
            const k = record ? map.caverns.indexOf(record) : -1;
            const culture = generated.culture ?? pin.culture ?? null;
            const place = {
                id: pin.id,
                name: pin.name ?? "",
                x: pin.x,
                y: pin.y,
                kind: town ? "underground" : "mine",
                tier: generated.tier ?? null,
                capital: generated.tier === "capital",
                population: town ? UserFigures.shown(pin) : null,
                mix: generated.mix ?? (culture ? [{ culture, share: 1 }] : []),
                ...(generated.mine ? { mine: { ...generated.mine } } : {}),
                heat,
                cavern: record ? cavernOf(record, k, pin, { frame, floor, mask, kmPerPx, kmPerRootPx }) : null,
                tunnels: k >= 0 ? (ways.get(k) ?? []).map((way) => ({ bearing: bearingOf(way.at[0] - pin.x, way.at[1] - pin.y), class: way.class })) : [],
                ...runOf(run, pin),
            };
            if (generated.nearSurface && generated.gateAt) {
                const gate = Frame.fromRoot(frame, generated.gateAt.x, generated.gateAt.y);
                place.nearSurface = true;
                place.gate = { x: gate.x, y: gate.y };
                // A place standing at its gate (a cave mouth with a settlement at each end, Layers 2.5b)
                // has it on the side its cavern's heart is not
                const [hx, hy] = record?.heart ?? [];
                const from = ExactMath.hypot(gate.x - pin.x, gate.y - pin.y) < AT_GATE_PX && Number.isFinite(hx) ? Frame.fromRoot(frame, hx, hy) : pin;
                place.gateBearing = bearingOf(gate.x - from.x, gate.y - from.y);
                place.gateBiome = typeof app.onSurface === "function" ? app.onSurface(() => SettlementSource.biomeAt(app, gate.x, gate.y)) : null;
            }
            places.push(place);
        }
        return {
            mapSeed: app.uiState.mapSeed,
            band: { ...map.file.band },
            kmPerPx,
            places,
            surface,
            cultures: (app.uiState.cultures ?? []).map((c) => ({ id: c.id, name: c.name, colour: c.color, openness: c.openness ?? 0.5, nameBase: c.nameBase, names: c.names ?? null, heads: c.households?.heads ?? null })),
            nameBase: app.uiState.generatorSettings?.nameBase ?? "English",
        };
    }
}

/** How near its gate (map pixels) a place stands at it. */
const AT_GATE_PX = 1;

/**
 * A pin placed by hand as a band's place, or null (L-under b): a town where its style's tier is a
 * settlement's or an underground tier's, a mine where it is the mine's.
 */
function handOf(app, pin) {
    const tier = SettlementSource.tierOf(app, pin);
    const below = SettlementSource.handKind(tier);
    if (below === "mine") return { kind: "mine", tier, hand: true };
    if (below === "underground" || SettlementSource.isSettlement(app, { ...pin, generated: undefined })) return { kind: "town", tier, hand: true };
    return null;
}

/** Reads the studio as the band (its document in place of the shown one), as BandGeneration.onBand does. */
function onBand(app, map, read) {
    if (!map.document || app.document === map.document) return read();
    const was = app.document;
    app.document = map.document;
    try {
        return read();
    } finally {
        app.document = was;
    }
}

/** The compass bearing (0 north, clockwise) of a step in map axes, whole degrees. */
function bearingOf(dx, dy) {
    return (Math.round((ExactMath.atan2(dx, -dy) * 180) / Math.PI) + 360) % 360;
}

/** A unit step on a bearing, in map axes. */
function stepOf(bearing) {
    const a = (bearing * Math.PI) / 180;
    return [ExactMath.sin(a), -ExactMath.cos(a)];
}

/**
 * A place's cavern as the engine reads it: its walls by bearing from the place (the outline's
 * nearest crossing, in root pixels, to READ_KM), dark water by bearing on the floor, the floor's
 * biome at the place (else the cavern's commonest), its size and the rock overhead.
 */
function cavernOf(record, k, pin, { frame, floor, mask, kmPerPx, kmPerRootPx }) {
    const root = Frame.toRoot(frame, pin.x, pin.y);
    const points = record.points;
    const walls = [];
    for (let b = 0; b < BEARINGS; b++) {
        const [ux, uy] = stepOf((b * 360) / BEARINGS);
        let best = Infinity;
        for (let i = 0; i < points.length; i += 2) {
            const j = (i + 2) % points.length;
            const d = rayHit(root.x, root.y, ux, uy, points[i], points[i + 1], points[j], points[j + 1]);
            if (d < best) best = d;
        }
        walls.push(+Math.min(READ_KM, best * kmPerRootPx).toFixed(3));
    }
    // Dark water by bearing, on the floor as drawn, within the cavern and the reach
    const width = floor.width;
    const water = [];
    let wet = null;
    const reachPx = READ_KM / kmPerPx;
    for (let b = 0; b < BEARINGS; b++) {
        const [ux, uy] = stepOf((b * 360) / BEARINGS);
        let found = READ_KM;
        for (let s = 0; s <= reachPx; s += 0.25) {
            const x = Math.floor(pin.x + ux * s);
            const y = Math.floor(pin.y + uy * s);
            if (x < 0 || y < 0 || x >= width || y >= floor.height) break;
            const pixel = y * width + x;
            const kind = floor.kinds[floor.classes[pixel]];
            if (kind?.group === "water") {
                found = +(s * kmPerPx).toFixed(3);
                wet ??= WATER[kind.key] ?? "lake";
                break;
            }
            if (mask[pixel] !== k && mask[pixel] >= 0) break;
        }
        water.push(found);
    }
    return {
        id: record.id,
        radiusKm: +(Caverns.radiusOf(record) * kmPerRootPx).toFixed(2),
        rockM: Number.isFinite(record.rockM) ? Math.round(record.rockM) : null,
        floorBiome: floorBiomeOf(floor, mask, k, pin),
        outline: { reachKm: READ_KM, bearings: BEARINGS, distancesKm: walls },
        water: wet ? { kind: wet, capKm: READ_KM, bearings: BEARINGS, distancesKm: water } : null,
    };
}

/** The distance along a ray (x, y) + t(ux, uy) to a segment, or Infinity where it misses. */
function rayHit(x, y, ux, uy, ax, ay, bx, by) {
    const ex = bx - ax;
    const ey = by - ay;
    const den = ux * ey - uy * ex;
    if (Math.abs(den) < 1e-12) return Infinity;
    const t = ((ax - x) * ey - (ay - y) * ex) / den;
    const s = ((ax - x) * uy - (ay - y) * ux) / den;
    return t >= 0 && s >= 0 && s <= 1 ? t : Infinity;
}

/** The floor's biome at a place, else the commonest on its cavern's floor (a built-in key, or a world's own). */
function floorBiomeOf(floor, mask, k, pin) {
    const at = floor.kinds[floor.classes[Math.floor(pin.y) * floor.width + Math.floor(pin.x)]];
    if (at?.group === "floor") return at.key;
    const counts = new Map();
    for (let pixel = 0; pixel < floor.classes.length; pixel++) {
        if (mask[pixel] !== k || floor.kinds[floor.classes[pixel]]?.group !== "floor") continue;
        counts.set(floor.classes[pixel], (counts.get(floor.classes[pixel]) ?? 0) + 1);
    }
    let best = null;
    for (const [value, count] of counts) if (!best || count > best[1]) best = [value, count];
    return best ? floor.kinds[best[0]].key : null;
}

/**
 * Each cavern's tunnels (by its index in the band's caverns): where each tunnel leaving it leaves
 * (the first point of its drawn line, from its end in the cavern, out of the cavern's floor), and
 * its class.
 * @returns {Map<number, {at: number[], class: string}[]>}
 */
function tunnelsOf(map, network, mesh, mask, width) {
    const out = new Map();
    const add = (k, at, kind) => {
        if (!out.has(k)) out.set(k, []);
        out.get(k).push({ at, class: kind });
    };
    for (const tunnel of network.tunnels) {
        if (tunnel.a < 0 && tunnel.b < 0) continue;
        const line = Tunnels.drawnLine(tunnel.route, mesh, { meander: 0 });
        if (line.length < 2) continue;
        const leaves = (k, points) => {
            for (const p of points) {
                const value = mask[Math.floor(p[1]) * width + Math.floor(p[0])];
                if (value !== k) return p;
            }
            return points[points.length - 1];
        };
        if (tunnel.a >= 0) add(tunnel.a, leaves(tunnel.a, line), tunnel.class);
        if (tunnel.b >= 0 && tunnel.b !== tunnel.a) add(tunnel.b, leaves(tunnel.b, [...line].reverse()), tunnel.class);
    }
    return out;
}

/** A place's run cell: its security and main culture (the culture's id), where the band has a run. */
function runOf(run, pin) {
    if (!run?.people?.length) return {};
    let nearest = 0;
    let best = Infinity;
    for (let cell = 0; cell < run.people.length; cell++) {
        const d = (run.sites[2 * cell] - pin.x) ** 2 + (run.sites[2 * cell + 1] - pin.y) ** 2;
        if (d < best) {
            best = d;
            nearest = cell;
        }
    }
    return { security: run.security ? run.security[nearest] : null, runCulture: run.culture ? (run.culture[nearest] ?? null) : null };
}
