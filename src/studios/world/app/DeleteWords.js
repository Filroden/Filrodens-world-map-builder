/**
 * What each thing's delete (or remove) is called (FA5c, Ken's §10, 2): the one source for the
 * inspector's foot, a row's delete icon (its tooltip and accessible name) and the confirm
 * dialogue's button, so the three always read the same. Named by the thing's kind ("Delete pin"),
 * never a lone "Delete"; the dialogue's title names the thing itself ("Delete “Castford”?").
 *
 * **Delete** is for what the user made and takes away; **Remove** for what the generator made and
 * can bring back (a generated deposit) and for **Remove map…**; **Clear** for emptying a field, a
 * held point or a painted layer (those name their thing where they are).
 *
 * An inspector kind names its words as `deleteLabel: DeleteWords.<thing>`; `tests/ui/naming.test.mjs`
 * holds every template's delete to this table.
 */
export const DeleteWords = Object.freeze({
    pin: "FILRODENSWMB.UI.DeletePin",
    route: "FILRODENSWMB.UI.DeleteRoute",
    label: "FILRODENSWMB.UI.DeleteLabel",
    river: "FILRODENSWMB.UI.DeleteRiver",
    fault: "FILRODENSWMB.UI.DeleteFault",
    decoration: "FILRODENSWMB.UI.DeleteDecoration",
    landMask: "FILRODENSWMB.UI.DeleteLandMask",
    region: "FILRODENSWMB.UI.DeleteRegion",
    level: "FILRODENSWMB.UI.DeleteTier",
    set: "FILRODENSWMB.UI.DeleteRegionSet",
    biome: "FILRODENSWMB.UI.DeleteBiome",
    undergroundBiome: "FILRODENSWMB.UI.DeleteBiome",
    rockType: "FILRODENSWMB.UI.DeleteRockType",
    depositType: "FILRODENSWMB.UI.DeleteDepositType",
    deposit: "FILRODENSWMB.UI.RemoveDeposit",
    cavern: "FILRODENSWMB.UI.DeleteCavern",
    link: "FILRODENSWMB.UI.LinkDelete",
    culture: "FILRODENSWMB.UI.DeleteCulture",
    style: "FILRODENSWMB.UI.DeleteStyle",
    settlementMap: "FILRODENSWMB.UI.DeleteSettlementMap",
    world: "FILRODENSWMB.UI.ActionDeleteWorld",
    map: "FILRODENSWMB.UI.RemoveMapConfirm",
    // Where the act asks first in a dialogue of its own, its button says so with an ellipsis
    settlementMapAsks: "FILRODENSWMB.UI.DeleteSettlementMapEllipsis",
    worldAsks: "FILRODENSWMB.UI.DeleteWorldEllipsis",
    mapAsks: "FILRODENSWMB.UI.RemoveMap",
});
