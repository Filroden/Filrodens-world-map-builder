import { cleanUnit } from "../../../kernel/data/MapUnit.js";
import { BAND_LIMITS } from "../../../kernel/worlds/WorldRecord.js";
import { platform } from "../../../platform/index.js";
import { UndergroundStudio, bandWords } from "../app/UndergroundStudio.js";
import { SETTING_LIMITS } from "./UndergroundFile.js";

/** The fields of Map setup that remake the caverns, and what each changes in the file. */
const SETTINGS = Object.freeze(["spacingKm", "sizeKm", "loops"]);
/** Percent, for the open floor's share. */
const PERCENT = 100;

/**
 * An Underground map's Map setup (templates/world/tools-undergroundSetup.hbs; boards Sb4 and Sb4b):
 * whether it is up to date with the Surface map (and Refresh from surface… when it is not); its
 * name, band, Cavern spacing, Cavern size, Loops and seed, each saying in plain words what it
 * changes (Ken, 2026-12-02), a change of any but the name asking to Remake caverns; what it was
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
        const unit = cleanUnit(app.uiState?.mapUnit);
        const readOnly = app.viewOnly || map.carried || !map.makeable;
        const summary = map.summary;
        const lang = i18n.lang;
        const number = (value, digits = 0) => value.toLocaleString(lang, { maximumFractionDigits: digits });
        const madeAt = Date.parse(map.file.madeAt ?? "");
        const field = (key, label, hint, unitShown = null) => ({ key, value: map.file.settings[key], min: SETTING_LIMITS[key].min, max: SETTING_LIMITS[key].max, step: SETTING_LIMITS[key].step, unit: unitShown, label: i18n.localize(label), hint: i18n.localize(hint) });
        return {
            id: map.id,
            stale: map.stale,
            busy: map.busy,
            carried: map.carried ? i18n.localize("FILRODENSWMB.UI.UndergroundCarriedLine") : null,
            readOnly,
            // View only (WL): Refresh and Remove off, their tooltip saying why
            off: app.viewOnly ? app.viewOnlyHint?.() : null,
            name: map.file.name,
            placeholder: map.names.short,
            numberLine: i18n.format("FILRODENSWMB.UI.UndergroundNumberLine", { number: map.number }),
            band: { top: map.band.top, bottom: map.band.bottom, unit, min: BAND_LIMITS.TOP_KM, max: BAND_LIMITS.BOTTOM_KM, step: 0.1 },
            settings: [
                // Each with what it changes, in plain words (Ken, 2026-12-02)
                field("spacingKm", "FILRODENSWMB.UI.UndergroundSpacing", "FILRODENSWMB.UI.UndergroundSpacingHint", unit),
                field("sizeKm", "FILRODENSWMB.UI.UndergroundSize", "FILRODENSWMB.UI.UndergroundSizeHint", unit),
                field("loops", "FILRODENSWMB.UI.UndergroundLoops", "FILRODENSWMB.UI.UndergroundLoopsHint"),
            ],
            seed: map.file.seed,
            madeFrom: [
                { label: i18n.localize("FILRODENSWMB.UI.UndergroundMadeFrom"), value: map.carried ? i18n.localize("FILRODENSWMB.UI.UndergroundMadeFromParent") : map.stale && Number.isFinite(madeAt) ? i18n.format("FILRODENSWMB.UI.UndergroundMadeFromWhen", { when: new Date(madeAt).toLocaleString(lang, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) }) : i18n.localize("FILRODENSWMB.UI.UndergroundMadeFromNow") },
                { label: i18n.localize("FILRODENSWMB.UI.UndergroundEdits"), value: i18n.localize("FILRODENSWMB.UI.UndergroundEditsNone") },
            ],
            holds: summary
                ? [
                      { label: i18n.localize("FILRODENSWMB.UI.UndergroundCaverns"), value: number(summary.kinds.cavern) },
                      { label: i18n.localize("FILRODENSWMB.UI.UndergroundLakes"), value: number(summary.kinds.lake) },
                      { label: i18n.localize("FILRODENSWMB.UI.UndergroundSeas"), value: number(summary.kinds.sea) },
                      { label: i18n.localize("FILRODENSWMB.UI.UndergroundTunnels"), value: i18n.format("FILRODENSWMB.UI.UndergroundTunnelsValue", { main: number(summary.tunnels.main), side: number(summary.tunnels.side) }) },
                      { label: i18n.localize("FILRODENSWMB.UI.UndergroundOpenFloor"), value: i18n.format("FILRODENSWMB.UI.UndergroundOpenFloorValue", { share: number(summary.openShare * PERCENT, 1) }) },
                  ]
                : [],
            removeLine: i18n.format("FILRODENSWMB.UI.UndergroundRemoveLine", { map: map.names.full }),
            bandLine: bandWords(app, map.band),
        };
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
        const key = target?.dataset?.undergroundField;
        if (!key) return false;
        if (event.type !== "change") return true;
        const map = app.undergroundShown;
        if (!map) return true;
        const value = target.value;
        const changes = UndergroundPanel.#changes(map, key, value);
        if (changes) UndergroundStudio.change(app, map.id, changes);
        else app.view?.render(["context"]);
        return true;
    }

    /** What a field's new value changes in the map's file, or null when it is not a value it takes. */
    static #changes(map, key, value) {
        if (key === "name") return { name: String(value ?? "") };
        if (key === "seed") return String(value ?? "").trim() ? { seed: String(value).trim() } : null;
        const number = Number(value);
        if (!Number.isFinite(number)) return null;
        if (key === "top" || key === "bottom") return { band: { ...map.band, [key]: number } };
        // Held to the setting's range, so a value typed past it takes its nearest, never the default
        if (SETTINGS.includes(key)) return { settings: { [key]: Math.min(SETTING_LIMITS[key].max, Math.max(SETTING_LIMITS[key].min, number)) } };
        return null;
    }
}
