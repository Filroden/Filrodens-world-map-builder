import { platform } from "../../../platform/index.js";
import { DEPOSIT_SYMBOLS, ROCK_COLOURS } from "../canvas/GeologyLayer.js";

/**
 * How the Geology map's deposits and rock are named wherever they are written (the panel, the
 * inspector, Inspect, the information bar): a deposit's title is its name if it has one, else its
 * type's ("Ore deposit"), with its richness in a word after it ("rich").
 */

/** The richness words' thresholds: poor below POOR_BELOW, fair below FAIR_BELOW, rich from there. */
export const RICHNESS_WORDS = Object.freeze({ POOR_BELOW: 0.3, FAIR_BELOW: 0.6 });
/** A richness figure's places, after its word. */
const RICHNESS_PLACES = 2;

const localize = (key) => platform.i18n.localize(key);

export class DepositText {
    /** A richness as its word's key: poor, fair or rich. */
    static richnessKey(richness) {
        if (!(richness >= RICHNESS_WORDS.POOR_BELOW)) return "poor";
        return richness < RICHNESS_WORDS.FAIR_BELOW ? "fair" : "rich";
    }

    /** A richness in a word ("rich"). */
    static richnessWord(richness) {
        return localize(`FILRODENSWMB.UI.Richness.${DepositText.richnessKey(richness)}`);
    }

    /** A richness in its word and figure ("rich (0.72)"). */
    static richnessText(richness) {
        const figure = (Number.isFinite(richness) ? richness : 0).toLocaleString(platform.i18n.lang, { minimumFractionDigits: RICHNESS_PLACES, maximumFractionDigits: RICHNESS_PLACES });
        return platform.i18n.format("FILRODENSWMB.UI.GeologyRichnessValue", { word: DepositText.richnessWord(richness), figure });
    }

    /** A deposit type's name ("Ore"). */
    static kindName(kind) {
        return localize(`FILRODENSWMB.UI.Deposit.${kind}`);
    }

    /** A deposit type's name as a deposit's ("Ore deposit"), the title of one with no name. */
    static typeName(kind) {
        return localize(`FILRODENSWMB.UI.DepositOf.${kind}`);
    }

    /** A deposit's symbol (◆ ▲ ✦ ■). */
    static symbol(kind) {
        return DEPOSIT_SYMBOLS[kind] ?? "";
    }

    /** A deposit's name: its own, or its type's. */
    static name(deposit) {
        return deposit.name || DepositText.typeName(deposit.kind);
    }

    /** A deposit's title: its name, then its richness in a word ("Ore deposit · rich"). */
    static title(deposit) {
        return platform.i18n.format("FILRODENSWMB.UI.GeologyDepositTitle", { name: DepositText.name(deposit), word: DepositText.richnessWord(deposit.richness) });
    }

    /** A rock class's name ("Granite"). */
    static rockName(rock) {
        return rock ? localize(`FILRODENSWMB.UI.Rock.${rock}`) : "";
    }

    /** A rock class's colour on the map. */
    static rockColour(rock) {
        return ROCK_COLOURS[rock] ?? null;
    }
}
