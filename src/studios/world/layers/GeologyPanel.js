import { platform } from "../../../platform/index.js";
import { CLASSES, KINDS } from "./Geology.js";
import { DEPOSIT_SYMBOLS, ROCK_COLOURS } from "../canvas/GeologyLayer.js";

/** Square kilometres of land per deposit are rounded to this step in the panel's hint. */
const AREA_STEP_KM2 = 100;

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
            // View only (WL): Refresh off, its tooltip saying why
            refreshOff: app.viewOnly ? i18n.localize("FILRODENSWMB.UI.GeologyRefreshViewOnly") : null,
            madeFrom: GeologyPanel.#madeFrom(app, geology),
            rocks: CLASSES.slice(1).map((rock) => ({ name: i18n.localize(`FILRODENSWMB.UI.Rock.${rock}`), colour: ROCK_COLOURS[rock], share: `${summary.shares[rock].toLocaleString(lang)}%` })),
            deposits: KINDS.map((kind) => ({ name: i18n.localize(`FILRODENSWMB.UI.Deposit.${kind}`), symbol: DEPOSIT_SYMBOLS[kind], count: summary.kinds[kind].toLocaleString(lang) })),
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
        const area = Math.round((land * kmPerPx ** 2) / summary.deposits / AREA_STEP_KM2) * AREA_STEP_KM2;
        return platform.i18n.format("FILRODENSWMB.UI.GeologyDepositHint", { area: area.toLocaleString(platform.i18n.lang) });
    }
}
