import { platform } from "../../../platform/index.js";
import { Measure } from "../../../kernel/data/Measure.js";
import { mapUnitOf } from "../data/MapScale.js";
import { GroundReading } from "../app/GroundReading.js";
import { DepositText } from "./DepositText.js";
import { GeologyRockTool } from "./GeologyRockTool.js";
import { rockOfCode } from "./RockStrokes.js";

/**
 * The information bar on the Geology map (map.hbs's data-readout="geology"): the rock under the
 * pointer (and "painted" where the paint is what shows), the deposit under it (as the map draws
 * deposits now), and the surface above it: the Surface map's biome there, and the ground's height
 * above the world's datum from the digest the rock was made from.
 */
export class GeologyReadout {
    /**
     * The Geology map's readings at a map point, as text, or null off the map.
     * @returns {{rock: string, deposit: string, surface: string}|null}
     */
    static at(app, x, y) {
        const geology = app.geology;
        if (x === null || y === null || !geology.exists) return null;
        const code = geology.rockAt(x, y);
        if (code === null) return null;
        const i18n = platform.i18n;
        const rock = rockOfCode(code);
        const rockText = !rock ? i18n.localize("FILRODENSWMB.UI.GeologyWater") : geology.paintedAt(x, y) ? i18n.format("FILRODENSWMB.UI.GeologyRockPainted", { rock: DepositText.rockName(rock) }) : DepositText.rockName(rock);
        const deposit = GeologyRockTool.depositAt(app, x, y);
        return { rock: rockText, deposit: deposit ? DepositText.title(deposit) : "–", surface: GeologyReadout.surfaceText(app, x, y) };
    }

    /** The surface above a point: its biome and height ("Temperate forest, 1,240 m above the datum"), or a dash. */
    static surfaceText(app, x, y) {
        const above = app.geology.surfaceAt(x, y);
        if (!above) return "–";
        const biome = app.currentElevationData ? GroundReading.at(app, x, y)?.biome ?? null : null;
        const height = GeologyReadout.heightText(app, above.metres);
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

    /** Writes the readings into the information bar (dashes off the map). */
    static write(app, readout, x, y) {
        const values = GeologyReadout.at(app, x, y);
        const set = (id, text) => {
            const element = readout.querySelector(`#fwmb-readout-${id}`);
            if (element) element.textContent = text;
        };
        set("rock", values?.rock ?? "–");
        set("deposit", values?.deposit ?? "–");
        set("surface", values?.surface ?? "–");
    }
}
