import { platform } from "../../../platform/index.js";
import { Measure } from "../../../kernel/data/Measure.js";
import { mapUnitOf } from "../data/MapScale.js";
import { DepositText } from "./DepositText.js";
import { StaleNotice } from "../app/StaleNotice.js";


/**
 * The Geology map's Map setup (templates/world/tools-geologySetup.hbs): whether it is up to date
 * with the Surface map (and Refresh from surface when it is not), what it was made from, and what
 * it holds (its rock by share of the land, its deposits by kind).
 */
export class GeologyPanel {
    /**
     * The panel's context.
     * @param {object} app - The studio.
     * @returns {object}
     */
    static context(app) {
        const geology = app.geology;
        const { i18n } = platform;
        if (!geology.exists) return { making: true, line: i18n.localize("FILRODENSWMB.UI.GeologyMaking") };
        const summary = geology.summary;
        const lang = i18n.lang;
        return {
            stale: geology.stale,
            busy: geology.busy,
            // Out of date, or made by older rules (FA2), with Refresh from surface…: off in view only (WL), its tooltip saying why
            notice: geology.stale || geology.older ? GeologyPanel.notice(app, { classes: "fwmb-geology-stale" }) : null,
            madeFrom: GeologyPanel.#madeFrom(app, geology),
            rocks: DepositText.rockKey(summary),
            deposits: DepositText.kindKey(summary),
            depositCount: summary.deposits.toLocaleString(lang),
            depositHint: GeologyPanel.#depositHint(app, summary),
        };
    }

    /**
     * The Geology map's Out of date (or Older generator) notice with Refresh from surface… (StaleNotice), for its Map setup and its card in the inspector.
     * @param {object} app
     * @param {{line?: string, attr?: string, classes?: string}} [options] - Its line, how its button is wired, its classes.
     */
    static notice(app, { line = "FILRODENSWMB.UI.GeologyStaleLine", attr = "action", classes = "" } = {}) {
        const geology = app.geology;
        const older = !geology.stale && geology.older;
        // Out of date and made by older rules both: both said, Out of date first (FA3)
        const also = geology.stale && geology.older ? ["FILRODENSWMB.UI.GeologyOlderLine"] : [];
        return StaleNotice.refresh({ line: older ? "FILRODENSWMB.UI.GeologyOlderLine" : line, action: "refreshGeology", attr, off: app.viewOnly ? platform.i18n.localize("FILRODENSWMB.UI.GeologyRefreshViewOnly") : null, busy: geology.busy, older, also, classes });
    }

    /** What the map was made from, row by row: when, the faults, the plates (an Advanced map's only) and the rock seed. */
    static #madeFrom(app, geology) {
        const { i18n } = platform;
        const madeAt = geology.file?.madeAt ? new Date(geology.file.madeAt) : null;
        const when = madeAt && !Number.isNaN(madeAt.getTime()) ? madeAt.toLocaleString(i18n.lang, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : null;
        const rows = [
            { label: i18n.localize("FILRODENSWMB.UI.GeologyMadeFrom"), value: geology.stale && when ? i18n.format("FILRODENSWMB.UI.GeologyMadeFromWhen", { when }) : i18n.localize("FILRODENSWMB.UI.GeologyMadeFromNow") },
            { label: i18n.localize("FILRODENSWMB.UI.GeologyFaults"), value: i18n.format("FILRODENSWMB.UI.GeologyFaultsCount", { count: (geology.record?.faults ?? []).length }) },
        ];
        // Plates are listed only for a map drawn by the Advanced (tectonics) engine, their only source
        const plates = geology.record?.plates?.plates?.length;
        if (plates) rows.push({ label: i18n.localize("FILRODENSWMB.UI.GeologyPlates"), value: i18n.format("FILRODENSWMB.UI.GeologyPlatesCount", { count: plates }) });
        rows.push({ label: i18n.localize("FILRODENSWMB.UI.GeologyRockSeed"), value: i18n.localize("FILRODENSWMB.UI.GeologyRockSeedWorld") });
        return rows;
    }

    /** "About one every 4,200 km² of land, richer in the mountains." */
    static #depositHint(app, summary) {
        const raster = app.geology.made?.raster;
        if (!raster || !summary.deposits) return null;
        let land = 0;
        for (const rock of raster) if (rock) land++;
        const kmPerPx = app.geology.record?.kmPerPx ?? 0;
        // Rounded to one significant figure in the world's unit squared
        const unit = mapUnitOf(app.uiState);
        const [tick] = Measure.ticks([(land * kmPerPx ** 2) / summary.deposits], 1 / (unit.km * unit.km));
        return platform.i18n.format("FILRODENSWMB.UI.GeologyDepositHint", { area: Measure.area(unit, tick.at) });
    }
}
