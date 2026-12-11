import { platform } from "../../../platform/index.js";
import { Measure } from "../../../kernel/data/Measure.js";
import { mapUnitOf } from "../data/MapScale.js";
import { DepositText } from "./DepositText.js";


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
            // Out of date, or made by older rules (FA2): the notice block at the panel's head says so,
            // with Refresh from surface… (FA4a, decision 69); Up to date is said here otherwise
            needs: !!(geology.stale || geology.older),
            madeFrom: GeologyPanel.#madeFrom(app, geology),
            rocks: DepositText.rockKey(summary),
            deposits: DepositText.kindKey(summary),
            depositCount: summary.deposits.toLocaleString(lang),
            depositHint: GeologyPanel.#depositHint(app, summary),
        };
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
