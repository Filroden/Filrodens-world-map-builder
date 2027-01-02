import { platform } from "../../../platform/index.js";
import { GeneratedDetails } from "../app/GeneratedDetails.js";
import { lineReach } from "../app/LineReach.js";
import { MineMarks } from "../app/MineMarks.js";
import { DepositText } from "../layers/DepositText.js";
import { GeologyReading } from "../layers/GeologyReading.js";
import { depositSymbolPx } from "../layers/GeologyTypes.js";
import { rockOfCode } from "../layers/RockStrokes.js";
import { InspectEdits } from "./InspectEdits.js";
import { InspectReads } from "./InspectReads.js";
import * as ExactMath from "../../../kernel/util/ExactMath.js";

/**
 * What Inspect reads on the Geology map, registered with the shell in the World studio's definition
 * (`inspect.geology`): its deposits (as the map draws them, so the Visibility filters and the
 * thinning at the zoom decide, as they decide what the canvas draws), then the ground, which here
 * is the rock. Nothing here writes to the map.
 *
 * - **A deposit** reads, on the map card, its name and its type with its richness in a word; in
 *   its fold its type, richness (the word and figure), the rock it lies in and whether it was made
 *   from the surface or placed, its description, and Edit, which opens it in Rock and deposits. A
 *   deposit the Surface map's last run works (U-surface) names its mine and the place working it,
 *   with **Show on the Surface map**, which goes there with Inspect held at the place.
 * - **The ground** reads the rock ("painted" where the paint shows) and the surface above it; in its
 *   fold the rock, what it was made as where it is painted, the surface above and the slope.
 */

const localize = (key) => platform.i18n.localize(key);
const format = (key, values) => platform.i18n.format(key, values);

/** The deposits the map draws now (see GeologyLayer.drawnDeposits); every deposit without a canvas. */
function drawnDeposits(app) {
    return app.canvasEngine?.geologyLayer?.drawnDeposits ?? app.geology?.made?.deposits ?? [];
}

/**
 * The pin on the Surface map working a deposit (U-surface): a mine of its own at it, or the place
 * (above or below) whose mine it is, while the canvas would draw that pin; else null.
 */
function workedBy(app, deposit) {
    const drawn = (pin) => (app.canvasEngine?.isDrawn ? app.canvasEngine.isDrawn(pin.visibility) : pin.visibility !== "none");
    for (const pin of app.mapPins ?? []) {
        const mine = pin.generated?.kind === "mine" ? pin.generated.mine : MineMarks.mineOf(pin);
        if (mine?.deposit === deposit.id && drawn(pin)) return { pin, mine };
    }
    return null;
}

/** How near a point must be to a deposit to read it, in map pixels: its symbol as drawn (a placed one's larger), or a line's reach. */
function reach(app, deposit) {
    const scale = app.canvasEngine?.stage?.scale?.x || 1;
    return Math.max(depositSymbolPx(deposit) / scale, lineReach(app));
}

const DEPOSITS = Object.freeze({
    id: "deposits",
    icon: "place",
    at(app, x, y) {
        const found = [];
        for (const deposit of drawnDeposits(app)) {
            const distance = ExactMath.hypot(deposit.x - x, deposit.y - y);
            if (distance <= reach(app, deposit)) found.push({ key: `deposit:${deposit.id}`, deposit, distance });
        }
        return found.sort((a, b) => a.distance - b.distance);
    },
    row(_app, { deposit }) {
        return {
            name: DepositText.name(deposit),
            kind: format("FILRODENSWMB.UI.GeologyDepositWhat", { type: DepositText.typeName(deposit.kind), word: DepositText.richnessWord(deposit.richness) }),
            gmOnly: deposit.visibility === "gm",
        };
    },
    fold(app, { deposit }) {
        const rock = deposit.rock ?? rockOfCode(app.geology.rockAt(deposit.x, deposit.y));
        const worked = workedBy(app, deposit);
        return {
            rows: [
                { label: localize("FILRODENSWMB.UI.GeologyDepositType"), value: DepositText.kindName(deposit.kind) },
                { label: localize("FILRODENSWMB.UI.GeologyRichness"), value: DepositText.richnessText(deposit.richness) },
                { label: localize("FILRODENSWMB.UI.GeologyIn"), value: DepositText.rockName(rock) },
                { label: localize("FILRODENSWMB.UI.GeologyMade"), value: localize(deposit.made === "hand" ? "FILRODENSWMB.UI.GeologyMadePlaced" : "FILRODENSWMB.UI.GeologyMadeGenerated") },
                ...(worked ? GeneratedDetails.workedRows(app, worked.pin, worked.mine) : []),
            ],
            description: deposit.description || null,
            surfacePin: worked?.pin.id ?? null,
            edit: InspectEdits.deposit(deposit.id),
        };
    },
    outline(app, { deposit }) {
        return { ring: { x: deposit.x, y: deposit.y, radius: reach(app) } };
    },
});

const GROUND = Object.freeze({
    icon: "strata",
    // One reading for the information bar and Inspect (GeologyReading, FA4d 10.2)
    at(app, x, y) {
        const reading = GeologyReading.at(app, x, y);
        return reading ? { key: "ground", ...reading } : null;
    },
    row(_app, reading) {
        return {
            name: reading.rockText,
            kind: format("FILRODENSWMB.UI.GeologyUnder", { surface: reading.surface }),
            ground: true,
        };
    },
    fold(_app, reading) {
        const row = (label, value) => (value ? { label: localize(label), value } : null);
        return {
            rows: [
                row("FILRODENSWMB.UI.GeologyRockLabel", reading.rockText),
                row("FILRODENSWMB.UI.GeologyMadeAs", reading.madeAs),
                row("FILRODENSWMB.UI.GeologySurfaceAboveLabel", reading.biome),
                row("FILRODENSWMB.UI.GeologyHeightLabel", reading.height),
                row("FILRODENSWMB.UI.GeologySlope", reading.slope),
            ].filter(Boolean),
            description: null,
            edit: null,
        };
    },
});

/** Inspect's registration for the Geology map (see StudioRegistry's InspectKind). */
export const GEOLOGY_INSPECT = Object.freeze({
    kinds: [DEPOSITS],
    ground: GROUND,
    // What it reads with nothing held (FA4d, 10.3): the Visibility filters; it draws every deposit, thinned by the zoom, so no detail level
    reads: (app) => [InspectReads.visibility(app)],
});
