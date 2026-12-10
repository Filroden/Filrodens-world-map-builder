import { RangeCurve } from "../../../kernel/util/RangeCurve.js";
import { RangeMeasure } from "../../../kernel/util/RangeMeasure.js";
import { mapUnitOf } from "../data/MapScale.js";
import { platform } from "../../../platform/index.js";
import { BandGauge } from "../app/BandGauge.js";
import { StaleNotice } from "../app/StaleNotice.js";
import { UndergroundStudio, bandRefusalLine, bandWords } from "../app/UndergroundStudio.js";
import { SETTING_DEFAULTS, SETTING_LIMITS, TERRAIN_SETTINGS } from "./UndergroundFile.js";

/** The fields of Map setup that remake the caverns, and what each changes in the file. */
const SETTINGS = Object.freeze(["spacingKm", "sizeKm", "loops"]);
/** The Terrain card's settings, each with its label and hint: applied at once, never drafted (they change how the caverns are drawn and their water, not the caverns). */
const TERRAIN = Object.freeze({
    fracture: Object.freeze({ label: "FILRODENSWMB.UI.UndergroundFracture", hint: "FILRODENSWMB.UI.UndergroundFractureHint" }),
    waterLevel: Object.freeze({ label: "FILRODENSWMB.UI.UndergroundWaterLevel", hint: "FILRODENSWMB.UI.UndergroundWaterLevelHint" }),
    lakes: Object.freeze({ label: "FILRODENSWMB.UI.UndergroundLakesSetting", hint: "FILRODENSWMB.UI.UndergroundLakesSettingHint" }),
});
/** The range rows' names: the prefix, then the setting (so the studio's own settings never read them). */
const FIELD_PREFIX = "underground.";
/** Percent, for the open floor's share. */
const PERCENT = 100;

/**
 * An Underground map's Map setup (templates/world/tools-undergroundSetup.hbs; boards Sb4 and Sb4b):
 * whether it is up to date with the Surface map (and Refresh from surface… when it is not); its
 * name and Map seed (with Randomize), its band on the depth gauge (BandGauge, Sub B2a2b1), and Cavern spacing, Cavern size and Loops as range rows,
 * the band and each setting saying in plain words what it changes on its info icon's tooltip (Ken,
 * 2026-12-02; the name and seed with none, as on the other setups, 2026-12-03); a new
 * name kept at once, the rest held in the map's draft until Remake caverns… makes them, as the
 * Surface map's Make again does (Ken, 2026-12-02); its **Terrain** card (Sub B2b1b, as the Surface
 * map's Terrain tool splits Landforms from Shading and Water): Cavern fracture, Water level and
 * Lakes, each applied at once, nothing remade; what it was
 * made from and what it holds; and Remove this map…. Read only in view only (WL), and on a regional
 * world, whose caverns are its parent's.
 */
export class UndergroundPanel {
    /** The tool's id (see the studio's definition). */
    static TOOL = "undergroundSetup";

    /**
     * The panel's context.
     * @param {object} app - The studio.
     * @returns {object}
     */
    static context(app) {
        const { i18n } = platform;
        const map = app.undergroundShown;
        if (!map?.exists) return { making: true, line: i18n.localize("FILRODENSWMB.UI.UndergroundMaking") };
        const unit = mapUnitOf(app.uiState);
        const readOnly = app.viewOnly || map.carried || !map.makeable;
        const summary = map.summary;
        const lang = i18n.lang;
        const number = (value, digits = 0) => value.toLocaleString(lang, { maximumFractionDigits: digits });
        const madeAt = Date.parse(map.file.madeAt ?? "");
        // A range row each (shared-range.hbs): its label and hint as keys, the partial localises them
        // Shown as drafted: Map setup's changes wait for Remake caverns… (Ken, 2026-12-02)
        const drafted = map.drafted;
        const refusal = map.draft.band ? app.underground.bandRefusal(map.draft.band, map.id) : null;
        // A distance steps in the world's unit, its km kept (see RangeMeasure)
        const field = (key, label, hint, measured = false) => {
            const limits = SETTING_LIMITS[key];
            const control = measured ? RangeMeasure.control({ ...limits, value: drafted.settings[key], scale: 1 / unit.km }) : { value: drafted.settings[key], ...limits };
            return { key, name: `${FIELD_PREFIX}${key}`, value: control.value, min: control.min, max: control.max, step: control.step, measure: control.measure ?? null, display: control.display ?? null, unit: measured ? unit.name : null, label, hint, resetTo: String(SETTING_DEFAULTS[key]) };
        };
        return {
            id: map.id,
            stale: map.stale,
            busy: map.busy,
            carried: map.carried ? i18n.localize("FILRODENSWMB.UI.UndergroundCarriedLine") : null,
            readOnly,
            // View only (WL): Refresh and Remove off, their tooltip saying why
            off: app.viewOnly ? app.viewOnlyHint?.() : null,
            // Out of date, with Refresh from surface… (the one notice, FA2)
            notice: map.stale ? StaleNotice.refresh({ line: "FILRODENSWMB.UI.UndergroundStaleLine", action: "refreshUnderground", mapId: map.id, off: app.viewOnly ? app.viewOnlyHint?.() : null, busy: map.busy, classes: "fwmb-underground-stale" }) : null,
            name: map.file.name,
            placeholder: map.names.short,
            // The depth gauge (Sub B2a2b1; board Sb9 C): its own band free for itself, written to the draft
            gauge: BandGauge.context(app, { band: drafted.band, name: map.names.short, exceptId: map.id, input: { field: "band" }, disabled: readOnly }),
            settings: [
                // Each with what it changes, in plain words (Ken, 2026-12-02)
                field("spacingKm", "FILRODENSWMB.UI.UndergroundSpacing", "FILRODENSWMB.UI.UndergroundSpacingHint", true),
                field("sizeKm", "FILRODENSWMB.UI.UndergroundSize", "FILRODENSWMB.UI.UndergroundSizeHint", true),
                field("loops", "FILRODENSWMB.UI.UndergroundLoops", "FILRODENSWMB.UI.UndergroundLoopsHint"),
            ],
            seed: drafted.seed,
            // Remake caverns…: off until something is changed, or while a drafted band overlaps another
            remake: {
                off: readOnly || map.busy || !map.drafting || !!refusal,
                tooltip: refusal ? bandRefusalLine(app, refusal) : map.drafting ? i18n.localize("FILRODENSWMB.UI.RemakeCavernsLine") : i18n.localize("FILRODENSWMB.UI.RemakeCavernsUnchanged"),
                refusal: refusal ? bandRefusalLine(app, refusal) : null,
            },
            madeFrom: [
                { label: i18n.localize("FILRODENSWMB.UI.UndergroundMadeFrom"), value: map.carried ? i18n.localize("FILRODENSWMB.UI.UndergroundMadeFromParent") : map.stale && Number.isFinite(madeAt) ? i18n.format("FILRODENSWMB.UI.UndergroundMadeFromWhen", { when: new Date(madeAt).toLocaleString(lang, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) }) : i18n.localize("FILRODENSWMB.UI.UndergroundMadeFromNow") },
                // The reader's own records (hand-made, edited or locked), which a remake keeps
                { label: i18n.localize("FILRODENSWMB.UI.UndergroundEdits"), value: summary && (summary.own.caverns || summary.own.tunnels) ? i18n.format("FILRODENSWMB.UI.UndergroundEditsValue", { caverns: number(summary.own.caverns), tunnels: number(summary.own.tunnels) }) : i18n.localize("FILRODENSWMB.UI.UndergroundEditsNone") },
            ],
            // What the last Remake caverns or Refresh from surface kept, and the tunnels it left ending in rock
            report: UndergroundPanel.#report(app, map),
            holds: summary
                ? [
                      { label: i18n.localize("FILRODENSWMB.UI.UndergroundCaverns"), value: number(summary.kinds.cavern) },
                      { label: i18n.localize("FILRODENSWMB.UI.UndergroundLakes"), value: number(summary.kinds.lake) },
                      { label: i18n.localize("FILRODENSWMB.UI.UndergroundSeas"), value: number(summary.kinds.sea) },
                      { label: i18n.localize("FILRODENSWMB.UI.UndergroundDrownedCount"), value: number(summary.kinds.drowned) },
                      { label: i18n.localize("FILRODENSWMB.UI.UndergroundTunnels"), value: i18n.format("FILRODENSWMB.UI.UndergroundTunnelsValue", { main: number(summary.tunnels.main), side: number(summary.tunnels.side) }) },
                      { label: i18n.localize("FILRODENSWMB.UI.UndergroundFloodedTunnels"), value: number(summary.tunnels.flooded) },
                      { label: i18n.localize("FILRODENSWMB.UI.UndergroundOpenFloor"), value: i18n.format("FILRODENSWMB.UI.UndergroundOpenFloorValue", { share: number(summary.openShare * PERCENT, 1) }) },
                  ]
                : [],
            removeLine: i18n.format("FILRODENSWMB.UI.UndergroundRemoveLine", { map: map.names.full }),
            bandLine: bandWords(app, map.band),
        };
    }

    /**
     * The Terrain card's rows (Cavern fracture, Water level, Lakes; in the Caverns tool since Sub
     * B2b2), as shared range rows, each applied at once.
     * @param {object} app
     * @returns {object[]}
     */
    static terrainRows(app) {
        const map = app.undergroundShown;
        if (!map?.exists) return [];
        return TERRAIN_SETTINGS.map((key) => ({ key, name: `${FIELD_PREFIX}${key}`, value: map.file.settings[key], min: SETTING_LIMITS[key].min, max: SETTING_LIMITS[key].max, step: SETTING_LIMITS[key].step, label: TERRAIN[key].label, hint: TERRAIN[key].hint, resetTo: String(SETTING_DEFAULTS[key]) }));
    }

    /**
     * A Map setup field typed in or changed: nothing while typing; once changed, the name kept or the
     * caverns remade (see UndergroundStudio.change).
     * @param {object} app
     * @param {Event} event
     * @returns {boolean} Whether the field was the panel's.
     */
    static handleInput(app, event) {
        const target = event.target;
        // A field of its own (data-underground-field), or one of its range rows, named for it
        const key = target?.dataset?.undergroundField ?? (target?.name?.startsWith(FIELD_PREFIX) ? target.name.slice(FIELD_PREFIX.length) : null);
        if (!key) return false;
        if (event.type !== "change") return true;
        const map = app.undergroundShown;
        if (!map) return true;
        // A measured slider's km, not its place in the world's unit (see RangeMeasure)
        const value = target.type === "range" ? RangeCurve.read(target) : target.value;
        // The Terrain card's settings are applied at once, one undo step each (Sub B2b1, B2b1b)
        if (TERRAIN_SETTINGS.includes(key)) {
            const number = Number(value);
            if (Number.isFinite(number) && !map.carried && !app.viewOnly) UndergroundStudio.terrain(app, map.id, key, number);
            return true;
        }
        const changes = UndergroundPanel.#changes(map, key, value);
        // A new name is kept at once; the rest wait in the draft for Remake caverns…
        if (changes?.name !== undefined) UndergroundStudio.change(app, map.id, changes);
        else if (changes && !map.carried && map.makeable && !app.viewOnly) map.redraft(changes);
        app.view?.render(["context"]);
        return true;
    }

    /** The last remake's report, in words: what of the reader's it kept and held, and each tunnel left ending in rock. */
    static #report(app, map) {
        const report = map.report;
        if (!report || !(report.caverns.kept || report.tunnels.kept || report.tunnels.endsInRock.length)) return null;
        const { i18n } = platform;
        const number = (value) => value.toLocaleString(i18n.lang);
        const ends = report.tunnels.endsInRock.map((id) => map.routes.find((route) => route.id === id)).filter(Boolean);
        return {
            // What it kept; and, only where there were any, the new caverns not made where the reader's stand
            line: [i18n.format("FILRODENSWMB.UI.UndergroundRemadeReport", { caverns: number(report.caverns.kept), tunnels: number(report.tunnels.kept) }), report.caverns.held ? i18n.format("FILRODENSWMB.UI.UndergroundRemadeHeld", { held: number(report.caverns.held) }) : null].filter(Boolean).join(" "),
            ends: ends.map((route) => ({ id: route.id, line: i18n.format("FILRODENSWMB.UI.UndergroundEndsInRock", { name: route.name || i18n.localize(route.class === "main" ? "FILRODENSWMB.UI.UndergroundMainTunnel" : "FILRODENSWMB.UI.UndergroundSideTunnel") }) })),
        };
    }

    /** What a field's new value changes in the map's file, or null when it is not a value it takes. */
    static #changes(map, key, value) {
        if (key === "name") return { name: String(value ?? "") };
        if (key === "seed") return String(value ?? "").trim() ? { seed: String(value).trim() } : null;
        // The depth gauge's band, "top,bottom" (Sub B2a2b1)
        if (key === "band") {
            const [top, bottom] = String(value ?? "").split(",").map(Number);
            return Number.isFinite(top) && Number.isFinite(bottom) ? { band: { top, bottom } } : null;
        }
        const number = Number(value);
        if (!Number.isFinite(number)) return null;
        // Held to the setting's range, so a value typed past it takes its nearest, never the default
        if (SETTINGS.includes(key)) return { settings: { [key]: Math.min(SETTING_LIMITS[key].max, Math.max(SETTING_LIMITS[key].min, number)) } };
        return null;
    }
}
