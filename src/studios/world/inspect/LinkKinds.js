import { platform } from "../../../platform/index.js";
import { lineReach } from "../app/LineReach.js";
import { LinkStyles } from "../app/LinkStyles.js";
import { LinkTool } from "../app/LinkTool.js";
import { WorldLinks } from "../app/WorldLinks.js";
import { InspectEdits } from "./InspectEdits.js";
import * as ExactMath from "../../../kernel/util/ExactMath.js";

/**
 * What Inspect reads of the world's links (Sub B2b3; board Sb6b), on the Surface map and every
 * Underground map: a link with an end on the map in view, within its drawn size or a line's reach
 * of where it is drawn, while Show's Links is on. Its card reads its kind and the map at its other
 * end; its fold what it joins, how it was made and, for a cave mouth, the surface above it as
 * read, with Go to the other end and Edit (the Links tool, its inspector open). Each is marked
 * with the way it leads from the map in view (iconOf; B2b3d), as it is drawn.
 */

const localize = (key) => platform.i18n.localize(key);
const format = (key, values) => platform.i18n.format(key, values);

export const LINKS_INSPECT = Object.freeze({
    id: "links",
    icon: "link-vertical",
    iconOf(app, { link }) {
        return LinkStyles.iconOf(link, WorldLinks.here(app));
    },
    at(app, x, y) {
        const here = WorldLinks.here(app);
        if (!here || !LinkTool.shown(app)) return [];
        const reach = Math.max(lineReach(app), (app.canvasEngine?.linkSize?.(LinkStyles.look().scale) ?? 0) / 2);
        const frame = WorldLinks.frame(app);
        const found = [];
        // Only those drawn: a link hidden, or GM only while GM only is off, is not read (as a pin)
        const drawn = app.canvasEngine?.drawnLinkIds ?? null;
        for (const link of WorldLinks.on(app, here)) {
            if (drawn && !drawn.has(link.id)) continue;
            const at = WorldLinks.toMap(app, link, frame);
            const distance = ExactMath.hypot(at.x - x, at.y - y);
            if (distance <= reach) found.push({ key: `link:${link.id}`, link, at, distance });
        }
        return found.sort((a, b) => a.distance - b.distance);
    },
    row(app, { link }) {
        const here = WorldLinks.here(app);
        // The hover card: its name and where it leads (its kind is the fold's; Ken, 2026-12-06)
        return { name: WorldLinks.nameOf(link), kind: format("FILRODENSWMB.UI.LinkLeadsTo", { map: WorldLinks.mapName(app, WorldLinks.otherEnd(link, here)) }) };
    },
    fold(app, { link }) {
        const here = WorldLinks.here(app);
        const context = LinkTool.inspectRows(app, link);
        return {
            rows: [
                { label: localize("FILRODENSWMB.UI.LinkKind"), value: LinkTool.kindName(link) },
                { label: localize("FILRODENSWMB.UI.LinkJoinsLabel"), value: format("FILRODENSWMB.UI.LinkJoinsValue", { here: WorldLinks.mapName(app, here), other: WorldLinks.mapName(app, WorldLinks.otherEnd(link, here)) }) },
                ...context,
            ],
            description: null,
            linkEnd: link.id,
            linkIcon: LinkStyles.iconOf(link, here),
            edit: InspectEdits.link(link.id),
        };
    },
    outline(app, { at }) {
        return { ring: { x: at.x, y: at.y, radius: Math.max(lineReach(app), (app.canvasEngine?.linkSize?.(LinkStyles.look().scale) ?? 0) / 2) } };
    },
});
