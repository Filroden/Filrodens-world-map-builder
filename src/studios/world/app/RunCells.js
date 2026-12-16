import { cropRun, parentRunSites } from "../generator/ParentRun.js";
import { cellsFromSites } from "../travel/TravelGrid.js";

/** What this file's caches are kept by: the map document in view (B3c), so each map keeps its own; the studio without one. */
const keyOf = (app) => app.document ?? app;

/**
 * The run whose cells the studio reads for the map's figures (the thematic layers, the Travel
 * tool's farmland, in-fill), with those cells on the map: the map's own run on its model cells, or
 * for a regional map with none, its copy of its parent's run (`app.parentRun`, see ParentRun) on
 * the parent's cells, whose sites it keeps.
 *
 * The cells are given as the mesh-like object ThematicSource reads (`modelCount`, `cellCount`,
 * `parentOf` for each display cell's run cell, `modelDelaunay`, `modelSpacing`, `siteX` and `siteY`
 * for display cells, and `modelSiteX` and `modelSiteY` for run cells): the map's own mesh for its
 * own run.
 */

/** Per map: the parent's cells last worked out, with the copy and mesh they were worked out from. */
const parentCells = new WeakMap();

export class RunCells {
    /**
     * @param {object} app
     * @returns {{run: object, cells: object, inherited: boolean}|null} null when the map has neither.
     */
    static of(app) {
        const mesh = app.meshSession?.mesh ?? null;
        if (!mesh) return null;
        if (app.modelRun) return { run: app.modelRun, cells: mesh, inherited: false };
        const parentRun = app.parentRun ?? null;
        if (!parentRun) return null;
        const cached = parentCells.get(keyOf(app));
        if (cached?.parentRun === parentRun && cached.mesh === mesh) return cached.value;
        const value = { run: parentRun, cells: cellsFromSites(mesh, parentRunSites(parentRun), parentRun.spacingPx), inherited: true };
        parentCells.set(keyOf(app), { parentRun, mesh, value });
        return value;
    }

    /**
     * What a regional map cut from this map inherits of its run: this map's own run's cells, or its
     * copy of its parent's, on the regional map (see ParentRun.cropRun). Null with neither, or when
     * the own run is not on this mesh.
     * @param {object} app
     * @param {{x: number, y: number, width: number, height: number}} crop - The regional map's area in this map's pixels.
     * @param {number} zoomScale - Regional map pixels per pixel of this map.
     */
    static forRegion(app, crop, zoomScale) {
        const mesh = app.meshSession?.mesh ?? null;
        if (mesh && app.modelRun?.cellCount === mesh.modelCount) {
            const sites = mesh.sites.subarray(0, 2 * mesh.modelCount);
            return cropRun(app.modelRun, { sites, spacingPx: mesh.modelSpacing, spacingKm: mesh.modelSpacing * mesh.kmPerPx, crop, zoomScale });
        }
        if (app.parentRun) return cropRun(app.parentRun, { sites: parentRunSites(app.parentRun), spacingPx: app.parentRun.spacingPx, spacingKm: app.parentRun.spacingKm, crop, zoomScale });
        return null;
    }

    /**
     * How far apart, in this map's pixels, the cells are that a regional map cut from it inherits
     * (see forRegion): times the cut's zoom, their spacing on the regional map, which decides
     * whether in-fill is offered there (see InfillInput.offered). Null with no run to inherit.
     * @param {object} app
     */
    static regionSpacingPx(app) {
        const mesh = app.meshSession?.mesh ?? null;
        if (mesh && app.modelRun?.cellCount === mesh.modelCount) return mesh.modelSpacing;
        return app.parentRun?.spacingPx ?? null;
    }
}
