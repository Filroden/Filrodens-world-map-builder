import { platform } from "../../../platform/index.js";
import { WorldRecord } from "../../../kernel/worlds/WorldRecord.js";
import { panelSettings } from "../generator/GeneratorSettings.js";
import { GeologyPanel } from "../layers/GeologyPanel.js";
import { UndergroundFile } from "../layers/UndergroundFile.js";
import { Generation } from "./Generation.js";
import { RunInputs, SURFACE_INPUTS } from "./RunInputs.js";
import { RUN_REVISIONS, RunRevisions } from "./RunRevisions.js";
import { RunSources } from "./RunSources.js";
import { SettlementMaps } from "./SettlementMaps.js";
import { StaleNotice } from "./StaleNotice.js";

/**
 * The order the world's maps are brought up to date (board S2): the Geology map first (its rock is
 * made from the Surface map's terrain, not its run, and a run reads the deposits in it), then the
 * surface, which everything else reads, then what lies under it and over it, then the settlement
 * maps, which read the maps they sit on. The Aerial map's run (Layers 4) takes its place by
 * registering in MAP_RUNS.
 */
export const MAP_ORDER = Object.freeze(["geology", "surface", "underground", "aerial", "settlement"]);

/**
 * **A run per map type** (FA3, FA1's 8.1 to 8.3 and 8.5): what bringing each kind of the world's
 * maps up to date takes, registered once, so Generate all, the overview's notice, the rail's count,
 * Generate and its guard, and the action notice at the head of each tool's panel read the map type's
 * run rather than tell map types apart by name (rules.md, comparable layers; decision 64). The
 * World studio's definition registers them (`runs`; StudioRegistry checks their shape). B3 adds the
 * Underground map's run here: a second step (`steps`), its inputs, its revision and what it reads.
 *
 * Each run:
 * - `maps(app, {compute})`: the world's maps of its kind, each `{id, type, name, state, also, offers}`, the state
 *   one of `noRun` (could be done), `current`, `stale` (needs doing, run by Generate all), `older`
 *   (made by older rules: counted, but run only when ticked; Ken, FA3 §8), `leftOut` (FA2: its file
 *   can't be read here) or `pinGone` (a settlement map with nothing to be made from). The last two
 *   are never run: they wait for the user's choice. A map can be several things at once (Ken, FA3
 *   testing): its `state` is the most pressing, which says where its row goes, and `also` lists the
 *   other needs-doing states it is in besides (an Out of date map made by an older generator:
 *   `also: ["older"]`), and `offers` what could be done besides (`terrain`: the Surface map's older
 *   terrain rules, whose update Map setup offers), so every place that lists it says all of them,
 *   needs doing first;
 * - `steps(map)`: what bringing it up to date takes, in order (one step for every map type today);
 * - `run(app, maps, {ran})`: brings the chosen maps of its kind up to date without asking again
 *   (Generate all's dialogue has asked); resolves with `{ran, stop}` (stop: end Generate all here);
 * - `line(map)`: what its row says (a localisation key), by state;
 * - `reads(app)`: the maps its run reads, as the guard asks about them (GenerateGuard); a read
 *   with `refreshFirst` is brought up to date first without asking (decision 58), and its `notice`
 *   is the Run section's line while it is out of date;
 * - `inputs` (RunInputs) and `revision` (RunRevisions), where the run keeps them;
 * - `notice(app)`: its action notice at the head of every one of its tools (FA3, 5.4), or null.
 *
 * Every function reads only what it is given (an app may be a test's plain object).
 */

/** The Surface map's run and pins, read from its document while another map's is in view (Sub B2b1). */
const onSurface = (app, read) => (typeof app.onSurface === "function" ? app.onSurface(read) : read());

const LINES = Object.freeze({
    noRun: "FILRODENSWMB.UI.GenerateAllNoRun",
    current: "FILRODENSWMB.UI.GenerateAllCurrent",
    stale: "FILRODENSWMB.UI.GenerateAllStale",
    older: "FILRODENSWMB.UI.GenerateAllOlder",
    leftOut: "FILRODENSWMB.UI.GenerateAllLeftOut",
    pinGone: "FILRODENSWMB.UI.GenerateAllPinGone",
});

/** A run's line: its own for a state, else the common one. */
const lineOf = (own) => (map) => own[map.state] ?? LINES[map.state] ?? LINES.stale;

/** The Geology map: refreshed from the surface (GeologyMap; decision 58). */
export const GEOLOGY_RUN = Object.freeze({
    maps(app) {
        const geology = app.geology;
        const name = platform.i18n.localize("FILRODENSWMB.UI.LayerGeologyFull");
        const id = WorldRecord.openId("geology", geology?.mapId ?? null);
        // Left out (FA2): listed apart, never refreshed over until the user chooses
        if (geology?.leftOut) return [{ id, type: "geology", name, state: "leftOut" }];
        if (!geology?.exists) return [];
        const older = !!(geology.older && geology.refreshable);
        const state = geology.stale ? "stale" : older ? "older" : "current";
        return [{ id, type: "geology", name, state, also: state === "stale" && older ? ["older"] : [] }];
    },
    steps: () => ["refresh"],
    async run(app) {
        // Refreshed without asking again: Generate all's dialogue named it
        return { ran: !!(await app.refreshGeologyNow?.()), stop: false };
    },
    line: lineOf({ stale: "FILRODENSWMB.UI.GenerateAllGeologyStale", older: "FILRODENSWMB.UI.GenerateAllOlderGeology" }),
    reads: () => [],
    revision: RUN_REVISIONS.geology,
    notice(app) {
        const geology = app.geology;
        if (!geology?.exists || !(geology.stale || geology.older)) return null;
        return GeologyPanel.notice(app, { classes: "fwmb-geology-stale" });
    },
});

/** The Surface map: Peoples and realms' run (Generation). */
export const SURFACE_RUN = Object.freeze({
    maps(app) {
        const { state, also } = onSurface(app, () => {
            if (!app.modelRun) return { state: "noRun", also: [] };
            const older = RunRevisions.isOlder("surface", app, app.uiState);
            if (RunInputs.stale(app)) return { state: "stale", also: older ? ["older"] : [] };
            return { state: older ? "older" : "current", also: [] };
        });
        // Its older terrain rules (an offer, never counted; see MapStudio.surfaceNotice)
        const offers = app.terrainOffer?.() ? ["terrain"] : [];
        return [{ id: WorldRecord.openId("surface", app.currentSaveId ?? null), type: "surface", name: platform.i18n.localize("FILRODENSWMB.UI.LayerSurfaceFull"), state, also, offers }];
    },
    steps: () => ["run"],
    async run(app) {
        // Run on the Surface map's document: another map's may be in view (Sub B2b1)
        if (app.surfaceDocument && app.document !== app.surfaceDocument) await app.showMap?.();
        const done = await Generation.run(app, { confirmed: true });
        return { ran: !!done, stop: !done };
    },
    line: lineOf({}),
    /**
     * Its world's Geology map, while the run would read it (RunSources.geologyReads: Mines on, or
     * Underground settlements with a culture living below), out of date or not. Refreshed first
     * when out of date, never asked about (decision 58).
     */
    reads(app) {
        const geology = app.geology;
        if (!geology?.exists) return [];
        const reads = RunSources.geologyReads(app, panelSettings(app.uiState?.generatorSettings));
        if (!reads.rock && !reads.deposits) return [];
        return [
            {
                id: WorldRecord.openId("geology", geology.mapId ?? null),
                type: "geology",
                name: platform.i18n.localize("FILRODENSWMB.UI.LayerGeologyFull"),
                state: geology.stale ? "stale" : "current",
                refreshFirst: true,
                notice: (at) => GeologyPanel.notice(at, { line: "FILRODENSWMB.UI.GenerateGeologyStale", classes: "fwmb-generate-geology" }),
            },
        ];
    },
    ready: (app) => Generation.ready(app),
    inputs: SURFACE_INPUTS,
    revision: RUN_REVISIONS.surface,
    // Its own states (a held world out of date, older terrain) live in the studio (MapStudio.surfaceNotice)
    notice: (app) => app.surfaceNotice?.() ?? null,
});

/** An Underground map: its caverns refreshed from the surface (UndergroundStudio). Its run comes with B3. */
export const UNDERGROUND_RUN = Object.freeze({
    maps(app) {
        const underground = app.underground;
        const made = (underground?.made ?? []).map((map) => ({ id: map.id, type: "underground", name: map.names.full, state: map.stale ? "stale" : "current" }));
        const format = (key, values) => platform.i18n.format(key, values);
        const leftOut = (underground?.leftOut ?? []).map((held) => ({ id: held.mapId, type: "underground", name: UndergroundFile.names(held, format).full, state: "leftOut" }));
        return [...made, ...leftOut];
    },
    steps: () => ["refresh"],
    async run(app, maps) {
        let ran = false;
        for (const chosen of maps) {
            if (!(await app.refreshUndergroundNow?.(chosen.id))) continue;
            ran = true;
            // Its refresh line (Sub B2b2): what of the reader's it kept, where there was any
            const report = app.underground?.find(chosen.id)?.report;
            if (report && (report.caverns.kept || report.tunnels.kept)) {
                const number = (value) => value.toLocaleString(platform.i18n.lang);
                platform.notify.info(platform.i18n.format("FILRODENSWMB.UI.GenerateAllUndergroundKept", { name: chosen.name, caverns: number(report.caverns.kept), tunnels: number(report.tunnels.kept) }));
            }
        }
        return { ran, stop: false };
    },
    line: lineOf({ stale: "FILRODENSWMB.UI.GenerateAllGeologyStale" }),
    reads: () => [],
    notice(app) {
        const map = app.undergroundShown;
        if (!map?.exists || !map.stale) return null;
        return StaleNotice.refresh({ line: "FILRODENSWMB.UI.UndergroundStaleLine", action: "refreshUnderground", mapId: map.id, off: app.viewOnly ? app.viewOnlyHint?.() : null, busy: map.busy, classes: "fwmb-underground-stale" });
    },
});

/** Settlement maps: each made again from its pin as it is now (SettlementMaps, LocalController.regenerate). */
export const SETTLEMENT_RUN = Object.freeze({
    maps(app, { compute = false } = {}) {
        return onSurface(app, () => SettlementMaps.forGenerateAll(app, { compute })).map((map) => ({ ...map, name: platform.i18n.format("FILRODENSWMB.UI.GenerateAllSettlementName", { name: map.name }) }));
    },
    steps: () => ["regenerate"],
    // Run after the maps before it whenever any of them ran, chosen or not: the Surface map's run
    // can leave more settlement maps Out of date than the dialogue listed
    followsRuns: true,
    /**
     * The chosen settlement maps and those Out of date now (the Surface map's run may have changed
     * more of them since the dialogue), each made again from its pin, without being opened.
     */
    async run(app, maps) {
        const made = await SettlementMaps.regenerateStale(app, { also: maps.map((map) => map.id) });
        return { ran: made > 0, stop: false };
    },
    line: lineOf({ older: "FILRODENSWMB.UI.GenerateAllOlderSettlement" }),
    /** The Surface map's run, which a settlement map is made from (FA3, 8.2: its Generate again asks the guard). */
    reads(app) {
        const run = SURFACE_RUN.maps(app)[0];
        return run.state === "noRun" ? [] : [run];
    },
    revision: RUN_REVISIONS.settlement,
    notice: () => null,
});

/** The runs by map type, in MAP_ORDER. */
export const MAP_RUNS = Object.freeze({ geology: GEOLOGY_RUN, surface: SURFACE_RUN, underground: UNDERGROUND_RUN, settlement: SETTLEMENT_RUN });

export const MapRuns = Object.freeze({
    /** A map type's run, or null. */
    of(type) {
        return MAP_RUNS[type] ?? null;
    },

    /** Every registered run with its type, in MAP_ORDER. */
    all() {
        return MAP_ORDER.filter((type) => MAP_RUNS[type]).map((type) => ({ type, run: MAP_RUNS[type] }));
    },
});
