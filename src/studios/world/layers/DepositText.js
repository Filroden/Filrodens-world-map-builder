import { platform } from "../../../platform/index.js";
import { GeologyTypes } from "./GeologyTypes.js";

/**
 * How the Geology map's deposits and rock are named wherever they are written (the panel, the
 * inspector, Inspect, the information bar): a deposit's title is its name if it has one, else its
 * type's ("Ore deposit"), with its richness in a word after it ("rich"). Types are the world's
 * (GeologyTypes.current), so a custom type is named as the world names it; a type the world no
 * longer has is named by nothing.
 */

/** The richness words' thresholds: poor below POOR_BELOW, fair below FAIR_BELOW, rich from there. */
export const RICHNESS_WORDS = Object.freeze({ POOR_BELOW: 0.3, FAIR_BELOW: 0.6 });
/** A richness figure's places, after its word. */
const RICHNESS_PLACES = 2;
/** What a key shows for a type the map has none of. */
const NONE = "–";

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

    /** A deposit type's name ("Ore", or a custom type's own). */
    static kindName(kind) {
        return GeologyTypes.current.deposit(kind)?.name ?? "";
    }

    /** A deposit type's name as a deposit's ("Ore deposit"; a custom type's own name), the title of one with no name. */
    static typeName(kind) {
        return GeologyTypes.current.deposit(kind)?.typeName ?? "";
    }

    /** A deposit's symbol (◆ ▲ ✦ ■, or a custom type's). */
    static symbol(kind) {
        return GeologyTypes.current.deposit(kind)?.symbol ?? "";
    }

    /** A deposit type's colour as "#rrggbb" (a custom type's), or null (the built-in kinds, drawn white). */
    static kindColour(kind) {
        return GeologyTypes.current.deposit(kind)?.hex ?? null;
    }

    /** A deposit's name: its own, or its type's. */
    static name(deposit) {
        return deposit.name || DepositText.typeName(deposit.kind);
    }

    /** A deposit's title: its name, then its richness in a word ("Ore deposit · rich"). */
    static title(deposit) {
        return platform.i18n.format("FILRODENSWMB.UI.GeologyDepositTitle", { name: DepositText.name(deposit), word: DepositText.richnessWord(deposit.richness) });
    }

    /**
     * The map's key of rock: every rock type the world has, built-in first, each with its share of
     * the land ("46%", or "–" for a custom type the map shows none of).
     * @param {{shares: Object<string, number>}} summary - See Geology.summary.
     * @returns {{key: string, name: string, colour: string, custom: boolean, share: string}[]}
     */
    static rockKey(summary) {
        const lang = platform.i18n.lang;
        return GeologyTypes.current.rocks.map((rock) => {
            const share = summary?.shares?.[rock.key];
            return { key: rock.key, name: rock.name, colour: rock.hex, custom: rock.custom, share: Number.isFinite(share) ? `${share.toLocaleString(lang)}%` : NONE };
        });
    }

    /**
     * The map's key of deposits: every deposit type the world has, built-in first, each with how
     * many deposits of it the map has.
     * @param {{kinds: Object<string, number>}} summary - See Geology.summary.
     * @returns {{key: string, name: string, symbol: string, colour: string|null, custom: boolean, count: string}[]}
     */
    static kindKey(summary) {
        const lang = platform.i18n.lang;
        return GeologyTypes.current.deposits.map((type) => ({ key: type.key, name: type.name, symbol: type.symbol, colour: type.hex, custom: type.custom, count: (summary?.kinds?.[type.key] ?? 0).toLocaleString(lang) }));
    }

    /** A rock type's name ("Granite", or a custom type's own). */
    static rockName(rock) {
        return GeologyTypes.current.rock(rock)?.name ?? "";
    }

    /** A rock type's colour on the map, as the world has it. */
    static rockColour(rock) {
        return GeologyTypes.current.rock(rock)?.hex ?? null;
    }
}
