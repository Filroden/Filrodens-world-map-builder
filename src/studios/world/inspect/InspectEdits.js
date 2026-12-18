import { CavernTool } from "../layers/CavernTool.js";
import { Inspector } from "../app/Inspector.js";
import { LabelEditor } from "../app/LabelEditor.js";
import { LinkTool } from "../app/LinkTool.js";
import { MaskTool } from "../app/MaskTool.js";
import { PinEditor } from "../app/PinEditor.js";
import { RegionEditor } from "../app/RegionEditor.js";
import { RiverEditor } from "../app/FeatureEditors.js";

/**
 * What Inspect's **Edit** opens for each kind of thing it reads (FA4d, 10.6; was a switch in
 * InspectView.edit): a fold's `edit` is one of these, `{tool, modes, open(app)}`, the tool the
 * thing is made and changed in, the modes it opens in, and what it chooses there (its inspector).
 *
 * Every one opens in a making or editing mode with editing on (decision 72: Select never changes
 * anything, so an item opened to be edited is opened where Ctrl+click and Delete remove it and
 * its handles move it): a pin and a label in Place, a route or tunnel in Waypoints, a river in
 * River, a region in Paint, a deposit in Place, a link, a cavern and an island in Move.
 */
export const InspectEdits = Object.freeze({
    pin: (id) => ({ tool: "infrastructure", modes: { activeInfraMode: "pin", pinToolMode: "place" }, open: (app) => PinEditor.open(app, id) }),
    route: (id) => ({ tool: "infrastructure", modes: { activeInfraMode: "route", routeToolMode: "edit" }, open: (app) => Inspector.openById(app, "route", { id }) }),
    river: (id) => ({ tool: "features", modes: { activeFeatureMode: "river" }, open: (app) => RiverEditor.open(app, id) }),
    label: (id) => ({ tool: "labels", modes: { labelToolMode: "place" }, open: (app) => LabelEditor.open(app, { id, type: "custom", layerId: null }) }),
    region: (levelId, id) => ({ tool: "regions", modes: { regionPaintMode: "paint" }, open: (app) => RegionEditor.open(app, levelId, id) }),
    link: (id) => ({ tool: "links", modes: { linkMode: "move" }, open: (app) => LinkTool.choose(app, id) }),
    deposit: (id) => ({ tool: "geologyRock", modes: { geologyMode: "place" }, open: (app) => Inspector.openById(app, "deposit", { id }) }),
    cavern: (id) => ({ tool: "undergroundCaverns", modes: { cavernMode: "move" }, open: (app) => CavernTool.choose(app, id) }),
    // An island on the Aerial map (Layers 4c): its land mask in Map setup's Move, chosen
    island: (id) => ({ tool: "scene", modes: { maskMode: "move" }, open: (app) => MaskTool.choose(app, id) }),
});
