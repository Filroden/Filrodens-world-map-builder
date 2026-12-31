import { FILRODENSWMB } from "../../../config.js";
import { BiomeRuleEngine } from "../generation/BiomeRuleEngine.js";
import { BiomePlacement } from "../generation/BiomePlacement.js";
import { anyUsesBiomes } from "../generator/CultureClimate.js";
import { ColorMath } from "../../../kernel/util/ColorMath.js";
import { platform } from "../../../platform/index.js";
import { RangeTrack } from "../../../shell/RangeTrack.js";
import { UNDERGROUND_AXES, UNDERGROUND_AXIS_LABELS, UNDERGROUND_WHERE, UndergroundBiomes } from "../layers/UndergroundBiomes.js";
import { WorldEditors } from "./WorldEditors.js";
import { elevationReading, mapUnitOf } from "../data/MapScale.js";
import { Measure } from "../../../kernel/data/Measure.js";

/**
 * The "Biome Rule Stacker" - a dedicated, large dialogue window (not one of the module's
 * usual small single-purpose dialogues) where a GM builds up auto-generation rules for their
 * custom biomes against the built-in defaults. Fully interactive: dragging a segment's
 * ends, adding/removing a range on one axis, adding/removing a whole rule row, reordering
 * a biome's priority, and the elevation zone quick-picks. All of it mutates a
 * `customBiomes` array `open()` deep-clones from `app.uiState.customBiomes` - a working
 * copy that lives only for the dialogue's lifetime, and is only committed back to
 * `app.uiState.customBiomes` if the GM clicks Accept (see `open()`); Cancel, and the
 * window's own close button (mapped to the same action), discard it untouched. The
 * "Default biomes" table is read-only and never re-rendered, computed live from
 * BiomeRuleEngine.getDefaultBiomeReferenceRows() instead of hand-copied numbers.
 *
 * Kept in its own file (rather than folded into MapDialogManager.js, already the module's
 * largest file) because this is the single largest piece of interactive UI in the module,
 * matching how RegionalExtractor.js and SceneExporter.js already carve substantial
 * single-feature logic out of MapStudio.js.
 */
export class RuleEditorDialog {
    /** How close a dragged handle has to get to 0 or 1 before it's treated as touching that true edge (see RuleSegment's openMin/openMax). */
    static #EPS = 0.008;

    /**
     * How the open dialogue's elevation readings are written: heights from the map's sea level in
     * the world's unit (see MapScale.elevationReading). Set as a dialogue opens (one is open at a
     * time); the other axes read as the model's 0 to 1.
     */
    static #elevation = null;

    /** An axis's end as its chip reads it: a height on the elevation axis, else two decimals. */
    /** The word between a range's two ends (" to "; Ken, 2026-12-10: it reads better than a dash beside negative heights). */
    static #to() {
        return ` ${platform.i18n.localize("FILRODENSWMB.UI.RangeTo")} `;
    }

    static #endText(axisDef, value) {
        return axisDef?.key === "elevation" && RuleEditorDialog.#elevation ? RuleEditorDialog.#elevation.text(value) : value.toFixed(2);
    }

    /**
     * Snaps a raw fraction to the same two-decimal precision every chip already displays it
     * at (see #buildInteractiveSegment's syncVisual, which formats min/max with toFixed(2)).
     * Every place a segment's min/max is actually written - a drag, or an elevation zone
     * quick-pick - goes through this, so the stored value can never be a hair off what the
     * GM sees. Without it, a handle dragged to what reads as "0.55" on screen is stored as
     * whatever a pointer's exact pixel position divided out to (e.g. 0.5499643392060064) -
     * visually identical to a neighbouring rule's own "0.55" but numerically not quite it,
     * leaving a sliver of climate space between two ranges a GM intended to meet exactly.
     * #axisMatches only ever compares these stored numbers directly, so rounding here is
     * enough on its own to close a gap like that; no change to matching itself is needed.
     */
    static #round2(value) {
        return Math.round(value * 100) / 100;
    }

    /**
     * The dialogue's content is one static HTML blob, not an application with its own
     * `PARTS`/`scrollable: [...]` declarations, so no built-in scroll-position restoration
     * applies here - every full or partial rebuild below (`renderCustom`,
     * `renderAxisBody`) tears down and recreates DOM nodes, which on its own leaves the
     * `.fwmb-rule-editor` scroll container's `scrollTop` untouched, but a rebuild that changes
     * the *content above the viewport*'s height (a row/segment being added or removed) shifts
     * what that same scrollTop value is pointing at, which reads as "the scroll position
     * reset." Wrapping every rebuild in this saves/restores scrollTop across it - `anchorEl`
     * just needs to be any element inside (or about to be inside) the scrollable container;
     * during initial construction (before a node is attached to the document) `closest()`
     * finds nothing and this is a safe no-op.
     */
    static #preserveScroll(anchorEl, rebuild) {
        const scrollEl = anchorEl.closest(".fwmb-rule-editor");
        const scrollTop = scrollEl?.scrollTop;
        rebuild();
        if (scrollEl) scrollEl.scrollTop = scrollTop;
    }

    /**
     * Opens the Rule Editor for the given MapStudio instance.
     * @param {object} app - The MapStudio instance.
     */
    static async open(app) {
        const customBiomes = platform.utils.deepClone(app.uiState.customBiomes || []);
        const seaLevel = app.uiState.seaLevel ?? FILRODENSWMB.DEFAULTS.SEA_LEVEL;
        RuleEditorDialog.#elevation = elevationReading(app.uiState);
        const defaultBiomes = BiomeRuleEngine.getDefaultBiomeReferenceRows(seaLevel);

        const content = await platform.templates.render("modules/filrodens-world-map-builder/templates/world/dialogs/biome-rule-editor.hbs", {});

        // A formal two-button Accept/Cancel pair (a choice, not the single-button prompt)
        // rather than one ambiguous "Close" - matching promptUnsavedChanges's own
        // multi-button pattern above. The window's own close (X) button is treated the same
        // as Cancel. See below for what each resolved action actually does.
        const action = await platform.dialogs.choose({
            classes: ["fwmb", "fwmb-rule-editor-dialog"],
            title: platform.i18n.localize("FILRODENSWMB.UI.RuleEditorTitle"),
            icon: "fwmb-icon fwmb-icon--tune",
            resizable: true,
            content,
            buttons: [
                { action: "cancel", label: platform.i18n.localize("FILRODENSWMB.UI.Cancel") },
                { action: "accept", label: platform.i18n.localize("FILRODENSWMB.UI.Accept"), icon: "fwmb-icon fwmb-icon--accept", default: true },
            ],
            dismissed: "cancel",
            onRender: (element) => RuleEditorDialog.#renderContent(element, customBiomes, defaultBiomes, seaLevel),
        });

        // Cancel (or the window's X), or a world whose biomes are only read here: discard the working copy, touch nothing.
        if (action !== "accept" || WorldEditors.readOnly(app)) return;

        // Deliberately NOT MapStateManager.pushVectorState(app) here (an earlier version of
        // this method did push one, so Ctrl+Z would undo a rule edit like a manual map edit).
        // Rules aren't a manual edit to the map the way painting or placing a pin is - they're
        // a generation SETTING, changing what the engines produce, exactly like the
        // terrain/climate sliders in tools-context.hbs (#handleContextPanelInput calls
        // markDirty() for those too, but never pushVectorState() - see
        // #routeProceduralGenerators). Leaving the push in here made a rule edit accidentally
        // consume a step in the same undo stack as paint strokes and vector edits, which is
        // confusing when the two are unrelated actions. Rules still mark the map dirty (a
        // save is still needed), they just don't occupy an undo slot.
        // The rules decide where each custom biome shows, so a culture whose climate is chosen
        // biomes (worked out from where they show) lives elsewhere once they change
        if (anyUsesBiomes(app.uiState.cultures) && JSON.stringify(customBiomes) !== JSON.stringify(app.uiState.customBiomes || [])) app.markGeneratorStale?.();
        app.uiState.customBiomes = customBiomes;
        app._repaintCanvas(); // customBiomeRules is recompiled fresh from uiState.customBiomes on every repaint (see MapStateManager.getDerivedMapParameters) - no separate cache to invalidate.
        app.view?.render(["context"]);
        app.markDirty();
    }

    /**
     * Opens the rule editor on the world's own underground biomes (Sub B2b2; Ken, 2026-12-05: the
     * same editor, its axes the underground floor's: Depth, Wetness and Floor height; see
     * UndergroundBiomes). Grouped by where a biome lies (Ken, 2026-12-06), since a point is on the
     * dry floor or on a shore, never both, so only the biomes of one place compete: each group's
     * own biomes, then its built-in ones for reference, a built-in shore naming the water it lies
     * beside. Works on a copy; nothing changes on Cancel. On Accept the world's list is replaced
     * (the dry floor's first, then the shores'; their order across places changes nothing), so an
     * Underground map in view reads its floor again (see UndergroundMap.biomeTable).
     * @param {object} app - The MapStudio instance.
     * @returns {Promise<boolean>} Whether the rules changed.
     */
    static async openUnderground(app) {
        const working = platform.utils.deepClone(app.uiState.undergroundBiomes || []);
        const places = Object.fromEntries(UNDERGROUND_WHERE.map((where) => [where, working.filter((biome) => (biome.where ?? "floor") === where)]));
        const axes = RuleEditorDialog.#UNDERGROUND_AXES;
        const table = UndergroundBiomes.table({ custom: [], colors: app.uiState.undergroundBiomeColors ?? {} });
        const content = await platform.templates.render("modules/filrodens-world-map-builder/templates/world/dialogs/underground-rule-editor.hbs", {
            // How far down Depth's track runs, in the world's unit
            depth: Measure.distance(mapUnitOf(app.uiState), FILRODENSWMB.UNDERGROUND.DEPTH_KM),
            places: [
                { where: "floor", title: "FILRODENSWMB.UI.UndergroundRulesFloorHeading", hint: "FILRODENSWMB.UI.UndergroundRulesFloorHint" },
                { where: "shore", title: "FILRODENSWMB.UI.UndergroundRulesShoreHeading", hint: "FILRODENSWMB.UI.UndergroundRulesShoreHint" },
            ],
        });
        const action = await platform.dialogs.choose({
            classes: ["fwmb", "fwmb-rule-editor-dialog"],
            title: platform.i18n.localize("FILRODENSWMB.UI.UndergroundRuleEditorTitle"),
            icon: "fwmb-icon fwmb-icon--tune",
            resizable: true,
            content,
            buttons: [
                { action: "cancel", label: platform.i18n.localize("FILRODENSWMB.UI.Cancel") },
                { action: "accept", label: platform.i18n.localize("FILRODENSWMB.UI.Accept"), icon: "fwmb-icon fwmb-icon--accept", default: true },
            ],
            dismissed: "cancel",
            onRender: (element) => {
                const options = { axes, emptyHint: "FILRODENSWMB.UI.UndergroundRuleEditorNoRules", newRow: () => ({ depth: [[0, 1, true, true]], wetness: [[0, 1, true, true]], height: [[0, 1, true, true]] }) };
                for (const where of UNDERGROUND_WHERE) {
                    const place = element.querySelector(`[data-place="${where}"]`);
                    const customHost = place.querySelector("[data-custom-rows]");
                    const countEl = place.querySelector("[data-custom-count]");
                    const render = () => RuleEditorDialog.#preserveScroll(customHost, () => RuleEditorDialog.#renderCustomSection(customHost, countEl, places[where], 0, render, options));
                    render();
                    const beside = (row) => (row.beside ? platform.i18n.localize(row.beside === "sea" ? "FILRODENSWMB.UI.UndergroundBesideSea" : "FILRODENSWMB.UI.UndergroundBesideLake") : null);
                    place.querySelector("[data-default-rows]").replaceChildren(
                        ...table.filter((row) => row.where === where).map((row) => RuleEditorDialog.#buildDefaultGroup({ color: row.colour, name: platform.i18n.localize(row.label), code: beside(row), rows: row.rules.length ? row.rules : [{}], seaLevel: 0, axes })),
                    );
                }
            },
        });
        working.splice(0, working.length, ...UNDERGROUND_WHERE.flatMap((where) => places[where]));
        if (action !== "accept" || WorldEditors.readOnly(app)) return false;
        const before = UNDERGROUND_WHERE.flatMap((where) => (app.uiState.undergroundBiomes || []).filter((biome) => (biome.where ?? "floor") === where));
        if (JSON.stringify(working) === JSON.stringify(before)) return false;
        app.uiState.undergroundBiomes = working;
        app.undergroundChanged?.();
        app.view?.render(["context"]);
        app.markDirty();
        return true;
    }

    /**
     * Opens the rule editor on a culture's climate zones: the same rows and tracks as a custom
     * biome's rules (elevation, moisture and temperature, each a list of ranges), for one culture,
     * with the built-in land biomes below for reference. Works on a copy; nothing changes on Cancel.
     * @param {object} app - The MapStudio instance.
     * @param {{name: string, color: string, zones: object[]}} culture - Its name, colour (hex) and zones.
     * @returns {Promise<object[]|null>} The zones on Accept, or null.
     */
    static async editZones(app, { name, color, zones }) {
        const working = { name, code: null, color: ColorMath.hexToRgb(color ?? "#808080"), rules: platform.utils.deepClone(zones ?? []) };
        const seaLevel = app.uiState.seaLevel ?? FILRODENSWMB.DEFAULTS.SEA_LEVEL;
        RuleEditorDialog.#elevation = elevationReading(app.uiState);
        // A culture lives on land, so only the land biomes are worth comparing its zones with
        const defaultBiomes = BiomeRuleEngine.getDefaultBiomeReferenceRows(seaLevel).filter((biome) => BiomePlacement.placementOfBuiltIn(biome.key) === FILRODENSWMB.BIOME_PLACEMENT.LAND);
        const content = await platform.templates.render("modules/filrodens-world-map-builder/templates/world/dialogs/culture-zones-editor.hbs", {});
        const action = await platform.dialogs.choose({
            classes: ["fwmb", "fwmb-rule-editor-dialog"],
            title: platform.i18n.format("FILRODENSWMB.UI.CultureZonesTitle", { name }),
            icon: "fwmb-icon fwmb-icon--tune",
            resizable: true,
            content,
            buttons: [
                { action: "cancel", label: platform.i18n.localize("FILRODENSWMB.UI.Cancel") },
                { action: "accept", label: platform.i18n.localize("FILRODENSWMB.UI.Accept"), icon: "fwmb-icon fwmb-icon--accept", default: true },
            ],
            dismissed: "cancel",
            onRender: (element) => RuleEditorDialog.#renderZones(element, working, defaultBiomes, seaLevel),
        });
        return action === "accept" ? working.rules : null;
    }

    /**
     * The zones dialogue's content: the culture's one group of rows (no priority, since a culture
     * fits as well as its best zone whatever their order, and land quick picks only, since a
     * culture lives on land), then the built-in land biomes for reference.
     */
    static #renderZones(root, working, defaultBiomes, seaLevel) {
        const host = root.querySelector("#fwmb-rule-custom-rows");
        const countEl = root.querySelector("#fwmb-rule-custom-count");
        const render = () =>
            RuleEditorDialog.#preserveScroll(host, () => {
                host.replaceChildren(RuleEditorDialog.#buildCustomGroup(working, 0, [working], seaLevel, render, { ranked: false, landOnly: true }));
                countEl.textContent = Measure.counted("FILRODENSWMB.UI.CultureZonesCount", working.rules.length);
            });
        render();
        RuleEditorDialog.#renderDefaults(root.querySelector("#fwmb-rule-default-rows"), defaultBiomes, seaLevel);
    }

    /** Populates the dialogue's two (otherwise empty) host elements once it's in the DOM. */
    static #renderContent(root, customBiomes, defaultBiomes, seaLevel) {
        const customHost = root.querySelector("#fwmb-rule-custom-rows");
        const defaultHost = root.querySelector("#fwmb-rule-default-rows");
        const countEl = root.querySelector("#fwmb-rule-custom-count");

        const renderCustom = () =>
            RuleEditorDialog.#preserveScroll(customHost, () => RuleEditorDialog.#renderCustomSection(customHost, countEl, customBiomes, seaLevel, renderCustom));
        renderCustom();

        RuleEditorDialog.#renderDefaults(defaultHost, defaultBiomes, seaLevel);
    }

    /** The read-only built-in biomes, one group each. */
    static #renderDefaults(defaultHost, defaultBiomes, seaLevel) {
        defaultHost.replaceChildren();
        for (const biome of defaultBiomes) {
            defaultHost.appendChild(
                RuleEditorDialog.#buildDefaultGroup({
                    color: ColorMath.rgbToHex(biome.color),
                    name: platform.i18n.localize(`FILRODENSWMB.BIOMES.${biome.key}`),
                    rows: biome.rows,
                    seaLevel,
                }),
            );
        }
    }

    // =========================================================================================
    // CUSTOM (interactive) section
    // =========================================================================================

    /**
     * Fully rebuilds the custom-rules section from the current in-memory `customBiomes`
     * array. Passed to every button below as `rerender` - every STRUCTURAL change (add/
     * remove a range, add/remove a row, reorder a biome) calls it, so the section is always
     * rebuilt whole from the array rather than patched in place, and can never drift out of step
     * with the data it shows. Dragging a handle deliberately does NOT call this (see
     * #buildInteractiveSegment) - rebuilding mid-drag would tear down the very handle the
     * user has pointer-captured.
     */
    static #renderCustomSection(customHost, countEl, customBiomes, seaLevel, rerender, options = {}) {
        customHost.replaceChildren();

        const totalCustomRules = customBiomes.reduce((sum, biome) => sum + (biome.rules?.length || 0), 0);
        countEl.textContent = platform.i18n.format("FILRODENSWMB.UI.RuleEditorCustomCount", {
            biomes: Measure.counted("FILRODENSWMB.UI.RuleEditorCustomBiomes", customBiomes.length),
            rules: Measure.counted("FILRODENSWMB.UI.RuleEditorCustomRules", totalCustomRules),
        });

        customBiomes.forEach((biome, index) => {
            customHost.appendChild(RuleEditorDialog.#buildCustomGroup(biome, index, customBiomes, seaLevel, rerender, options));
        });
    }

    /**
     * One custom biome's card: priority stepper + label, then one row per rule (or the empty-state
     * row), then the "add independent rule" strip. `ranked` false leaves out the stepper and rank
     * (a group with no priority, such as a culture's zones); `landOnly` leaves the Underwater quick
     * pick out of the elevation tracks. `axes` and `newRow` give another set of axes and its fresh
     * row (the underground biomes' depth, wetness and floor height; see openUnderground).
     */
    static #buildCustomGroup(biome, index, customBiomes, seaLevel, rerender, { ranked = true, landOnly = false, axes = null, newRow = null, emptyHint = null } = {}) {
        const freshRow = newRow ?? (() => RuleEditorDialog.#defaultRow(seaLevel));
        const group = document.createElement("div");
        group.className = "fwmb-rule-group";

        const stepper = ranked ? RuleEditorDialog.#buildPriorityStepper(index, customBiomes, rerender) : null;
        const buildLabel = () =>
            RuleEditorDialog.#buildGroupLabel({
                color: ColorMath.rgbToHex(biome.color),
                name: biome.name,
                code: biome.code,
                stepper,
                rank: index + 1,
            });

        if (!biome.rules || biome.rules.length === 0) {
            group.appendChild(
                RuleEditorDialog.#buildCustomEmptyRow(buildLabel(), emptyHint, () => {
                    biome.rules = [freshRow()];
                    rerender();
                }),
            );
            return group;
        }

        biome.rules.forEach((rule, rowIndex) => {
            group.appendChild(
                RuleEditorDialog.#buildCustomRuleRow(rule, {
                    seaLevel,
                    rerender,
                    landOnly,
                    axes,
                    labelContent: rowIndex === 0 ? buildLabel() : null,
                    // Removing a biome's last rule is allowed - it just falls back to the
                    // empty-state row above (rules: [] is already a valid, meaningful state:
                    // the biome simply never matches and falls through to defaults, exactly
                    // like a freshly-created custom biome before any rule has been added).
                    onRemoveRow: () => {
                        biome.rules.splice(rowIndex, 1);
                        rerender();
                    },
                }),
            );
        });

        group.appendChild(
            RuleEditorDialog.#buildAddRuleStrip("FILRODENSWMB.UI.RuleEditorAddIndependentRule", "FILRODENSWMB.UI.RuleEditorAddIndependentRuleHint", () => {
                biome.rules.push(freshRow());
                rerender();
            }),
        );

        return group;
    }

    /** The ▲▼ pair that reorders a custom biome's priority (biomes only - a biome's own rows always move together as a unit). */
    static #buildPriorityStepper(index, customBiomes, rerender) {
        const up = document.createElement("button");
        up.type = "button";
        up.className = "fwmb-rule-step-btn";
        up.textContent = "▲";
        up.disabled = index === 0;
        up.title = platform.i18n.localize("FILRODENSWMB.UI.RuleEditorPriorityUp");
        up.addEventListener("click", () => {
            [customBiomes[index - 1], customBiomes[index]] = [customBiomes[index], customBiomes[index - 1]];
            rerender();
        });

        const down = document.createElement("button");
        down.type = "button";
        down.className = "fwmb-rule-step-btn";
        down.textContent = "▼";
        down.disabled = index === customBiomes.length - 1;
        down.title = platform.i18n.localize("FILRODENSWMB.UI.RuleEditorPriorityDown");
        down.addEventListener("click", () => {
            [customBiomes[index], customBiomes[index + 1]] = [customBiomes[index + 1], customBiomes[index]];
            rerender();
        });

        return { up, down };
    }

    /** A custom biome with an empty `rules` array - nothing to draw a track for yet, just a hint and a way to add the first one. */
    static #buildCustomEmptyRow(labelContent, emptyHint, onAddFirstRule) {
        const row = document.createElement("div");
        row.className = "fwmb-rule-row fwmb-rule-row-empty";

        const labelCell = document.createElement("div");
        labelCell.className = "fwmb-rule-row-label";
        labelCell.appendChild(labelContent);
        row.appendChild(labelCell);

        const body = document.createElement("div");
        body.className = "fwmb-rule-row-empty-body";

        const hint = document.createElement("span");
        hint.className = "fwmb-rule-row-empty-hint";
        hint.textContent = platform.i18n.localize(emptyHint ?? "FILRODENSWMB.UI.RuleEditorNoRulesYet");
        body.appendChild(hint);

        const addBtn = document.createElement("button");
        addBtn.type = "button";
        addBtn.className = "fwmb-rule-add-row-btn";
        addBtn.textContent = "+ " + platform.i18n.localize("FILRODENSWMB.UI.RuleEditorAddRule");
        addBtn.addEventListener("click", onAddFirstRule);
        body.appendChild(addBtn);

        row.appendChild(body);
        return row;
    }

    /** One interactive rule row: a label cell (only populated for a biome's first row), the three axis tracks, and a remove-row button. */
    static #buildCustomRuleRow(rule, { seaLevel, labelContent, onRemoveRow, rerender, landOnly = false, axes = null }) {
        const row = document.createElement("div");
        row.className = "fwmb-rule-row fwmb-rule-row-custom";

        const labelCell = document.createElement("div");
        labelCell.className = "fwmb-rule-row-label";
        if (labelContent) {
            labelCell.appendChild(labelContent);
        } else {
            const mark = document.createElement("span");
            mark.className = "fwmb-rule-continuation";
            mark.textContent = "+"; // an additional, independent rule for the biome above
            labelCell.appendChild(mark);
        }
        row.appendChild(labelCell);

        for (const axis of axes ?? RuleEditorDialog.#AXES) {
            rule[axis.key] ??= [[0, 1, true, true]];
            row.appendChild(RuleEditorDialog.#buildInteractiveAxis(axis, rule[axis.key], seaLevel, rerender, landOnly));
        }

        row.appendChild(RuleEditorDialog.#buildRemoveRowButton(onRemoveRow));
        return row;
    }

    /** Always enabled - a biome's last rule can be removed too, see the comment above #buildCustomRuleRow's caller. */
    static #buildRemoveRowButton(onClick) {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "fwmb-rule-remove-row";
        btn.innerHTML = "&times;";
        btn.title = platform.i18n.localize("FILRODENSWMB.UI.RuleEditorRemoveRule");
        btn.addEventListener("click", onClick);
        return btn;
    }

    static #buildAddRuleStrip(labelKey, hintKey, onClick) {
        const strip = document.createElement("div");
        strip.className = "fwmb-rule-add-strip";

        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "fwmb-rule-add-row-btn";
        btn.textContent = "+ " + platform.i18n.localize(labelKey);
        btn.title = platform.i18n.localize(hintKey);
        btn.addEventListener("click", onClick);

        strip.appendChild(btn);
        return strip;
    }

    /**
     * One axis's chip readout plus its track, fully interactive: dragging either end of a
     * segment, adding another segment, removing one (once there's more than one), and - for
     * elevation only - the zone quick-picks. `rerender` is the full custom-section rebuild,
     * called after every structural change (segment count, zone-pick) but never during a
     * drag - see #buildInteractiveSegment.
     */
    static #buildInteractiveAxis(axisDef, segments, seaLevel, rerender, landOnly = false) {
        const wrap = document.createElement("div");
        wrap.className = "fwmb-rule-axis";

        const top = document.createElement("div");
        top.className = "fwmb-rule-axis-top";
        const label = document.createElement("span");
        label.className = "fwmb-rule-axis-label";
        label.textContent = axisDef.label;
        top.appendChild(label);

        const chipRow = document.createElement("div");
        chipRow.className = "fwmb-rule-chip-row";
        top.appendChild(chipRow);

        const track = document.createElement("div");
        track.className = "fwmb-rule-track";

        const rebuildAxisBody = () => {
            chipRow.replaceChildren();
            track.replaceChildren();

            if (axisDef.key === "elevation") {
                track.appendChild(RuleEditorDialog.#buildSeaLevelLine(seaLevel));
            }

            segments.forEach((segment, segmentIndex) => {
                RuleEditorDialog.#buildInteractiveSegment(segment, {
                    axisDef,
                    chipRow,
                    track,
                    removableChip: segments.length > 1,
                    onRemoveSegment: () => {
                        segments.splice(segmentIndex, 1);
                        renderAxisBody();
                    },
                });
            });

            chipRow.appendChild(
                RuleEditorDialog.#buildAddSegmentButton(axisDef, () => {
                    segments.push([0.3, 0.7, false, false]);
                    renderAxisBody();
                }),
            );
        };
        // Adding/removing a range only rebuilds this one axis's own chips/track, not the whole
        // custom section - but it's still a rebuild, so it gets the same scroll-preservation
        // treatment as the outer `renderCustom` (see #preserveScroll's doc comment).
        const renderAxisBody = () => RuleEditorDialog.#preserveScroll(track, rebuildAxisBody);
        renderAxisBody();

        wrap.appendChild(top);
        wrap.appendChild(track);

        if (axisDef.key === "elevation") {
            wrap.appendChild(RuleEditorDialog.#buildZonePicker(segments, seaLevel, rerender, landOnly));
        }

        return wrap;
    }

    /** One segment's chip + fill + drag handles, wired together so a drag updates all three without rebuilding any of them. */
    static #buildInteractiveSegment(segment, { axisDef = null, chipRow, track, removableChip, onRemoveSegment }) {
        const chip = document.createElement("span");
        chip.className = "fwmb-rule-chip";
        const minEl = document.createElement("span");
        const maxEl = document.createElement("span");
        chip.append(minEl, document.createTextNode(RuleEditorDialog.#to()), maxEl);
        RuleEditorDialog.#appendUnit(chip, axisDef);
        if (removableChip) {
            const remove = document.createElement("span");
            remove.className = "fwmb-rule-chip-remove";
            remove.textContent = "×";
            remove.title = platform.i18n.localize("FILRODENSWMB.UI.RuleEditorRemoveRange");
            remove.addEventListener("click", onRemoveSegment);
            chip.appendChild(remove);
        }
        chipRow.appendChild(chip);

        const fill = document.createElement("div");
        fill.className = "fwmb-rule-fill";
        const handleMin = document.createElement("div");
        handleMin.className = "fwmb-rule-handle";
        handleMin.tabIndex = 0;
        const handleMax = document.createElement("div");
        handleMax.className = "fwmb-rule-handle";
        handleMax.tabIndex = 0;
        track.append(fill, handleMin, handleMax);

        const syncVisual = () => {
            const [min, max, openMin, openMax] = segment;
            fill.style.left = min * 100 + "%";
            fill.style.width = Math.max(0, max - min) * 100 + "%";
            handleMin.style.left = min * 100 + "%";
            handleMax.style.left = max * 100 + "%";
            minEl.textContent = RuleEditorDialog.#endText(axisDef, min);
            minEl.className = openMin ? "fwmb-rule-chip-edge" : "";
            maxEl.textContent = RuleEditorDialog.#endText(axisDef, max);
            maxEl.className = openMax ? "fwmb-rule-chip-edge" : "";
        };
        syncVisual();

        RuleEditorDialog.#wireDragHandle(handleMin, track, segment, 0, syncVisual);
        RuleEditorDialog.#wireDragHandle(handleMax, track, segment, 1, syncVisual);
    }

    /**
     * Wires one handle: dragged with the pointer or moved with the keys (see RangeTrack). `edgeIndex`
     * is 0 for the min end, 1 for the max end; each end is clamped so it never crosses the other.
     * Updates `segment` in place and calls `syncVisual()` on every move; deliberately never calls
     * the full `rerender`, since that would destroy this very handle mid-drag (its pointer capture
     * included).
     */
    static #wireDragHandle(handle, track, segment, edgeIndex, syncVisual) {
        handle.setAttribute("role", "slider");
        handle.setAttribute("aria-valuemin", "0");
        handle.setAttribute("aria-valuemax", "1");
        const set = (value) => {
            let pct = RuleEditorDialog.#round2(Math.max(0, Math.min(1, value)));
            if (edgeIndex === 0) {
                pct = Math.min(pct, segment[1]);
                segment[0] = pct;
                segment[2] = pct <= RuleEditorDialog.#EPS;
            } else {
                pct = Math.max(pct, segment[0]);
                segment[1] = pct;
                segment[3] = pct >= 1 - RuleEditorDialog.#EPS;
            }
            handle.setAttribute("aria-valuenow", String(segment[edgeIndex]));
            syncVisual();
        };
        handle.setAttribute("aria-valuenow", String(segment[edgeIndex]));
        handle.addEventListener("pointerdown", (event) => RangeTrack.dragEdge(event, handle, track, { set }));
        handle.addEventListener("keydown", (event) => {
            const value = RangeTrack.stepKey(event, segment[edgeIndex], { min: 0, max: 1, step: 0.01 });
            if (value === null) return;
            event.preventDefault();
            set(value);
        });
    }

    static #buildAddSegmentButton(axisDef, onClick) {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "fwmb-rule-seg-add";
        btn.textContent = "+";
        btn.title = platform.i18n.format("FILRODENSWMB.UI.RuleEditorAddRange", { axis: axisDef.label });
        btn.addEventListener("click", onClick);
        return btn;
    }

    /**
     * Elevation-only quick pick: snaps a range onto a named sea-level-relative zone
     * (including "Underwater", for custom water biomes, unless `landOnly`) instead of dragging it by hand.
     * Overwrites the range when there's just one (the common case); adds a new one
     * alongside existing ranges otherwise, same as the per-axis "+" control, so it never
     * silently clobbers a range the user kept. Not an enforcement mechanism - a GM remains
     * free to set any elevation range by hand regardless of these presets.
     */
    static #buildZonePicker(segments, seaLevel, rerender, landOnly = false) {
        const picker = document.createElement("div");
        picker.className = "fwmb-rule-zone-picker";

        for (const zone of RuleEditorDialog.elevationZones(seaLevel)) {
            if (landOnly && zone.key === "Underwater") continue;
            const btn = document.createElement("button");
            btn.type = "button";
            btn.className = "fwmb-rule-zone-chip";
            btn.textContent = zone.label;
            btn.title = platform.i18n.format("FILRODENSWMB.UI.RuleEditorZoneTooltip", { zone: zone.label, range: RuleEditorDialog.#elevation ? RuleEditorDialog.#elevation.range(zone.from, zone.to) : `${zone.from.toFixed(2)}–${zone.to.toFixed(2)}` });
            btn.addEventListener("click", () => {
                const openMin = zone.from <= RuleEditorDialog.#EPS;
                const openMax = zone.to >= 1 - RuleEditorDialog.#EPS;
                if (segments.length === 1) {
                    segments[0][0] = zone.from;
                    segments[0][1] = zone.to;
                    segments[0][2] = openMin;
                    segments[0][3] = openMax;
                } else {
                    segments.push([zone.from, zone.to, openMin, openMax]);
                }
                rerender();
            });
            picker.appendChild(btn);
        }

        return picker;
    }

    /**
     * The five named sea-level-relative bands (Underwater, then the land above sea level
     * split into four equal quarters) for the elevation zone quick-picks. Illustrative
     * bands only, not tuned thresholds - expected to be revisited once sea-level rebasing
     * lands as its own feature.
     */
    static elevationZones(seaLevel) {
        const span = (1 - seaLevel) / 4;
        // Rounded for the same reason a dragged handle is (see #round2): a quarter-of-the-
        // land-band boundary like seaLevel + span rarely lands on a clean two-decimal value
        // on its own, and a quick-picked zone sits on the same track as hand-dragged ranges.
        const bounds = [0, seaLevel, seaLevel + span, seaLevel + span * 2, seaLevel + span * 3, 1].map((bound) => RuleEditorDialog.#round2(bound));
        const keys = ["Underwater", "Lowland", "Upland", "Highland", "Mountain"];

        return keys.map((key, i) => ({
            key,
            label: platform.i18n.localize(`FILRODENSWMB.UI.RuleEditorZone${key}`),
            from: bounds[i],
            to: bounds[i + 1],
        }));
    }

    /** A fresh rule row for a newly added independent rule: land-only elevation, full moisture/temperature - a reasonable starting box the user then narrows. */
    static #defaultRow(seaLevel) {
        return {
            elevation: [[seaLevel, 1, false, true]],
            moisture: [[0, 1, true, true]],
            temperature: [[0, 1, true, true]],
        };
    }

    // =========================================================================================
    // DEFAULT (read-only) section: no listeners, never re-rendered.
    // =========================================================================================

    /** Builds one default biome's card: its label plus one row per (always ≥1) reference row. */
    static #buildDefaultGroup({ color, name, code = null, rows, seaLevel, axes = null }) {
        const group = document.createElement("div");
        group.className = "fwmb-rule-group fwmb-is-locked";

        rows.forEach((row, index) => {
            group.appendChild(
                RuleEditorDialog.#buildDefaultRuleRow(row, {
                    seaLevel,
                    axes,
                    labelContent: index === 0 ? RuleEditorDialog.#buildGroupLabel({ color, name, code }) : null,
                }),
            );
        });

        return group;
    }

    static #buildDefaultRuleRow(rule, { seaLevel, labelContent, axes = null }) {
        const row = document.createElement("div");
        row.className = "fwmb-rule-row";

        const labelCell = document.createElement("div");
        labelCell.className = "fwmb-rule-row-label";
        if (labelContent) {
            labelCell.appendChild(labelContent);
        } else {
            const mark = document.createElement("span");
            mark.className = "fwmb-rule-continuation";
            mark.textContent = "+";
            labelCell.appendChild(mark);
        }
        row.appendChild(labelCell);

        for (const axis of axes ?? RuleEditorDialog.#AXES) {
            // An axis a built-in underground row leaves out holds every value
            row.appendChild(RuleEditorDialog.#buildStaticAxisTrack(axis, rule[axis.key] || (axes ? [[0, 1, true, true]] : []), seaLevel));
        }

        return row;
    }

    /**
     * The label cell's contents shared by both sections: swatch, name, optional code
     * badge, and - only for a custom biome - the priority stepper and its rank pill.
     */
    static #buildGroupLabel({ color, name, code, stepper, rank }) {
        const wrap = document.createElement("span");
        wrap.className = "fwmb-rule-label-content";

        if (stepper) {
            const stepperWrap = document.createElement("span");
            stepperWrap.className = "fwmb-rule-stepper";
            stepperWrap.append(stepper.up, stepper.down);
            wrap.appendChild(stepperWrap);

            const rankEl = document.createElement("span");
            rankEl.className = "fwmb-rule-rank";
            rankEl.textContent = "#" + rank;
            wrap.appendChild(rankEl);
        }

        const swatch = document.createElement("span");
        swatch.className = "fwmb-rule-swatch";
        swatch.style.background = color;
        wrap.appendChild(swatch);

        const nameEl = document.createElement("span");
        nameEl.className = "fwmb-rule-name";
        nameEl.textContent = name;
        nameEl.title = name;
        wrap.appendChild(nameEl);

        if (code) {
            const codeEl = document.createElement("span");
            codeEl.className = "fwmb-rule-code";
            codeEl.textContent = code;
            wrap.appendChild(codeEl);
        }

        return wrap;
    }

    /** Non-interactive axis track for the defaults section: static fill bars, inert handles, no listeners. */
    static #buildStaticAxisTrack(axisDef, segments, seaLevel) {
        const wrap = document.createElement("div");
        wrap.className = "fwmb-rule-axis";

        const top = document.createElement("div");
        top.className = "fwmb-rule-axis-top";
        const label = document.createElement("span");
        label.className = "fwmb-rule-axis-label";
        label.textContent = axisDef.label;
        top.appendChild(label);

        const chipRow = document.createElement("div");
        chipRow.className = "fwmb-rule-chip-row";
        for (const seg of segments) {
            chipRow.appendChild(RuleEditorDialog.#buildStaticChip(seg, axisDef));
        }
        top.appendChild(chipRow);
        wrap.appendChild(top);

        const track = document.createElement("div");
        track.className = "fwmb-rule-track";

        if (axisDef.key === "elevation") {
            track.appendChild(RuleEditorDialog.#buildSeaLevelLine(seaLevel));
        }

        for (const seg of segments) {
            track.appendChild(RuleEditorDialog.#buildStaticSegment(seg));
        }

        wrap.appendChild(track);
        return wrap;
    }

    static #buildStaticChip([min, max, openMin, openMax], axisDef = null) {
        const chip = document.createElement("span");
        chip.className = "fwmb-rule-chip";

        const minEl = document.createElement("span");
        minEl.textContent = RuleEditorDialog.#endText(axisDef, min);
        if (openMin) minEl.className = "fwmb-rule-chip-edge";
        chip.appendChild(minEl);

        chip.appendChild(document.createTextNode(RuleEditorDialog.#to()));

        const maxEl = document.createElement("span");
        maxEl.textContent = RuleEditorDialog.#endText(axisDef, max);
        if (openMax) maxEl.className = "fwmb-rule-chip-edge";
        chip.appendChild(maxEl);
        RuleEditorDialog.#appendUnit(chip, axisDef);

        return chip;
    }

    static #buildStaticSegment([min, max]) {
        const fragment = document.createDocumentFragment();

        const fill = document.createElement("div");
        fill.className = "fwmb-rule-fill";
        fill.style.left = min * 100 + "%";
        fill.style.width = Math.max(0, max - min) * 100 + "%";
        fragment.appendChild(fill);

        for (const pct of [min, max]) {
            const handle = document.createElement("div");
            handle.className = "fwmb-rule-handle";
            handle.style.left = pct * 100 + "%";
            fragment.appendChild(handle);
        }

        return fragment;
    }

    /** The world's unit after an elevation chip's two heights ("0.4–1.2 km"). */
    static #appendUnit(chip, axisDef) {
        if (axisDef?.key !== "elevation" || !RuleEditorDialog.#elevation) return;
        chip.appendChild(document.createTextNode(` ${RuleEditorDialog.#elevation.unit}`));
    }

    /** The dashed sea-level reference marker shared by both the interactive and static elevation tracks - visual only, never restricts a range. */
    static #buildSeaLevelLine(seaLevel) {
        const seaLine = document.createElement("div");
        seaLine.className = "fwmb-rule-sea-level-line";
        seaLine.style.left = seaLevel * 100 + "%";
        seaLine.title = platform.i18n.localize("FILRODENSWMB.UI.RuleEditorSeaLevelTooltip");
        return seaLine;
    }

    /**
     * The three axes every rule row tracks, in display order. Elevation intentionally has
     * no "floor" or restriction tied to sea level - a rule can validly target any part of
     * the 0-1 elevation range regardless of where sea level currently sits. A getter (not a
     * static field) so localize() only ever runs once i18n is actually ready, not at
     * module-import time.
     */
    /** The underground floor's axes (see UndergroundBiomes), as #AXES. */
    static get #UNDERGROUND_AXES() {
        return UNDERGROUND_AXES.map((key) => ({ key, label: platform.i18n.localize(UNDERGROUND_AXIS_LABELS[key]) }));
    }

    static get #AXES() {
        return [
            { key: "elevation", label: platform.i18n.localize("FILRODENSWMB.UI.RuleEditorElevation") },
            { key: "moisture", label: platform.i18n.localize("FILRODENSWMB.UI.RuleEditorMoisture") },
            { key: "temperature", label: platform.i18n.localize("FILRODENSWMB.UI.RuleEditorTemperature") },
        ];
    }
}
