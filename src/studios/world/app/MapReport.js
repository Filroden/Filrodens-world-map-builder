import { platform } from "../../../platform/index.js";
import { Measure } from "../../../kernel/data/Measure.js";
import { ExportArea } from "../../../kernel/export/ExportScale.js";
import { textMeasurer } from "../../../kernel/export/CanvasText.js";
import { LEGEND_FONTS, MapLegend } from "../../../kernel/export/MapLegend.js";
import { REPORT_STYLE, ReportSheet } from "../../../kernel/export/ReportSheet.js";
import { MAP_TYPES } from "../../../kernel/worlds/WorldRecord.js";

/**
 * A World studio map's Report (the export dialogue's Report): the map part on the report's sheet
 * (see ReportSheet), with a column beside it holding a heading box (the world's name, the map,
 * the area's size and the scale) and the Legend box (see MapLegend) of what the area shows, as the
 * map type in view registers it (see MapLegends). On paper, for printing.
 *
 * Opened once for an export dialogue: `sheet` gives the dialogue the whole image's size for an
 * area's map part (its plan, Too large and the estimates), and `draw` puts the drawn map part on
 * the sheet. The legend of an area is worked out once for it, as the dialogue asks again and again
 * while the area stays where it is.
 */

/** The sheet's paper and ink, the kernel's for every map type's Report (FA2, 11.8). */
export { REPORT_STYLE };

export class MapReport {
    #words;
    #legend;
    #rtl;
    #measure = textMeasurer();
    #memo = { key: null, description: null };

    /**
     * @param {object} options
     * @param {{heading: string, map: string, kmPerPx: number, unit: object, beneath?: string|null}} options.words - The
     *     heading box's world name and map name, and the map's ground a pixel at 1×; `beneath`, a
     *     line saying what shows faded beneath the map (the Surface map), when anything does.
     * @param {{describe: (area: object) => object}|null} options.legend - The map type's legend
     *     opened for this dialogue (see MapLegends), or null for none.
     * @param {boolean} [options.rtl] - The column on the map part's left.
     */
    /**
     * The map an image export draws, with its type (for its legend and remembered kind) and its
     * full name (for its heading and file name): the Geology map or the Underground map in view
     * (Sub B2a2b2b2), each drawn over the Surface map on the canvas, else the Surface map; and
     * whether the Surface map shows faded beneath it (Show the surface), which the export draws too.
     * @param {object} app - The studio.
     * @returns {{type: string, name: string, surfaceBeneath: boolean}}
     */
    static exportedMap(app) {
        const { i18n } = platform;
        if (app.mapType === MAP_TYPES.GEOLOGY && app.geology?.exists) return { type: MAP_TYPES.GEOLOGY, name: i18n.localize("FILRODENSWMB.UI.LayerGeologyFull"), surfaceBeneath: app.geology.view?.surface === true };
        const underground = app.undergroundShown;
        if (underground?.exists) return { type: MAP_TYPES.UNDERGROUND, name: underground.names.full, surfaceBeneath: underground.view?.surface === true };
        // The Aerial map in view (Layers 25a), drawn over the Surface map's picture when Show the surface is on
        const aerial = app.aerialShown;
        if (aerial) return { type: MAP_TYPES.AERIAL, name: aerial.names.full, surfaceBeneath: aerial.view?.surface === true };
        return { type: MAP_TYPES.SURFACE, name: i18n.localize("FILRODENSWMB.UI.LayerSurfaceFull"), surfaceBeneath: false };
    }

    constructor({ words, legend, rtl = false }) {
        this.#words = words;
        this.#legend = legend;
        this.#rtl = rtl;
    }

    /**
     * The sheet for an area's map part.
     * @param {{width: number, height: number}} part - The map part, in output pixels.
     * @param {{x: number, y: number, width: number, height: number}} area - In map pixels.
     */
    sheet(part, area) {
        const heading = this.#heading(part, area);
        const description = this.#describe(area);
        const fit = description ? (room) => MapLegend.layout(description, { heading: platform.i18n.localize("FILRODENSWMB.UI.ReportLegend"), room, measure: this.#measure }) : null;
        const layout = ReportSheet.layout(part, { boxes: [{ id: "heading", height: heading.height }], legend: fit, rtl: this.#rtl });
        return { ...layout, headingRows: heading.rows };
    }

    /**
     * The drawn map part on its sheet: a new canvas of the sheet's size.
     * @param {HTMLCanvasElement} map - The map part, drawn.
     * @param {object} area - In map pixels.
     */
    async draw(map, area) {
        await MapLegend.fontsReady([`700 30px ${LEGEND_FONTS.heading}`, `400 17px ${LEGEND_FONTS.text}`, `italic 400 17px ${LEGEND_FONTS.text}`, `500 13px ${LEGEND_FONTS.figures}`]);
        // Laid out again now the fonts are in, so the words are measured in their own faces
        const layout = this.sheet({ width: map.width, height: map.height }, area);
        const sheet = Object.assign(map.ownerDocument.createElement("canvas"), { width: layout.width, height: layout.height });
        const { ink } = REPORT_STYLE;
        ReportSheet.draw(
            sheet.getContext("2d"),
            layout,
            {
                map,
                boxes: {
                    heading: (ctx, box) => ReportSheet.drawHeading(ctx, layout.headingRows, box, { ink, rtl: this.#rtl }),
                    legend: (ctx, box) => MapLegend.draw(ctx, layout.legend, { ...box, ink, rtl: this.#rtl }),
                },
            },
            REPORT_STYLE,
        );
        return sheet;
    }

    /** The heading box: the world, the map, and the area's size with the scale ("1,740 × 1,680 km · at 2×, 0.75 km a pixel"). */
    #heading(part, area) {
        const { i18n } = platform;
        const { heading, map, kmPerPx, unit, beneath = null } = this.#words;
        const scale = area.width > 0 ? part.width / area.width : 1;
        const shown = Math.round(scale * 100) / 100;
        const ground = i18n.format("FILRODENSWMB.UI.ExportAreaGround", { width: Measure.distanceValue(unit, area.width * kmPerPx), height: Measure.distanceValue(unit, area.height * kmPerPx), unit: unit.name });
        const pixel = i18n.format("FILRODENSWMB.UI.ExportGroundPixel", { distance: Measure.distanceValue(unit, kmPerPx / scale), unit: unit.name });
        const line = i18n.format("FILRODENSWMB.UI.ReportAreaLine", { ground, scale: `${shown.toLocaleString(i18n.lang)}×`, pixel });
        const lines = [
            { text: heading, kind: "heading" },
            { text: map, kind: "sub" },
            { text: line, kind: "text" },
            ...(beneath ? [{ text: beneath, kind: "text" }] : []),
        ];
        return ReportSheet.headingRows(lines, LEGEND_FONTS, this.#measure);
    }

    /** The legend of an area, worked out once for it (null when it shows nothing with a key). */
    #describe(area) {
        if (!this.#legend) return null;
        const key = `${area.x},${area.y},${area.width},${area.height}`;
        if (this.#memo.key !== key) {
            let description = null;
            try {
                description = this.#legend.describe(area);
            } catch (error) {
                console.warn("FWMB | The report's legend could not be worked out:", error);
            }
            this.#memo = { key, description: MapLegend.isEmpty(description) ? null : description };
        }
        return this.#memo.description;
    }

    /** The image's pixels for an area at a scale, on the sheet (the dialogue's estimates). */
    pixels(area, scale) {
        const layout = this.sheet(ExportArea.size(area, scale), area);
        return layout.width * layout.height;
    }
}
