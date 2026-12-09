import { platform } from "../../../platform/index.js";
import { WorldRecord } from "../../../kernel/worlds/WorldRecord.js";
import { Generation } from "./Generation.js";
import { RunInputs } from "./RunInputs.js";
import { SettlementMaps } from "./SettlementMaps.js";
import { WorldsPanel } from "./WorldsPanel.js";

/**
 * The order the world's maps are brought up to date (board S2): the Geology map first (its rock is
 * made from the Surface map's terrain, not its run, and a run reads the deposits in it), then the
 * surface, which everything else reads, then what lies under it and over it, then the settlement
 * maps, which read the maps they sit on.
 */
export const MAP_ORDER = Object.freeze(["geology", "surface", "underground", "aerial", "settlement"]);

const DIALOG_TEMPLATE = "modules/filrodens-world-map-builder/templates/world/dialogs/generate-all.hbs";

/**
 * Generate all (v5, S0 step 4b; board S2): every map of the world that needs doing, in order
 * (MAP_ORDER), each as Generate again would run it, keeping its edited and locked items.
 *
 * Maps come in two kinds (the design system's StateMarks card):
 * - **needs doing** (`stale`): made from something that has changed since, so acting puts it
 *   right. These are counted, listed in the overview's notice and run by Generate all.
 * - **could be done** (`noRun`): a map with no run yet. A choice, not a fault: never counted, and
 *   listed apart in the dialogue, each with a tick box that starts unticked, so nothing that
 *   doesn't need an update is changed without the user's say.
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
     * What Generate all would do: the maps that need doing, in order; those that could be generated
     * (no run yet); those up to date; and the held regional worlds left out.
     * @param {{maps: {id: string, type: string, name: string, state: "noRun"|"stale"|"current"}[], held?: string[]}} world
     * @returns {{run: object[], could: object[], current: object[], held: string[]}}
     */
    static plan({ maps, held = [] }) {
        const ordered = this.order(maps);
        return {
            run: ordered.filter((map) => map.state === "stale"),
            could: ordered.filter((map) => map.state === "noRun"),
            current: ordered.filter((map) => map.state === "current"),
            held: [...held],
        };
    }

    /**
     * The open world's maps as Generate all sees them: its Geology map (out of date, or up to
     * date), its Surface map, then its settlement maps that are Out of date (L-surface step 2b;
     * their pin gone, a map has nothing to be made from). `compute` works Out of date out now (the
     * dialogue); otherwise only what is known is counted.
     */
    static mapsOf(app, { compute = false } = {}) {
        const { i18n } = platform;
        // The Surface map's run and pins, read from its document while an Underground map's is in view (Sub B2b1)
        const surface = (read) => (typeof app.onSurface === "function" ? app.onSurface(read) : read());
        const state = surface(() => (!app.modelRun ? "noRun" : RunInputs.stale(app) ? "stale" : "current"));
        const settlements = surface(() => SettlementMaps.forGenerateAll(app, { compute })).map((map) => ({ ...map, name: i18n.format("FILRODENSWMB.UI.GenerateAllSettlementName", { name: map.name }) }));
        // Each by its id in the world (Sub B2a1; WorldRecord.openId), its type saying how it is run
        const geology = app.geology?.exists ? [{ id: WorldRecord.openId("geology", app.geology.mapId ?? null), type: "geology", name: i18n.localize("FILRODENSWMB.UI.LayerGeologyFull"), state: app.geology.stale ? "stale" : "current" }] : [];
        // Its Underground maps (Sub B2a2), refreshed when out of date; one carried from a regional
        // world's parent never is. Their runs come in B3, so none could be generated
        const underground = (app.underground?.made ?? []).map((map) => ({ id: map.id, type: "underground", name: map.names.full, state: map.stale ? "stale" : "current" }));
        return [...geology, { id: WorldRecord.openId("surface", app.currentSaveId ?? null), type: "surface", name: i18n.localize("FILRODENSWMB.UI.LayerSurfaceFull"), state }, ...underground, ...settlements];
    }

    /** The names of the regional worlds this world holds, which Generate all leaves out. */
    static heldOf(app) {
        const node = app.world ? WorldsPanel.find(app, app.world.id) : null;
        return (node?.children ?? []).filter((child) => child.held).map((child) => WorldsPanel.named(child));
    }

    /** How many maps need doing now (what Generate all counts): never a map with no run yet. */
    static count(app) {
        return this.plan({ maps: this.mapsOf(app) }).run.length;
    }

    /** What each kind of row says: what is behind, or what could be done. */
    static #LINES = Object.freeze({
        geology: "FILRODENSWMB.UI.GenerateAllGeologyStale",
        stale: "FILRODENSWMB.UI.GenerateAllStale",
        noRun: "FILRODENSWMB.UI.GenerateAllNoRun",
        current: "FILRODENSWMB.UI.GenerateAllCurrent",
    });

    static #line(map) {
        const key = (map.type === "geology" || map.type === "underground") && map.state === "stale" ? "geology" : map.state;
        return platform.i18n.localize(this.#LINES[key] ?? this.#LINES.stale);
    }

    /**
     * The overview's notice (L-surface step 4b): what needs doing now, in Generate all's
     * order, from what is known (as the rail's count is); null when nothing does, on a held
     * regional world (its runs are its parent's) and on a world with no Surface map yet.
     */
    static overview(app) {
        if (app.viewOnly || app.world?.held || Generation.heldByParent(app) || app.surfaceMade === false) return null;
        const { i18n } = platform;
        const { run } = this.plan({ maps: this.mapsOf(app) });
        if (!run.length) return null;
        return {
            title: run.length === 1 ? i18n.localize("FILRODENSWMB.UI.OverviewUpdateTitleOne") : i18n.format("FILRODENSWMB.UI.OverviewUpdateTitle", { count: run.length }),
            maps: run.map((map) => ({ name: map.name, line: this.#line(map) })),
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
            could: plan.could.map((map) => row(map, -1)),
            current: plan.current.map((map) => row(map, -1)),
            held: plan.held,
            heldLine: plan.held.length ? i18n.format("FILRODENSWMB.UI.GenerateAllHeld", { names: plan.held.join(", ") }) : null,
            nothing: plan.run.length === 0 && plan.could.length === 0,
            nothingNeeded: plan.run.length === 0,
        };
    }

    /** The maps the dialogue will run: those that need doing, and those that could be generated whose box is ticked. */
    static #chosen(plan, form) {
        const root = form?.closest?.("dialog") ?? form;
        const ticked = new Set([...(root?.querySelectorAll?.('input[name="generateAlso"]:checked') ?? [])].map((input) => input.value));
        return this.order([...plan.run, ...plan.could.filter((map) => ticked.has(map.id))]);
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
     * Runs the chosen maps in order: the Geology map refreshed, the Surface map's run, then the
     * settlement maps. Each of the world's maps is found by its id (Sub B2a1), and run as its type
     * says; one the open world no longer holds is passed over.
     */
    static async #runChosen(app, answer) {
        let ran = false;
        const open = (map) => (app.worldMap ? app.worldMap(map.id) : map);
        for (const chosen of answer.maps) {
            if (chosen.type === "settlement") continue;
            const map = open(chosen);
            if (!map) continue;
            if (map.type === "geology") {
                // Refreshed without asking again: Generate all's dialogue named it
                if (await app.refreshGeologyNow?.()) ran = true;
                continue;
            }
            // An Underground map refreshed, without asking again (Sub B2a2)
            if (map.type === "underground") {
                if (await app.refreshUndergroundNow?.(map.id)) {
                    ran = true;
                    // Its refresh line (Sub B2b2): what of the reader's it kept, where there was any
                    const report = app.underground?.find(map.id)?.report;
                    if (report && (report.caverns.kept || report.tunnels.kept)) {
                        const number = (value) => value.toLocaleString(platform.i18n.lang);
                        platform.notify.info(platform.i18n.format("FILRODENSWMB.UI.GenerateAllUndergroundKept", { name: chosen.name, caverns: number(report.caverns.kept), tunnels: number(report.tunnels.kept) }));
                    }
                }
                continue;
            }
            // The Surface map, the one open; later map types are opened in turn
            if (map.type !== "surface") continue;
            // Run on the Surface map's document: an Underground map's may be in view (Sub B2b1)
            if (app.surfaceDocument && app.document !== app.surfaceDocument) await app.showMap?.();
            const done = await Generation.run(app, { confirmed: true });
            if (!done) return ran;
            ran = true;
        }
        // Then the settlement maps Out of date now (the Surface map's run may have changed more
        // of them): each made again from its pin, without being opened (L-surface step 2b)
        if (answer.maps.some((map) => map.type === "settlement") || ran) {
            if ((await SettlementMaps.regenerateStale(app)) > 0) ran = true;
        }
        app.view?.render(["context", "toolbar"]);
        if (ran && answer.save) await app.saveCurrentMap?.();
        return ran;
    }
}
