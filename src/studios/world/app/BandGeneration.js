import { FILRODENSWMB } from "../../../config.js";
import { platform } from "../../../platform/index.js";
import { BandCells } from "../generator/BandCells.js";
import { generateInBackground } from "../generator/Generate.js";
import { culturesBelow, dwellingOf, miningAffinityOf, panelSettings, resolveUnderground } from "../generator/GeneratorSettings.js";
import { CavernRemake } from "../layers/CavernRemake.js";
import { Geology } from "../layers/Geology.js";
import { Links } from "../layers/Links.js";
import { LINK_KINDS } from "../../../kernel/worlds/WorldRecord.js";
import { RenderTimer } from "../../../kernel/util/RenderTimer.js";
import { BandReads } from "./BandReads.js";
import { Generation, RunProgress } from "./Generation.js";
import { LinkSeats } from "./LinkSeats.js";
import { isKept } from "./Regeneration.js";
import { UNDERGROUND_INPUTS } from "./RunInputs.js";
import { RunSources } from "./RunSources.js";
import { WorldLinks } from "./WorldLinks.js";
import * as ExactMath from "../../../kernel/util/ExactMath.js";

/**
 * An Underground map's run (B3b; b3-plan.md §3, case A): Peoples and realms on a band. The run is
 * the module's own (Pipeline.runGenerator, which hands a band's payload to BandRun) on the band's
 * cells (BandCells), in the generation worker; what it makes is written onto the band's own
 * document by Generation.apply, with the band's tiers, styles, fingerprint and revision.
 *
 * - **Its settings** are the Surface map's Peoples and realms settings (seed, name style, World,
 *   Output) with the band's own over them (`runSettings` in its file, kept for B3's panel); its ages
 *   are always the world's, each event kind reaching below as GENERATOR.BAND.EVENTS says.
 * - **Its peoples** are the world's cultures living below (Dwelling Underground or Both), each with
 *   the band's homelands for it (`homelands` in its file; Auto where none are given) and no surface
 *   climate (below, the floor's biomes are the climate).
 * - **Its mines** (Ken, B3a's checkpoint) work the Geology map's deposits within reach for the band's
 *   own people's demand first, never a deposit a run above works (the Surface map's, the bands above).
 * - **Its gates** (top band only): about one place in eight (NEAR_SURFACE_SHARE) near the surface,
 *   in caverns the world gave a cave mouth first, then under the least rock, each with a way up clear
 *   of the surface's settlements (GATE_CLEAR_KM). The gate is kept on its pin (`generated.gate` and
 *   `gateAt`), and WorldLinks.generate makes it a cave mouth naming the pin as its place, so a
 *   refresh keeps it. A cave mouth with a settlement at each end (Layers 2.5b) is a gate first,
 *   whatever the share, and not kept clear of its own settlement above.
 *
 * Pure of the canvas: it reads the band's map (UndergroundMap) and the Surface map through the studio.
 */
export class BandGeneration {
    /** The band (UndergroundMap) whose document is in the studio's hands now, or null. */
    static bandOf(app) {
        return BandReads.bandIn(app);
    }

    /**
     * Reads or writes on a band's document, whichever map is in view: the studio's document is
     * that band's while `work` runs (synchronously), and the one in view again after.
     */
    static onBand(app, map, work) {
        if (!map || app.document === map.document) return work();
        const was = app.document;
        app.document = map.document;
        try {
            return work();
        } finally {
            app.document = was;
        }
    }

    /** Whether a band can be run now: made, with its mesh, mask and floor. */
    static ready(map) {
        return !!(map?.exists && map.meshSession?.mesh && map.mask);
    }

    /** The world's cultures living below (Dwelling Underground or Both). */
    static cultures(app) {
        return culturesBelow(app.uiState?.cultures ?? []);
    }

    /**
     * A band's Peoples and realms settings: the Surface map's, with the band's own over them, and
     * the world's ages.
     * @returns {object} As GeneratorSettings.panelSettings gives them.
     */
    static settings(app, map) {
        const surface = app.uiState?.generatorSettings ?? {};
        const own = map?.file?.runSettings ?? {};
        return panelSettings({ ...surface, ...own, ages: surface.ages, underground: surface.underground });
    }

    /**
     * Keeps a band's own settings (its seed, name style, Society and Output) in its file: made
     * from the Surface map's when first changed or first run (b3-plan.md §10, 2), its own after.
     * The ages and the world's Underground settings are never kept here.
     */
    static keepSettings(map, settings) {
        if (!map?.file) return;
        const { seed, nameBase, world, output } = panelSettings(settings);
        map.file = { ...map.file, runSettings: structuredClone({ seed, nameBase, world, output }) };
        map.changed = true;
    }

    /** A band's homelands, by culture id: points in map pixels (see CultureMarkers). */
    static homelands(map) {
        return map?.file?.homelands ?? {};
    }

    /**
     * Whether a run reads the Geology map's deposits for a band: the world's Mines setting on, and
     * the Geology map made.
     */
    static readsDeposits(app, settings) {
        return !!app.geology?.exists && resolveUnderground(settings?.underground, app.uiState?.cultures ?? []).mines;
    }

    /**
     * A band's cells (BandCells.build) from its map as it is now.
     * @returns {object}
     */
    static cells(app, map, density = 1) {
        return map.bandCells(density);
    }

    /**
     * The settlement pins on a band the run builds on, as seats (see RunSources.seats): each pin
     * of a settlement tier the world model makes (the Surface map's), hand-placed or kept, by the
     * run's cell under its point, with the population entered on it.
     */
    static seats(app, map, built) {
        const styles = new Map((app.uiState?.customPinStyles ?? []).map((style) => [style.id, style]));
        const width = map.frame().width;
        const seats = [];
        for (const pin of map.document.mapPins ?? []) {
            if (!isKept(pin)) continue;
            const { kind, target } = RunSources.seatOf(pin, styles.get(pin.pinStyle)?.tier);
            if (!kind || !Number.isFinite(pin.x) || !Number.isFinite(pin.y)) continue;
            const node = built.pixelNode[Math.floor(pin.y) * width + Math.floor(pin.x)];
            if (!(node >= 0)) continue;
            const seat = { cell: node, kind, pin: pin.id, x: pin.x, y: pin.y, land: true };
            if (target !== null && kind !== "castle") seat.target = target;
            seats.push(seat);
        }
        return seats;
    }

    /**
     * The band's links with a settlement at each end (Layers 2.5b; see LinkSeats) as seats of a
     * town, after the pins': each where it stands on dry floor, or on the nearest dry floor within
     * RunSources.SEAT_SHORE_PX (a cave mouth stands by its cavern's wall), or in a dry cavern too
     * small to have a pixel of floor drawn, on the cell the run keeps for it (see BandCells). One in
     * rock, or in dark water or a drowned cavern, is sent with why (`refused`), so the run's report
     * names it.
     */
    static linkSeats(app, map, built) {
        const marked = this.onBand(app, map, () => LinkSeats.marked(app));
        if (!marked.length) return [];
        const floor = map.floor();
        const dry = (pixel) => built.pixelNode[pixel] >= 0 && floor.kinds[floor.classes[pixel]]?.group === "floor";
        return marked.map((link) => {
            const { x, y } = LinkSeats.pointOf(app, link);
            const seat = { cell: -1, kind: "town", link: link.id, x, y, land: true };
            const pixel = nearestPixel(floor, x, y, RunSources.SEAT_SHORE_PX, dry);
            if (!pixel) {
                const index = map.caverns.indexOf(CavernRemake.cavernAt(map.caverns, link.x, link.y, 0));
                const node = index >= 0 ? (built.nodeOf[built.heartOf[index]] ?? -1) : -1;
                if (node >= 0 && built.cavernOf[node] === index && !built.cells.water[node]) return { ...seat, cell: node };
                const wet = index >= 0 && map.network.nodes[index]?.kind !== "cavern";
                return { ...seat, land: false, refused: wet ? "water" : "rock" };
            }
            const here = pixel.x === Math.floor(x) && pixel.y === Math.floor(y);
            return { ...seat, cell: built.pixelNode[pixel.y * floor.width + pixel.x], ...(here ? {} : { at: [pixel.x + 0.5, pixel.y + 0.5] }) };
        });
    }

    /**
     * The run's payload for a band (BandRun's): the Surface map's payload's shape, with the band's
     * cells in place of its terrain.
     * @param {object} app
     * @param {object} map - The band (UndergroundMap).
     * @param {object} settings - Its settings (see settings).
     * @param {object} built - Its cells (see cells).
     * @returns {object}
     */
    static payload(app, map, settings, built) {
        const all = app.uiState?.cultures ?? [];
        const below = this.cultures(app);
        const homelands = this.homelands(map);
        const cultures = below.map((culture) => ({ ...structuredClone(culture), habitat: { coast: culture.habitat?.coast ?? 0, river: 0 }, homelands: structuredClone(homelands[culture.id] ?? []) }));
        const frame = map.frame();
        const BAND = FILRODENSWMB.GENERATOR.BAND;
        const geology = app.geology;
        let deposits = null;
        let geologySeed = 0;
        if (this.readsDeposits(app, settings)) {
            const taken = BandReads.takenAbove(app, map);
            deposits = RunSources.depositsShown(geology.made.deposits).filter((deposit) => !taken.has(deposit.id));
            geologySeed = Geology.seedOf(geology.file?.seed ?? "");
        }
        return {
            width: frame.width,
            height: frame.height,
            seaLevel: 0,
            metresPerUnit: 1,
            kmPerPx: frame.kmPerPx,
            modelOf: built.pixelNode.slice(),
            rivers: { pixelsPerBaseline: 1, list: [] },
            mapSeed: String(map.file.seed ?? ""),
            settings: { seed: settings.seed || undefined, nameBase: settings.nameBase, world: settings.world, ages: settings.ages, cultures, underground: { settlements: false, mines: false } },
            seats: [...this.seats(app, map, built), ...this.linkSeats(app, map, built)],
            revision: BAND.SURFACE_RULES[BAND.REVISION],
            userRegions: null,
            routes: [],
            influences: null,
            geologySeed,
            band: {
                cells: built.cells,
                tunnelEdges: built.tunnelEdges,
                graph: BandCells.modelGraph(map.meshSession.mesh),
                modelOf: built.modelOf,
                nodeOf: built.nodeOf,
                cavernOf: built.cavernOf,
                cavernIds: map.caverns.map((record) => record.id),
                livesBelow: below.map((culture) => culture.id),
                onlyBelow: all.filter((culture) => dwellingOf(culture) === "underground").map((culture) => culture.id),
                deposits,
                miningAffinity: Object.fromEntries(below.map((culture) => [culture.id, miningAffinityOf(culture)])),
            },
        };
    }

    /**
     * The band mesh's session given aggregates (MeshBuilder's CellAggregates) read from its floor,
     * so regions and roads are written on it as on the Surface map's (MaterialiseRegions,
     * MaterialiseRoutes): every display cell land but those mostly dark water (rock is land, so a
     * realm holds the rock it claims), and rock standing ROCK_HEIGHT above the floor, so a road's
     * legs keep to the floor (RoutePath.terrainCost) where the floor allows.
     * @param {object} map
     * @returns {object} The aggregates set.
     */
    static aggregates(map) {
        const session = map.meshSession;
        const floor = map.floor();
        const kept = AGGREGATES.get(session);
        if (kept?.floor === floor) return kept.aggregates;
        const mesh = session.mesh;
        const n = mesh.cellCount;
        const raster = mesh.cellRaster;
        const group = floor.kinds.map((kind) => (kind.group === "water" ? 2 : kind.group === "floor" ? 1 : 0));
        const count = new Int32Array(n);
        const water = new Int32Array(n);
        const rock = new Int32Array(n);
        for (let pixel = 0; pixel < floor.classes.length; pixel++) {
            const cell = raster[pixel];
            if (cell < 0) continue;
            count[cell]++;
            const g = group[floor.classes[pixel]];
            if (g === 2) water[cell]++;
            else if (g === 0) rock[cell]++;
        }
        const aggregates = {
            count,
            landCount: new Int32Array(n),
            riverCount: new Int32Array(n),
            meanElevation: new Float32Array(n),
            landFraction: new Float32Array(n),
            land: new Uint8Array(n),
            seaLevel: 0,
        };
        for (let cell = 0; cell < n; cell++) {
            const all = count[cell] || 1;
            aggregates.landCount[cell] = count[cell] - water[cell];
            aggregates.landFraction[cell] = (count[cell] - water[cell]) / all;
            aggregates.land[cell] = water[cell] * 2 > count[cell] ? 0 : 1;
            aggregates.meanElevation[cell] = (rock[cell] / all) * ROCK_HEIGHT;
        }
        session.aggregates = aggregates;
        AGGREGATES.set(session, { floor, aggregates });
        return aggregates;
    }

    /**
     * Runs Peoples and realms on a band, as Generation.run does on the Surface map: under the
     * processing overlay with its progress and Cancel, then written onto the band's document as one
     * undo step of its own.
     * @param {object} app
     * @param {object} map - The band (UndergroundMap).
     * @param {{confirmed?: boolean}} [options] - Asked already (Update all).
     * @returns {Promise<boolean>} Whether content was added.
     */
    static async run(app, map, { confirmed = false } = {}) {
        if (app.viewOnly || !map) return false;
        if (!this.ready(map)) {
            platform.notify.warn(platform.i18n.localize("FILRODENSWMB.UI.MapNotReady"));
            return false;
        }
        if (!this.cultures(app).length) {
            platform.notify.warn(platform.i18n.localize("FILRODENSWMB.UI.BandNoCultures"));
            return false;
        }
        const settings = this.settings(app, map);
        settings.output.defaultStyles ??= Generation.stylesLookOlder(app);
        if (!confirmed && !(await this.onBand(app, map, () => Generation.confirmAgain(app)))) return false;
        try {
            const result = await app.runCancellable(Generation.stageText(FILRODENSWMB.GENERATOR.STAGES[0].id, 0), (signal, overlay) => this.#work(app, map, settings, signal, overlay));
            return !!result;
        } catch (error) {
            console.error("FWMB | An Underground map's run failed:", error);
            platform.notify.error(platform.i18n.localize("FILRODENSWMB.UI.GenerateFailed"));
            return false;
        }
    }

    /** The run under the overlay: the band's cells and payload here, the run in the worker, then written onto the band. */
    static async #work(app, map, settings, signal, overlay) {
        const progress = new RunProgress(overlay, (stage, pct, age, ages) => Generation.stageText(stage, pct, age, ages));
        const stop = new AbortController();
        let offered = 0;
        const onProgress = ({ stage, pct, age, ages }) => {
            progress.update(stage, pct, age, ages);
            const finished = (age ?? 1) - 1;
            if (finished > offered && !stop.signal.aborted) {
                offered = finished;
                overlay.keep?.(platform.i18n.format("FILRODENSWMB.UI.GenerateKeepAges", { count: finished }), () => {
                    stop.abort();
                    overlay.keep?.(null);
                });
            }
        };
        const timer = new RenderTimer();
        timer.begin(`Peoples and realms on ${map.names.full}`);
        try {
            // The Geology map's deposits, once it is loaded or made (see Generation.belowReads)
            if (resolveUnderground(settings.underground, app.uiState?.cultures ?? []).mines) await app.geology?.ready?.().catch(() => {});
            let mark = performance.now();
            const built = this.cells(app, map, settings.world?.density ?? 1);
            mark = timer.lap("The band's cells", mark, `${built.cells.count} cells`);
            const payload = this.payload(app, map, settings, built);
            const result = await generateInBackground(() => ({ ...payload, modelOf: built.pixelNode.slice() }), { signal, stopSignal: stop.signal, onProgress }).catch((error) => {
                if (error?.name === "AbortError") return null;
                throw error;
            });
            if (!result) return null;
            mark = timer.lap("The run (in the worker)", mark);
            progress.update("materialise", 100);
            this.apply(app, map, result, settings);
            timer.lap("Writing onto the map", mark);
            return result;
        } finally {
            const summary = timer.end();
            if (summary) console.log(summary);
            progress.stop();
        }
    }

    /**
     * Writes a band's run onto its document (Generation.apply with the band's tiers, styles,
     * fingerprint and revision), its gates placed on the top band, as one undo step of the band.
     * @param {object} app
     * @param {object} map
     * @param {object} result - BandRun's result.
     * @param {object} settings - The settings it ran with.
     */
    static apply(app, map, result, settings) {
        this.aggregates(map);
        const top = BandReads.isTop(app, map);
        const inView = app.document === map.document;
        const linksBefore = WorldLinks.all(app);
        this.onBand(app, map, () =>
            Generation.apply(app, result, settings.output, {
                // Its places take the Surface map's tiers and styles, by the same rules (Ken's B3c
                // tests: one set of styles above and below)
                layer: {
                    inputs: UNDERGROUND_INPUTS,
                    quiet: !inView,
                    placed: (pins) => {
                        this.#records(pins, result);
                        if (top) this.gates(app, map, pins, result);
                    },
                    written: (modelRun) => {
                        modelRun.bandRevision = FILRODENSWMB.GENERATOR.BAND.REVISION;
                        modelRun.band = report(result, map, top, modelRun.run);
                    },
                    links: () => {
                        // The top band's gates as cave mouths naming their places (see WorldLinks.generate)
                        if (top) WorldLinks.generate(app, { maps: [map.id] });
                        return WorldLinks.stepOf(app, linksBefore) ?? null;
                    },
                },
            }),
        );
        // The settings it ran with are the band's own from now on, the Surface map's changes no longer followed
        this.keepSettings(map, settings);
        map.changed = true;
        map.stamp++;
        if (!inView) {
            app._repaintVectors?.();
            app.view?.render(["context"]);
            app.markDirty?.();
        }
    }

    /** Each band pin the record of its place (L-under's fields): below ground, and a settlement's or castle's cavern. */
    static #records(pins, result) {
        for (const pin of pins) {
            const generated = pin.generated;
            if (!generated) continue;
            generated.underground = true;
            if (generated.kind !== "town" && generated.kind !== "castle") continue;
            const place = result.places?.[generated.sourceId];
            if (place?.cavern !== undefined) generated.cavern = place.cavern ?? null;
        }
    }

    /**
     * The top band's near-surface places and their gates (b3-plan.md §2; Y8's rule): about
     * NEAR_SURFACE_SHARE of its places, one a cavern, in caverns the world gave a cave mouth first
     * (the mouth is the gate), then under the least rock (a point of the cavern's outline under dry
     * land, the lowest clear of the surface's settlements by GATE_CLEAR_KM). Each gated pin keeps
     * its gate's link id and point (root pixels) on its record; WorldLinks.generate makes the link.
     *
     * The cave mouths with a settlement at each end come first (see #markedGates), and are not of
     * the share; no other place takes one of them, honoured or not, as its gate.
     * @param {object} app
     * @param {object} map - The top band.
     * @param {object[]} pins - The pins the run placed.
     * @param {object|null} [result] - The run's result, for its marked cave mouths' places.
     */
    static gates(app, map, pins, result = null) {
        const surface = WorldLinks.surfaceNow(app);
        if (!surface) return;
        const BAND = FILRODENSWMB.GENERATOR.BAND;
        const clearOf = [...surface.settlements, ...BandReads.caseBGates(app)];
        const marked = LinkSeats.marked(app).filter((link) => link.kind === LINK_KINDS.CAVE_MOUTH);
        const gated = this.#markedGates(app, { pins, marked, places: result, clearOf, kmPerRootPx: surface.kmPerRootPx });
        const towns = pins.filter((pin) => pin.generated && !pin.generated.nearSurface && TOWN_KINDS.has(pin.generated.kind ?? "town") && pin.generated.cavern);
        if (!towns.length) return;
        const records = new Map(map.caverns.map((record) => [record.id, record]));
        const clearPx = BAND.GATE_CLEAR_KM / surface.kmPerRootPx;
        const clear = (x, y) => !clearOf.some((point) => ExactMath.hypot(point.x - x, point.y - y) < clearPx);
        const taken = new Set(marked.map((link) => link.id));
        const generatedMouths = Links.caveMouths({ caverns: map.caverns, digestAt: surface.digestAt, settlements: surface.settlements, kmPerRootPx: surface.kmPerRootPx }).filter((mouth) => !taken.has(mouth.id));
        const mouths = new Map(generatedMouths.map((mouth) => [mouth.generated.key, mouth]));
        const wanted = Math.max(1, Math.round(towns.length * BAND.NEAR_SURFACE_SHARE));
        const rockOf = (pin) => records.get(pin.generated.cavern)?.rockM ?? Infinity;
        const mouthed = (pin) => (mouths.has(pin.generated.cavern) ? 0 : 1);
        const order = [...towns].sort((a, b) => mouthed(a) - mouthed(b) || rockOf(a) - rockOf(b) || (b.generated.population ?? 0) - (a.generated.population ?? 0) || (a.id < b.id ? -1 : 1));
        let count = 0;
        for (const pin of order) {
            if (count >= wanted) break;
            const cavern = pin.generated.cavern;
            if (gated.has(cavern)) continue;
            const record = records.get(cavern);
            if (!record) continue;
            const mouth = mouths.get(cavern);
            let gate = mouth ? { id: mouth.id, x: mouth.x, y: mouth.y } : null;
            if (!gate && !taken.has(`g${cavern}`)) {
                let best = null;
                for (let k = 0; k + 1 < (record.points?.length ?? 0); k += 2) {
                    const [x, y] = [record.points[k], record.points[k + 1]];
                    const ground = surface.digestAt(x, y);
                    if (!ground?.land || ground.sea || ground.lake || !clear(x, y)) continue;
                    if (!best || ground.heightM < best.heightM) best = { x, y, heightM: ground.heightM };
                }
                if (best) gate = { id: `g${cavern}`, x: best.x, y: best.y };
            }
            if (!gate) continue;
            gated.add(cavern);
            count++;
            Object.assign(pin.generated, { nearSurface: true, gate: gate.id, gateAt: { x: round16(gate.x), y: round16(gate.y) }, gateClearKm: nearestKm(clearOf, gate, surface.kmPerRootPx) });
        }
    }

    /**
     * The top band's marked cave mouths (Layers 2.5b) as gates of the settlements the run built at
     * them: each such pin (the run's own, or a kept one it built on) near the surface by its link,
     * its distance from the surface's settlements read without the link's own above.
     * @returns {Set<string>} The caverns they stand in, which take no other gate.
     */
    static #markedGates(app, { pins, marked, places: result, clearOf, kmPerRootPx }) {
        const gated = new Set();
        // A pin at two of them has the first's
        const done = new Set();
        const byLink = new Map((result?.seats?.links ?? []).filter((entry) => Number.isInteger(entry.place)).map((entry) => [entry.link, entry.place]));
        for (const link of marked) {
            const index = byLink.get(link.id);
            if (index === undefined) continue;
            const place = result.places[index];
            if (place.cavern) gated.add(place.cavern);
            const above = LinkSeats.built(app, link, LinkSeats.documentOf(app, link.upper))?.pin ?? null;
            const own = above ? WorldLinks.toRoot(app, above.x, above.y) : null;
            const others = own ? clearOf.filter((point) => ExactMath.hypot(point.x - own.x, point.y - own.y) > OWN_PX) : clearOf;
            const record = { nearSurface: true, gate: link.id, gateAt: { x: link.x, y: link.y }, gateClearKm: nearestKm(others, link, kmPerRootPx) };
            const kept = new Set(place.seat ?? []);
            // The run's figures are on a kept pin already (Generation.#writeSeats), on a hand-placed one as `modelled`
            for (const pin of [...pins.filter((each) => each.generated?.kind === "town" && each.generated.sourceId === index), ...(app.mapPins ?? []).filter((each) => kept.has(each.id))]) {
                const figures = pin.generated ?? pin.modelled;
                if (!figures || done.has(pin)) continue;
                done.add(pin);
                Object.assign(figures, record);
            }
        }
        return gated;
    }
}

/** The nearest pixel of a floor to a map point that `take` allows, within `reach` pixels each way: {x, y}, or null. */
function nearestPixel({ width, height }, x, y, reach, take) {
    const [cx, cy] = [Math.floor(x), Math.floor(y)];
    let best = null;
    let nearest = Infinity;
    for (let py = Math.max(0, cy - reach); py <= Math.min(height - 1, cy + reach); py++) {
        for (let px = Math.max(0, cx - reach); px <= Math.min(width - 1, cx + reach); px++) {
            const d = (px - cx) ** 2 + (py - cy) ** 2;
            if (d >= nearest || !take(py * width + px)) continue;
            nearest = d;
            best = { x: px, y: py };
        }
    }
    return best;
}

/** Two points this near (root pixels) are one settlement's: a link's own, read from the same pin. */
const OWN_PX = 1e-6;

/** Rock's height over the floor in a band's aggregates (mesh units; METRES_PER_UNIT each): a road pays about ten times a floor step to cross it. */
const ROCK_HEIGHT = 0.12;
/** Each band session's aggregates, with the floor they were read from. */
const AGGREGATES = new WeakMap();

/** The place kinds a gate may lead to: settlements, not castles or what an earlier age left. */
const TOWN_KINDS = new Set(["town"]);

/** The band's report as its run keeps it (modelRun.band): its events, mines, people, open floor and gates. */
function report(result, map, top, runId) {
    const band = result.band ?? {};
    const pins = map.document.mapPins ?? [];
    const gates = pins.filter((pin) => pin.generated?.nearSurface && pin.generated.run === runId);
    return {
        events: { kept: band.events?.kept?.length ?? 0, dropped: (band.events?.dropped ?? []).map(({ age, kind, why }) => ({ age, kind, why })) },
        mines: band.mines ? { own: band.mines.own?.length ?? 0, demand: { ...band.mines.demand }, worked: { ...band.mines.worked } } : null,
        people: band.people ?? 0,
        openKm2: band.openKm2 ?? 0,
        nodes: band.nodes ?? 0,
        top,
        gates: gates.length,
    };
}

/** How far a gate stands from the nearest point it keeps clear of, in km to one place; null with none to keep clear of. */
function nearestKm(points, at, kmPerRootPx) {
    let best = Infinity;
    for (const point of points) best = Math.min(best, ExactMath.hypot(point.x - at.x, point.y - at.y));
    return Number.isFinite(best) ? round1(best * kmPerRootPx) : null;
}

const round1 = (value) => Math.round(value * 10) / 10;
const round16 = (value) => Math.round(value * 16) / 16;
