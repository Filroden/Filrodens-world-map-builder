import { platform } from "../../../platform/index.js";
import { Measure } from "../../../kernel/data/Measure.js";
import { mapUnitOf } from "../data/MapScale.js";
import { GroundReading } from "../app/GroundReading.js";
import { DepositText } from "./DepositText.js";
import { GeologyRockTool } from "./GeologyRockTool.js";
import { rockOfCode } from "./RockStrokes.js";

/**
 * What lies at a point of the Geology map (FA4d, 10.2; was GeologyReadout), read once for both the
 * information bar (its kind's `readout`) and Inspect's ground (GeologyKinds), so the two never
 * disagree, as GroundReading is for the Surface map and UndergroundReading for an Underground map:
 *
 * - **rock:** the rock under the point ("painted" where the paint is what shows), or water;
 * - **made as:** where it is painted, the rock the map was made with there;
 * - **deposit:** the deposit under the point, as the map draws deposits now;
 * - **the surface above:** the Surface map's biome there and the ground's height above the world's
 *   datum, from the digest the rock was made from, and its slope.
 */
export class GeologyReading {
    /**
     * The point's reading on the Geology map, or null off the map or before it is made.
     * @param {object} app
     * @param {number|null} x - Map pixels.
     * @param {number|null} y
     * @returns {{x: number, y: number, rock: object|null, painted: boolean, rockText: string, madeAs: string|null, deposit: string, surface: string, biome: string|null, height: string|null, slope: string|null}|null}
     */
    static at(app, x, y) {
        const geology = app.geology;
        if (x === null || y === null || !geology?.exists) return null;
        const code = geology.rockAt(x, y);
        if (code === null || code === undefined) return null;
        const i18n = platform.i18n;
        const rock = rockOfCode(code);
        const painted = !!geology.paintedAt(x, y);
        const name = rock ? DepositText.rockName(rock) : i18n.localize("FILRODENSWMB.UI.GeologyWater");
        const made = painted ? rockOfCode(geology.generatedAt(x, y)) : null;
        const deposit = GeologyRockTool.depositAt(app, x, y);
        const above = geology.surfaceAt(x, y);
        const biome = app.currentElevationData ? (GroundReading.at(app, x, y)?.biome ?? null) : null;
        const height = above ? GeologyReading.heightText(app, above.metres) : null;
        return {
            x,
            y,
            rock,
            painted,
            rockText: rock && painted ? i18n.format("FILRODENSWMB.UI.GeologyRockPainted", { rock: name }) : name,
            madeAs: made ? DepositText.rockName(made) : null,
            deposit: deposit ? DepositText.title(deposit) : "–",
            surface: !above ? "–" : biome ? i18n.format("FILRODENSWMB.UI.GeologySurfaceAbove", { biome, height }) : height,
            biome,
            height,
            slope: above ? i18n.format("FILRODENSWMB.UI.GeologyDegrees", { degrees: above.slopeDeg.toLocaleString(i18n.lang, { maximumFractionDigits: SLOPE_PLACES }) }) : null,
        };
    }

    /** The surface above a point: its biome and height ("Temperate forest, 1.24 km above the datum"), or a dash. */
    static surfaceText(app, x, y) {
        const above = app.geology?.surfaceAt(x, y);
        if (!above) return "–";
        const biome = app.currentElevationData ? (GroundReading.at(app, x, y)?.biome ?? null) : null;
        const height = GeologyReading.heightText(app, above.metres);
        return biome ? platform.i18n.format("FILRODENSWMB.UI.GeologySurfaceAbove", { biome, height }) : height;
    }

    /**
     * A height from the world's datum in words, in the world's unit ("1.24 km above the datum"),
     * so it reads beside depths below the datum, such as an Underground map's band and the rock
     * over a cavern (see Measure.height).
     */
    static heightText(app, metres) {
        return Measure.height(mapUnitOf(app.uiState), metres);
    }
}

/** A slope's places, in degrees. */
const SLOPE_PLACES = 1;
