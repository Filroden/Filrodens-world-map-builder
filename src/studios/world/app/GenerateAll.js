import { platform } from "../../../platform/index.js";
import { Generation } from "./Generation.js";
import { MAP_ORDER, MapRuns } from "./MapRuns.js";
import { SettlementMaps } from "./SettlementMaps.js";
import { WorldsPanel } from "./WorldsPanel.js";

// The order the world's maps are brought up to date (board S2), with the runs (FA3)
export { MAP_ORDER };

const DIALOG_TEMPLATE = "modules/filrodens-world-map-builder/templates/world/dialogs/generate-all.hbs";

/** What could be done on a map besides (MapRuns' `offers`), as its row says it: quietly, never run here. */
const OFFER_LINES = Object.freeze({ terrain: "FILRODENSWMB.UI.GenerateAllTerrainOffer" });

/**
 * Generate all (v5, S0 step 4b; board S2): every map of the world that needs doing, in order
 * (MAP_ORDER), each as Generate again would run it, keeping its edited and locked items.
 *
 * What each kind of map takes is its map type's run (MapRuns, FA3): Generate all never tells map
 * types apart by name. Maps come in these kinds (the design system's StateMarks card):
 * - **needs doing**, `stale`: made from something that has changed since, so acting puts it
 *   right. Counted, listed in the overview's notice and run by Generate all.
 * - **needs doing**, `older` (Older generator; FA3, Ken's §8): made by older rules. Counted and
 *   listed in the overview's notice, but its row in the dialogue starts **unticked**, with a line
 *   saying what generating again changes, since today's rules can change results the user accepted.
 * - **could be done** (`noRun`): a map with no run yet. A choice, not a fault: never counted, and
 *   listed apart in the dialogue, each with a tick box that starts unticked, so nothing that
 *   doesn't need an update is changed without the user's say.
 * - **not run here** (`leftOut`, FA2's left-out maps; `pinGone`, a settlement map with nothing to
 *   be made from): marked, but neither counted nor run, as each waits for the user's own choice;
 *   the dialogue lists them apart with what to do.
 *
 * Held regional worlds are left out, being their parent's: the dialogue names them. **Save world
 * when it finishes** saves the world once every run is done. The same order serves the single
 * Generate's guard (GenerateGuard), its other caller.
 */
export class GenerateAll {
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
     * What Generate all would do: the maps that need doing, in order (`run`, always run; `older`,
     * run when ticked); those that could be generated (no run yet); those up to date; those it
     * can't act on (`apart`: left out, or their pin gone); and the held regional worlds left out.
     * @param {{maps: {id: string, type: string, name: string, state: "noRun"|"stale"|"older"|"current"|"leftOut"|"pinGone"}[], held?: string[]}} world
     * @returns {{run: object[], older: object[], could: object[], current: object[], apart: object[], held: string[]}}
     */
    static plan({ maps, held = [] }) {
        const ordered = this.order(maps);
        const of = (...states) => ordered.filter((map) => states.includes(map.state));
        return { run: of("stale"), older: of("older"), could: of("noRun"), current: of("current"), apart: of("leftOut", "pinGone"), held: [...held] };
    }

    /**
     * The open world's maps as Generate all sees them, from each map type's run (MapRuns), in
     * MAP_ORDER. `compute` works settlement maps' Out of date out now (the dialogue); otherwise only
     * what is known is counted.
     */
    static mapsOf(app, { compute = false } = {}) {
        return MapRuns.all().flatMap(({ run }) => run.maps(app, { compute }));
    }

    /** The names of the regional worlds this world holds, which Generate all leaves out. */
    static heldOf(app) {
        const node = app.world ? WorldsPanel.find(app, app.world.id) : null;
        return (node?.children ?? []).filter((child) => child.held).map((child) => WorldsPanel.named(child));
    }

    /**
     * How many maps need doing now (what Generate all counts): Out of date and Older generator
     * (FA3, 7.2); never a map with no run yet, nor one Generate all can't act on.
     */
    static count(app) {
        const plan = this.plan({ maps: this.mapsOf(app) });
        return plan.run.length + plan.older.length;
    }

    /**
     * What a row says, from its map type's run (MapRuns): its state's line, then each other state
     * it is in besides (`also`, needs doing), then what could be done besides (`offers`), so a map
     * that is several things at once says all of them (Ken, FA3 testing).
     */
    static #line(map, { offers: withOffers = true } = {}) {
        const run = MapRuns.of(map.type);
        const lineOf = (state) => platform.i18n.localize(run?.line({ ...map, state }) ?? "FILRODENSWMB.UI.GenerateAllStale");
        const offers = (withOffers ? (map.offers ?? []) : []).map((offer) => platform.i18n.localize(OFFER_LINES[offer])).filter(Boolean);
        return [lineOf(map.state), ...(map.also ?? []).map(lineOf), ...offers].join(" · ");
    }

    /**
     * The overview's notice (L-surface step 4b): what needs doing now, in Generate all's
     * order, from what is known (as the rail's count is); null when nothing does, on a held
     * regional world (its runs are its parent's) and on a world with no Surface map yet.
     */
    static overview(app) {
        if (app.viewOnly || app.world?.held || Generation.heldByParent(app) || app.surfaceMade === false) return null;
        const { i18n } = platform;
        const plan = this.plan({ maps: this.mapsOf(app) });
        // Out of date and Older generator, in order (FA3, 7.2: both need doing)
        const run = this.order([...plan.run, ...plan.older]);
        if (!run.length) return null;
        return {
            title: run.length === 1 ? i18n.localize("FILRODENSWMB.UI.OverviewUpdateTitleOne") : i18n.format("FILRODENSWMB.UI.OverviewUpdateTitle", { count: run.length }),
            // What could be done besides is the quiet box's, below (couldBeDone), not this list's
            maps: run.map((map) => ({ name: map.name, line: this.#line(map, { offers: false }) })),
            label: i18n.format("FILRODENSWMB.UI.GenerateAllCount", { count: run.length }),
        };
    }

    /**
     * The overview's quiet "Could be done" box: what the user could do that nothing
     * requires, in words, with a plain Peoples and realms button. Never counted. Null when there
     * is nothing to offer, in view only, and on a held regional world.
     */
    static couldBeDone(app) {
        if (app.viewOnly || app.world?.held || Generation.heldByParent(app) || app.surfaceMade === false) return null;
        const { i18n } = platform;
        const lines = [];
        // The Surface map's run and pins, whichever map is in view (FA2, 7.4: as mapsOf reads them)
        const surface = (read) => (typeof app.onSurface === "function" ? app.onSurface(read) : read());
        if (!surface(() => app.modelRun)) lines.push(i18n.localize("FILRODENSWMB.UI.CouldBeDoneNoRun"));
        // Its older terrain rules, whose update Map setup offers (FA3), whatever else it needs
        if (app.terrainOffer?.()) lines.push(i18n.localize("FILRODENSWMB.UI.CouldBeDoneTerrain"));
        const pins = surface(() => SettlementMaps.pinsWithoutMap(app));
        if (pins) lines.push(i18n.format(pins === 1 ? "FILRODENSWMB.UI.CouldBeDonePinsOne" : "FILRODENSWMB.UI.CouldBeDonePins", { count: pins.toLocaleString(i18n.lang) }));
        return lines.length ? { text: lines.join(" ") } : null;
    }

    /** Generate all's label in Peoples and realms' Run: with how many maps need doing. */
    static buttonLabel(app) {
        const count = this.count(app);
        return count ? platform.i18n.format("FILRODENSWMB.UI.GenerateAllCount", { count }) : platform.i18n.localize("FILRODENSWMB.UI.GenerateAll");
    }

    /** What the dialogue reads (dialogs/generate-all.hbs). */
    static context(plan) {
        const { i18n } = platform;
        const row = (map, index) => ({ ...map, step: index + 1, line: this.#line(map) });
        return {
            run: plan.run.map(row),
            // Older generator: unticked at first (Ken, FA3 §8), each line saying what generating again changes
            older: plan.older.map((map) => row(map, -1)),
            could: plan.could.map((map) => row(map, -1)),
            current: plan.current.map((map) => row(map, -1)),
            apart: plan.apart.map((map) => row(map, -1)),
            held: plan.held,
            heldLine: plan.held.length ? i18n.format("FILRODENSWMB.UI.GenerateAllHeld", { names: plan.held.join(", ") }) : null,
            nothing: plan.run.length === 0 && plan.older.length === 0 && plan.could.length === 0,
            nothingNeeded: plan.run.length === 0,
        };
    }

    /** The maps the dialogue will run: those Out of date, and those Older generator or that could be generated whose box is ticked. */
    static #chosen(plan, form) {
        const root = form?.closest?.("dialog") ?? form;
        const ticked = new Set([...(root?.querySelectorAll?.('input[name="generateAlso"]:checked') ?? [])].map((input) => input.value));
        return this.order([...plan.run, ...[...plan.older, ...plan.could].filter((map) => ticked.has(map.id))]);
    }

    /**
     * Generate all: the dialogue, then each chosen map brought up to date in order and, when ticked,
     * Save world. A held regional world has nothing to run (its parent's runs are its own).
     * @returns {Promise<boolean>} Whether anything ran.
     */
    static async open(app) {
        const { i18n } = platform;
        // A world open view only (WL) runs nothing: its notice says why
        if (app.viewOnly) return false;
        if (app.world?.held || Generation.heldByParent(app)) {
            platform.notify.warn(i18n.localize("FILRODENSWMB.UI.GenerateAllHeldWorld"));
            return false;
        }
        const plan = this.plan({ maps: this.mapsOf(app, { compute: true }), held: this.heldOf(app) });
        const context = this.context(plan);
        const content = await platform.templates.render(DIALOG_TEMPLATE, context);
        const buttons = [{ action: "cancel", label: i18n.localize(context.nothing ? "FILRODENSWMB.UI.Close" : "FILRODENSWMB.UI.Cancel"), callback: () => null }];
        if (!context.nothing) {
            buttons.push({ action: "run", label: i18n.localize("FILRODENSWMB.UI.GenerateAllRunChosen"), icon: "fwmb-icon fwmb-icon--run", default: true, callback: (form) => ({ save: !!(form.closest("dialog") ?? form).querySelector('input[name="saveWhenDone"]')?.checked, maps: this.#chosen(plan, form) }) });
        }
        const answer = await platform.dialogs.choose({
            classes: ["fwmb", "fwmb-generate-all-dialog"],
            // Board S2: Generate all names the world it runs
            title: i18n.format("FILRODENSWMB.UI.GenerateAllTitle", { world: app.world?.name || i18n.localize("FILRODENSWMB.UI.UnnamedWorld") }),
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
            if (words) words.textContent = platform.i18n.format(count === 1 ? "FILRODENSWMB.UI.GenerateAllRunOne" : "FILRODENSWMB.UI.GenerateAllRun", { count });
        };
        dialog.addEventListener("change", sync);
        sync();
    }

    /**
     * Runs the chosen maps in MAP_ORDER, each map type's by its run (MapRuns): the Geology map
     * refreshed, the Surface map's run, the Underground maps refreshed, then the settlement maps
     * (with those the earlier runs left Out of date). A map the open world no longer holds is passed
     * over; a run that stops (the Surface map's, cancelled) ends Generate all there.
     */
    static async #runChosen(app, answer) {
        const { ran, stopped } = await this.runMaps(app, answer.maps);
        // A run cancelled part way ends Generate all as it is, unsaved
        if (stopped) return ran;
        app.view?.render(["context", "toolbar"]);
        if (ran && answer.save) await app.saveCurrentMap?.();
        return ran;
    }

    /**
     * Brings the maps given up to date in order, without asking again (Generate all, and the
     * guard's chain before a single Generate). Resolves with whether anything ran, and whether a
     * run stopped part way (the rest not run).
     * @param {object} app
     * @param {{id: string, type: string}[]} maps
     * @param {{follow?: boolean}} [options] - `follow`: runs that follow any that ran (settlement
     *     maps Out of date after the Surface map's run) run too; not for a guard's chain, which
     *     brings up to date only what the one map reads.
     * @returns {Promise<{ran: boolean, stopped: boolean}>}
     */
    static async runMaps(app, maps, { follow = true } = {}) {
        let ran = false;
        // Each of the world's maps by its id (Sub B2a1); settlement maps are the world's records, not its layers
        const held = (map) => map.type === "settlement" || !app.worldMap || !!app.worldMap(map.id);
        for (const { type, run } of MapRuns.all()) {
            const chosen = maps.filter((map) => map.type === type && held(map));
            if (!chosen.length && !(follow && run.followsRuns && ran)) continue;
            const result = await run.run(app, chosen, { ran });
            if (result?.ran) ran = true;
            if (result?.stop) return { ran, stopped: true };
        }
        return { ran, stopped: false };
    }
}
