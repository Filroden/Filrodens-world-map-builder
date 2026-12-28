import { FILRODENSWMB } from "../../../config.js";
import { MapStateManager } from "./MapStateManager.js";
import { RuleEditorDialog } from "./RuleEditorDialog.js";
import { CanvasTransforms } from "../../../kernel/util/CanvasTransforms.js";
import {
    getCustomPinIconById,
    addCustomPinIcon,
    updateCustomPinIcon,
    removeCustomPinIconEntry,
    setBuiltinPinIconDisabled,
    setAllBuiltinPinIconsDisabled,
    findPinIconUsage,
    revertPinIconUsage,
} from "../../../kernel/data/pinIcons.js";
import { PinStyles } from "./PinStyles.js";
import { TunnelStyles } from "./TunnelStyles.js";
import { positionPopoverMenu } from "../../../shell/dropdowns.js";
import { platform } from "../../../platform/index.js";
import { Sanitize } from "../../../kernel/data/Sanitize.js";
import { DeleteWords } from "./DeleteWords.js";
import { Measure } from "../../../kernel/data/Measure.js";

/** How many over-limit texts the export's refusal lists before counting the rest. */
const OVER_LIMIT_SHOWN = 20;

export class MapDialogManager {
    /**
     * Shows a confirmation: Cancel, and the action it names (Delete unless `confirmLabel` says
     * otherwise; see dialogs.confirm). The message is plain text: it often names
     * something the user typed or a file brought in (a layer, a set, a custom icon), so it is
     * escaped before it becomes the dialogue's markup, and no message carries markup of its own.
     */
    static async _confirmDialog(title, content, { confirmLabel, destructive = true } = {}) {
        // A confirmation names its action and its thing (S0 step 8a; FA5c: never a lone "Delete")
        if (!confirmLabel) throw new Error("A confirmation names its action: give confirmLabel");
        const message = Sanitize.escapeHtml(content || platform.i18n.localize("FILRODENSWMB.UI.DeleteConfirm"));
        return platform.dialogs.confirm({
            title: title || platform.i18n.localize("FILRODENSWMB.UI.Warning"),
            content: `<p>${message}</p>`,
            confirmLabel,
            destructive,
        });
    }

    /**
     * Says why an export was refused: the texts longer than an export allows, one per line, so
     * the user knows exactly what to shorten (see MapRules.overLimit). The list stops after
     * OVER_LIMIT_SHOWN lines, with a count of the rest. An entry naming its `map` (a backup's
     * check of every map) is listed under that map's name.
     * @param {{where?: string, item?: string, field?: string, length: number, limit: number, map?: string}[]} entries
     */
    static async showOverLimit(entries) {
        const { i18n } = platform;
        const escape = Sanitize.escapeHtml;
        const line = (entry) => (entry.map ? i18n.format("FILRODENSWMB.UI.LimitLineInMap", { map: entry.map, line: Sanitize.limitLine(entry, i18n) }) : Sanitize.limitLine(entry, i18n));
        const shown = entries.slice(0, OVER_LIMIT_SHOWN).map((entry) => `<li>${escape(line(entry))}</li>`);
        const rest = entries.length - shown.length;
        const more = rest > 0 ? `<p>${escape(Measure.counted("FILRODENSWMB.UI.ImportRefusedMore", rest))}</p>` : "";
        await platform.dialogs.choose({
            classes: ["fwmb"],
            title: i18n.localize("FILRODENSWMB.UI.ExportRefusedTitle"),
            content: `<p>${escape(i18n.localize("FILRODENSWMB.UI.ExportRefusedIntro"))}</p><ul class="fwmb-limit-list">${shown.join("")}</ul>${more}`,
            buttons: [{ action: "close", label: i18n.localize("FILRODENSWMB.UI.Close"), default: true }],
        });
    }

    /**
     * Prompts for a single line of text via a minimal form. The field stops at the limit of its
     * kind of text (FILRODENSWMB.LIMITS.TEXT), and the answer is cut to it as well.
     * @param {string} title
     * @param {string} label - Plain text.
     * @param {string} defaultValue
     * @param {"name"|"description"|"label"} [kind]
     * @param {string} [confirmLabel] - The action's name (Save unless the caller names it: Rename, Cut).
     */
    static async _promptTextValue(title, label, defaultValue, kind = "name", confirmLabel = platform.i18n.localize("FILRODENSWMB.UI.Save")) {
        // The value is escaped because it is often an existing name (a map or layer name) that
        // may contain quotes, which would otherwise end the attribute early and cut the name short
        const safeValue = platform.utils.escapeHtml(defaultValue ?? "");
        const limit = Sanitize.textLimit(kind);
        const answer = await platform.dialogs.prompt({
            title,
            content: `<label for="fwmb-prompt-input">${Sanitize.escapeHtml(label)}</label><input type="text" id="fwmb-prompt-input" value="${safeValue}" maxlength="${limit}">`,
            onSubmit: (form) => form.elements["fwmb-prompt-input"].value,
            confirmLabel,
        });
        return typeof answer === "string" ? answer.slice(0, limit) : answer;
    }

    /**
     * Prompts the user with a 3-way choice for unsaved changes (Save, Discard, Cancel).
     * Returns the chosen action as a string.
     */
    static async promptUnsavedChanges() {
        return platform.dialogs.choose({
            title: platform.i18n.localize("FILRODENSWMB.UI.Warning"),
            content: `<p>${platform.i18n.localize("FILRODENSWMB.UI.UnsavedChangesWarning")}</p>`,
            buttons: [
                { action: "cancel", label: platform.i18n.localize("FILRODENSWMB.UI.Cancel") },
                { action: "discard", label: platform.i18n.localize("FILRODENSWMB.UI.DiscardChanges") },
                { action: "save", label: platform.i18n.localize("FILRODENSWMB.UI.Save"), icon: "fwmb-icon fwmb-icon--save", default: true },
            ],
            dismissed: "cancel",
        });
    }

    /**
     * Close <world> first? (New world, board N1): the open world has unsaved changes, named where
     * they are world settings. Save and close, Discard changes, or Cancel (the default).
     * @param {string} name - The open world's name.
     * @param {string[]} groups - The world settings groups changed, by name.
     * @returns {Promise<"save"|"discard"|"cancel">}
     */
    static async promptCloseWorld(name, groups = []) {
        const { i18n } = platform;
        const escape = (text) => Sanitize.escapeHtml(text);
        // Board N1: what is unsaved as a list, then what a new world starts with
        const changes = groups.length
            ? `<p>${escape(i18n.format("FILRODENSWMB.UI.CloseWorldGroups", { name }))}</p><ul class="fwmb-dialog-list">${groups.map((group) => `<li>${escape(group)}</li>`).join("")}</ul>`
            : `<p>${escape(i18n.format("FILRODENSWMB.UI.CloseWorldChanges", { name }))}</p>`;
        return platform.dialogs.choose({
            title: i18n.format("FILRODENSWMB.UI.CloseWorldTitle", { name }),
            icon: "fwmb-icon fwmb-icon--save",
            content: `${changes}<p>${escape(i18n.localize("FILRODENSWMB.UI.CloseWorldHint"))}</p>`,
            buttons: [
                // Board N1: Save and close the primary; Cancel the default, so Enter never closes
                { action: "cancel", label: i18n.localize("FILRODENSWMB.UI.Cancel"), default: true },
                { action: "discard", label: i18n.localize("FILRODENSWMB.UI.DiscardChanges") },
                { action: "save", label: i18n.localize("FILRODENSWMB.UI.SaveAndClose"), icon: "fwmb-icon fwmb-icon--save", primary: true },
            ],
            dismissed: "cancel",
        });
    }

    /**
     * Cut again… (S0 step 5; Ken, 2026-11-20): a new regional world is cut afresh from the same
     * crop of its parent and takes this one's name; this one is kept, renamed, with its edits and
     * the regional worlds cut from it.
     * @param {string} name - The regional world's name.
     * @param {string} parentName - The world it was cut from.
     * @param {string} oldName - The name it is kept under.
     * @returns {Promise<boolean>} Whether to cut again.
     */
    static async promptCutAgain(name, parentName, oldName) {
        const { i18n } = platform;
        const escape = (text) => Sanitize.escapeHtml(text);
        const choice = await platform.dialogs.choose({
            title: i18n.format("FILRODENSWMB.UI.CutAgainTitle", { name }),
            icon: "fwmb-icon fwmb-icon--crop",
            content: `<p>${escape(i18n.format("FILRODENSWMB.UI.CutAgainBody", { name, parent: parentName }))}</p><p>${escape(i18n.format("FILRODENSWMB.UI.CutAgainKept", { old: oldName }))}</p>`,
            buttons: [
                { action: "cancel", label: i18n.localize("FILRODENSWMB.UI.Cancel"), default: true },
                { action: "cut", label: i18n.localize("FILRODENSWMB.UI.CutAgainConfirm"), icon: "fwmb-icon fwmb-icon--crop", primary: true },
            ],
            dismissed: "cancel",
        });
        return choice === "cut";
    }

    /**
     * Open parent world settings, from a held regional world (S0 step 5; Ken, 2026-11-20): what
     * happens, said before it does, with the regional world's unsaved changes asked about in the
     * same dialogue.
     * @param {string} name - The regional world.
     * @param {string} parentName - The world its settings come from.
     * @param {boolean} dirty - Whether the regional world has unsaved changes.
     * @returns {Promise<"save"|"open"|"cancel">}
     */
    static async promptOpenParentSettings(name, parentName, dirty) {
        const { i18n } = platform;
        const escape = (text) => Sanitize.escapeHtml(text);
        const lines = [i18n.format("FILRODENSWMB.UI.OpenParentBody", { name, parent: parentName }), i18n.format("FILRODENSWMB.UI.OpenParentBack", { name })];
        if (dirty) lines.push(i18n.format("FILRODENSWMB.UI.OpenParentUnsaved", { name }));
        return platform.dialogs.choose({
            title: i18n.format("FILRODENSWMB.UI.OpenParentTitle", { parent: parentName }),
            icon: "fwmb-icon fwmb-icon--open-in-new",
            content: lines.map((line) => `<p>${escape(line)}</p>`).join(""),
            buttons: dirty
                ? [
                      { action: "cancel", label: i18n.localize("FILRODENSWMB.UI.Cancel"), default: true },
                      { action: "open", label: i18n.localize("FILRODENSWMB.UI.OpenParentDiscard") },
                      { action: "save", label: i18n.localize("FILRODENSWMB.UI.OpenParentSave"), icon: "fwmb-icon fwmb-icon--save", primary: true },
                  ]
                : [
                      { action: "cancel", label: i18n.localize("FILRODENSWMB.UI.Cancel"), default: true },
                      { action: "open", label: i18n.format("FILRODENSWMB.UI.OpenParentConfirm", { parent: parentName }), icon: "fwmb-icon fwmb-icon--open-in-new", primary: true },
                  ],
            dismissed: "cancel",
        });
    }

    /**
     * Asks to save the open map before a regional map is cut from it, because it has never been
     * saved or has unsaved changes. A regional map is listed under the saved map it was cut from,
     * and is built from the map as it is now, so without a save it would have no parent in the
     * Map Management list, or would not match the parent saved there. There is no Discard: the
     * regional map is built from the changes, so they must be kept to make it.
     *
     * @param {boolean} neverSaved - Whether the map has never been saved (rather than having
     *   unsaved changes), which picks the title and message.
     * @returns {Promise<boolean>} True to save and carry on, false to stop.
     */
    static async promptSaveBeforeRegionalMap(neverSaved) {
        const message = neverSaved ? "FILRODENSWMB.UI.RegionalMapSaveFirstNew" : "FILRODENSWMB.UI.RegionalMapSaveFirstChanged";
        const title = neverSaved ? "FILRODENSWMB.UI.SaveUnsavedMap" : "FILRODENSWMB.UI.SaveExistingMap";
        const choice = await platform.dialogs.choose({
            title: platform.i18n.localize(title),
            content: `<p>${platform.i18n.localize(message)}</p>`,
            buttons: [
                { action: "cancel", label: platform.i18n.localize("FILRODENSWMB.UI.Cancel") },
                { action: "save", label: platform.i18n.localize("FILRODENSWMB.UI.Save"), icon: "fwmb-icon fwmb-icon--save", default: true },
            ],
            dismissed: "cancel",
        });
        return choice === "save";
    }

    /**
     * Offers to update a map built with older terrain generation rules (see TerrainUpgrade).
     *
     * Lists only the changes this map would actually see, explains that the update is not saved
     * until the map is, and (when opened automatically on load) lets the user stop being asked
     * for this map. Closing the dialog counts as keeping the original.
     *
     * @param {{kind: string, resized?: boolean, changesTerrain: boolean, changesBiomes: boolean, changesFaults?: boolean, convertsFaults?: boolean, removesSlip?: boolean, changesRivers?: boolean, changesChannels?: boolean, rebuildsHotspots?: boolean, tightensLines?: boolean, guidesRivers?: boolean, narrowsRivers?: boolean}} impact - What the
     *   update changes, and why (see TerrainUpgrade.assess).
     * @param {boolean} allowDismiss - Whether to show the "don't ask again" option.
     * @returns {Promise<{apply: boolean, dismiss: boolean}>} The user's choice.
     */
    static async promptTerrainUpgrade(impact, allowDismiss) {
        const content = await platform.templates.render("modules/filrodens-world-map-builder/templates/world/dialogs/terrain-upgrade.hbs", {
            isRegional: impact.kind === "regional",
            isTectonics: impact.kind === "tectonics",
            isFaults: impact.kind === "faults",
            isRivers: impact.kind === "rivers",
            isRevision3: impact.kind === "revision3",
            isRevision4: impact.kind === "revision4",
            narrowsRivers: impact.narrowsRivers === true,
            rebuildsHotspots: impact.rebuildsHotspots === true,
            tightensLines: impact.tightensLines === true,
            guidesRivers: impact.guidesRivers === true,
            changesRivers: impact.changesRivers === true,
            changesChannels: impact.changesChannels === true,
            convertsFaults: impact.convertsFaults === true,
            removesSlip: impact.removesSlip === true,
            fracture: impact.fracture,
            fractureChanges: impact.fracture !== undefined && impact.fracture.before !== impact.fracture.after,
            resized: impact.resized === true,
            changesTerrain: impact.changesTerrain,
            changesBiomes: impact.changesBiomes,
            changesFaults: impact.changesFaults,
            allowDismiss,
        });

        const readDismiss = (form) => form?.elements?.dismissUpgrade?.checked === true;

        return platform.dialogs.choose({
            classes: ["fwmb"],
            title: platform.i18n.localize("FILRODENSWMB.UI.TerrainUpdateTitle"),
            content,
            buttons: [
                {
                    action: "keep",
                    label: platform.i18n.localize("FILRODENSWMB.UI.TerrainUpdateKeep"),
                    // The way out: keeps the map as it is
                    start: true,
                    callback: (form) => ({ apply: false, dismiss: readDismiss(form) }),
                },
                {
                    action: "apply",
                    label: platform.i18n.localize("FILRODENSWMB.UI.TerrainUpdateApply"),
                    icon: "fwmb-icon fwmb-icon--sync",
                    default: true,
                    callback: () => ({ apply: true, dismiss: false }),
                },
            ],
            dismissed: { apply: false, dismiss: false },
        });
    }

    /** The line fields a route quick style carries, as they are copied onto each route that uses it. */
    static routeStyleFields(style) {
        return { color: style.color, thickness: style.thickness, style: style.style, outline: style.outline !== false, smoothing: style.smoothing === true };
    }

    /**
     * Builds a safe copy of an entity inheriting the current global label defaults.
     */
    static _withLabelDefaults(app, entity) {
        const safe = { ...entity };

        const defaults = {
            quickStyle: "custom",
            fontFamily: app.uiState.labelFontFamily || FILRODENSWMB.LABELS.DEFAULT_FONT,
            fontSize: app.uiState.labelFontSize || FILRODENSWMB.LABELS.DEFAULT_SIZE,
            fillColor: app.uiState.labelFillColor || "#ffffff",
            maxChars: app.uiState.labelMaxChars || 0,
            justify: app.uiState.labelJustify || "left",
            bold: app.uiState.labelBold !== false,
            italic: app.uiState.labelItalic === true,
            rotation: 0,
        };

        safe.label = { ...defaults, ...(safe.label || {}) };
        // The copy only feeds the dialogue, so wrapping the angle here changes nothing stored
        safe.label.rotation = CanvasTransforms.normalizeAngle(safe.label.rotation);

        return safe;
    }

    /**
     * Sets an `.fwmb-icon` glyph element to render a given pin icon key correctly, whether
     * it's a built-in (a compiled `.fwmb-icon--<key>` CSS class already exists for it) or a
     * custom icon (no compiled class exists for runtime-registered data, so its mask is set
     * inline instead, straight from its resolved path).
     */
    static _applyIconGlyph(element, key, path, isCustom) {
        if (!element) return;

        if (isCustom) {
            element.className = "fwmb-icon";
            element.style.setProperty("--fwmb-mask", `url('${path}')`);
        } else {
            element.className = `fwmb-icon fwmb-icon--${key}`;
            element.style.removeProperty("--fwmb-mask");
        }
    }

    /**
     * Wires a dialogue's icon picker (the custom select of pin icons): its trigger opens the grid,
     * and choosing an icon writes its key to the hidden input, shows it on the trigger and closes
     * the grid. The picker's parts are found by id prefix: `${prefix}-select`, `${prefix}-icon-input`
     * and `${prefix}-trigger-icon`.
     *
     * Where the browser supports popovers the grid opens as one, drawn in the top layer against
     * the trigger (see positionPopoverMenu), so the dialogue's layout does not move while it is
     * open; it closes on a choice, on Escape, or on a press anywhere else. Without popovers the
     * grid opens in place below the trigger.
     * @param {HTMLElement} html
     * @param {string} prefix
     * @param {function(string): void} [onChoose] - Called with the chosen icon's key.
     * @returns {{choose: function(string): void}|null} A way to pick an icon from script (a style
     *     choosing it, say), or null without a picker.
     */
    static _bindIconPicker(html, prefix, onChoose = null) {
        const trigger = html.querySelector(`#${prefix}-select .fwmb-select-trigger`);
        const optionsMenu = html.querySelector(`#${prefix}-select .fwmb-select-options`);
        const hiddenInput = html.querySelector(`#${prefix}-icon-input`);
        const triggerIcon = html.querySelector(`#${prefix}-trigger-icon`);
        if (!trigger || !optionsMenu || !hiddenInput) return null;

        const buttons = [...optionsMenu.querySelectorAll("button")];
        const show = (button) => {
            hiddenInput.value = button.dataset.icon;
            this._applyIconGlyph(triggerIcon, button.dataset.icon, button.dataset.path, button.dataset.custom === "true");
            buttons.forEach((other) => other.setAttribute("aria-pressed", String(other === button)));
        };
        const { toggle, close } = this.#pickerMenu(trigger, optionsMenu);
        trigger.addEventListener("click", toggle);
        for (const button of buttons) {
            button.addEventListener("click", () => {
                show(button);
                close();
                onChoose?.(button.dataset.icon);
            });
        }
        return {
            choose: (key) => {
                const button = buttons.find((candidate) => candidate.dataset.icon === key);
                if (button) show(button);
            },
        };
    }

    /**
     * How a picker's grid opens and closes: as a popover placed against its trigger where the
     * browser has them, otherwise in place by its hidden class.
     * @returns {{toggle: function(): void, close: function(): void}}
     */
    static #pickerMenu(trigger, menu) {
        if (typeof menu.showPopover !== "function") {
            return {
                toggle: () => menu.classList.toggle("fwmb-hidden"),
                close: () => menu.classList.add("fwmb-hidden"),
            };
        }
        menu.popover = "manual";
        menu.classList.remove("fwmb-hidden");
        const isOpen = () => menu.matches(":popover-open");
        const close = () => {
            if (isOpen()) menu.hidePopover();
        };
        const open = () => {
            menu.showPopover();
            positionPopoverMenu(trigger, menu);
        };
        const document = menu.ownerDocument;
        // A press outside the picker, or Escape, closes it; the listeners live only while it is open
        const onPointerDown = (event) => {
            if (!trigger.contains(event.target) && !menu.contains(event.target)) close();
        };
        const onKeyDown = (event) => {
            if (event.key === "Escape") {
                close();
                event.stopPropagation();
            }
        };
        menu.addEventListener("toggle", (event) => {
            const listen = event.newState === "open" ? "addEventListener" : "removeEventListener";
            document[listen]("pointerdown", onPointerDown, true);
            document[listen]("keydown", onKeyDown, true);
        });
        return { toggle: () => (isOpen() ? close() : open()), close };
    }

    /**
     * Shared Add/Edit dialogue for a single custom pin icon: name, a native file-picker path,
     * and a live preview of the raw SVG against a black background so the GM can confirm
     * it's genuinely solid white before accepting. Pins are coloured by tinting their sprite,
     * which multiplies every pixel by the pin's colour, so only white areas take the colour
     * exactly (this is a visual self-check, not an automated one).
     */
    static async _promptPinIconDialog(icon, titleKey) {
        const content = await platform.templates.render("modules/filrodens-world-map-builder/templates/world/dialogs/edit-pin-icon.hbs", { icon });

        return platform.dialogs.prompt({
            classes: ["fwmb"],
            title: platform.i18n.localize(titleKey),
            content,
            confirmLabel: platform.i18n.localize("FILRODENSWMB.UI.ActionApply"),
            onRender: (html) => {
                const pathInput = html.querySelector('[name="iconPath"]');
                const previewImg = html.querySelector("#fwmb-pin-icon-preview-img");
                if (!pathInput || !previewImg) return;

                // Only a source the studio would accept is previewed (see Sanitize.imageSource)
                const updatePreview = () => {
                    const path = Sanitize.imageSource(pathInput.value.trim(), { remote: true });
                    if (path) previewImg.src = path;
                    previewImg.hidden = !path;
                };

                pathInput.addEventListener("input", updatePreview);
                pathInput.addEventListener("change", updatePreview);
            },
            onSubmit: (form) => {
                const name = Sanitize.typedText(form.elements["iconName"].value.trim(), "name");
                const typedPath = form.elements["iconPath"].value.trim();
                const path = Sanitize.imageSource(typedPath, { remote: true });
                if (typedPath && !path) platform.notify.error(platform.i18n.localize("FILRODENSWMB.UI.ImageSourceInvalid"));
                return name && path ? { name, path } : null;
            },
        });
    }

    /**
     * Unified pipeline for editing vector entities to remove boilerplate. `onRender(element)`, when
     * given, runs once the dialogue is in the page; `onExtract(form, fallbackName)` reads the
     * changes from its form.
     */
    static async _processEditDialog(app, entity, options = {}) {
        const { titleKey, template, htmlContent, context = {}, onRender, onExtract, onSave, triggersTerrain = false, repaintCanvas = false, renderParts = ["context"] } = options;

        const content = template ? await platform.templates.render(template, context) : htmlContent;

        const result = await platform.dialogs.prompt({
            classes: ["fwmb"],
            title: platform.i18n.localize(titleKey) || titleKey,
            content: content,
            onRender,
            onSubmit: (form) => (onExtract ? onExtract(form, entity.name) : null),
            confirmLabel: platform.i18n.localize("FILRODENSWMB.UI.ActionApply"),
        });

        if (result) {
            MapStateManager.pushVectorState(app);

            platform.utils.mergeObject(entity, result);
            if (onSave) onSave(entity, result);
            if (repaintCanvas) app._repaintCanvas();
            else app._repaintVectors();
            if (triggersTerrain) app.requestTerrainUpdate();
            app.view?.render(renderParts);
            app.markDirty();
        }
    }

    /**
     * The map's styles, by type: where each type's list is kept, the bar's choice of style for the
     * next object, the fields a new style starts with, and how a style reaches the objects that
     * follow it: the cascade (a change written onto them), the disconnect (a deleted style leaves
     * them Custom, keeping their look) and the usage count. The styles are edited in the inspector
     * (StyleEditors) and listed in Styles and icons (StyleLists).
     */
    static get QUICK_STYLE_CONFIG() {
        const labelStyleFields = (style) => ({
            fontFamily: style.fontFamily,
            fontSize: style.fontSize,
            fillColor: style.fillColor,
            maxChars: style.maxChars,
            justify: style.justify,
            bold: style.bold !== false,
            italic: style.italic === true,
        });
        // The style the bar has chosen for the next object of a kind, if any
        const barStyle = (app, registryKey, activeStateKey) => (app.uiState[registryKey] ?? []).find((style) => style.id === app.uiState[activeStateKey]) ?? null;
        return {
            Label: {
                registryKey: "customLabelStyles",
                activeStateKey: "activeLabelQuickStyle",
                // A new style starts as the next label would: the bar's style, or the bar's own fields
                getDefaults: (app) => {
                    const style = barStyle(app, "customLabelStyles", "activeLabelQuickStyle");
                    if (style) return labelStyleFields(style);
                    return {
                        fontFamily: app.uiState.labelFontFamily || FILRODENSWMB.LABELS.DEFAULT_FONT,
                        fontSize: app.uiState.labelFontSize || FILRODENSWMB.LABELS.DEFAULT_SIZE,
                        fillColor: app.uiState.labelFillColor || "#000000",
                        maxChars: app.uiState.labelMaxChars || 0,
                        justify: app.uiState.labelJustify || "left",
                        bold: app.uiState.labelBold !== false,
                        italic: app.uiState.labelItalic === true,
                    };
                },
                onCascade: (app, id, result) => {
                    const aestheticProperties = labelStyleFields(result);
                    for (const lbl of app.mapLabels) {
                        if (lbl.quickStyle !== id) continue;
                        platform.utils.mergeObject(lbl, aestheticProperties);
                        // A natural feature's name stays as it was given: its new size is the
                        // style's, not a change of the reader's own (see isEditedFeatureLabel)
                        if (lbl.feature) lbl.feature.fontSize = lbl.fontSize;
                    }
                    const updateAttached = (ent) => {
                        if (ent.label && ent.label.quickStyle === id) platform.utils.mergeObject(ent.label, aestheticProperties);
                    };
                    app.mapPins.forEach(updateAttached);
                    app.mapRoutes.forEach(updateAttached);
                    app.regionLevels.forEach((level) => level.regions.forEach(updateAttached));
                },
                onDisconnect: (app, id) => {
                    for (const lbl of app.mapLabels) if (lbl.quickStyle === id) lbl.quickStyle = "custom";
                    const disconnectAttached = (ent) => {
                        if (ent.label && ent.label.quickStyle === id) ent.label.quickStyle = "custom";
                    };
                    app.mapPins.forEach(disconnectAttached);
                    app.mapRoutes.forEach(disconnectAttached);
                    app.regionLevels.forEach((level) => level.regions.forEach(disconnectAttached));
                },
                // Mirrors onDisconnect's traversal (standalone labels, plus the label every pin,
                // route and region carries), counting instead of resetting
                getUsageCount: (app, id) => {
                    let count = app.mapLabels.filter((lbl) => lbl.quickStyle === id).length;
                    const isAttachedMatch = (ent) => ent.label && ent.label.quickStyle === id;
                    count += app.mapPins.filter(isAttachedMatch).length;
                    count += app.mapRoutes.filter(isAttachedMatch).length;
                    for (const level of app.regionLevels) count += level.regions.filter(isAttachedMatch).length;
                    return count;
                },
            },
            Route: {
                registryKey: "customRouteStyles",
                activeStateKey: "activeRouteQuickStyle",
                // As the next route would be drawn: the bar's style or its own line, for the bar's transport
                getDefaults: (app) => {
                    const style = barStyle(app, "customRouteStyles", "activeRouteQuickStyle");
                    const state = app.uiState;
                    const line = style ? this.routeStyleFields(style) : this.routeStyleFields({ color: state.routeColor, thickness: state.routeThickness, style: state.routeStyle, outline: state.routeOutline, smoothing: state.routeSmoothing });
                    return { ...line, transport: state.routeTransport || "road" };
                },
                onCascade: (app, id, result) => {
                    const aestheticProperties = this.routeStyleFields(result);
                    for (const route of app.mapRoutes) {
                        if (route.quickStyle === id) platform.utils.mergeObject(route, aestheticProperties);
                    }
                },
                onDisconnect: (app, id) => {
                    for (const route of app.mapRoutes) if (route.quickStyle === id) route.quickStyle = "custom";
                },
                // A Tunnel style is used by every tunnel of its class on the world's Underground maps
                getUsageCount: (app, id) => (TunnelStyles.is(id) ? TunnelStyles.usageCount(app, id) : app.mapRoutes.filter((route) => route.quickStyle === id).length),
            },
            Pin: {
                registryKey: "customPinStyles",
                activeStateKey: "activePinStyle",
                // As the next pin would be placed: the bar's style, or its icon, colour and scale
                getDefaults: (app) => {
                    const style = PinStyles.active(app);
                    if (style) return { icon: style.icon, scale: style.scale, color: style.color, label: structuredClone(style.label ?? { fontSize: style.scale, visibility: "all", quickStyle: PinStyles.NONE }), detailLevel: style.detailLevel ?? FILRODENSWMB.PINS.DETAIL_LEVELS.at(-1) };
                    return {
                        icon: app.uiState.activeIcon || FILRODENSWMB.PIN_ICONS.DEFAULT,
                        scale: app.uiState.pinScale ?? FILRODENSWMB.PINS.DEFAULT_SCALE,
                        color: app.uiState.pinColor || FILRODENSWMB.PINS.DEFAULT_STYLE_COLOR,
                        label: { fontSize: app.uiState.pinScale ?? FILRODENSWMB.PINS.DEFAULT_SCALE, visibility: "all", quickStyle: PinStyles.NONE },
                        detailLevel: FILRODENSWMB.PINS.DETAIL_LEVELS.at(-1),
                    };
                },
                onCascade: (app, id, result) => PinStyles.cascade(app, { ...result, id }),
                onDisconnect: (app, id) => PinStyles.disconnect(app, id),
                getUsageCount: (app, id) => PinStyles.usageCount(app, id),
            },
            // Region styles hold a region's fill only: a region's border belongs to its level
            Region: {
                registryKey: "customRegionStyles",
                activeStateKey: "activeRegionQuickStyle",
                // As the next region would be filled with the bar's style, or the default fill
                getDefaults: (app) => {
                    const style = barStyle(app, "customRegionStyles", "activeRegionQuickStyle");
                    return style ? { fillColor: style.fillColor, fillStyle: style.fillStyle ?? "solid" } : { fillColor: "#c6af53", fillStyle: "solid" };
                },
                onCascade: (app, id, result) => {
                    const aestheticProperties = { fillColor: result.fillColor, fillStyle: result.fillStyle };
                    for (const level of app.regionLevels) {
                        for (const region of level.regions) if (region.quickStyle === id) platform.utils.mergeObject(region, aestheticProperties);
                    }
                },
                onDisconnect: (app, id) => {
                    for (const level of app.regionLevels) {
                        for (const region of level.regions) if (region.quickStyle === id) region.quickStyle = "custom";
                    }
                },
                getUsageCount: (app, id) => app.regionLevels.reduce((sum, level) => sum + level.regions.filter((region) => region.quickStyle === id).length, 0),
            },
        };
    }

    /**
     * Opens the Biome Rule Stacker (see RuleEditorDialog) - a dedicated large dialogue for
     * reviewing and editing custom biomes' auto-generation rules against the built-in
     * defaults. Delegates entirely to RuleEditorDialog, which is
     * kept in its own file rather than grown here given how large this feature is expected
     * to become - see that file's own doc comment.
     */
    static async onOpenBiomeRuleEditor(app, _event, _target) {
        await RuleEditorDialog.open(app);
    }

    static async onAddCustomPinIcon(app, _event, _target) {
        const result = await this._promptPinIconDialog({ name: "", path: "" }, "FILRODENSWMB.UI.AddCustomPinIcon");
        if (!result) return;

        await addCustomPinIcon(result);
        app.view?.render(["context"]);
    }

    static async onToggleBuiltinPinIcon(app, event, target) {
        const key = target.dataset.key;
        if (!key) return;

        await setBuiltinPinIconDisabled(key, target.checked);
        app.view?.render(["context"]);
    }

    static async onHideAllBuiltinPinIcons(app, _event, _target) {
        await setAllBuiltinPinIconsDisabled(true);
        app.view?.render(["context"]);
    }

    static async onRevealAllBuiltinPinIcons(app, _event, _target) {
        await setAllBuiltinPinIconsDisabled(false);
        app.view?.render(["context"]);
    }

    static async onAddDecoration(app, _event, _target) {
        if (!app.canvasEngine?.isEditMode) return;

        const defaultName = platform.i18n.format("FILRODENSWMB.UI.DecorationNumbered", { number: app.mapDecorations.length + 1 });

        const content = await platform.templates.render("modules/filrodens-world-map-builder/templates/world/dialogs/add-decoration.hbs", { defaultName });

        const result = await platform.dialogs.prompt({
            classes: ["fwmb"],
            title: platform.i18n.localize("FILRODENSWMB.UI.AddDecoration"),
            content: content,
            confirmLabel: platform.i18n.localize("FILRODENSWMB.UI.AddDecoration"),
            confirmIcon: "fwmb-icon fwmb-icon--add",
            onSubmit: (form) => ({
                name: Sanitize.typedText(form.elements["fwmb-dec-name"].value.trim() || defaultName, "name"),
                src: form.elements["fwmb-dec-src"].value.trim(),
            }),
        });

        if (!result) return;
        // A path into the host's data, an image picked on the web (already checked as it was read),
        // or a typed address; anything else is refused before it reaches the canvas
        if (result.src && !Sanitize.imageSource(result.src, { remote: true })) {
            platform.notify.error(platform.i18n.localize("FILRODENSWMB.UI.ImageSourceInvalid"));
            return;
        }

        if (result?.src) {
            MapStateManager.pushVectorState(app);

            const spawnX = app.mapWidth / 2;
            const spawnY = app.mapHeight / 2;

            app.mapDecorations.push({
                id: platform.utils.randomID(),
                type: "decoration",
                name: result.name || platform.i18n.localize("FILRODENSWMB.UI.UnnamedDecoration"),
                src: result.src,
                x: spawnX,
                y: spawnY,
                rotation: 0,
                scale: 1,
                visibility: "all",
            });

            app._repaintVectors();
            app.view?.render(["context"]);
            app.markDirty();
        }
    }

    // --- DELETE ACTIONS ---

    static async onRemoveCustomPinIcon(app, event, target) {
        const id = target.closest("[data-id]").dataset.id;
        const icon = getCustomPinIconById(id);
        if (!icon) return;

        // The maps that read the open world's icons: its own, and its held regional worlds'
        const mapIds = await app._mapsReadingWorldIcons();
        const usage = await findPinIconUsage(id, app.mapPins, mapIds);
        // Refused while a world whose maps it rewrites is open for editing elsewhere (WL)
        if (await app._iconRemovalRefused?.(id, mapIds)) return;

        const content =
            usage.totalCount > 0
                ? Measure.counted("FILRODENSWMB.UI.RemovePinIconInUseWarning", usage.totalCount, { name: icon.name })
                : platform.i18n.format("FILRODENSWMB.UI.RemovePinIconConfirm", { name: icon.name });

        const confirmed = await this._confirmDialog(platform.i18n.localize("FILRODENSWMB.UI.RemovePinIcon"), content, { confirmLabel: platform.i18n.localize("FILRODENSWMB.UI.RemoveIcon") });
        if (!confirmed) return;

        if (usage.totalCount > 0) {
            if (usage.liveCount > 0) MapStateManager.pushVectorState(app);
            await revertPinIconUsage(id, app.mapPins, mapIds);
        }

        await removeCustomPinIconEntry(id);

        if (usage.liveCount > 0) {
            app._repaintVectors();
            app.markDirty();
        }

        app.view?.render(["context"]);
    }

    static async onDeleteEntity(app, event, target) {
        // Strip 'delete' from the action (e.g. 'deleteRiver' -> 'river')
        const action = target.dataset.action.replace("delete", "");
        const entityType = action.charAt(0).toLowerCase() + action.slice(1);

        // Look up the unified config
        const config = FILRODENSWMB.ENTITY_CONFIG[entityType];
        if (!config) return;

        await this.deleteEntityById(app, entityType, target.closest(".fwmb-list-item").dataset.id);
    }

    /** The lists Mass Edit can delete from, with the noun its confirmation counts. */
    static #MASS_DELETE = Object.freeze({
        pin: "FILRODENSWMB.UI.MassDeletePins",
        route: "FILRODENSWMB.UI.MassDeleteRoutes",
        label: "FILRODENSWMB.UI.MassDeleteLabels",
        river: "FILRODENSWMB.UI.MassDeleteRivers",
    });

    /**
     * Mass Edit's Delete: every pin, route, standalone label or custom river chosen in its list, after a
     * confirmation giving how many, as one undo step. The choice is cleared afterwards.
     * @param {object} app
     * @param {string} type - "pin", "route", "label" or "river" (whose terrain is shaped again).
     * @returns {Promise<boolean>} Whether anything was deleted.
     */
    /**
     * Asks before a thing is deleted (FA5c, Ken's §10, 2): the title names the thing itself
     * ("Delete “Castford”?"), or its kind where it has no name; the button names its kind
     * ("Delete pin", from DeleteWords).
     * @param {string} thing - A key of DeleteWords.
     * @param {string} [name] - The thing's own name, if it has one.
     * @param {string} [content] - The message, plain text (a general question if none).
     * @returns {Promise<boolean>}
     */
    static confirmDelete(thing, name, content) {
        const i18n = platform.i18n;
        const label = i18n.localize(DeleteWords[thing]);
        const shown = typeof name === "string" ? name.trim() : "";
        return this._confirmDialog(shown ? i18n.format("FILRODENSWMB.UI.DeleteNamedTitle", { name: shown }) : label, content, { confirmLabel: label });
    }

    static async massDelete(app, type) {
        const config = FILRODENSWMB.ENTITY_CONFIG[type];
        const selection = app.massEditSelection?.[type];
        if (!config || !this.#MASS_DELETE[type] || !selection?.size) return false;
        let content = Measure.counted(this.#MASS_DELETE[type], selection.size);
        // Pins with settlement maps: the maps are kept, without their pins (L-surface)
        const mapped = type === "pin" ? [...selection].filter((id) => app.settlementPinIds?.().has(id)).length : 0;
        if (mapped) content = `${content} ${Measure.counted("FILRODENSWMB.UI.PinsDeleteKeepSettlementMaps", mapped)}`;
        const confirmed = await this._confirmDialog(platform.i18n.localize("FILRODENSWMB.UI.MassDeleteTitle"), content, { confirmLabel: platform.i18n.localize("FILRODENSWMB.UI.DeleteChosen") });
        if (!confirmed) return false;

        MapStateManager.pushVectorState(app);
        app[config.stateKey] = app[config.stateKey].filter((item) => !selection.has(item.id));
        if (config.activeKey && selection.has(app[config.activeKey])) app[config.activeKey] = null;
        if (type === "route") for (const id of selection) app.meshSession?.forgetRoute(id);
        selection.clear();

        app._repaintVectors();
        if (config.triggersTerrain) app.requestTerrainUpdate(null, app.debouncedGenerateTerrain);
        app.view?.render(["context"]);
        app.markDirty();
        return true;
    }

    /**
     * Deletes one pin, river, fault, decoration or label (by ENTITY_CONFIG's type) after the
     * standard confirmation, as one undo step: from its list's delete button or the inspector.
     * @param {object} app
     * @param {string} entityType - A key of FILRODENSWMB.ENTITY_CONFIG.
     * @param {string} id
     * @returns {Promise<boolean>} Whether it was deleted.
     */
    static async deleteEntityById(app, entityType, id) {
        const config = FILRODENSWMB.ENTITY_CONFIG[entityType];
        const item = config ? app[config.stateKey]?.find((candidate) => candidate.id === id) : null;
        if (!item) return false;

        // A pin with a settlement map: the map is kept, without its pin (L-surface)
        const mapped = entityType === "pin" && app.settlementPinIds?.().has(id);
        const confirmed = await this.confirmDelete(entityType, item.name ?? item.text, mapped ? `${platform.i18n.localize("FILRODENSWMB.UI.DeleteConfirm")} ${platform.i18n.localize("FILRODENSWMB.UI.PinDeleteKeepsSettlementMap")}` : undefined);
        if (!confirmed) return false;

        MapStateManager.pushVectorState(app);

        app[config.stateKey] = app[config.stateKey].filter((item) => item.id !== id);

        if (config.activeKey && app[config.activeKey] === id) {
            app[config.activeKey] = null;
        }

        app._repaintVectors();
        if (config.triggersTerrain) app.requestTerrainUpdate(null, app.debouncedGenerateTerrain);

        app.view?.render(["context"]);
        app.markDirty();
        return true;
    }

    static async onDeleteLandMask(app, event, target) {
        await this.deleteLandMaskById(app, target.closest(".fwmb-list-item").dataset.id);
    }

    /**
     * Deletes one land mask after the standard confirmation, as one undo step, and shapes the land
     * again: from its list's delete button or the inspector.
     * @returns {Promise<boolean>} Whether it was deleted.
     */
    static async deleteLandMaskById(app, id) {
        const mask = app.landMasks.find((candidate) => candidate.id === id);
        if (!mask) return false;
        const confirmed = await this.confirmDelete("landMask", mask.name);
        if (!confirmed) return false;

        MapStateManager.pushVectorState(app);
        app.landMasks = app.landMasks.filter((mask) => mask.id !== id);
        if (app.activeLandMaskId === id) app.activeLandMaskId = null;

        app._repaintVectors();
        app.requestTerrainUpdate();
        app.view?.render(["context"]);
        app.markDirty();
        return true;
    }

    /**
     * Bulk-deletes every land mask on the current map (both "add" landmass masks and
     * "subtract" ocean-hole masks) after a single confirmation, instead of requiring one
     * onDeleteLandMask call per shape. Mirrors that method's undo tracking and repaint/terrain/
     * dirty sequence exactly - just clears the whole array at once rather than filtering out a
     * single id. A no-op when there's nothing to delete (the toolbar button is also disabled in
     * that case, but this guards direct calls too).
     */
    static async onDeleteAllLandMasks(app, _event, _target) {
        if (app.landMasks.length === 0) return;

        const confirmed = await this._confirmDialog(
            platform.i18n.localize("FILRODENSWMB.UI.DeleteAllLandMasksTitle"),
            Measure.counted("FILRODENSWMB.UI.DeleteAllLandMasksConfirm", app.landMasks.length),
            { confirmLabel: platform.i18n.localize("FILRODENSWMB.UI.DeleteAllLandMasksTitle") },
        );
        if (!confirmed) return;

        MapStateManager.pushVectorState(app);

        app.landMasks = [];
        app.activeLandMaskId = null;

        app._repaintVectors();
        app.requestTerrainUpdate();
        app.view?.render(["context"]);
        app.markDirty();
    }

    // --- EDIT ACTIONS ---

    static async onEditCustomPinIcon(app, event, target) {
        const id = target.closest("[data-id]").dataset.id;
        const icon = getCustomPinIconById(id);
        if (!icon) return;

        const result = await this._promptPinIconDialog(icon, "FILRODENSWMB.UI.Edit");
        if (!result) return;

        await updateCustomPinIcon(id, result);
        app.view?.render(["context"]);
    }
}
