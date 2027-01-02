import { FILRODENSWMB } from "../../../config.js";
import { platform } from "../../../platform/index.js";
import { Measure } from "../../../kernel/data/Measure.js";
import { kmPerPxOf, mapUnitOf } from "../data/MapScale.js";
import { DepositText } from "../layers/DepositText.js";
import { ContentRows } from "./ContentRows.js";
import { DetailLevel } from "./DetailLevel.js";
import { MineMarks } from "./MineMarks.js";
import { Regeneration } from "./Regeneration.js";
import { UserFigures } from "./UserFigures.js";
import * as ExactMath from "../../../kernel/util/ExactMath.js";

/**
 * What a run of Generate recorded about a place or region (its `generated` details), as the rows
 * of the inspector's read-only Generated section and of a scene export's journal page. The
 * figures stay in `generated`; the description is the user's own.
 */

/** A realm's rank, by the generator's kind of realm. */
const RANKS = Object.freeze({ kingdom: "FILRODENSWMB.UI.GeneratedRankKingdom", independent: "FILRODENSWMB.UI.GeneratedRankIndependent" });

/** The depth of the realms and counties in a generated Political set. */
const REALMS = 0;
const COUNTIES = 2;

/** A route's transport and class, by name. */
const TRANSPORTS = Object.freeze({ road: "FILRODENSWMB.UI.TransportRoad", river: "FILRODENSWMB.UI.TransportRiver", sea: "FILRODENSWMB.UI.TransportSea" });
const CLASSES = Object.freeze({ trunk: "FILRODENSWMB.UI.RouteClassTrunk", main: "FILRODENSWMB.UI.RouteClassMain", minor: "FILRODENSWMB.UI.RouteClassMinor" });

/** The least share of a culture mix shown (smaller shares are left out of the line). */
const MIX_MIN_SHARE = 0.05;

/** Each settlement tier's name, from its default pin style. */
const TIER_NAMES = new Map(FILRODENSWMB.PINS.DEFAULT_STYLES.map((style) => [style.tier, style.name]));

/**
 * The rows only the studio needs (Ken, 2026-11-21): which detail level shows an item or its name,
 * and what Generate again does with it. A scene's journal pages leave them out.
 */
const STUDIO_ONLY = new Set(["FILRODENSWMB.UI.GeneratedShownFrom", "FILRODENSWMB.UI.GeneratedNameShownFrom", "FILRODENSWMB.UI.GeneratedNextRun"]);

export class GeneratedDetails {
    /**
     * A generated pin's rows, or a hand-placed settlement pin's from what the last run gave it as a
     * seat (`modelled`, see RunSources.seats); null for a pin no run made or built on.
     *
     * With an entered population (see UserFigures) the inspector's row for what the run made reads
     * Land and trade support (the entered figure is in the Settlement card above it), and a
     * journal page gives the entered figure as the population, with what the land and trade
     * support beside it when that differs. A pin with an entered figure but no run gives a journal
     * page its population alone.
     * @param {object} app
     * @param {object} pin
     * @param {{journal?: boolean}} [options] - journal: the rows a journal page gives, without the studio's own.
     * @returns {{label: string, value: string}[]|null}
     */
    static forPin(app, pin, { journal = false } = {}) {
        const generated = pin.generated ?? pin.modelled;
        const entered = UserFigures.population(pin);
        if (!generated) return journal && entered !== null ? this.#rows([["FILRODENSWMB.UI.GeneratedPopulation", this.#count(entered)]], { journal }) : null;
        if (generated.kind === "mine") return this.#mineRows(app, pin, generated, { journal });
        const tierName = TIER_NAMES.get(generated.tier);
        const made = this.#count(generated.population);
        let people = [["FILRODENSWMB.UI.GeneratedPopulation", made]];
        if (entered !== null && !journal) people = [["FILRODENSWMB.UI.GeneratedSupport", made]];
        else if (entered !== null) people = [["FILRODENSWMB.UI.GeneratedPopulation", this.#count(entered)], ["FILRODENSWMB.UI.GeneratedSupport", Math.round(generated.population) !== entered ? made : null]];
        return this.#rows([
            ["FILRODENSWMB.UI.GeneratedPlace", tierName ? platform.i18n.localize(tierName) : null],
            ...people,
            ["FILRODENSWMB.UI.GeneratedCultures", this.#cultures(app, generated)],
            ["FILRODENSWMB.UI.GeneratedGate", generated.underground ? this.#gate(app, generated.gateClearKm) : null],
            ["FILRODENSWMB.UI.GeneratedMine", MineMarks.marked(app, pin) ? this.#mine(app, MineMarks.mineOf(pin)) : null],
            ["FILRODENSWMB.UI.GeneratedFormerly", this.#formerly(generated)],
            ["FILRODENSWMB.UI.GeneratedHistory", this.#history(generated)],
            ["FILRODENSWMB.UI.GeneratedFormerCapital", Number.isInteger(generated.formerCapital) ? platform.i18n.format("FILRODENSWMB.UI.GeneratedInAge", { age: generated.formerCapital }) : null],
            ["FILRODENSWMB.UI.GeneratedShownFrom", this.#levelName(DetailLevel.ofPin(app, pin))],
            ["FILRODENSWMB.UI.GeneratedNameShownFrom", this.#nameLevel(app, pin)],
            ["FILRODENSWMB.UI.GeneratedNextRun", pin.generated ? this.#fate(pin) : platform.i18n.localize("FILRODENSWMB.UI.GeneratedKeptSeat")],
        ], { journal });
    }

    /**
     * A mine of its own's rows (U-surface): what it is, the deposit it works (by the Geology map's
     * name, else its kind's), how rich, its workings and the households working it, and what
     * Generate again does with it. Its pin takes its deposit's visibility, so its rows show where it does.
     */
    static #mineRows(app, pin, generated, { journal }) {
        const mine = generated.mine ?? null;
        const tierName = TIER_NAMES.get(generated.tier);
        return this.#rows([
            ["FILRODENSWMB.UI.GeneratedPlace", tierName ? platform.i18n.localize(tierName) : null],
            ["FILRODENSWMB.UI.GeneratedDeposit", mine ? this.#depositName(app, mine) : null],
            ["FILRODENSWMB.UI.GeologyRichness", Number.isFinite(mine?.richness) ? DepositText.richnessText(mine.richness) : null],
            ["FILRODENSWMB.UI.GeneratedWorkings", mine ? this.#workings(mine) : null],
            ["FILRODENSWMB.UI.GeneratedHouseholds", mine ? this.#count(mine.households) : null],
            ["FILRODENSWMB.UI.GeneratedShownFrom", this.#levelName(DetailLevel.ofPin(app, pin))],
            ["FILRODENSWMB.UI.GeneratedNextRun", pin.generated ? this.#fate(pin) : null],
        ], { journal });
    }

    /**
     * A worked deposit's rows on the Geology map (U-surface): its mine (its workings and the
     * households working it) and the place working it, by name and kind ("Mine of its own" for one
     * that is its own place).
     * @param {object} app
     * @param {object} pin - The Surface map's pin working it.
     * @param {object} mine - The pin's mine record.
     * @returns {{label: string, value: string}[]}
     */
    static workedRows(app, pin, mine) {
        const own = pin.generated?.kind === "mine";
        const style = (app.uiState?.customPinStyles ?? []).find((entry) => entry.id === pin.pinStyle);
        const kind = style?.name || (TIER_NAMES.get(pin.generated?.tier ?? pin.modelled?.tier) ? platform.i18n.localize(TIER_NAMES.get(pin.generated?.tier ?? pin.modelled?.tier)) : null);
        const name = pin.name || platform.i18n.localize("FILRODENSWMB.UI.InspectUnnamedPin");
        return this.#rows([
            ["FILRODENSWMB.UI.GeneratedMine", platform.i18n.format("FILRODENSWMB.UI.GeneratedMineWorkings", { workings: this.#workings(mine), households: this.#count(mine.households) ?? "0" })],
            ["FILRODENSWMB.UI.GeneratedWorkedBy", own ? platform.i18n.localize("FILRODENSWMB.UI.GeneratedWorkedOwn") : kind ? platform.i18n.format("FILRODENSWMB.UI.GeneratedWorkedByValue", { name, kind }) : name],
        ]);
    }

    /** How far an underground place's gate stands from the nearest surface town, in the map's unit. */
    static #gate(app, km) {
        if (!Number.isFinite(km)) return null;
        return platform.i18n.format("FILRODENSWMB.UI.GeneratedGateClear", { distance: Measure.distance(mapUnitOf(app.uiState), km) });
    }

    /** A place's mine: the deposit it works and its workings ("Grey Crag, 3 stopes"). */
    static #mine(app, mine) {
        if (!mine) return null;
        return platform.i18n.format("FILRODENSWMB.UI.GeneratedMineValue", { deposit: this.#depositName(app, mine), workings: this.#workings(mine) });
    }

    /** The deposit a mine works, as the Geology map names it now (its own name, else its type's), else its kind's. */
    static #depositName(app, mine) {
        const deposit = app.geology?.deposit?.(mine.deposit) ?? null;
        if (deposit) return DepositText.name(deposit);
        return DepositText.typeName(mine.kind) || mine.kind;
    }

    /** A mine's workings: a gem mine, or its stopes. */
    static #workings(mine) {
        const stopes = Math.max(1, Math.round(mine.stopes ?? 1));
        if (mine.kind === "gems") return platform.i18n.localize("FILRODENSWMB.UI.GeneratedGemMine");
        return platform.i18n.format(stopes === 1 ? "FILRODENSWMB.UI.GeneratedStopesOne" : "FILRODENSWMB.UI.GeneratedStopes", { count: stopes.toLocaleString(platform.i18n.lang) });
    }

    /** The level a pin's name shows from, when it is later than the pin's own (null when hidden or the same). */
    static #nameLevel(app, pin) {
        if (pin.label?.visibility === "none") return null;
        const named = DetailLevel.ofName(app, pin);
        return named > DetailLevel.ofPin(app, pin) ? this.#levelName(named) : null;
    }

    /**
     * A generated region's rows, or a drawn region's from what the last run made of it (`modelled`,
     * see Regeneration.merge); null for a region no run made or built round: its rank (realms), population,
     * a realm's ruling culture (its capital's people) and its cultures, the duchies and counties
     * beneath it, and the detail level it is shown from.
     * @param {object} app
     * @param {object} region
     * @param {{journal?: boolean}} [options] - journal: the rows a journal page gives, without the studio's own.
     * @returns {{label: string, value: string}[]|null}
     */
    static forRegion(app, region, { journal = false } = {}) {
        const generated = region.generated ?? region.modelled;
        if (!generated) return null;
        const place = this.#placeOf(app, region);
        const below = place ? this.#beneath(place.set, place.depth, region.key) : [];
        return this.#rows([
            ["FILRODENSWMB.UI.GeneratedTitle", place ? this.#titleOf(region, place) : null],
            ["FILRODENSWMB.UI.GeneratedRank", RANKS[generated.tier] ? platform.i18n.localize(RANKS[generated.tier]) : null],
            ["FILRODENSWMB.UI.GeneratedPopulation", this.#count(generated.population)],
            ["FILRODENSWMB.UI.GeneratedRulingCulture", this.cultureName(app, generated.rulingCulture)],
            [generated.mix ? "FILRODENSWMB.UI.GeneratedCultures" : "FILRODENSWMB.UI.GeneratedCulture", this.#cultures(app, generated)],
            ["FILRODENSWMB.UI.GeneratedDuchies", place?.depth === REALMS ? this.#count(below[0]) : null],
            ["FILRODENSWMB.UI.GeneratedCounties", place ? this.#count(below[COUNTIES - place.depth - 1]) : null],
            ["FILRODENSWMB.UI.GeneratedShownFrom", place ? this.#levelName(DetailLevel.ofLevel(place.set, place.level)) : null],
            ["FILRODENSWMB.UI.GeneratedNextRun", region.generated ? this.#fate(region, place) : platform.i18n.localize("FILRODENSWMB.UI.GeneratedKeptRegion")],
        ], { journal });
    }

    /**
     * Where a region sits, for Inspect's fold of a region outside the Political set (EX1): its
     * region set's name and its level's (the tier). Worked out on reading, never saved.
     * @param {object} set
     * @param {object} level
     * @returns {{label: string, value: string}[]}
     */
    static regionPlace(set, level) {
        return this.#rows([
            ["FILRODENSWMB.UI.GeneratedRegionSet", set?.name || null],
            ["FILRODENSWMB.UI.GeneratedTier", level?.name || null],
        ]);
    }

    /**
     * The pins, regions and routes a scene export gives journal pages, each with its page text.
     * A generated item has a page only while the map labels it at its detail level (a run makes
     * thousands of places, and a fill-in thousands more): shown, with its name drawn at that level,
     * its label not hidden and its label style not turned off in the Labels menu. Its page holds its
     * description, then its generated figures as plain lines (not the studio's own: the detail level
     * it is shown from and what Generate again does with it). Others have one as before: when they
     * have a name or a description. With an export's area, only what is inside it.
     * @param {object} app
     * @param {{area?: {x: number, y: number, width: number, height: number}|null}} [options]
     * @returns {{pins: {item: object, text: string}[], regions: {item: object, text: string}[], routes: {item: object, text: string}[]}}
     */
    static journalPages(app, { area = null } = {}) {
        const page = (item, rows) => ({ item, text: this.#pageText(item.description, rows) });
        // Inside an export's area (S0 step 7b): a pin at a point in it, a route with a point in it,
        // a region whose extent meets it
        const inside = (x, y) => !area || (x >= area.x && x <= area.x + area.width && y >= area.y && y <= area.y + area.height);
        const meets = (box) => !area || (!!box && box.minX <= area.x + area.width && box.maxX >= area.x && box.minY <= area.y + area.height && box.maxY >= area.y);
        const routeInside = (route) => {
            if (!area) return true;
            if (route.points) return route.points.some((point) => inside(point.x, point.y));
            const line = route.legs && app.meshSession ? app.meshSession.routeLine(route) : [];
            for (let i = 0; i < line.length; i += 2) if (inside(line[i], line[i + 1])) return true;
            return false;
        };
        const wanted = (item) => !!(item.name || item.description);
        const { showsName } = DetailLevel.shown(app);
        const styleShown = ContentRows.labelShown(app);
        const labelled = (item) => !!item.name && item.label?.visibility !== "none" && styleShown(item.label);
        const pins = (app.mapPins ?? []).filter((pin) => wanted(pin) && inside(pin.x, pin.y) && (!pin.generated || (DetailLevel.shows(app, "pin", pin) && showsName(pin) && labelled(pin)))).map((pin) => page(pin, this.forPin(app, pin, { journal: true })));
        const regions = [];
        for (const set of app.layerSets ?? []) {
            for (const level of set.levels) {
                const shown = DetailLevel.shows(app, "region", { set, level });
                for (const region of level.regions) {
                    if (!wanted(region) || (region.generated && !(shown && labelled(region)))) continue;
                    if (area && !meets(app.meshSession?.regionBounds(level.id, region.key))) continue;
                    regions.push(page(region, this.forRegion(app, region, { journal: true })));
                }
            }
        }
        const routes = (app.mapRoutes ?? []).filter((route) => wanted(route) && (!route.generated || labelled(route)) && routeInside(route)).map((route) => page(route, null));
        return { pins, regions, routes };
    }

    /** A page's plain text: the description, then a line for each generated figure. */
    static #pageText(description, rows) {
        const figures = (rows ?? []).map((row) => `${row.label}: ${row.value}`).join("\n");
        return [description?.trim(), figures].filter(Boolean).join("\n\n");
    }

    /**
     * A route's rows: its kind and class (a drawn route has a class only when one is given), its
     * length in the map's unit (see lengthOf), and for a generated route what Generate again does
     * with it (not on a journal page or in Inspect).
     * @param {object} app
     * @param {object} route
     * @param {{journal?: boolean}} [options] - journal: the rows a journal page gives, without the studio's own.
     * @returns {{label: string, value: string}[]}
     */
    static forRoute(app, route, { journal = false } = {}) {
        return this.#rows([
            ["FILRODENSWMB.UI.GeneratedRouteKind", this.routeKindName(route, app)],
            ["FILRODENSWMB.UI.GeneratedRouteClass", this.routeClassName(route)],
            ["FILRODENSWMB.UI.GeneratedLength", this.lengthOf(app, route)],
            ["FILRODENSWMB.UI.GeneratedNextRun", route.generated ? this.#fate(route) : null],
        ], { journal });
    }

    /** A route's kind as a reader names it: an old road, or its transport (road, river route, sea lane). */
    static routeKindName(route, app = null) {
        if (route.generated?.oldRoad) return platform.i18n.localize("FILRODENSWMB.UI.RouteStyleOldRoad");
        // An air lane on a map of open sky (the Aerial map's, Layers 4b)
        const transport = route.transport === "sea" && app?.uiState?.cloudSea === true ? "FILRODENSWMB.UI.TransportAir" : TRANSPORTS[route.transport ?? "road"];
        return transport ? platform.i18n.localize(transport) : null;
    }

    /** A route's class (trunk, main, minor), or null for a route with none. */
    static routeClassName(route) {
        return CLASSES[route.class] ? platform.i18n.localize(CLASSES[route.class]) : null;
    }

    /**
     * How long a route or a custom river is, in the map's unit ("23 km"), worked out on reading
     * and never saved: a route along its line on the display mesh, a river along its points. Written
     * as every distance is written (Measure.distance), in the world's unit. Null for a
     * line of fewer than two points.
     * @param {object} app
     * @param {object} item - A route (with legs) or a custom river (with points).
     * @returns {string|null}
     */
    static lengthOf(app, item) {
        const px = this.lengthPx(app, item);
        if (!(px > 0)) return null;
        const km = px * kmPerPxOf(app.uiState, app.mapHeight);
        return Measure.distance(mapUnitOf(app.uiState), km);
    }

    /** A route's or river's length in map pixels (see lengthOf). */
    static lengthPx(app, item) {
        let total = 0;
        if (Array.isArray(item?.points)) {
            for (let i = 1; i < item.points.length; i++) total += ExactMath.hypot(item.points[i].x - item.points[i - 1].x, item.points[i].y - item.points[i - 1].y);
            return total;
        }
        const line = app.meshSession && item?.legs ? app.meshSession.routeLine(item) : null;
        if (!line) return 0;
        for (let i = 2; i + 1 < line.length; i += 2) total += ExactMath.hypot(line[i] - line[i - 2], line[i + 1] - line[i - 1]);
        return total;
    }

    /** What Generate again does with an item: keeps it (an entered figure, locked, edited, or given cultures) or replaces it. */
    static #fate(item, place = null) {
        if (UserFigures.has(item)) return platform.i18n.localize("FILRODENSWMB.UI.GeneratedKeptEntered");
        if (item.generated.locked) return platform.i18n.localize("FILRODENSWMB.UI.GeneratedKeptLocked");
        if (item.generated.edited) return platform.i18n.localize("FILRODENSWMB.UI.GeneratedKeptEdited");
        if (place && Regeneration.keptKeys(place.set)[place.depth].has(item.key)) return platform.i18n.localize("FILRODENSWMB.UI.GeneratedKeptCultures");
        return platform.i18n.localize("FILRODENSWMB.UI.GeneratedReplaced");
    }

    /**
     * A region's full title, from its level's title template ("Kingdom of {name}"): the name alone
     * is drawn, its level's look showing its rank. An independent duchy takes the duchy title.
     */
    static #titleOf(region, place) {
        const independent = place.depth === REALMS && (region.generated ?? region.modelled)?.tier === "independent";
        const template = (independent ? place.set.levels[REALMS + 1]?.titleTemplate : null) ?? place.level.titleTemplate;
        return template?.includes("{name}") ? template.replaceAll("{name}", region.name) : null;
    }

    /**
     * A culture's name as generated details name it: by the map culture's id (its name now, or as
     * the run that made the item knew it, if it has since been deleted), or by an older run's index
     * into its own cultures. Null for the default culture of a run with no cultures.
     * @param {object} app
     * @param {string|number|null} ref
     * @returns {string|null}
     */
    static cultureName(app, ref) {
        const known = app.modelRun?.cultures ?? [];
        if (typeof ref === "string") return (app.uiState?.cultures ?? []).find((culture) => culture.id === ref)?.name || known.find((culture) => culture.id === ref)?.name || null;
        if (Number.isInteger(ref)) return known[ref]?.name || null;
        return null;
    }

    /**
     * An item's cultures as one line: its mix ("Hillfolk 70%, Lowlanders 30%", shares under
     * MIX_MIN_SHARE left out), or its one culture's name; null with no cultures.
     */
    static #cultures(app, generated) {
        if (Array.isArray(generated.mix) && generated.mix.length) {
            const parts = generated.mix
                .filter((entry) => entry.share >= MIX_MIN_SHARE)
                .map((entry) => ({ name: this.cultureName(app, entry.culture), share: Math.round(entry.share * 100) }))
                .filter((entry) => entry.name)
                .map((entry) => platform.i18n.format("FILRODENSWMB.UI.GeneratedCultureShare", { name: entry.name, share: entry.share }));
            if (parts.length) return parts.join(", ");
        }
        return this.cultureName(app, generated.culture);
    }

    /** What a ruin was in the age before the present ("Large town in age 2, 6,500 people"); null for anything else. */
    static #formerly(generated) {
        if (generated.kind !== "ruin" || !Number.isInteger(generated.formerTier)) return null;
        const what = platform.i18n.format("FILRODENSWMB.UI.GeneratedInAgeOf", { what: this.#sizeName(generated.formerTier), age: generated.formerAge });
        const people = this.#count(generated.formerPopulation);
        return people ? platform.i18n.format("FILRODENSWMB.UI.GeneratedFormerlyPeople", { what, people }) : what;
    }

    /**
     * A place's ages as one line, from its tier in each age (-1 for none): runs of the same tier
     * ("Town in ages 1–2", "City since age 3"), a ruin's end ("Ruin since age 3"), joined.
     * Null with one age.
     */
    static #history(generated) {
        const ages = generated.ages;
        if (!Array.isArray(ages) || ages.length < 2) return null;
        const last = ages.length - 1;
        const parts = [];
        for (let start = 0; start <= last;) {
            let end = start;
            while (end < last && ages[end + 1] === ages[start]) end++;
            const tier = ages[start];
            const reachesNow = end === last;
            let what = null;
            if (tier >= 0) what = this.#sizeName(tier);
            else if (reachesNow && start > 0 && generated.kind === "ruin") what = platform.i18n.localize("FILRODENSWMB.UI.PinStyleRuin");
            if (what) {
                const since = reachesNow && (start > 0 || end > start);
                const key = since ? "FILRODENSWMB.UI.GeneratedSinceAge" : start === end ? "FILRODENSWMB.UI.GeneratedInAgeOf" : "FILRODENSWMB.UI.GeneratedInAgesOf";
                parts.push(platform.i18n.format(key, { what, age: start + 1, from: start + 1, to: end + 1 }));
            }
            start = end + 1;
        }
        return parts.length ? parts.join(" · ") : null;
    }

    /** A settlement size's name: 0 city, 1 large town, 2 town. */
    static #sizeName(tier) {
        return platform.i18n.localize(["FILRODENSWMB.UI.PinStyleCity", "FILRODENSWMB.UI.PinStyleLargeTown", "FILRODENSWMB.UI.PinStyleTown"][tier] ?? "FILRODENSWMB.UI.PinStyleTown");
    }

    /** The rows whose value is known, localised. */
    static #rows(entries, { journal = false } = {}) {
        return entries.filter(([label, value]) => value !== null && value !== undefined && !(journal && STUDIO_ONLY.has(label))).map(([label, value]) => ({ label: platform.i18n.localize(label), value }));
    }

    static #count(value) {
        return Number.isFinite(value) ? Math.round(value).toLocaleString(platform.i18n.lang) : null;
    }

    static #levelName(level) {
        const choice = FILRODENSWMB.DETAIL.LEVELS.find((entry) => entry.value === level);
        return choice ? platform.i18n.localize(choice.label) : null;
    }

    /** The set and level holding a region, and the level's depth in the set. */
    static #placeOf(app, region) {
        for (const set of app.layerSets ?? []) {
            const depth = set.levels.findIndex((level) => level.regions.includes(region));
            if (depth !== -1) return { set, level: set.levels[depth], depth };
        }
        return null;
    }

    /**
     * How many regions lie beneath a region on each level below its own, in a generated set whose
     * levels nest one inside the next.
     * @returns {number[]} One count per level below.
     */
    static #beneath(set, depth, key) {
        const counts = [];
        let keys = new Set([key]);
        for (let below = depth + 1; below < set.levels.length; below++) {
            const children = set.levels[below].regions.filter((child) => keys.has(child.parentKey));
            counts.push(children.length);
            keys = new Set(children.map((child) => child.key));
        }
        return counts;
    }
}
