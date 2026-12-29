import { platform } from "../../../platform/index.js";
import { Measure } from "../../../kernel/data/Measure.js";
import { Generation } from "./Generation.js";
import { MapNotices } from "./MapNotices.js";
import { MAP_ORDER, MapRuns } from "./MapRuns.js";
import { WorldsPanel } from "./WorldsPanel.js";

// The order the world's maps are brought up to date (board S2), with the runs (FA3)
export { MAP_ORDER };

const DIALOG_TEMPLATE = "modules/filrodens-world-map-builder/templates/world/dialogs/update-all.hbs";

/**
 * Update all (v5, S0 step 4b; board S2; FA4a, decision 69: Update all renamed, offered in the
 * world overview's Needs doing heading): every map of the world that needs doing, in order
 * (MAP_ORDER), each as its own act would bring it up to date, keeping its edited and locked items.
 *
 * What each kind of map takes is its map type's run (MapRuns, FA3): Update all never tells map
 * types apart by name. Its dialogue's rows are the notice block's items (MapNotices), each with a
 * step number or a tick box before it and what acting does as its line, its reason in its chips'
 * tooltips (Ken, FA4a §10, 5). Maps come in these kinds (decision 69):
 * - **needs doing**, `stale` (Out of date): made from something that has changed since. Counted
 *   and run, the world's maps first, then the settlement maps in their own list.
 * - **needs doing**, `older` (Older rules; FA3, Ken's §8): counted, but its row starts **unticked**,
 *   since today's rules can change results the user accepted.
 * - **could be done** (`noRun`): a map with no run yet. Never counted, its row unticked.
 * - **not done here** (`leftOut`, Can't be opened; `pinGone`, Pin gone; and the Surface map's older
 *   terrain, an offer): each waits for the user's own choice, its line saying where it is done.
 *
 * Held regional worlds are left out, being their parent's: the dialogue names them. **Save world
 * when it finishes** saves the world once every run is done. The same order serves the single
 * Generate's guard (GenerateGuard), its other caller.
 */
export class UpdateAll {
    /**
     * Maps in the order they are run (MAP_ORDER; maps of one type keep the order given, and a type
     * the order does not know goes last).
     * @template {{type: string}} T
     * @param {T[]} maps
     * @returns {T[]}
     */
    static order(maps) {
        const rank = (map) => {
            const index = MAP_ORDER.indexOf(map.type);
            return index === -1 ? MAP_ORDER.length : index;
        };
        return maps.map((map, at) => ({ map, at })).sort((a, b) => rank(a.map) - rank(b.map) || a.at - b.at).map((entry) => entry.map);
    }

    /**
     * What Update all would do: the maps that need doing, in order (`run`, always run; `older`,
     * run when ticked); those that could be generated (no run yet); those up to date; those it
     * can't act on (`apart`: Can't be opened, or Pin gone), and the older terrain on offer
     * (`offers`), each done elsewhere; and the held regional worlds left out.
     * @param {{maps: {id: string, type: string, name: string, state: "noRun"|"stale"|"older"|"current"|"leftOut"|"pinGone", offers?: string[]}[], held?: string[]}} world
     * @returns {{run: object[], older: object[], could: object[], current: object[], apart: object[], offers: object[], held: string[]}}
     */
    static plan({ maps, held = [] }) {
        const ordered = this.order(maps);
        const of = (...states) => ordered.filter((map) => states.includes(map.state));
        return { run: of("stale"), older: of("older"), could: of("noRun"), current: of("current"), apart: of("leftOut", "pinGone"), offers: ordered.filter((map) => (map.offers ?? []).includes("terrain")), held: [...held] };
    }

    /**
     * The open world's maps as Update all sees them, from each map type's run (MapNotices.entries),
     * in MAP_ORDER. `compute` works settlement maps' Out of date out now (the dialogue); otherwise
     * only what is known is counted.
     */
    static mapsOf(app, { compute = false } = {}) {
        return MapNotices.entries(app, { compute });
    }

    /** The names of the regional worlds this world holds, which Update all leaves out. */
    static heldOf(app) {
        const node = app.world ? WorldsPanel.find(app, app.world.id) : null;
        return (node?.children ?? []).filter((child) => child.held).map((child) => WorldsPanel.named(child));
    }

    /**
     * How many maps Update all would update now: Out of date and Older rules (FA3, 7.2); never a
     * map with no run yet, nor one Update all can't act on.
     */
    static count(app) {
        const plan = this.plan({ maps: this.mapsOf(app) });
        return plan.run.length + plan.older.length;
    }

    /**
     * What the dialogue reads (dialogs/update-all.hbs): each group's rows as the notice block's items
     * (MapNotices.itemsOf), with a step number (run), a tick box (older, could) or nothing (apart),
     * and what acting does as its line; settlement maps in their own list under their count.
     * @param {object} plan - See plan.
     * @param {object} [app] - The open world, for each item's words.
     */
    static context(plan, app = {}) {
        const { i18n } = platform;
        const itemOf = (map, key = "needs") => MapNotices.itemsOf(app, map, { actions: false }).find((item) => item.key === key) ?? null;
        let step = 0;
        const rowOf = (map) => {
            const item = itemOf(map);
            return item ? { item, line: item.effect } : null;
        };
        const tickOf = (map, key = "needs") => {
            const item = itemOf(map, key);
            return item ? { item, line: item.effect, tick: { name: "updateAlso", value: map.id } } : null;
        };
        const steps = plan.run.map(rowOf).filter(Boolean).map((row) => ({ ...row, step: Measure.count(++step) }));
        const split = (rows) => ({ maps: rows.filter((row) => !row.item.settlement), settlements: rows.filter((row) => row.item.settlement) });
        const run = split(steps);
        const terrain = plan.offers.map((map) => itemOf(map, "terrain")).filter(Boolean).map((item) => ({ item, line: platform.i18n.localize("FILRODENSWMB.UI.UpdateAllTerrainElsewhere") }));
        return {
            run: run.maps,
            runSettlements: run.settlements.length ? { count: Measure.count(run.settlements.length), rows: run.settlements } : null,
            // Older rules: unticked at first (Ken, FA3 §8), each line saying what updating changes
            older: plan.older.map((map) => tickOf(map)).filter(Boolean),
            could: plan.could.map((map) => tickOf(map, "noRun")).filter(Boolean),
            // One a run above puts out of date is updated too (runMaps)
            current: plan.current.length ? i18n.format(plan.run.length || plan.older.length || plan.could.length ? "FILRODENSWMB.UI.UpdateAllUpToDate" : "FILRODENSWMB.UI.UpdateAllUpToDateAll", { names: plan.current.map((map) => map.name).join(", ") }) : null,
            apart: [...plan.apart.map(rowOf).filter(Boolean), ...terrain],
            held: plan.held,
            heldLine: plan.held.length ? i18n.format("FILRODENSWMB.UI.UpdateAllHeld", { names: plan.held.join(", ") }) : null,
            nothing: plan.run.length === 0 && plan.older.length === 0 && plan.could.length === 0,
            nothingNeeded: plan.run.length === 0,
        };
    }

    /** The maps the dialogue will run: those Out of date, and those of older rules or that could be generated whose box is ticked. */
    static #chosen(plan, form) {
        const root = form?.closest?.("dialog") ?? form;
        const ticked = new Set([...(root?.querySelectorAll?.('input[name="updateAlso"]:checked') ?? [])].map((input) => input.value));
        return this.order([...plan.run, ...[...plan.older, ...plan.could].filter((map) => ticked.has(map.id))]);
    }

    /**
     * Update all: the dialogue, then each chosen map brought up to date in order and, when ticked,
     * Save world. A held regional world has nothing to run (its parent's runs are its own).
     * @returns {Promise<boolean>} Whether anything ran.
     */
    static async open(app) {
        const { i18n } = platform;
        // A world open view only (WL) runs nothing: its notice says why
        if (app.viewOnly) return false;
        if (app.world?.held || Generation.heldByParent(app)) {
            platform.notify.warn(i18n.localize("FILRODENSWMB.UI.UpdateAllHeldWorld"));
            return false;
        }
        const plan = this.plan({ maps: this.mapsOf(app, { compute: true }), held: this.heldOf(app) });
        const context = this.context(plan, app);
        const content = await platform.templates.render(DIALOG_TEMPLATE, context);
        const buttons = [{ action: "cancel", label: i18n.localize(context.nothing ? "FILRODENSWMB.UI.Close" : "FILRODENSWMB.UI.Cancel"), callback: () => null }];
        if (!context.nothing) {
            buttons.push({ action: "run", label: i18n.localize("FILRODENSWMB.UI.UpdateAllRunChosen"), icon: "fwmb-icon fwmb-icon--run", default: true, callback: (form) => ({ save: !!(form.closest("dialog") ?? form).querySelector('input[name="saveWhenDone"]')?.checked, maps: this.#chosen(plan, form) }) });
        }
        const answer = await platform.dialogs.choose({
            classes: ["fwmb", "fwmb-update-all-dialog"],
            // Board S2: Update all names the world it runs
            title: i18n.format("FILRODENSWMB.UI.UpdateAllTitle", { world: app.world?.name || i18n.localize("FILRODENSWMB.UI.UnnamedWorld") }),
            content,
            buttons,
            onRender: (element) => this.#bindRunButton(element, plan),
            dismissed: null,
        });
        if (!answer?.maps?.length) return false;
        return this.#runChosen(app, answer);
    }

    /**
     * The dialogue's run button is off while there is nothing to run: nothing needs doing and no
     * map that could be generated is ticked. It names how many maps it would run.
     */
    static #bindRunButton(element, plan) {
        const dialog = element?.closest?.("dialog") ?? element;
        const button = dialog?.querySelector?.('[data-overlay-action="run"]');
        if (!button) return;
        const sync = () => {
            const count = this.#chosen(plan, dialog).length;
            button.disabled = count === 0;
            // The button's words are its last text node, after its icon (see Overlay)
            const words = [...button.childNodes].reverse().find((node) => node.nodeType === Node.TEXT_NODE);
            if (words) words.textContent = count === 1 ? platform.i18n.localize("FILRODENSWMB.UI.UpdateAllRunOne") : platform.i18n.format("FILRODENSWMB.UI.UpdateAllRun", { count: Measure.count(count) });
        };
        dialog.addEventListener("change", sync);
        sync();
    }

    /**
     * Runs the chosen maps in MAP_ORDER, each map type's by its run (MapRuns): the Geology map
     * refreshed, the Surface map's run, the Underground maps refreshed, then the settlement maps
     * (each with those the earlier runs left Out of date). A map the open world no longer holds is passed
     * over; a run that stops (the Surface map's, cancelled) ends Update all there.
     */
    static async #runChosen(app, answer) {
        const { ran, stopped } = await this.runMaps(app, answer.maps);
        // A run cancelled part way ends Update all as it is, unsaved
        if (stopped) return ran;
        app.view?.render(["context", "toolbar"]);
        if (ran && answer.save) await app.saveCurrentMap?.();
        return ran;
    }

    /**
     * Brings the maps given up to date in order, without asking again (Update all, and the
     * guard's chain before a single Generate). Resolves with whether anything ran, and whether a
     * run stopped part way (the rest not run).
     * @param {object} app
     * @param {{id: string, type: string}[]} maps
     * @param {{follow?: boolean, runs?: {type: string, run: object}[]}} [options] - `runs`: the runs by
     *     map type, in order (a test's own). `follow`: runs that follow any that ran (settlement
     *     maps Out of date after the Surface map's run) run too, and so does a map that was up to
     *     date until one of these runs changed what its own run reads (an Underground map's, after
     *     the Surface map's); not for a guard's chain, which brings up to date only what the one
     *     map reads.
     * @returns {Promise<{ran: boolean, stopped: boolean}>}
     */
    static async runMaps(app, maps, { follow = true, runs = MapRuns.all() } = {}) {
        let ran = false;
        // Each of the world's maps by its id (Sub B2a1); settlement maps are the world's records, not its layers
        const held = (map) => map.type === "settlement" || !app.worldMap || !!app.worldMap(map.id);
        // Only a map up to date before is followed: one left unticked stays as the user chose
        const current = new Set(follow ? this.mapsOf(app).filter((map) => map.state === "current").map((map) => map.id) : []);
        const followed = (type, done) => (ran ? this.mapsOf(app).filter((map) => map.type === type && map.state === "stale" && current.has(map.id) && !done.has(map.id)) : []);
        for (const { type, run } of runs) {
            const chosen = maps.filter((map) => map.type === type && held(map));
            // A run that follows any that ran finds its own maps Out of date
            if (run.followsRuns) {
                if (!chosen.length && !(follow && ran)) continue;
                const result = await run.run(app, chosen, { ran });
                if (result?.ran) ran = true;
                if (result?.stop) return { ran, stopped: true };
                continue;
            }
            // Again while a run here leaves another of the same type Out of date (the bands below one)
            const done = new Set(chosen.map((map) => map.id));
            for (let next = [...chosen, ...followed(type, done)]; next.length; next = followed(type, done)) {
                for (const map of next) done.add(map.id);
                const result = await run.run(app, next, { ran });
                if (result?.ran) ran = true;
                if (result?.stop) return { ran, stopped: true };
            }
        }
        return { ran, stopped: false };
    }
}
