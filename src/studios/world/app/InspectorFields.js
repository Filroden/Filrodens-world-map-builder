import { FILRODENSWMB } from "../../../config.js";
import { DEFAULT_LABEL_FONT, hasStyle, hasWeight, labelFontGroups } from "../../../kernel/data/fonts.js";
import { MapDialogManager } from "./MapDialogManager.js";
import { MapStateManager } from "./MapStateManager.js";
import { CanvasTransforms } from "../../../kernel/util/CanvasTransforms.js";
import { platform } from "../../../platform/index.js";

/**
 * What the inspector's kinds share: the label fields a pin, route or region carries, the style
 * picker beside a styled kind's fields, and Save as…, which makes a style from an object's fields.
 *
 * **Styles.** Four kinds have styles: route lines, region fills, labels and pins. An object either
 * follows a style (its `quickStyle`, or a pin's `pinStyle`, names it, and its styled fields hold
 * the style's values) or is Custom. Picking a style in the inspector copies the style's fields onto
 * the object; changing any styled field by hand makes it Custom, so the style never claims an
 * object that no longer looks like it. Save as… names a new style made from the object's fields
 * and connects the object to it. The map's styles are part of the undo history (see
 * MapStateManager.getVectorStateSnapshot), so a style's change and its objects' are undone together.
 */
export class InspectorFields {
    /** The label fields a label style carries, and so the ones that make a label Custom when changed. */
    static LABEL_STYLE_FIELDS = Object.freeze(["fontFamily", "fontSize", "fillColor", "maxChars", "justify", "bold", "italic"]);

    /**
     * The styles each styled kind can pick from, by the Save as… button's `data-style-type`: the
     * map's list of them (in uiState) and the fields a style of that type carries.
     */
    static STYLE_TYPES = Object.freeze({
        Region: { registryKey: "customRegionStyles", fields: ["fillColor", "fillStyle"], nameKey: "FILRODENSWMB.UI.NewRegionStyleName" },
        Route: { registryKey: "customRouteStyles", fields: ["color", "thickness", "style", "outline", "smoothing", "transport"], nameKey: "FILRODENSWMB.UI.NewRouteStyleName" },
        Label: { registryKey: "customLabelStyles", fields: InspectorFields.LABEL_STYLE_FIELDS, nameKey: "FILRODENSWMB.UI.NewLabelStyleName" },
        Pin: { registryKey: "customPinStyles", fields: ["icon", "scale", "color", "label", "detailLevel"], nameKey: "FILRODENSWMB.UI.NewPinStyleName" },
    });

    /**
     * The label of a pin, route or region as the inspector shows it: its own fields over the
     * defaults new labels get (the bar's), with its rotation wrapped into the slider's range.
     */
    /**
     * Place automatically: an owned label the reader moved (its own `x`, `y`) goes back to the
     * map's placement rules, beside its pin, along its route or inside its region and clear of
     * other names where there is room (see LabelLayout), as one undo step. Its look, its turn
     * included, stays. Returns whether it had a position of its own.
     * @param {object} app
     * @param {object} owner - The pin, route or region.
     */
    static placeLabel(app, owner) {
        const label = owner?.label;
        if (!label || (label.x === undefined && label.y === undefined)) return false;
        MapStateManager.pushVectorState(app);
        const { x: _x, y: _y, ...rest } = label;
        owner.label = rest;
        app._repaintVectors?.();
        app.view?.render(["context", "editToolbar"]);
        app.markDirty?.();
        return true;
    }

    static label(app, entity) {
        const label = MapDialogManager._withLabelDefaults(app, entity).label;
        return { ...label, visibility: label.visibility ?? "all" };
    }

    /**
     * The context the label fields partial (parts/label-fields.hbs) needs, besides the label.
     * `owned`: a pin's, route's or region's label, which can be handed back to the map's own
     * placement once moved (`moved`; see placeLabel). A standalone label's position is its own.
     */
    static labelChoices(app, label, { owned = true } = {}) {
        return {
            moved: owned && (Number.isFinite(label.x) || Number.isFinite(label.y)),
            face: this.faceChoices(label.fontFamily),
            fontGroups: labelFontGroups(platform.fonts.list(), "FILRODENSWMB.UI.FontCategoryOther"),
            // A family the host lacks stays chosen (the label keeps it), shown as missing
            fontMissing: !!label.fontFamily && !platform.fonts.list().includes(label.fontFamily),
            labelStyles: this.styleChoices(app.uiState.customLabelStyles, label.quickStyle),
            rotationRange: FILRODENSWMB.UI.ROTATION,
            justifications: ["left", "center", "right"].map((value) => ({ value, label: `FILRODENSWMB.UI.Justify${value === "center" ? "Center" : value === "left" ? "Left" : "Right"}`, selected: value === label.justify })),
        };
    }

    /**
     * Whether a family offers Bold and Italic, and if not, the tooltip saying so: a label in a
     * family without the face keeps its setting but is drawn without it (see LabelFonts), so the
     * control is shown disabled.
     * @param {string|undefined} name
     * @returns {{bold: boolean, italic: boolean, boldHint: string|null, italicHint: string|null}}
     */
    static faceChoices(name) {
        const family = name || DEFAULT_LABEL_FONT;
        const bold = hasWeight(family, 700);
        const italic = hasStyle(family, "italic");
        return {
            bold,
            italic,
            boldHint: bold ? null : platform.i18n.format("FILRODENSWMB.UI.FontNoBold", { family }),
            italicHint: italic ? null : platform.i18n.format("FILRODENSWMB.UI.FontNoItalic", { family }),
        };
    }

    /**
     * A style picker's choices: Custom, then every style of the list, with the one named selected
     * (Custom when it names none of them). `offered`, when given, narrows the list (a route's
     * styles to those for its transport); the selected style is always kept, so an object never
     * appears to lose a style it follows.
     *
     * @param {{id: string, name: string}[]|undefined} styles
     * @param {string|null|undefined} selected
     * @param {(style: object) => boolean} [offered]
     * @returns {{value: string, name: string|null, selected: boolean}[]}
     */
    static styleChoices(styles, selected, offered = null) {
        const list = (styles ?? []).filter((style) => style.id === selected || !offered || offered(style));
        const known = list.some((style) => style.id === selected);
        return [{ value: "custom", name: null, selected: !known }, ...list.map((style) => ({ value: style.id, name: style.name, selected: style.id === selected }))];
    }

    /**
     * Whether a route style is offered for a transport: a style for that transport, or one for
     * any (no `transport`).
     * @param {string|undefined} transport
     * @returns {(style: object) => boolean}
     */
    static forTransport(transport, app = null) {
        // On a map of open sky (the Aerial map's, Layers 4b) a sea route is an air lane: the Sea lane
        // styles are left off it, and the Sky lane styles off every other map (Ken's tests)
        const leftOff = new Set((InspectorFields.skyMap(app) ? FILRODENSWMB.ROUTES.DEFAULT_STYLES : FILRODENSWMB.ROUTES.SKY_STYLES).filter((style) => style.transport === "sea").map((style) => style.id));
        return (style) => (!style.transport || style.transport === transport) && !leftOff.has(style.id);
    }

    /** Whether the map in view is one of open sky (its sea a sea of cloud: the Aerial map's). */
    static skyMap(app) {
        return app?.uiState?.cloudSea === true;
    }

    /**
     * The localisation key naming a route's transport: a sea route is an Air route on a map of open
     * sky (Layers 4b).
     * @param {object|null} app
     * @param {string} transport
     * @param {object} keys - The keys by transport.
     */
    static transportKey(app, transport, keys) {
        if (transport === "sea" && InspectorFields.skyMap(app)) return keys.air ?? "FILRODENSWMB.UI.TransportAir";
        return keys[transport] ?? keys.road;
    }

    /** The name of the style an object follows, for its group's badge, or null when it is Custom. */
    static styleName(styles, id) {
        return (styles ?? []).find((style) => style.id === id)?.name ?? null;
    }

    /**
     * Reads the label fields of an inspector's form (see parts/label-fields.hbs), as the label
     * they describe once `field` (the field just committed) has taken effect: picking a label style
     * fills the styled fields from it, and changing a styled field makes the label Custom.
     *
     * @param {HTMLFormElement} form
     * @param {string} field
     * @param {object} app
     * @returns {object} The label's fields.
     */
    static readLabel(form, field, app) {
        const elements = form.elements;
        const label = {
            quickStyle: elements.labelQuickStyle.value,
            fontFamily: elements.labelFontFamily.value,
            fontSize: Number(elements.labelFontSize.value) || FILRODENSWMB.LABELS.DEFAULT_SIZE,
            fillColor: elements.labelFillColor.value,
            maxChars: Math.max(0, Math.round(Number(elements.labelMaxChars.value) || 0)),
            justify: elements.labelJustify.value,
            bold: elements.labelBold.checked,
            italic: elements.labelItalic.checked,
        };
        if (elements.labelRotation) label.rotation = CanvasTransforms.normalizeAngle(elements.labelRotation.value);
        if (elements.labelVisibility) label.visibility = elements.labelVisibility.value;
        return this.settleStyle(label, field, {
            pickerField: "labelQuickStyle",
            styledFields: { labelFontFamily: true, labelFontSize: true, labelFillColor: true, labelMaxChars: true, labelJustify: true, labelBold: true, labelItalic: true },
            styles: app.uiState.customLabelStyles,
            fields: this.LABEL_STYLE_FIELDS,
            key: "quickStyle",
        });
    }

    /**
     * Settles an object's style after one field was committed: a style picked copies its fields
     * onto `values`; a styled field changed makes `values` Custom. For the label fields, and the
     * kinds whose own fields are styled (a route's line, a region's fill).
     *
     * @param {object} values - The object's fields as the form holds them.
     * @param {string} field - The field committed.
     * @param {{pickerField: string, styledFields: Record<string, boolean>, styles: object[], fields: string[], key: string}} spec
     * @returns {object} `values`, settled.
     */
    static settleStyle(values, field, { pickerField, styledFields, styles, fields, key }) {
        if (field === pickerField) {
            const style = (styles ?? []).find((candidate) => candidate.id === values[key]);
            if (style) for (const name of fields) if (style[name] !== undefined) values[name] = style[name];
        } else if (styledFields[field]) {
            values[key] = "custom";
        }
        return values;
    }

    /**
     * Whether `values` would change `object`: any of its fields differs, compared by value (a
     * nested object such as a label compared field by field). A list compared entry by entry
     * differs too when its length does: walking only the new list's entries would miss the ones
     * taken off its end (a removed zone, an unticked biome).
     */
    static differs(object, values) {
        return Object.entries(values).some(([name, value]) => {
            const current = object?.[name];
            if (Array.isArray(value) && (!Array.isArray(current) || current.length !== value.length)) return true;
            if (value && typeof value === "object") return this.differs(current ?? {}, value);
            return current !== value;
        });
    }

    /**
     * Save as…: asks for a name and makes a style of `type` from `source`'s styled fields, added to
     * the map's styles. Records the undo step first, so the caller connects the object to the style
     * within it (and undo takes the style away again). Resolves with the new style's id, or null
     * when the name was not given (nothing recorded).
     *
     * @param {object} app
     * @param {"Region"|"Route"|"Label"|"Pin"} type
     * @param {object} source - The fields to copy (an object, or its label).
     * @returns {Promise<string|null>}
     */
    static async saveStyleAs(app, type, source) {
        const spec = this.STYLE_TYPES[type];
        if (!spec) return null;
        const localize = (key) => platform.i18n.localize(key);
        const name = await MapDialogManager._promptTextValue(localize("FILRODENSWMB.UI.SaveStyleTitle"), localize("FILRODENSWMB.UI.StyleName"), localize(spec.nameKey));
        if (!name?.trim()) return null;
        const style = { id: platform.utils.randomID(), name: name.trim() };
        for (const field of spec.fields) if (source[field] !== undefined) style[field] = structuredClone(source[field]);
        // One undo step: the new style, and the object the caller then connects to it
        MapStateManager.pushVectorState(app);
        app.uiState[spec.registryKey] ??= [];
        app.uiState[spec.registryKey].push(style);
        return style.id;
    }
}
