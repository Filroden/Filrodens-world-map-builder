import { FILRODENSWMB } from "../../../config.js";
import { resolvePinIconPath } from "../../../kernel/data/pinIcons.js";
import { ColorMath } from "../../../kernel/util/ColorMath.js";
import { TectonicFeatureEngine } from "../generation/TectonicFeatureEngine.js";
import { getRegionUploadResource } from "./RegionUploadResource.js";
import { TerrainCompositor } from "./TerrainCompositor.js";
import { CanvasTransforms } from "../../../kernel/util/CanvasTransforms.js";
import { CatmullRom } from "../../../kernel/util/CatmullRom.js";
import { LabelFonts } from "../../../kernel/util/LabelFonts.js";
import { LabelWidth } from "../../../kernel/util/LabelWidth.js";
import { SymbolScale } from "../../../kernel/util/SymbolScale.js";
import { ExportScale } from "../../../kernel/export/ExportScale.js";
import { LabelLayout } from "./LabelLayout.js";
import { borderLines } from "./MapBorder.js";
import { RegionLevelLayers } from "./RegionLevelLayers.js";
import { ThematicLayer } from "./ThematicLayer.js";
import { TradeFlowLayer } from "./TradeFlowLayer.js";
import { TravelLayer } from "./TravelLayer.js";
import { RegionOverlays } from "./RegionOverlays.js";
import { RouteOverlays } from "./RouteOverlays.js";
import { HomelandMarkers } from "./HomelandMarkers.js";
import { InspectOverlay } from "./InspectOverlay.js";
import { DrawnDecoration } from "../../../kernel/decorations/DrawnDecoration.js";
import { TouchGestures } from "./TouchGestures.js";
import { platform } from "../../../platform/index.js";
import { Measure } from "../../../kernel/data/Measure.js";
import { mapUnitOf, scaleBarTick } from "../data/MapScale.js";
import { GeologyLayer } from "./GeologyLayer.js";
import { UndergroundLayer } from "./UndergroundLayer.js";
import { PolygonEditOverlay } from "./PolygonEditOverlay.js";
import { CanvasTexture } from "./CanvasTexture.js";
import { MapThumbnail, THUMBNAIL_SIDE } from "./MapThumbnail.js";

/** The cursor over each part of the crop box (see #getCropHitZone); anywhere else shows the crosshair. */
/** Show › Mines' mark (U-surface): its icon, its size as a share of its pin's, and how far down and right of the pin's centre it sits, in pin widths. */
const MINE_MARK = Object.freeze({ ICON: "mineshaft_profile", SIZE: 0.5, OFFSET: 0.5 });

const CROP_ZONE_CURSORS = Object.freeze({ center: "move", tl: "nwse-resize", br: "nwse-resize", tr: "nesw-resize", bl: "nesw-resize" });

/**
 * Entities whose nodes may be dragged into the buffer around the map, so lines and outlines can
 * span well outside the visible map. Single-point markers (pins, labels, decorations) and manual
 * river nodes stay confined to the map itself, the same rule applied when these nodes are first
 * created (see MapStudio's click handlers).
 */
const BUFFERED_NODE_TYPES = Object.freeze(["fault"]);

// Shortest time between two brush stamps sent to the app while the pointer moves with the button
// held, however often the browser reports pointer moves
const BRUSH_MOVE_INTERVAL_MS = 100;

// The largest brush outline the browser is asked to draw as the pointer, in device pixels (Chromium
// draws no larger), and the room its rings take beyond the brush's diameter
const BRUSH_CSS_MAX_PX = 128;
const BRUSH_CSS_RING_PX = 4;

// Furthest (in screen pixels) the pointer may travel between pressing and releasing the right
// button for it to count as a right-click rather than the end of a pan
const RIGHT_CLICK_MAX_TRAVEL_PX = 5;

const POINTER_BUTTON = Object.freeze({ PRIMARY: 0, MIDDLE: 1, SECONDARY: 2 });
// The texture side every WebGL implementation must support, assumed when the real limit cannot be read
const MIN_GUARANTEED_TEXTURE_SIZE = 4096;
/** The picture of the surface beneath the Aerial map is kept at most this many pixels across (see snapshotBelow). */
const BELOW_MAX_SIZE = 4096;

// Hex grid geometry: a hexagon's six corners lie 60 degrees apart, and a row grid's hexes are
// turned a further 30 degrees so they stand pointy-topped. Staggered rows (or columns) of hexes
// sit one and a half radii apart.
const HEX_CORNERS = 6;
const HEX_CORNER_ANGLE_DEG = 60;
const POINTY_TOP_TURN_DEG = 30;
const HEX_STAGGERED_SPACING = 1.5;

/** The smallest distance (map pixels) from a decoration's centre that still picks it up, however small its image. */
const DECORATION_MIN_HIT_RADIUS = 16;

/** How long (milliseconds) after a touch the browser's own double-click is ignored: touch double-taps are recognised by TouchGestures. */
const TOUCH_DOUBLE_CLICK_GRACE_MS = 800;

/** The width and height of the box round a w by h box turned by an angle (radians). */
function turnedBox(w, h, angle) {
    if (!angle) return { w, h };
    const cos = Math.abs(Math.cos(angle));
    const sin = Math.abs(Math.sin(angle));
    return { w: w * cos + h * sin, h: w * sin + h * cos };
}

export class StudioCanvas {
    /** Turns touch input into the mouse's actions (see TouchGestures). */
    #touch = null;

    /** When a finger last touched the canvas (see TOUCH_DOUBLE_CLICK_GRACE_MS). */
    #lastTouchAt = -Infinity;

    /** The camera when a touch gesture started: { scale, x, y }. */
    #touchCameraStart = null;

    /** The touch press under way, for a release that comes without an event of its own. */
    #touchPress = null;

    /** Whether destroy() has run (see destroy). */
    #destroyed = false;

    /** Whether the map's detail level shows a set's level (see setDetailFilter). */
    #showsLevel = () => true;

    /** Whether the map's detail level shows a pin's name (see setNameFilter). */
    #showsName = () => true;

    /** The map's symbol size, which multiplies every pin and label (see setSymbolScale). */
    #symbolScale = 1;

    /** How far in from the map's edges names keep (see setNameInset). */
    #nameInset = 0;

    constructor(htmlContainer) {
        this.container = htmlContainer;

        this.app = new PIXI.Application({
            autoDensity: true,
            // Transparent, so the space around the map is the studio's own canvas surround colour
            // (the map preview's background in the stylesheet), which follows the colour theme.
            // Exports render into their own textures, which start transparent either way.
            backgroundAlpha: 0,
            antialias: true,
            resolution: window.devicePixelRatio || 1,
            sharedTicker: false,
            autoStart: false,
        });

        const canvasElement = this.app.canvas ?? this.app.view;
        canvasElement.style.display = "block";

        this.container.appendChild(canvasElement);

        this.stage = new PIXI.Container();
        this.app.stage.addChild(this.stage);

        // Initialise a strict z-index hierarchy of layers
        this.layers = {
            // The Surface map as it was last drawn, beneath the Aerial map's sea of cloud (see
            // showSky; Layers 4): a picture kept, so the Aerial map's terrain can be drawn in its place
            below: new PIXI.Container(),
            // Elevation, relief shading, water and biomes, drawn together by one shader (see
            // TerrainCompositor); which of them show is a shader setting, not layer visibility
            terrain: new PIXI.Container(),
            // Companion highlight layer for the "Preview Rule Coverage" hover button - painted
            // alongside `biomes` on every repaint, but hidden until hovered.
            biomeFallback: new PIXI.Container(),
            contours: new PIXI.Container(),
            // The thematic layer (see renderThematic): over the terrain, under everything drawn on it
            thematic: new PIXI.Container(),
            // The Geology map's rock and deposits (see showGeology): over the terrain, which shows
            // faded beneath it with Show the surface
            geology: new PIXI.Container(),
            // An Underground map's caverns and tunnels (see showUnderground), as the Geology map's
            underground: new PIXI.Container(),
            landMasks: new PIXI.Container(),
            features: new PIXI.Container(),
            infrastructure: new PIXI.Container(),
            regions: new PIXI.Container(),
            // The trade layer (see renderTrade): held in infrastructure, over the routes it follows
            // (under them it would be hidden, as most trade runs along a route) and under the nodes
            // and pins
            trade: new PIXI.Container(),
            // The Travel tool's day rings and way (see renderTravel): over the routes and pins,
            // under the names
            travel: new PIXI.Container(),
            labels: new PIXI.Container(),
            reference: new PIXI.Container(),
            cartography: new PIXI.Container(),
        };

        this.terrainCompositor = new TerrainCompositor(PIXI);
        this.layers.biomeFallback.visible = false;
        this.geologyLayer = new GeologyLayer(PIXI, this.layers.geology);
        this.layers.geology.visible = false;
        // Its tunnels are drawn as the routes are, dashes and dots included (Sub B2a2b2b2)
        this.undergroundLayer = new UndergroundLayer(PIXI, this.layers.underground, (graphics, points, stroke, thickness) => this.#drawVectorPath(graphics, points, stroke, thickness));
        this.layers.underground.visible = false;

        // Region levels drawn from the display mesh (see renderRegionLevels): fills read their land
        // mask from the terrain's packed texture; an Underground map's realms (B3b) hold their
        // rock under sea and land alike, so they read none
        this.regionLevels = new RegionLevelLayers(PIXI, this.layers.regions, {
            auxProvider: () => (this.#underground ? null : this.terrainCompositor.auxTexture),
            maxTextureSize: () => {
                const gl = this.app.renderer.gl;
                return gl ? gl.getParameter(gl.MAX_TEXTURE_SIZE) : MIN_GUARANTEED_TEXTURE_SIZE;
            },
        });
        // Optional (x, y, radius) => hit lookup for things picked without edit nodes (regions and
        // routes drawn from the mesh), consulted when no node or marker is under the pointer
        this.meshHitTest = null;

        // Vector Graphics Engine for non-pixel entities (custom river and fault guides, spring pins).
        // Rivers themselves are drawn by the terrain shader (see TerrainCompositor).
        this.haloGraphics = new PIXI.Graphics();
        this.haloGraphics.filters = [new PIXI.AlphaFilter(0.15)];
        this.layers.features.addChild(this.haloGraphics);

        this.manualRiverGraphics = new PIXI.Graphics();
        this.layers.features.addChild(this.manualRiverGraphics);

        this.faultGraphics = new PIXI.Graphics();
        this.layers.features.addChild(this.faultGraphics);

        this.featurePinGraphics = new PIXI.Graphics();
        this.layers.features.addChild(this.featurePinGraphics);

        // Setup Infrastructure Sub-containers
        this.routeGraphics = new PIXI.Graphics();
        this.nodeContainer = new PIXI.Container();
        this.pinContainer = new PIXI.Container();

        this.layers.infrastructure.addChild(this.routeGraphics);
        this.layers.infrastructure.addChild(this.layers.trade);
        this.layers.infrastructure.addChild(this.nodeContainer); // Render nodes above lines
        this.layers.infrastructure.addChild(this.pinContainer); // Render pins above nodes
        // Show › Mines (U-surface): a small mineshaft beside each settlement working a mine, held
        // with the places, so it goes when they do and is switched on its own
        this.layers.mines = new PIXI.Container();
        this.layers.infrastructure.addChild(this.layers.mines);
        // The world's links on the map in view (Sub B2b3; see renderLinks): a layer of their own over
        // the pins, never covered as the Surface map's layers are under an Underground map (see
        // #coverSurface), so they are drawn on both maps they join
        this.layers.links = new PIXI.Container();
        this.linkContainer = new PIXI.Container();
        this.linkRing = new PIXI.Graphics();
        this.layers.links.addChild(this.linkContainer);
        this.layers.links.addChild(this.linkRing);
        // Whether a pin's mine is marked (its deposit drawn under the Visibility filters), given by
        // the studio, which knows the Geology map's deposits; none marks nothing
        this.mineMarkFor = null;

        // Reference Image Sprite Setup
        this.referenceSprite = new PIXI.Sprite();
        this.referenceSprite.anchor.set(0.5); // Centered anchor ensures scaling expands outward equally
        this.layers.reference.addChild(this.referenceSprite);

        // --- Global Drag Handling ---
        this.activeDrag = null;
        // What the pointer holds, for the canvas hint: null, "label", "decoration" or "pin" (see #heldItemKind)
        this.heldItem = null;
        this.interactiveTargets = [];

        // Instantiate the grid layer
        this.gridLayer = new PIXI.Graphics();

        // Cache for persistent GPU textures to prevent memory churn
        this.layerSprites = {};

        // Setup the Brush Cursor overlay
        this.brushCursor = new PIXI.Graphics();
        this.brushCursor.visible = false;

        // The Regions tool's outline of the region being edited, and its Fill preview
        this.regionOverlays = new RegionOverlays(PIXI);
        // The Routes tool's route being placed, trace stroke and waypoint handles
        this.routeOverlays = new RouteOverlays(PIXI);
        this.homelandMarkers = new HomelandMarkers(PIXI);
        // Inspect's marker at the held point and its hovered fold's outline (EX1)
        this.inspectOverlay = new InspectOverlay(PIXI);

        // A tool that takes the primary button's presses, moves and releases itself while editing
        // (see #pointerTool), or null; read on every event, so it follows the tool in use
        this.pointerToolProvider = null;
        this.pointerToolPressed = false;
        // A tool that takes the primary button whether or not the map is being edited, for a
        // moment's task (a culture's homeland picked on the map; see CultureMarkers), or null
        this.pickPointerTool = null;
        // Told whenever the camera moves (a pan, the wheel, a touch gesture, a zoom button or a
        // framing), so what sits beside the pointer can close (see MapReader)
        this.onCameraMove = null;

        // Setup the Crop Tool overlay
        this.cropGraphics = new PIXI.Graphics();
        this.cropBox = null;
        this.activeCropAction = null;
        this.cropStart = { x: 0, y: 0 };
        this.cropOriginalBox = null;
        this.onCropUpdate = null;
        // Called with the crop when a drag of it ends, so the app can snap it (see setCropBox)
        this.onCropRelease = null;

        // Add them to the zooming stage in ascending order
        this.layers.below.visible = false;
        this.stage.addChild(
            this.layers.below,
            this.layers.terrain,
            this.layers.biomeFallback,
            this.layers.contours,
            this.layers.geology,
            this.layers.underground,
            // Over an Underground map's caverns (B3c: its run's thematic views and Travel's bands); the
            // Surface map draws neither of the two layers above while it is in view
            this.layers.thematic,
            this.layers.landMasks,
            this.layers.features,
            this.layers.regions,
            this.layers.infrastructure,
            this.layers.links,
            this.layers.travel,
            this.layers.reference,
            this.gridLayer,
            this.layers.labels,
            this.layers.cartography,
            this.cropGraphics,
            ...this.regionOverlays.displayObjects,
            ...this.routeOverlays.displayObjects,
            ...this.homelandMarkers.displayObjects,
            ...this.inspectOverlay.displayObjects,
            this.brushCursor,
        );

        this.isDragging = false;
        this.dragStart = { x: 0, y: 0 };
        this.stageStart = { x: 0, y: 0 };

        this.isReferenceMode = false;
        this.isDraggingReference = false;

        // Frame State
        this.isInitialized = false;
        this.hasGeneratedMap = false;
        this.mapWidth = FILRODENSWMB.DEFAULTS.MAP_WIDTH;
        this.mapHeight = FILRODENSWMB.DEFAULTS.MAP_HEIGHT;

        this.#updateGlobalMask();

        this.#setupInteractions(canvasElement);

        let lastW = 0;
        let lastH = 0;
        this.resizeObserver = new ResizeObserver((entries) => {
            for (const entry of entries) {
                const w = Math.floor(entry.contentRect.width);
                const h = Math.floor(entry.contentRect.height);

                if (w > 0 && h > 0 && (w !== lastW || h !== lastH)) {
                    lastW = w;
                    lastH = h;

                    // Always update the WebGL renderer resolution to prevent pixel stretching
                    this.app.renderer.resize(w, h);

                    // Only reset the camera on the very first DOM render
                    if (!this.isInitialized) {
                        this.resetCamera();
                        this.isInitialized = true;
                    }
                }
            }
        });
        this.resizeObserver.observe(this.container);
        const renderLoop = (time) => {
            const activeWindow = this.container.ownerDocument.defaultView || window;
            this.#flushHover();
            this.app.ticker.update(time);
            this.app.renderer.render(this.stage);
            this.animationFrameId = activeWindow.requestAnimationFrame(renderLoop);
        };
        renderLoop();

        // Callbacks for brush tools
        this.onBrushStart = null;
        this.onBrushMove = null;
        this.onBrushEnd = null;

        // Mode flag
        this.isEditMode = false;
        this.renderPassMode = "normal"; // "normal" | "player" | "gm"
        this.viewFilters = { all: true, gm: true, none: false };
        this.lastBrushTime = 0;
    }

    /**
     * Mathematically checks if the mouse coordinates are hovering over an interactive target.
     * Returns the full target data packet (including entityType and entityId).
     */
    #getHitTarget(x, y) {
        let closest = null;
        let minDist = Infinity;

        for (const item of this.interactiveTargets) {
            const dist = Math.hypot(item.x - x, item.y - y);
            if (dist <= item.radius && dist < minDist) {
                minDist = dist;
                closest = item;
            }
        }
        // Regions and routes drawn from the mesh have no nodes; they are found by what lies under
        // the pointer instead (see meshHitTest). Such a hit can be picked (double-clicked) but not
        // dragged: it carries selectOnly.
        if (!closest && this.isEditMode && this.meshHitTest) {
            closest = this.meshHitTest(x, y, FILRODENSWMB.UI.CANVAS_PICK_PX / (this.stage.scale.x || 1));
        }
        return closest;
    }

    /**
     * The nearest of the interactive items of one type (a pin, a label) whose reach covers a map
     * point, or null: what a Select mode picks (see PickTool).
     *
     * @param {number} x
     * @param {number} y
     * @param {string} entityType
     * @returns {object|null} The item's hit data (entityType, entityId, and for a label its parentType and layerId).
     */
    hitTest(x, y, entityType) {
        let closest = null;
        let minDist = Infinity;
        for (const item of this.interactiveTargets) {
            if (item.entityType !== entityType) continue;
            const dist = Math.hypot(item.x - x, item.y - y);
            if (dist <= item.radius && dist < minDist) {
                minDist = dist;
                closest = item;
            }
        }
        return closest;
    }

    #setupInteractions(canvasElement) {
        // Focusable from script only (not by Tab), and focused by a press, so the keys a tool
        // listens for (Escape, Enter, undo) reach the studio after working on the map
        canvasElement.tabIndex = -1;

        // Fingers go to TouchGestures, which calls the mouse's handlers back (see #createTouchGestures);
        // the mouse and a pen come straight here
        this.#touch = this.#createTouchGestures(canvasElement);
        const isTouch = (e) => {
            if (e.pointerType !== "touch") return false;
            this.#lastTouchAt = performance.now();
            return true;
        };

        canvasElement.addEventListener("wheel", (e) => this.#handleWheel(e, canvasElement));
        canvasElement.addEventListener("contextmenu", (e) => e.preventDefault());
        canvasElement.addEventListener("pointerdown", (e) => (isTouch(e) ? this.#touch.down(e) : this.#handlePointerDown(e, canvasElement)));
        canvasElement.addEventListener("pointermove", (e) => (isTouch(e) ? this.#touch.move(e) : this.#handlePointerMove(e, canvasElement)));
        canvasElement.addEventListener("dblclick", (e) => this.#handleDoubleClick(e, canvasElement));

        // Unified completion events prevent duplicate listener binds
        canvasElement.addEventListener("pointerup", (e) => (isTouch(e) ? this.#touch.up(e) : this.#handlePointerUp(e, canvasElement)));
        canvasElement.addEventListener("pointercancel", (e) => (isTouch(e) ? this.#touch.up(e, true) : this.#handlePointerUp(e, canvasElement)));
        // A lifted finger also leaves the canvas; the information bar keeps the point last touched,
        // since a finger has no hover to show another
        canvasElement.addEventListener("pointerleave", (e) => {
            if (!isTouch(e)) this.#handlePointerLeave(e, canvasElement);
        });
    }

    /** Touch input, turned into the canvas's own mouse handling (see TouchGestures). */
    #createTouchGestures(canvasElement) {
        return new TouchGestures({
            press: (e) => {
                this.#touchPress = e;
                // A finger has no hover, so the information bar shows the point it pressed
                const { x, y } = this.#getMapCoordinates(e, canvasElement);
                if (this.onCanvasHover) this.onCanvasHover(x, y);
                this.#handlePointerDown(e, canvasElement);
            },
            move: (e) => this.#handlePointerMove(e, canvasElement),
            release: (e) => {
                this.#releasePrimary(e ?? this.#touchPress, canvasElement);
                this.#touchPress = null;
            },
            rightClick: () => this.onRightClick?.(),
            doubleClick: (e) => this.#doubleClickAt(e, canvasElement),
            isTurnableAt: (e) => this.#isTurnableAt(e, canvasElement),
            isHoldingTurnable: () => StudioCanvas.#isWheelTransformable(this.#heldWrapper()),
            // One finger pans unless a tool takes the map's presses; a tool that only wants taps
            // (Inspect, Travel's start) says so with pansByDefault
            panByDefault: () => !this.isEditMode && !this.isCropMode && !this.isReferenceMode && (!this.pickPointerTool || this.pickPointerTool.pansByDefault === true),
            cameraStart: () => {
                this.#touchCameraStart = { scale: this.stage.scale.x, x: this.stage.position.x, y: this.stage.position.y };
            },
            camera: (from, to, ratio) => this.#moveCameraByTouch(canvasElement, from, to, ratio),
            turnHeld: (degrees, steps) => this.#turnHeldByTouch(degrees, steps),
        });
    }

    /**
     * Whether a press at the event's place, while editing, would pick up an item the wheel turns
     * and resizes. A tool taking the press (a Select mode, a route or region tool) picks nothing up.
     */
    #isTurnableAt(e, canvasElement) {
        if (!this.isEditMode || this.isCropMode || this.isReferenceMode || this.#pointerTool()) return false;
        const { x, y } = this.#getMapCoordinates(e, canvasElement);
        return StudioCanvas.#isWheelTransformable(this.#getHitTarget(x, y));
    }

    /** The interactive target the pointer holds, if any. */
    #heldWrapper() {
        return this.activeDrag ? this.interactiveTargets.find((t) => t.target === this.activeDrag.target) : null;
    }

    /** The highest zoom the camera allows for this map's size. */
    #maxZoom() {
        return Math.max(FILRODENSWMB.UI.ZOOM.MIN_ZOOM_FLOOR, this.mapWidth / FILRODENSWMB.UI.ZOOM.MAX_ZOOM_DIVISOR);
    }

    /**
     * Moves the camera for a touch gesture: zoomed by `ratio` since the gesture started, and placed
     * so the map point that was under screen point `from` when it started is now under `to`.
     */
    #moveCameraByTouch(canvasElement, from, to, ratio) {
        const start = this.#touchCameraStart;
        if (!start) return;
        const rect = canvasElement.getBoundingClientRect();
        const scale = Math.max(0.1, Math.min(start.scale * ratio, this.#maxZoom()));
        const localX = (from.x - rect.left - start.x) / start.scale;
        const localY = (from.y - rect.top - start.y) / start.scale;

        this.stage.scale.set(scale);
        this.stage.position.set(to.x - rect.left - localX * scale, to.y - rect.top - localY * scale);
        this.#updateNodeScales();
        if (this.isCropMode) this.#drawCropOverlay();
    }

    /**
     * Turns and resizes the held label, decoration or pin for a two-finger twist and pinch, as the
     * wheel and Shift+wheel do (pins only resize).
     */
    #turnHeldByTouch(degrees, steps) {
        const wrapper = this.#heldWrapper();
        if (!StudioCanvas.#isWheelTransformable(wrapper)) return;
        this.#beginDragOnce();
        if (degrees && !wrapper.isIconPin) wrapper.target.rotation = CanvasTransforms.normalizeAngle((wrapper.target.rotation || 0) + degrees);
        for (let step = 0; step < Math.abs(steps); step++) this.#resizeHeldItem(wrapper, steps > 0);
        if (this.onInfraDrag) this.onInfraDrag();
    }

    #handleWheel(e, canvasElement) {
        const isZoomIn = e.deltaY < 0;
        const config = FILRODENSWMB.UI.WHEEL;

        // --- Reference Image Scaling Intercept ---
        if (this.isReferenceMode && e.shiftKey) {
            const scale = isZoomIn ? FILRODENSWMB.UI.REFERENCE_IMAGE.SCALE_FACTOR : 1 / FILRODENSWMB.UI.REFERENCE_IMAGE.SCALE_FACTOR;
            if (this.onReferenceScale) this.onReferenceScale(scale);
            return;
        }

        // --- Held Item Transformation Intercept ---
        // While a label, decoration or pin is held with the left button, the wheel changes that
        // item instead of the camera, so a slip of the wheel mid-drag never moves the view.
        const dragWrapper = this.#heldWrapper();

        if (StudioCanvas.#isWheelTransformable(dragWrapper)) {
            e.preventDefault();
            this.#transformHeldItem(dragWrapper, e.shiftKey, isZoomIn);
            return;
        }

        // --- Standard Camera Zoom ---
        e.preventDefault();

        const scaleDirection = isZoomIn ? config.CAMERA_FACTOR : 1 / config.CAMERA_FACTOR;
        const maxZoom = this.#maxZoom();

        const rect = canvasElement.getBoundingClientRect();
        const localX = (e.clientX - rect.left - this.stage.x) / this.stage.scale.x;
        const localY = (e.clientY - rect.top - this.stage.y) / this.stage.scale.y;

        this.stage.scale.x = Math.max(0.1, Math.min(this.stage.scale.x * scaleDirection, maxZoom));
        this.stage.scale.y = Math.max(0.1, Math.min(this.stage.scale.y * scaleDirection, maxZoom));

        this.stage.position.x = e.clientX - rect.left - localX * this.stage.scale.x;
        this.stage.position.y = e.clientY - rect.top - localY * this.stage.scale.y;

        this.#updateNodeScales();
        if (this.isCropMode) this.#drawCropOverlay();
    }

    /** Whether the wheel changes a held item rather than the camera (see #transformHeldItem). */
    static #isWheelTransformable(wrapper) {
        return !!(wrapper?.isLabel || wrapper?.isDecoration || wrapper?.isIconPin);
    }

    /**
     * Applies one wheel notch to the held item: Shift resizes it, a plain notch rotates it.
     * Labels and decorations rotate; pins have no rotation, so a plain notch does nothing to them.
     * Rotation is kept between -180 and 180 degrees, the range of the edit dialogues' Rotation
     * slider (see CanvasTransforms.normalizeAngle). Every item resizes in the same steps as its
     * edit dialogue slider (see CanvasTransforms.stepValue).
     *
     * The first change counts as the start of a drag even if the item has not moved, so the
     * state before it is recorded for undo, exactly as for a move.
     */
    #transformHeldItem(wrapper, isResize, isGrow) {
        if (!isResize && wrapper.isIconPin) return;

        this.#beginDragOnce();

        if (isResize) {
            this.#resizeHeldItem(wrapper, isGrow);
        } else {
            const rotation = isGrow ? -FILRODENSWMB.UI.WHEEL.ROTATION_STEP : FILRODENSWMB.UI.WHEEL.ROTATION_STEP;
            wrapper.target.rotation = CanvasTransforms.normalizeAngle((wrapper.target.rotation || 0) + rotation);
        }

        if (this.onInfraDrag) this.onInfraDrag();
    }

    /**
     * Resizes the held item by one wheel notch. A label's size is its font size (in rem, the value
     * its edit dialogue shows); a pin's and a decoration's is their scale.
     */
    #resizeHeldItem(wrapper, isGrow) {
        const target = wrapper.target;
        const steps = isGrow ? 1 : -1;
        const { LABEL_FONT_SIZE, PIN_SCALE, DECORATION_SCALE } = FILRODENSWMB.UI.WHEEL_RESIZE;

        if (wrapper.isLabel) {
            target.fontSize = CanvasTransforms.stepValue(target.fontSize || FILRODENSWMB.LABELS.UNSET_SIZE, steps, LABEL_FONT_SIZE);
        } else if (wrapper.isIconPin) {
            target.scale = CanvasTransforms.stepValue(target.scale || FILRODENSWMB.PINS.DEFAULT_SCALE, steps, PIN_SCALE);
        } else {
            target.scale = CanvasTransforms.stepValue(target.scale || 1, steps, DECORATION_SCALE);
        }
    }

    /**
     * The tool taking the primary button while editing, or null: an object with down, move, up,
     * hover, doubleClick and leave, each given the map point and the event (see pointerToolProvider).
     */
    #pointerTool() {
        if (this.pickPointerTool) return this.pickPointerTool;
        return this.isEditMode ? (this.pointerToolProvider?.() ?? null) : null;
    }

    #handlePointerDown(e, canvasElement) {
        // The last move's hover first, so a press acts on what the pointer showed
        this.#flushHover();
        // A finger is captured by the element it lands on without asking (and a touch press is
        // passed on here after a delay, when the finger may already have lifted)
        if (e.pointerType !== "touch") canvasElement.setPointerCapture(e.pointerId);
        canvasElement.focus({ preventScroll: true });

        // Right/Middle Click Drag Pan
        if (e.button === 2 || e.button === 1) {
            this.isDragging = true;
            this.dragStart = { x: e.clientX, y: e.clientY };
            this.stageStart = { x: this.stage.position.x, y: this.stage.position.y };
            canvasElement.style.cursor = "grabbing";
            return;
        }

        if (e.button !== 0) return;

        const coords = this.#getMapCoordinates(e, canvasElement);

        if (this.isCropMode) return this.#handleCropPointerDown(e, coords, canvasElement);

        if (this.isReferenceMode) {
            this.isDraggingReference = true;
            this.dragStart = { x: coords.x, y: coords.y };
            canvasElement.style.cursor = "grabbing";
            return;
        }

        const tool = this.#pointerTool();
        if (tool) {
            e.preventDefault();
            this.pointerToolPressed = true;
            tool.down(coords.x, coords.y, e);
            return;
        }

        const hit = this.#getHitTarget(coords.x, coords.y);
        const grabbedTarget = hit && !hit.selectOnly ? hit.target : null;

        // Shift pressed inserts a node on the nearest line or outline (a land mask moved whole is
        // the Scene tool's Move since FA4c, so Shift+drag no longer moves one)
        if (this.isEditMode && e.shiftKey && this.onInfraInsertNode) {
            e.preventDefault();
            e.stopPropagation();
            this.activeDrag = null;
            this.onInfraInsertNode(coords.x, coords.y);
            return;
        }

        if ((e.ctrlKey || e.metaKey) && grabbedTarget && this.onInfraDeleteNode) {
            e.preventDefault();
            e.stopPropagation();
            this.activeDrag = null;
            this.onInfraDeleteNode(grabbedTarget);
            return;
        }

        if (grabbedTarget) {
            e.preventDefault();
            e.stopPropagation();
            // The drag is only "armed" here. It becomes a real drag - recording its undo snapshot
            // and moving the item - once the pointer has travelled past the drag threshold (see
            // #beginDragOnce), so a plain click or double-click on an item changes nothing.
            this.activeDrag = { target: grabbedTarget, entityType: hit.entityType, originX: e.clientX, originY: e.clientY, started: false, shownRotation: hit.shownRotation };
            canvasElement.style.cursor = "grabbing";
            this.#setHeldItem(StudioCanvas.#heldItemKind(hit));
            return;
        }

        if (this.isEditMode && this.onBrushStart) {
            this.onBrushStart(coords.x, coords.y, e);
        }
    }

    #handleCropPointerDown(e, coords, canvasElement) {
        const zone = this.#getCropHitZone(coords.x, coords.y);
        this.cropStart = { x: coords.x, y: coords.y };

        if (zone) {
            this.activeCropAction = zone;
            this.cropOriginalBox = { ...this.cropBox };
        } else {
            this.activeCropAction = "draw";
            this.cropBox = { x: coords.x, y: coords.y, width: 0, height: 0 };
        }

        canvasElement.style.cursor = "grabbing";
        e.preventDefault();
        e.stopPropagation();
    }

    /**
     * Routes a pointer move to whichever interaction is under way, in priority order: a crop box
     * being drawn or moved, panning the reference image, panning the map, the crop tool's hover
     * cursor, dragging a node or shape, painting with the brush, and finally plain hovering.
     */
    #handlePointerMove(e, canvasElement) {
        const coords = this.#getMapCoordinates(e, canvasElement);

        if (this.activeCropAction) {
            this.#hoverLater(() => this.onCanvasHover?.(coords.x, coords.y));
            this.#processCropDrag(coords);
            return;
        }
        if (this.isDraggingReference) {
            this.#panReference(coords);
            return;
        }
        if (this.isDragging) {
            this.#panMap(e);
            return;
        }
        if (this.isCropMode) {
            // Choosing a cut, the information bar reads the map as with any other tool
            this.#hoverLater(() => this.onCanvasHover?.(coords.x, coords.y));
            this.#showCropCursor(coords, canvasElement);
            return;
        }
        const tool = this.#pointerTool();
        if (tool) {
            // A stroke follows every move; what the pointer shows, once a frame (see #hoverLater)
            if (this.pointerToolPressed) {
                if (this.onCanvasHover) this.#hoverLater(() => this.onCanvasHover?.(coords.x, coords.y));
                tool.move(coords.x, coords.y, e);
            } else {
                this.#hoverLater(() => {
                    if (this.onCanvasHover) this.onCanvasHover(coords.x, coords.y);
                    // The tool may have changed, or a press begun, since the move
                    if (!this.pointerToolPressed) this.#pointerTool()?.hover(coords.x, coords.y, e);
                });
            }
            return;
        }
        if (this.activeDrag) {
            this.#dragHeldItem(e, coords);
            return;
        }
        if (this.isEditMode && e.buttons === 1 && this.onBrushMove) {
            this.#paintBrushMove(coords);
            return;
        }

        this.#hoverLater(() => this.#hover(e, coords, canvasElement));
    }

    /**
     * Runs a move's hover (the information bar, the brush's outline, the pointer's look, a tool's
     * hover) at the start of the next frame, the latest move's only.
     *
     * Foundry's desktop app hands every move of a fast mouse to the page, several a frame (Ken,
     * 2026-12-07: about 460 a second, where a browser gives one a frame). Each hover changes the
     * page (the bar's values), and the next move's reading of where the canvas lies (Pixi's and the
     * canvas's own) then makes the browser lay the page out again at once: at that rate the moves
     * left no time to draw, and the outline drawn on the map stalled for most of a second. Pressed,
     * nothing hovers, which is why painting kept up. Now a move only notes where the pointer is;
     * strokes still follow every move.
     * @param {function(): void} run
     */
    #hoverLater(run) {
        this.#pendingHover = run;
    }

    /** Runs the hover a move left for the frame, if any (see #hoverLater). */
    #flushHover() {
        const run = this.#pendingHover;
        if (!run) return;
        this.#pendingHover = null;
        run();
    }

    /** The latest move's hover, waiting for the next frame (see #hoverLater). */
    #pendingHover = null;

    /** Shows which part of the crop box (a corner, the middle, or outside) the pointer is over. */
    #showCropCursor(coords, canvasElement) {
        const zone = this.#getCropHitZone(coords.x, coords.y);
        canvasElement.style.cursor = CROP_ZONE_CURSORS[zone] ?? "crosshair";
    }

    /** Moves the reference image by how far the pointer has moved since the last move. */
    #panReference(coords) {
        const dx = coords.x - this.dragStart.x;
        const dy = coords.y - this.dragStart.y;
        this.dragStart = { x: coords.x, y: coords.y };
        if (this.onReferencePan) this.onReferencePan(dx, dy);
    }

    /** Moves the map with the pointer, measured in screen pixels from where the pan started. */
    #panMap(e) {
        const dx = e.clientX - this.dragStart.x;
        const dy = e.clientY - this.dragStart.y;
        this.stage.position.x = this.stageStart.x + dx;
        this.stage.position.y = this.stageStart.y + dy;
        this.onCameraMove?.();
    }

    /**
     * Moves the node or shape the pointer holds. Nothing moves until the pointer has travelled
     * past the drag threshold, so a click on an item does not nudge it.
     */
    #dragHeldItem(e, coords) {
        if (!this.activeDrag.started && !this.#hasExceededDragThreshold(e)) return;
        this.#beginDragOnce();

        const buffer = BUFFERED_NODE_TYPES.includes(this.activeDrag.entityType) ? FILRODENSWMB.UI.CANVAS_BUFFER : 0;
        this.activeDrag.target.x = Math.max(-buffer, Math.min(coords.x, this.mapWidth + buffer));
        this.activeDrag.target.y = Math.max(-buffer, Math.min(coords.y, this.mapHeight + buffer));
        if (this.onInfraDrag) this.onInfraDrag();
    }

    /** Paints a brush stamp at the pointer, at most once every BRUSH_MOVE_INTERVAL_MS; the outline follows every move. */
    #paintBrushMove(coords) {
        // The outline drawn on the map follows every move, not only the stamps
        if (this.brushCursor.visible) this.brushCursor.position.set(coords.x, coords.y);
        const now = performance.now();
        if (now - this.lastBrushTime <= BRUSH_MOVE_INTERVAL_MS) return;

        this.onBrushMove(coords.x, coords.y);
        this.lastBrushTime = now;
    }

    /** Reports the pointer's position and, while editing, shows whether anything under it can be picked up. */
    #hover(e, coords, canvasElement) {
        if (this.onCanvasHover) this.onCanvasHover(coords.x, coords.y);
        if (!this.isEditMode) return;

        const hit = this.#getHitTarget(coords.x, coords.y);
        const cursor = hit ? StudioCanvas.#hoverCursor(hit) : this.brushCursorCss("crosshair");
        if (canvasElement.style.cursor !== cursor) canvasElement.style.cursor = cursor;
    }

    /**
     * True once the pointer has moved far enough from where it pressed on an item to count as a drag.
     */
    #hasExceededDragThreshold(e) {
        const { originX, originY } = this.activeDrag;
        return Math.hypot(e.clientX - originX, e.clientY - originY) >= FILRODENSWMB.UI.NODE_DRAG_THRESHOLD_PX;
    }

    /**
     * Marks the active drag as genuinely started, notifying the app the first time only so it can
     * snapshot the state before anything has changed. Called before the item is first modified,
     * whether by moving it or by rotating/scaling it with the mouse wheel while it is held.
     */
    #beginDragOnce() {
        if (this.activeDrag.started) return;

        this.activeDrag.started = true;
        if (this.onInfraDragStart) this.onInfraDragStart();
        // A river's name drawn along another stretch than its own keeps that turn once picked up
        if (this.activeDrag.shownRotation !== undefined) this.activeDrag.target.rotation = this.activeDrag.shownRotation;
    }

    /**
     * The cursor over the canvas while editing and not dragging: "grab" over anything that can
     * be picked up, and the crosshair elsewhere.
     */
    static #hoverCursor(hit) {
        if (!hit) return "crosshair";
        if (hit.selectOnly) return "pointer";
        return "grab";
    }

    /**
     * What the pointer is holding, for the canvas hint (see CanvasHints): a label, decoration or
     * pin, whose wheel gestures differ from the tool's own. Nodes and anything else give null,
     * since the tool's hint already covers them.
     */
    static #heldItemKind(hit) {
        if (hit.isLabel) return "label";
        if (hit.isDecoration) return "decoration";
        if (hit.isIconPin) return "pin";
        return null;
    }

    /** Tells the app what the pointer now holds, when that changes (see #heldItemKind). */
    #setHeldItem(kind) {
        if (this.heldItem === kind) return;
        this.heldItem = kind;
        if (this.onHeldItemChange) this.onHeldItemChange(kind);
    }

    /**
     * Draws the shared highlight box (see FILRODENSWMB.UI.HIGHLIGHT) centred on the graphics
     * object's origin, around a feature `width` by `height` map pixels. Line width, padding and
     * corner radius are divided by the current zoom so the box looks the same at any zoom.
     */
    #drawHighlightBox(graphics, width, height) {
        const { COLOR, LINE_WIDTH, FILL_ALPHA, CORNER_RADIUS } = FILRODENSWMB.UI.HIGHLIGHT;
        const invScale = 1 / (this.stage.scale.x || 1);
        const pad = FILRODENSWMB.UI.ZOOM.VISUAL_PADDING * invScale;

        graphics.lineStyle(LINE_WIDTH * invScale, COLOR, 1);
        graphics.beginFill(COLOR, FILL_ALPHA);
        graphics.drawRoundedRect(-width / 2 - pad, -height / 2 - pad, width + pad * 2, height + pad * 2, CORNER_RADIUS * invScale);
        graphics.endFill();
    }

    /**
     * Fades a highlight out while growing it slightly, then destroys it. Runs on the PIXI ticker
     * and stops by itself if the canvas is torn down first.
     */
    #fadeOutHighlight(displayObject) {
        const { FADE_FRAMES, FADE_GROWTH } = FILRODENSWMB.UI.HIGHLIGHT;
        const startAlpha = displayObject.alpha;
        let elapsed = 0;

        const tick = () => {
            // Safety escape if the user closes the app mid-animation
            if (displayObject.destroyed) {
                this.app.ticker.remove(tick);
                return;
            }

            elapsed++;
            const progress = elapsed / FADE_FRAMES;

            // Ease-out fade combined with a gentle outward expansion
            displayObject.alpha = startAlpha * (1 - Math.pow(progress, 2));
            displayObject.scale.set(1 + progress * FADE_GROWTH);

            if (elapsed >= FADE_FRAMES) {
                displayObject.destroy();
                this.app.ticker.remove(tick);
            }
        };

        this.app.ticker.add(tick);
    }

    #processCropDrag(coords) {
        const dx = coords.x - this.cropStart.x;
        const dy = coords.y - this.cropStart.y;

        if (this.activeCropAction === "draw") {
            this.cropBox.x = Math.min(this.cropStart.x, coords.x);
            this.cropBox.y = Math.min(this.cropStart.y, coords.y);
            this.cropBox.width = Math.abs(coords.x - this.cropStart.x);
            this.cropBox.height = Math.abs(coords.y - this.cropStart.y);
        } else if (this.activeCropAction === "center") {
            this.cropBox.x = this.cropOriginalBox.x + dx;
            this.cropBox.y = this.cropOriginalBox.y + dy;
        } else {
            const MIN_SIZE = 10;
            if (this.activeCropAction.includes("l")) {
                this.cropBox.x = Math.min(this.cropOriginalBox.x + dx, this.cropOriginalBox.x + this.cropOriginalBox.width - MIN_SIZE);
                this.cropBox.width = this.cropOriginalBox.x + this.cropOriginalBox.width - this.cropBox.x;
            }
            if (this.activeCropAction.includes("r")) {
                this.cropBox.width = Math.max(MIN_SIZE, this.cropOriginalBox.width + dx);
            }
            if (this.activeCropAction.includes("t")) {
                this.cropBox.y = Math.min(this.cropOriginalBox.y + dy, this.cropOriginalBox.y + this.cropOriginalBox.height - MIN_SIZE);
                this.cropBox.height = this.cropOriginalBox.y + this.cropOriginalBox.height - this.cropBox.y;
            }
            if (this.activeCropAction.includes("b")) {
                this.cropBox.height = Math.max(MIN_SIZE, this.cropOriginalBox.height + dy);
            }
        }

        this.cropBox.x = Math.max(0, Math.min(this.cropBox.x, this.mapWidth - this.cropBox.width));
        this.cropBox.y = Math.max(0, Math.min(this.cropBox.y, this.mapHeight - this.cropBox.height));

        this.#drawCropOverlay();
        if (this.onCropUpdate) this.onCropUpdate(this.cropBox);
    }

    #handleDoubleClick(e, canvasElement) {
        // A double-tap is recognised by TouchGestures; the browser's own may follow it
        if (performance.now() - this.#lastTouchAt < TOUCH_DOUBLE_CLICK_GRACE_MS) return;
        this.#doubleClickAt(e, canvasElement);
    }

    /** Opens what lies under a double-click or double-tap, while editing (or hands it to the tool taking the pointer). */
    #doubleClickAt(e, canvasElement) {
        if (!this.isEditMode) return;

        const coords = this.#getMapCoordinates(e, canvasElement);
        const tool = this.#pointerTool();
        if (tool) {
            e.preventDefault();
            tool.doubleClick(coords.x, coords.y, e);
            return;
        }

        const hit = this.#getHitTarget(coords.x, coords.y);

        if (hit && this.onDoubleClick) {
            e.preventDefault();
            e.stopPropagation();
            this.onDoubleClick(hit);
        }
    }

    /**
     * Ends whatever the released button was doing: the right or middle button ends a pan (a
     * right-button release that barely moved counts as a right-click), and the primary button ends
     * a crop, a reference pan, a node or shape drag, or a brush stroke.
     */
    #handlePointerUp(e, canvasElement) {
        if (canvasElement.hasPointerCapture(e.pointerId)) {
            canvasElement.releasePointerCapture(e.pointerId);
        }

        if (e.button === POINTER_BUTTON.SECONDARY || e.button === POINTER_BUTTON.MIDDLE) {
            this.#endPan(e, canvasElement);
            return;
        }
        if (e.button !== POINTER_BUTTON.PRIMARY) return;
        this.#releasePrimary(e, canvasElement);
    }

    /** Ends a primary-button press: the tool taking the pointer gets its release, or the action under way ends. */
    #releasePrimary(e, canvasElement) {
        if (this.pointerToolPressed) {
            this.pointerToolPressed = false;
            const coords = this.#getMapCoordinates(e, canvasElement);
            this.#pointerTool()?.up(coords.x, coords.y, e);
            return;
        }
        this.#endPrimaryAction(canvasElement);
    }

    /** Ends a map pan, treating a right-button release close to where it was pressed as a right-click. */
    #endPan(e, canvasElement) {
        this.isDragging = false;
        if (e.button === POINTER_BUTTON.SECONDARY && this.dragStart) {
            const travel = Math.hypot(e.clientX - this.dragStart.x, e.clientY - this.dragStart.y);
            if (travel < RIGHT_CLICK_MAX_TRAVEL_PX && this.onRightClick) this.onRightClick();
        }
        canvasElement.style.cursor = this.isEditMode ? "crosshair" : "default";
    }

    /** Ends the primary-button interaction under way, the first of those listed on #handlePointerUp that applies. */
    #endPrimaryAction(canvasElement) {
        if (this.activeCropAction) {
            this.activeCropAction = null;
            canvasElement.style.cursor = "crosshair";
            if (this.cropBox && this.onCropRelease) this.onCropRelease({ ...this.cropBox });
            return;
        }
        if (this.isDraggingReference) {
            this.isDraggingReference = false;
            canvasElement.style.cursor = "crosshair";
            return;
        }
        if (this.activeDrag) {
            this.#endDrag(canvasElement);
            return;
        }
        if (this.isEditMode && this.onBrushEnd) this.onBrushEnd();
    }

    /** Lets go of the node or item being dragged, telling the app (and what moved) only if it actually moved. */
    #endDrag(canvasElement) {
        const drag = this.activeDrag;
        this.activeDrag = null;
        this.#setHeldItem(null);
        canvasElement.style.cursor = "crosshair";
        // The app is told what moved (its target and entity type), so it can mark it the reader's own
        if (drag.started && this.onInfraDragEnd) this.onInfraDragEnd({ target: drag.target, entityType: drag.entityType });
    }

    #handlePointerLeave(_e, _canvasElement) {
        // A hover still waiting would show the outline again once the pointer has gone
        this.#pendingHover = null;
        if (!this.pointerToolPressed) this.#pointerTool()?.leave();
        if (!this.isDragging && !this.activeDrag && this.onCanvasHover) {
            this.onCanvasHover(null, null);
        }
    }

    // --- Public API for the UI Buttons ---

    zoomCamera(factor) {
        const center = { x: this.container.clientWidth / 2, y: this.container.clientHeight / 2 };
        const localX = (center.x - this.stage.x) / this.stage.scale.x;
        const localY = (center.y - this.stage.y) / this.stage.scale.y;

        const maxZoom = this.#maxZoom();

        this.stage.scale.x = Math.max(0.1, Math.min(this.stage.scale.x * factor, maxZoom));
        this.stage.scale.y = Math.max(0.1, Math.min(this.stage.scale.y * factor, maxZoom));

        this.stage.position.x = center.x - localX * this.stage.scale.x;
        this.stage.position.y = center.y - localY * this.stage.scale.y;

        this.#updateNodeScales(); // Trigger inverse scaling
    }

    resetCamera() {
        const paddedWidth = this.mapWidth * 1.1;
        const paddedHeight = this.mapHeight * 1.1;

        const scaleX = this.app.screen.width / paddedWidth;
        const scaleY = this.app.screen.height / paddedHeight;
        const optimalScale = Math.min(scaleX, scaleY);

        const maxZoom = this.#maxZoom();
        const finalScale = Math.max(0.1, Math.min(optimalScale, maxZoom));

        this.stage.scale.set(finalScale);
        this.stage.position.set((this.app.screen.width - this.mapWidth * finalScale) / 2, (this.app.screen.height - this.mapHeight * finalScale) / 2);

        this.#updateNodeScales(); // Trigger inverse scaling
    }

    destroy() {
        if (this.animationFrameId) {
            const activeWindow = this.container?.ownerDocument?.defaultView || window;
            activeWindow.cancelAnimationFrame(this.animationFrameId);
        }
        if (this.resizeObserver) this.resizeObserver.disconnect();

        // Destroying a PIXI application twice fails part-way (its resize plugin has already been
        // torn down), so it is only ever destroyed once
        if (this.app && !this.#destroyed) {
            // The terrain's and the regions' meshes and textures go first: destroying them again
            // after the stage has already destroyed its children would fail on the meshes'
            // released geometry
            this.terrainCompositor.destroy();
            this.#dropThematic();
            this.#trade?.destroy();
            this.#travel?.destroy();
            this.regionLevels.clear();
            this.app.destroy(true, { children: true, texture: true, baseTexture: true });
        }
        this.#destroyed = true;
    }

    /**
     * Takes a raw RGBA pixel buffer and paints it directly to a specific layer in the stack.
     * Utilises persistent sprite caching to eliminate VRAM reallocation spikes during live editing.
     *
     * When the caller knows which pixels changed since it last sent this layer, it passes them as
     * bounds, and only those rows are copied into the texture and uploaded to the GPU (see
     * RegionUploadResource). The bounds must cover every pixel that differs, including any margin
     * the painters add around a repaint area (ProceduralEngine.getRepaintBounds). Without bounds
     * the whole buffer is sent.
     *
     * @param {string} layerId - The layer to paint to.
     * @param {Uint8Array} pixelBuffer - RGBA pixels of the whole map.
     * @param {number} width - Map width in pixels.
     * @param {number} height - Map height in pixels.
     * @param {object|null} bounds - The pixels that changed since the last call for this layer.
     */
    renderPixelBuffer(layerId, pixelBuffer, width, height, bounds = null) {
        const targetLayer = this.layers[layerId];
        if (!targetLayer || this.#destroyed) return;

        this.mapWidth = width;
        this.mapHeight = height;

        this.#updateGlobalMask();

        let sprite = this.layerSprites[layerId];

        // Setup the persistent sprite if it does not exist or resolution has changed
        if (sprite?.width !== width || sprite.height !== height) {
            if (sprite) sprite.destroy(true);

            // The texture keeps its own copy of the pixels, decoupled from the engine's buffer
            const RegionUploadResource = getRegionUploadResource(PIXI);
            const resource = new RegionUploadResource(new Uint8Array(pixelBuffer.length), { width, height });
            resource.write(pixelBuffer);
            const baseTexture = new PIXI.BaseTexture(resource);
            const texture = new PIXI.Texture(baseTexture);

            sprite = new PIXI.Sprite(texture);
            this.layerSprites[layerId] = sprite;

            targetLayer.removeChildren();
            targetLayer.addChild(sprite);
        } else {
            // Strictly mutate the underlying buffer and notify the GPU
            const baseTexture = sprite.texture.baseTexture;
            baseTexture.resource.write(pixelBuffer, bounds);
            baseTexture.update();
        }

        if (!this.hasGeneratedMap) {
            this.resetCamera();
            this.hasGeneratedMap = true;
        }
    }

    /**
     * Sends the terrain's images (see TerrainShading) to the GPU and draws them on the terrain
     * layer. As with renderPixelBuffer, `bounds` limits the upload to the rows that changed.
     *
     * @param {{surface: Uint8Array, underwater: Uint8Array, aux: Uint8Array, rivers: Uint8Array}} buffers - RGBA images of the whole map.
     * @param {number} width - Map width in pixels.
     * @param {number} height - Map height in pixels.
     * @param {object|null} bounds - The pixels that changed since the last call.
     */
    renderTerrain(buffers, width, height, bounds = null) {
        if (this.#destroyed) return;

        this.mapWidth = width;
        this.mapHeight = height;
        this.#updateGlobalMask();

        if (this.terrainCompositor.update(buffers, width, height, bounds)) {
            this.layers.terrain.removeChildren();
            this.layers.terrain.addChild(this.terrainCompositor.displayObject);
        }

        if (!this.hasGeneratedMap) {
            this.resetCamera();
            this.hasGeneratedMap = true;
        }
    }

    /**
     * Changes how the terrain is drawn (see TerrainCompositor.setSettings): the layer switches,
     * biome opacity, relief strength and water settings. Nothing is repainted.
     * @param {object} changes
     */
    setTerrainSettings(changes) {
        this.terrainCompositor.setSettings(changes);
    }

    /**
     * Keeps the terrain as it is drawn now (the Surface map's) as a picture beneath the Aerial map's
     * sea of cloud (Layers 4), so the Aerial map's terrain can be drawn by the terrain layer in its
     * place and the surface still shows below it (Show the surface). At most the GPU's largest
     * texture across, scaled back up to the map's size.
     */
    snapshotBelow() {
        if (this.#destroyed || !this.terrainCompositor.displayObject || !this.mapWidth || !this.mapHeight) return;
        const gl = this.app.renderer.gl;
        const limit = Math.min(gl ? Number(gl.getParameter(gl.MAX_TEXTURE_SIZE)) : MIN_GUARANTEED_TEXTURE_SIZE, BELOW_MAX_SIZE);
        const factor = Math.min(1, limit / Math.max(this.mapWidth, this.mapHeight));
        const width = Math.max(1, Math.round(this.mapWidth * factor));
        const height = Math.max(1, Math.round(this.mapHeight * factor));
        const terrain = this.layers.terrain;
        const shown = { renderable: terrain.renderable, alpha: terrain.alpha, visible: terrain.visible };
        const texture = PIXI.RenderTexture.create({ width, height, resolution: 1 });
        try {
            Object.assign(terrain, { renderable: true, alpha: 1, visible: true });
            this.app.renderer.render(terrain, { renderTexture: texture, clear: true, transform: new PIXI.Matrix(factor, 0, 0, factor, 0, 0) });
        } finally {
            Object.assign(terrain, shown);
        }
        this.#below?.destroy(true);
        this.#below = new PIXI.Sprite(texture);
        this.#below.scale.set(1 / factor);
        this.layers.below.removeChildren();
        this.layers.below.addChild(this.#below);
    }

    /** The picture of the surface beneath the Aerial map (see snapshotBelow), or null. */
    #below = null;

    /**
     * Shows the Aerial map's sea of cloud (Layers 4), or takes it away (null): the terrain's sea
     * drawn as cloud, and with Show the surface the Surface map as last drawn beneath it, showing
     * through the cloud at Show the surface's opacity.
     * @param {{surface: boolean, opacity: number}|null} sky
     */
    showSky(sky) {
        this.skyShown = !!sky;
        this.layers.below.visible = !!sky?.surface && !!this.#below;
        this.terrainCompositor.setSettings({ cloud: !!sky, cloudAlpha: sky?.surface ? Math.max(0, Math.min(1, 1 - sky.opacity)) : 1 });
    }

    /**
     * Renders interactive feature pins (like Springs and Blockers), and, while editing, the
     * procedural springs placed on the current terrain (see RiverSources) as rings, so they can
     * be moved or removed like the user's own.
     */
    renderFeaturePins(mapPins, isFeatureEdit, proceduralSprings = []) {
        if (!this.featurePinGraphics) return;

        this.featurePinGraphics.clear();
        this.featurePinGraphics.removeChildren().forEach((c) => c.destroy({ children: true }));

        if (mapPins && mapPins.length > 0) {
            this.#drawMapPins(mapPins, isFeatureEdit);
        }
        if (isFeatureEdit) this.#drawProceduralSprings(proceduralSprings);
    }

    /** Draws the procedural springs as rings, each a target that can be dragged or removed. */
    #drawProceduralSprings(springs) {
        const style = FILRODENSWMB.DISPLAY.PROCEDURAL_SPRING;
        const radius = FILRODENSWMB.DISPLAY.PIN_RADIUS;
        const scale = this.stage.scale.x || 1;
        for (const spring of springs) {
            const x = spring.x + 0.5;
            const y = spring.y + 0.5;
            this.featurePinGraphics.lineStyle({ width: style.LINE_WIDTH / scale, color: style.COLOUR, alpha: style.ALPHA });
            this.featurePinGraphics.drawCircle(x, y, radius);
            this.interactiveTargets.push({ target: spring, x, y, radius: Math.max(radius, style.HIT_RADIUS), entityType: "proceduralSpring", entityId: spring.id });
        }
        this.featurePinGraphics.lineStyle(0);
    }

    /**
     * Renders Vector Pins directly from the POI array using a flattened colour map.
     */
    #drawMapPins(mapPins, isFeatureEdit) {
        this.featurePinGraphics.lineStyle(0);

        // Dictionary to completely eliminate if/else cognitive complexity
        const pinColors = {
            spring: 0xff0000, // Semi-transparent Red
            block_spring: 0x000000, // Semi-transparent Black
        };

        for (const pin of mapPins) {
            // Rule: Springs and Blockers only render when editing Hydrology
            if (!isFeatureEdit && (pin.type === "spring" || pin.type === "block_spring")) {
                continue;
            }

            const hexColor = pinColors[pin.type];

            if (hexColor !== undefined) {
                const radius = pin.radius || FILRODENSWMB.DISPLAY.PIN_RADIUS;
                this.featurePinGraphics.beginFill(hexColor, FILRODENSWMB.DISPLAY.PIN_ALPHA);
                this.featurePinGraphics.drawCircle(pin.x, pin.y, radius);
                this.featurePinGraphics.endFill();

                if (isFeatureEdit) {
                    this.interactiveTargets.push({ target: pin, x: pin.x, y: pin.y, radius: Math.max(radius, 10), entityType: "pin", entityId: pin.id });
                }
            }
        }
    }

    /**
     * Toggles the visibility of a specific layer in the WebGL scene graph.
     */
    toggleLayer(layerId, isVisible) {
        const targetLayer = this.layers[layerId];
        if (targetLayer) {
            targetLayer.visible = isVisible;
        }
    }

    /**
     * Extracts precise X/Y integer array coordinates from a screen click.
     */
    #getMapCoordinates(event, canvasElement) {
        const rect = canvasElement.getBoundingClientRect();
        const mouseX = event.clientX - rect.left;
        const mouseY = event.clientY - rect.top;

        // Reverse the WebGL scale and translation offsets
        const localX = (mouseX - this.stage.x) / this.stage.scale.x;
        const localY = (mouseY - this.stage.y) / this.stage.scale.y;

        return {
            x: Math.floor(localX),
            y: Math.floor(localY),
        };
    }

    setEditMode(isActive) {
        this.isEditMode = isActive;
        const canvasElement = this.app.canvas ?? this.app.view;
        canvasElement.style.cursor = isActive ? "crosshair" : "default";

        // Reveal/hide the buffer area immediately on toggle, rather than waiting for the next
        // render pass to catch up with the new mode.
        this.#updateGlobalMask();
    }

    /**
     * Sets the opacity of the biomes over the ground (a terrain shader setting).
     */
    setBiomeOpacity(alphaValue) {
        this.setTerrainSettings({ biomeAlpha: alphaValue });
    }

    /**
     * Draws a crisp, low-opacity PIXI overlay of standard VTT grid patterns.
     * Utilises a geometric boundary mask to allow edge-hex completion without bleed.
     */
    drawGrid(type, size, isVisible) {
        this.gridLayer.clear();

        // Clean up the mask layout if the grid is hidden or disabled
        if (this.gridMask) {
            this.gridMask.clear();
            this.gridLayer.mask = null;
        }

        if (!isVisible || type === "none") return;

        this.#maskGridToMap();

        // Configure the drawing line styles
        this.gridLayer.lineStyle(1, 0xffffff, FILRODENSWMB.DISPLAY.GRID_ALPHA);

        const cellSize = Math.max(FILRODENSWMB.LIMITS.MIN_GRID_SIZE, Number(size));
        if (type === "square") this.#drawSquareGrid(cellSize);
        else if (type === "hexR" || type === "hexC") this.#drawHexGrid(cellSize, type === "hexR");
    }

    /**
     * Clips the grid layer to the map, so hexes drawn past the edges (see #drawHexGrid) are cut
     * off cleanly at the map's border. The mask is created the first time and reused after.
     */
    #maskGridToMap() {
        if (!this.gridMask) {
            this.gridMask = new PIXI.Graphics();
            this.stage.addChild(this.gridMask);
        }

        this.gridMask.beginFill(0xffffff);
        this.gridMask.drawRect(0, 0, this.mapWidth, this.mapHeight);
        this.gridMask.endFill();
        this.gridLayer.mask = this.gridMask;
    }

    /** Draws square grid lines every `cellSize` map pixels, starting at the map's top-left corner. */
    #drawSquareGrid(cellSize) {
        for (let x = 0; x <= this.mapWidth; x += cellSize) {
            this.gridLayer.moveTo(x, 0).lineTo(x, this.mapHeight);
        }
        for (let y = 0; y <= this.mapHeight; y += cellSize) {
            this.gridLayer.moveTo(0, y).lineTo(this.mapWidth, y);
        }
    }

    /**
     * Draws a hex grid whose hexes are `cellSize` map pixels across their flat sides. Row grids
     * (`isRow`) have pointy-topped hexes in rows, every other row shifted by half a hex; column
     * grids have flat-topped hexes in columns, every other column shifted.
     *
     * Hexes start one column and one row before the map and run one hex past its far edges, so
     * the partial hexes along every edge are drawn complete and then clipped by the grid mask
     * (see #maskGridToMap), rather than left open.
     */
    #drawHexGrid(cellSize, isRow) {
        const radius = cellSize / Math.sqrt(3);
        const spacing = {
            x: isRow ? cellSize : radius * HEX_STAGGERED_SPACING,
            y: isRow ? radius * HEX_STAGGERED_SPACING : cellSize,
        };

        for (let col = -1; col * spacing.x < this.mapWidth + cellSize; col++) {
            for (let row = -1; row * spacing.y < this.mapHeight + cellSize; row++) {
                const centre = StudioCanvas.#hexCentre(col, row, spacing, cellSize, isRow);
                this.#drawHexagon(centre, radius, isRow);
            }
        }
    }

    /** The centre of the hex at `col`, `row`: every odd row (row grids) or odd column (column grids) is shifted by half a hex. */
    static #hexCentre(col, row, spacing, cellSize, isRow) {
        if (isRow) {
            const offset = row % 2 === 0 ? 0 : cellSize / 2;
            return { x: col * spacing.x + offset, y: row * spacing.y };
        }

        const offset = col % 2 === 0 ? 0 : cellSize / 2;
        return { x: col * spacing.x, y: row * spacing.y + offset };
    }

    /** Draws one hexagon's outline through its six corners, turned so row grids' hexes are pointy-topped. */
    #drawHexagon(centre, radius, isRow) {
        for (let i = 0; i < HEX_CORNERS; i++) {
            const angleDeg = HEX_CORNER_ANGLE_DEG * i - (isRow ? POINTY_TOP_TURN_DEG : 0);
            const angleRad = (Math.PI / 180) * angleDeg;
            const px = centre.x + radius * Math.cos(angleRad);
            const py = centre.y + radius * Math.sin(angleRad);

            if (i === 0) this.gridLayer.moveTo(px, py);
            else this.gridLayer.lineTo(px, py);
        }
        this.gridLayer.closePath();
    }

    /**
     * The height of the smallest name drawn now, in map pixels (null when none is): what the PNG
     * export's recommended scale is worked out from (see ExportScale). A name with no room, drawn
     * faintly while labels are edited, does not count.
     * @returns {number|null}
     */
    smallestLabelPx() {
        // Another map drawn over the Surface map (the Geology map, an Underground map) leaves out its
        // names, so the map in view has none to read (Ken, 2026-12-04): its own will count here
        if (!this.layers.labels.renderable) return null;
        let smallest = null;
        for (const child of this.layers.labels.children) {
            if (!(child instanceof PIXI.Text) || !child.visible || child.alpha < 1) continue;
            const size = Number(child.style?.fontSize);
            if (size > 0 && (smallest === null || size < smallest)) smallest = size;
        }
        return smallest;
    }

    /**
     * Draws the stage for an export at a scale (see ExportScale), onto one canvas of the map's
     * size times the scale: in tiles of at most EXPORT_PNG.TILE_PX (and the graphics card's
     * texture limit), with every name and other text redrawn at the scale so it is sharp rather
     * than enlarged. The terrain is enlarged from the map's own resolution. The PNG export and
     * both scene images are drawn here, so they are always made the same way. The camera and the
     * texts' resolutions are put back afterwards, whatever happens.
     * @param {number} scale - 1 draws the map at its own size.
     * @returns {HTMLCanvasElement}
     */
    #renderForExport(scale, samples = null) {
        const factor = Number(scale) > 0 ? scale : 1;
        const origX = this.stage.position.x;
        const origY = this.stage.position.y;
        const origScaleX = this.stage.scale.x;
        const origScaleY = this.stage.scale.y;
        const texts = this.#raiseTextResolution(factor);
        try {
            const width = Math.round(this.mapWidth * factor);
            const height = Math.round(this.mapHeight * factor);

            this.stage.scale.set(factor);
            // Sample tiles only (for an estimate of the file's size): each drawn on its own canvas
            if (samples) {
                return samples.map((tile) => {
                    const renderTexture = PIXI.RenderTexture.create({ width: tile.width, height: tile.height, resolution: 1 });
                    this.stage.position.set(-tile.x, -tile.y);
                    this.app.renderer.render(this.stage, { renderTexture });
                    const canvas = this.app.renderer.extract.canvas(renderTexture);
                    renderTexture.destroy(true);
                    return canvas;
                });
            }
            const output = document.createElement("canvas");
            output.width = width;
            output.height = height;
            const context = output.getContext("2d");
            for (const tile of ExportScale.tiles(width, height, this.#exportTileLimit())) {
                const renderTexture = PIXI.RenderTexture.create({ width: tile.width, height: tile.height, resolution: 1 });
                this.stage.position.set(-tile.x, -tile.y);
                this.app.renderer.render(this.stage, { renderTexture });
                context.drawImage(this.app.renderer.extract.canvas(renderTexture), tile.x, tile.y);
                renderTexture.destroy(true);
            }
            return output;
        } finally {
            this.stage.position.set(origX, origY);
            this.stage.scale.set(origScaleX, origScaleY);
            this.#restoreTextResolution(texts);
        }
    }

    /**
     * Text is drawn into its own texture at its resolution: raised to an export's scale, names
     * are drawn afresh at the size they take in the image. Returns what to put back.
     */
    #raiseTextResolution(factor) {
        const texts = [];
        this.stage.children.forEach(function collect(child) {
            if (child instanceof PIXI.Text) {
                texts.push({ text: child, resolution: child.resolution, auto: child._autoResolution });
                child.resolution = Math.max(child.resolution, factor);
            }
            child.children?.forEach(collect);
        });
        return texts;
    }

    #restoreTextResolution(texts) {
        for (const { text, resolution, auto } of texts) {
            if (text.destroyed) continue;
            text.resolution = resolution;
            // PIXI's own flag: the text follows the screen's pixel ratio again
            text._autoResolution = auto;
        }
    }

    /**
     * A small picture of the map for its card in Worlds (S0 step 3b): drawn as an export draws it,
     * at the scale that makes its long side `side` pixels, written by MapThumbnail as every map's
     * is (FA4b). Null when the map cannot be drawn.
     * @param {number} [side=THUMBNAIL_SIDE]
     * @returns {string|null} A data URL.
     */
    thumbnail(side = THUMBNAIL_SIDE) {
        try {
            if (!(Math.max(this.mapWidth, this.mapHeight) > 0)) return null;
            const canvas = this.#withoutWorkingAids(() => this.#renderForExport(MapThumbnail.scale(this.mapWidth, this.mapHeight, side)));
            return MapThumbnail.encode(canvas);
        } catch (error) {
            console.warn("FWMB | The map's thumbnail could not be drawn:", error);
            return null;
        }
    }

    /** The largest tile an export draws at once: EXPORT_PNG.TILE_PX, or less if the graphics card's textures are smaller. */
    exportTileLimit() {
        return this.#exportTileLimit();
    }

    #exportTileLimit() {
        return Math.min(FILRODENSWMB.EXPORT_PNG.TILE_PX, this.maxTextureSize());
    }

    /**
     * The largest texture side this graphics card takes (MIN_GUARANTEED_TEXTURE_SIZE when it
     * cannot be read). A scene's background must fit it to be shown, so the scene export offers
     * no scale beyond it (see ExportArea.plan).
     * @returns {number}
     */
    maxTextureSize() {
        const gl = this.app?.renderer?.gl;
        const size = gl ? Number(gl.getParameter(gl.MAX_TEXTURE_SIZE)) : 0;
        return size > 0 ? size : MIN_GUARANTEED_TEXTURE_SIZE;
    }

    /**
     * Draws an area of the map for the export dialogue (S0 step 7; see ExportDialog) at a scale,
     * as #renderForExport draws, but **one tile a frame**, so the studio keeps drawing between
     * tiles and Cancel is heard: `onTile(n)` before tile n is drawn (and with the count once all
     * are), and the drawing stops between tiles once `signal` is aborted (resolving with null).
     * The camera and the hidden layers are put back after every tile, so the screen goes on
     * showing the map as it was; names keep their raised resolution until the last tile. The
     * reference image and the land masks' outlines are working aids, never exported.
     * @param {{x: number, y: number, width: number, height: number}} area - In map pixels.
     * @param {number} scale
     * A scene's images (S0 step 7b) are drawn the same way with a `pass`: "player" without the
     * grid (which Foundry draws), "gm" with only what players must not see (no terrain, contours,
     * thematic layers, rivers and faults, grid or cartography). With `surface`, the Surface map is
     * drawn as a settlement report's inset shows it, whose pin is on the Surface map: even while
     * the Geology map is shown (shown again once it is drawn), and without the thematic view, the
     * trade lines or Travel's day bands, which the report's legend doesn't key; Show and
     * Visibility are as the map controls set them. With `inset` (L-under c), the map in view (an
     * Underground or the Aerial map, for a report's inset of a settlement on it) is drawn the same
     * way, without the thematic view, the trade lines or Travel's day bands.
     * @param {{onTile?: (done: number) => void, signal?: AbortSignal, pass?: "player"|"gm"|null, surface?: boolean, inset?: boolean}} [options]
     * @returns {Promise<HTMLCanvasElement|null>}
     */
    async drawExport(area, scale, { onTile = null, signal = null, pass = null, surface = false, inset = false } = {}) {
        const factor = Number(scale) > 0 ? scale : 1;
        const left = Math.round(area.x * factor);
        const top = Math.round(area.y * factor);
        const width = Math.max(1, Math.round(area.width * factor));
        const height = Math.max(1, Math.round(area.height * factor));
        const tiles = ExportScale.tiles(width, height, this.#exportTileLimit());
        const output = document.createElement("canvas");
        output.width = width;
        output.height = height;
        const context = output.getContext("2d");
        const texts = this.#raiseTextResolution(factor);
        // The Surface map asked for while the Geology map is shown (a settlement report's inset):
        // the Geology map put away for the drawing, and shown again after it
        const shownGeology = this.#geology;
        if (surface && shownGeology) this.showGeology(null);
        // So is an Underground map shown (Sub B2a2b2b2)
        const shownUnderground = this.#underground;
        if (surface && shownUnderground) this.showUnderground(null);
        // The routes at their full strength, which the trade lines fade while they show (see TradeFlowLayer)
        const routeAlpha = this.routeGraphics?.alpha ?? 1;
        const keyless = surface || inset;
        if (keyless && this.routeGraphics) this.routeGraphics.alpha = 1;
        // The Geology map is drawn with its sea, the surface beneath as Show has it, its deposits at
        // their size and thinning at 1× (scaled with the export, as the names are)
        const geology = this.#geology;
        if (geology) {
            this.#exportingGeology = true;
            this.showGeology(geology);
        }
        try {
            for (const [index, tile] of tiles.entries()) {
                onTile?.(index);
                // A frame between tiles: the studio draws, and Cancel can be pressed
                await new Promise((resolve) => requestAnimationFrame(() => resolve()));
                if (signal?.aborted || this.app?.renderer == null) return null;
                // The cartography layer holds a layer map's own while one is in view (FA4d), not the Surface map's
                const hidden = [...this.#exportHidden(pass, keyless), ...(surface && (shownGeology || shownUnderground) ? [this.layers.cartography] : [])];
                const visibility = hidden.map((layer) => layer.visible);
                const camera = { x: this.stage.position.x, y: this.stage.position.y, scaleX: this.stage.scale.x, scaleY: this.stage.scale.y };
                const renderTexture = PIXI.RenderTexture.create({ width: tile.width, height: tile.height, resolution: 1 });
                try {
                    for (const layer of hidden) layer.visible = false;
                    this.stage.scale.set(factor);
                    this.stage.position.set(-(left + tile.x), -(top + tile.y));
                    this.app.renderer.render(this.stage, { renderTexture });
                    context.drawImage(this.app.renderer.extract.canvas(renderTexture), tile.x, tile.y);
                } finally {
                    renderTexture.destroy(true);
                    this.stage.position.set(camera.x, camera.y);
                    this.stage.scale.set(camera.scaleX, camera.scaleY);
                    hidden.forEach((layer, i) => {
                        layer.visible = visibility[i];
                    });
                }
            }
            onTile?.(tiles.length);
            return output;
        } finally {
            this.#restoreTextResolution(texts);
            if (this.#exportingGeology) {
                this.#exportingGeology = false;
                this.showGeology(this.#geology);
            }
            if (surface && shownGeology) this.showGeology(shownGeology);
            if (surface && shownUnderground) this.showUnderground(shownUnderground);
            if (keyless && this.routeGraphics) this.routeGraphics.alpha = routeAlpha;
        }
    }

    /**
     * The working aids, which no picture of the map shows (an export, its preview and estimate, a
     * thumbnail): the reference image, the land masks' outlines, the crop, the Regions and Routes
     * tools' overlays, the homelands' markers and the brush's cursor. (The crop was drawn into the
     * thumbnail of a regional world opened from Cut regional world…, over its own map; Ken,
     * 2026-11-25.)
     */
    #workingAids() {
        // The surface shown beneath the Geology map or an Underground map is exported as shown, at
        // its opacity (Ken, 2026-12-04): its Show the surface decides, as the map controls decide exports
        return [this.layers.reference, this.layers.landMasks, this.cropGraphics, ...this.regionOverlays.displayObjects, ...this.routeOverlays.displayObjects, ...this.homelandMarkers.displayObjects, ...this.inspectOverlay.displayObjects, this.linkRing, this.brushCursor].filter(Boolean);
    }

    /** Draws with the working aids hidden (see #workingAids), and puts them back. */
    #withoutWorkingAids(draw, more = []) {
        const hidden = [...this.#workingAids(), ...more];
        const visibility = hidden.map((layer) => layer.visible);
        try {
            for (const layer of hidden) layer.visible = false;
            return draw();
        } finally {
            hidden.forEach((layer, index) => {
                layer.visible = visibility[index];
            });
        }
    }

    /**
     * The layers an export hides: the working aids always, for a scene pass what that pass leaves
     * out, and for the Surface map drawn as context (`surface`, a settlement report's inset) the
     * overlays whose key the report doesn't hold: the thematic view, the trade lines and Travel's
     * day bands.
     */
    #exportHidden(pass, surface = false) {
        const hidden = this.#workingAids();
        // A settlement report's inset of the Surface map holds no key for links either (Sub B2b3)
        if (surface) hidden.push(this.layers.thematic, this.layers.trade, this.layers.travel, this.linkContainer);
        if (pass) hidden.push(this.gridLayer);
        if (pass === "gm") {
            // The GM overlay holds only what players must not see; a thematic layer is in the
            // player image already, as are the surface beneath the Aerial map and an Underground
            // map's rock, caverns and dark water (its GM-only tunnels are drawn)
            const { below, terrain, contours, thematic, trade, travel, features, cartography } = this.layers;
            hidden.push(below, terrain, contours, thematic, trade, travel, features, cartography, ...this.undergroundLayer.ground);
        }
        return hidden;
    }

    /**
     * The map as it shows now, its longest side `side` pixels (never larger than the map): the
     * export dialogue's preview, drawn as an export is, the working aids hidden.
     * @param {number} side
     * @returns {HTMLCanvasElement|null}
     */
    exportPreview(side) {
        const longest = Math.max(this.mapWidth, this.mapHeight);
        if (!(longest > 0)) return null;
        return this.#withoutWorkingAids(() => this.#renderForExport(Math.min(1, side / longest)));
    }

    /** What is on screen now, in map pixels (it may reach past the map). */
    viewRect() {
        const zoom = this.stage.scale.x || 1;
        return { x: -this.stage.position.x / zoom, y: -this.stage.position.y / zoom, width: this.app.screen.width / zoom, height: this.app.screen.height / zoom };
    }

    /**
     * The Catmull-Rom curve through a line's points (see CatmullRom), as its terrain follows it:
     * the uniform curve before terrain revision 3, the centripetal one from it on. Samples closer
     * than 0.1 px to the one before are dropped. Two points make a straight line.
     */
    #getSplinePoints(points, resolution = 20, centripetal = false) {
        if (!points || points.length < 2) return points;
        if (points.length === 2) return points;
        return CatmullRom.open(points, { centripetal, resolution, dedupe: 0.1 }).map((p) => ({ x: p.x, y: p.y }));
    }

    /**
     * Safety router to clear the spatial node cache before a render pass.
     */
    clearInteractiveTargets() {
        this.interactiveTargets = [];
    }

    /**
     * Renders vector routes and POI pins to the infrastructure layer.
     * @param {object} [options]
     * @param {boolean} [options.drawRoutes=true] - False keeps the routes as last drawn (a pin being
     *   dragged moves no route; PF: drawing thousands of routes again at every move, and PIXI
     *   building their lines again for the next frame, froze the drag).
     */
    renderInfrastructure(pins = [], routes = [], isEditMode = false, meshSession = null, { drawRoutes = true } = {}) {
        // Clone and sort the routes by thickness so major highways always draw on top
        const sortedRoutes = drawRoutes ? [...routes].sort((a, b) => a.thickness - b.thickness) : [];

        if (drawRoutes) this.routeGraphics.clear();
        // Pin icons come from PIXI's shared texture cache (Texture.from), so the sprites are
        // destroyed without their textures. Destroying the texture as well would force the next
        // redraw to load and rasterise every icon again, creating fresh GPU textures each time.
        this.pinContainer.removeChildren().forEach((c) => c.destroy());
        this.layers.mines.removeChildren().forEach((c) => c.destroy());
        this.nodeContainer.removeChildren().forEach((c) => c.destroy(true));

        // 1. Render Routes (Bottom Layer), from their legs on the display mesh (see #drawMeshRoute),
        // with the stretches several visible routes share drawn once (see MeshSession.routeDrawLines)
        if (drawRoutes && meshSession) {
            const visible = sortedRoutes.filter((route) => this.#isVisibleInCurrentPass(route.visibility, "all", false));
            const lines = meshSession.routeDrawLines(visible);
            for (const route of visible) for (const flat of lines.get(route.id) ?? []) this.#drawMeshRoute(route, flat);
        }

        // 2. Render Pins (Top Layer)
        const resScale = this.#symbolSizeScale();

        pins.forEach((pin) => {
            if (!this.#isVisibleInCurrentPass(pin.visibility, "all", false)) return;

            // Icon paths are stored as the host names them (a built-in icon by its module path);
            // the host turns them into a URL the page can load (see platform.assets)
            const texturePath = platform.assets.url(resolvePinIconPath(pin.icon));
            const sprite = new PIXI.Sprite(CanvasTexture.of(PIXI, texturePath));

            // Apply multiplicative tinting (defaults to white if missing)
            if (pin.color) {
                sprite.tint = ColorMath.hexToPackedInt(pin.color);
            }

            // Apply resolution scaling * user override scale
            const { PIN_PX, UNIT } = FILRODENSWMB.SYMBOLS;
            const size = PIN_PX * UNIT * resScale * (pin.scale || FILRODENSWMB.PINS.DEFAULT_SCALE);
            sprite.width = size;
            sprite.height = size;

            sprite.anchor.set(0.5);
            sprite.x = pin.x;
            sprite.y = pin.y;

            if (isEditMode) {
                // The hit radius must expand to match the new size
                // isIconPin: a map pin with an icon, which can be resized with the wheel while held
                // (see #transformHeldItem), unlike the Terrain Features tool's river source pins
                this.interactiveTargets.push({ target: pin, x: pin.x, y: pin.y, radius: sprite.width / 2, entityType: "pin", entityId: pin.id, isIconPin: true });
            }

            this.pinContainer.addChild(sprite);
            if (this.mineMarkFor?.(pin)) this.#drawMineMark(pin, size);
        });
    }

    /**
     * Show › Mines' mark (U-surface): Pinhead's mineshaft, MINE_MARK of the pin's size, at its lower
     * right, so it scales with the pin and the map's symbol size.
     */
    #drawMineMark(pin, size) {
        const mark = new PIXI.Sprite(CanvasTexture.of(PIXI, platform.assets.url(resolvePinIconPath(MINE_MARK.ICON))));
        mark.width = size * MINE_MARK.SIZE;
        mark.height = size * MINE_MARK.SIZE;
        mark.anchor.set(0.5);
        mark.x = pin.x + size * MINE_MARK.OFFSET;
        mark.y = pin.y + size * MINE_MARK.OFFSET;
        if (pin.color) mark.tint = ColorMath.hexToPackedInt(pin.color);
        this.layers.mines.addChild(mark);
    }

    /**
     * Draws one line of a route (the whole route, or a stretch no higher route draws): through its
     * cells' sites, corner cut when the route is smoothed, with a black outline one pixel wider
     * underneath unless the route turns its outline off.
     * @param {object} route
     * @param {Float64Array} flat - The line, flat [x0, y0, ...].
     */
    #drawMeshRoute(route, flat) {
        if (flat.length < 4) return;

        const points = [];
        for (let i = 0; i < flat.length; i += 2) points.push({ x: flat[i], y: flat[i + 1] });
        const lineStyle = (width, color) => ({ width, color, alpha: 1, cap: PIXI.LINE_CAP.ROUND, join: PIXI.LINE_JOIN.ROUND });

        if (route.outline !== false) {
            this.routeGraphics.lineStyle(lineStyle(route.thickness + 1, 0x000000));
            this.#drawVectorPath(this.routeGraphics, points, route.style, route.thickness);
        }
        this.routeGraphics.lineStyle(lineStyle(route.thickness, ColorMath.hexToPackedInt(route.color)));
        this.#drawVectorPath(this.routeGraphics, points, route.style, route.thickness);
    }

    /**
     * The Scene tool's edit overlay for a Guided map's land masks (FA4c 3.4; see MaskTool and
     * PolygonEditOverlay), over the masks; null clears it.
     */
    drawMaskEdit(edit) {
        if (!this.#maskEdit) {
            const graphics = new PIXI.Graphics();
            this.layers.landMasks.addChild(graphics);
            this.#maskEdit = new PolygonEditOverlay(PIXI, graphics);
            this.#maskEdit.setScale(this.stage.scale.x);
        }
        this.#maskEdit.draw(edit);
    }

    /** The land masks' edit overlay (see drawMaskEdit), made when first drawn. */
    #maskEdit = null;

    /**
     * The land masks of a Guided map, each a closed outline filled in its operation's colour, the
     * chosen one (activeMaskId) brighter. Since FA4c they are edited by the Scene tool's pointer
     * (MaskTool), which draws its own handles: `isEditMode` is kept for the call's shape only.
     */
    renderLandMasks(masks = [], _isEditMode = false, activeMaskId = null, isVisible = true) {
        if (!this.landMaskGraphics) {
            this.landMaskGraphics = new PIXI.Graphics();
            this.layers.landMasks.addChild(this.landMaskGraphics);
        }

        const g = this.landMaskGraphics;
        g.clear();
        g.removeChildren().forEach((c) => c.destroy({ children: true }));

        if (!isVisible || !masks || masks.length === 0) return;

        for (const mask of masks) {
            if (!mask.points || mask.points.length === 0) continue;

            const isActive = mask.id === activeMaskId;
            const isSubtract = mask.operation === "subtract";
            // A Coast only mask shapes no land: a dashed outline in its own colour
            const isCoastOnly = mask.operation === "settings";

            // Green for Add Land, Red for Subtract Land (Add Ocean), amber for Coast only. The same
            // hex values drive the swatch on the Land Masks list, so the two stay in step.
            const { ADD, SUBTRACT, COAST } = FILRODENSWMB.DISPLAY.LAND_MASK_COLORS;
            const baseColor = ColorMath.hexToPackedInt(isCoastOnly ? COAST : isSubtract ? SUBTRACT : ADD);
            // A mask is always finished (one being drawn is MaskTool's draft, not yet a mask)
            const isClosed = mask.points.length >= FILRODENSWMB.LIMITS.MIN_POLYGON_VERTICES;

            g.lineStyle(isCoastOnly ? 0 : 2, baseColor, isActive ? 0.9 : 0.4);
            g.beginFill(baseColor, isCoastOnly ? (isActive ? 0.15 : 0.05) : isActive ? 0.3 : 0.1);

            g.moveTo(mask.points[0].x, mask.points[0].y);
            for (let i = 1; i < mask.points.length; i++) {
                g.lineTo(mask.points[i].x, mask.points[i].y);
            }

            if (isClosed) {
                g.closePath();
            }
            g.endFill();

            if (isCoastOnly) {
                g.lineStyle(2, baseColor, isActive ? 0.9 : 0.6);
                this.#drawVectorPath(g, mask.points, "dashed", 3, isClosed);
            }
        }
    }

    /**
     * Draws the map's region levels from its mesh session (see RegionLevelLayers), with the
     * visibility rules of the current render pass. Without a session (while a map is still being
     * opened) nothing is drawn.
     *
     * @param {import("../mesh/MeshSession.js").MeshSession|null} meshSession
     * @param {{focusLevelId?: string|null, fills?: boolean}} [options] - fills: false draws the
     *     levels as borders alone (the Regions menu's Fills).
     */
    renderRegionLevels(meshSession, { focusLevelId = null, fills = true } = {}) {
        const resScale = Math.max(this.mapWidth, this.mapHeight) / FILRODENSWMB.LIMITS.BASELINE_DIMENSION;
        this.regionLevels.render(meshSession, {
            isVisible: (visibility, parentVisibility, isContainer) => this.#isVisibleInCurrentPass(visibility, parentVisibility, isContainer),
            showsLevel: this.#showsLevel,
            resScale,
            focusLevelId,
            fills,
        });
    }

    /**
     * Draws the shown thematic layer (see ThematicLayer), or nothing. The layer's GPU objects are
     * kept while the map's mesh is the same and replaced with it, since they are sized to its
     * cells and read its cell-id texture. A map larger than the GPU's largest texture has no
     * cell-id texture, and no thematic layer either, as it has no region fills.
     *
     * @param {import("../mesh/MeshSession.js").MeshSession|null} meshSession
     * @param {{values: Uint8Array, lookup: Uint8Array, opacity: number}|null} display - The layer
     *     to show (see ThematicView), or null for none.
     */
    renderThematic(meshSession, display) {
        const mesh = meshSession?.mesh ?? null;
        const cellIdTexture = display && mesh ? this.regionLevels.cellIdTextureFor(mesh) : null;
        if (!cellIdTexture) {
            this.layers.thematic.visible = false;
            return;
        }
        if (this.#thematic?.mesh !== mesh || this.#thematic.cellIdTexture !== cellIdTexture) {
            this.#dropThematic();
            // An Underground map's views read no land mask (its rock and water are the run's), as its realms (B3c)
            const layer = new ThematicLayer(PIXI, { width: mesh.width, height: mesh.height, cellCount: mesh.cellCount, cellIdTexture, auxProvider: () => (this.#underground ? null : this.terrainCompositor.auxTexture) });
            this.layers.thematic.addChild(layer.displayObject);
            this.#thematic = { mesh, cellIdTexture, layer };
        }
        this.#thematic.layer.show(display.values, display.lookup, display.opacity);
        this.layers.thematic.visible = true;
    }

    /**
     * Draws the trade lines (see TradeFlowLayer), or none.
     * @param {object[]|null} lines - From ThematicData.tradeLines, or null.
     */
    renderTrade(lines) {
        this.#trade ??= new TradeFlowLayer(PIXI, this.layers.trade, this.routeGraphics);
        this.#trade.show(lines, Math.max(this.mapWidth, this.mapHeight) / FILRODENSWMB.LIMITS.BASELINE_DIMENSION);
    }

    /** The trade layer, made when first drawn (see renderTrade). */
    #trade = null;

    /**
     * Draws the Travel tool's day rings, the way to the pointer and the start (see TravelLayer),
     * or none.
     * @param {object[]|null} rings - From TravelTime.dayRings, or null for none.
     * @param {{points: number[], kinds: string[]}|null} [way]
     * @param {{x: number, y: number}|null} [start]
     */
    renderTravel(rings, way = null, start = null) {
        if (!rings && !this.#travel) return;
        this.#travel ??= new TravelLayer(PIXI, this.layers.travel);
        const resScale = Math.max(this.mapWidth, this.mapHeight) / FILRODENSWMB.LIMITS.BASELINE_DIMENSION;
        this.#travel.showRings(rings, resScale, start);
        this.#travel.showWay(rings ? way : null, resScale);
        this.#travel.showStart(rings ? start : null, resScale);
    }

    /** The Travel tool's layer, made when first drawn (see renderTravel). */
    #travel = null;

    /**
     * Shows the Geology map, or the Surface map again (null). On the Geology map its rock and
     * deposits are drawn over the terrain, which shows faded beneath them (Show the surface, at its
     * opacity) or not at all; the Surface map's own layers drawn over its terrain (names, pins,
     * routes, regions and the rest) are not drawn, and come back as they were on leaving it. They are
     * left out by `renderable`, not `visible`, so the Show menu's own settings for them are kept.
     * Its deposits are drawn as the Visibility filters allow, or, in an export, as its pass does (the
     * players' picture shows none that is GM only), the one chosen ringed.
     * @param {{made: object, show: {surface: boolean, rock: boolean, deposits: boolean, chosen?: string|null}, opacity: number}|null} geology
     */
    showGeology(geology) {
        this.#geology = geology;
        if (geology && this.#underground) {
            this.#underground = null;
            this.layers.underground.visible = false;
            this.undergroundLayer.draw(null);
        }
        this.#coverSurface();
        this.layers.geology.visible = !!geology;
        if (!geology) {
            this.geologyLayer.draw(null);
            return;
        }
        const { terrain } = this.layers;
        terrain.renderable = geology.show.surface;
        terrain.alpha = geology.show.surface ? geology.opacity : 1;
        const isDrawn = (visibility) => this.#isVisibleInCurrentPass(visibility);
        this.geologyLayer.draw({ ...geology.made, width: this.mapWidth, height: this.mapHeight }, { ...geology.show, isDrawn, surface: geology.show.surface, chosen: this.#exportingGeology ? null : geology.show.chosen });
        this.geologyLayer.setScale(this.#exportingGeology ? 1 : this.stage.scale.x);
    }

    /**
     * Shows an Underground map (Sub B2a2), or the Surface map again (null), as the Geology map is
     * shown: its caverns, dark water and tunnels over the terrain, which shows faded beneath them
     * (Show the surface, at its opacity) or not at all, and none of the Surface map's own layers
     * drawn over its terrain. An export draws it as shown, the surface beneath at its opacity when
     * Show the surface is on (Ken, 2026-12-04).
     * @param {{floor: object, network: object, frame: object, surface: boolean, opacity: number, show?: object, tunnels?: object}|null} map
     */
    showUnderground(map) {
        this.#underground = map;
        if (map) this.#geology = null;
        this.#coverSurface();
        this.layers.underground.visible = !!map;
        // Its tunnels by their visibility, as the routes (FA2, 6.2): the Visibility menu's filters
        // while working, an export's pass while it draws
        const filters = `${this.renderPassMode}:${this.viewFilters.all}:${this.viewFilters.gm}:${this.viewFilters.none}`;
        this.undergroundLayer.draw(map ? { ...map, shows: (route) => this.#isVisibleInCurrentPass(route.visibility, "all", false), filters } : null);
        if (!map) return;
        if (!this.#geology) this.geologyLayer.draw(null);
        this.layers.geology.visible = false;
        this.layers.terrain.renderable = map.surface;
        this.layers.terrain.alpha = map.surface ? map.opacity : 1;
    }

    /** The Underground map shown (see showUnderground), or null. */
    #underground = null;

    /** Whether an Underground map is shown. */
    get undergroundShown() {
        return !!this.#underground;
    }

    /**
     * The Surface map's own layers over its terrain left out while another map is shown over it
     * (the Geology map, an Underground map), by `renderable`, not `visible`, so the Show menu's own
     * settings for them are kept; and its terrain as it is, once neither is.
     */
    #coverSurface() {
        const covered = !!this.#geology || !!this.#underground;
        // The cartography layer is the map in view's own (FA4d): a layer map draws its scale bar,
        // border and decorations there (see MapCartography), so it is never covered. An Underground
        // map's regions, pins, roads and labels are its own document's (B3b), drawn on the same
        // layers as the Surface map's, so they are shown over it, as are its run's thematic views
        // and Travel's bands and rings (B3c)
        const { terrain, biomeFallback, contours, thematic, landMasks, features, regions, infrastructure, travel, labels } = this.layers;
        for (const layer of [biomeFallback, contours, landMasks, features]) layer.renderable = !covered;
        const own = !!this.#underground || !covered;
        for (const layer of [regions, infrastructure, labels, thematic, travel]) layer.renderable = own;
        if (!covered) {
            terrain.renderable = true;
            terrain.alpha = 1;
        }
    }

    /** Draws again the part of the Geology map's rock a stroke under way has painted (see GeologyLayer.refreshRock). */
    refreshGeologyRock(bounds) {
        if (this.#geology && bounds) this.geologyLayer.refreshRock(bounds, this.mapWidth);
    }

    /** Draws again the part of an Underground map's floor a biome stroke under way has painted (Sub B2b4). */
    refreshUndergroundFloor(bounds) {
        if (bounds) this.undergroundLayer?.refreshFloor(bounds);
    }

    /** The Geology map shown (see showGeology), or null on the Surface map. */
    #geology = null;
    /** Whether an export is drawing the Geology map (no deposit chosen, its deposits at 1×). */
    #exportingGeology = false;

    /** Whether the Geology map is shown. */
    get geologyShown() {
        return !!this.#geology;
    }

    /** The thematic layer's GPU objects, with the mesh they were made for (see renderThematic). */
    #thematic = null;

    #dropThematic() {
        if (!this.#thematic) return;
        this.layers.thematic.removeChildren();
        this.#thematic.layer.destroy();
        this.#thematic = null;
    }

    /**
     * Frames the viewport to encompass a specific array of coordinates
     * and fires a temporary animated highlight box around the true bounds.
     */
    zoomToFeature(points) {
        if (!points || points.length === 0 || !this.stage) return;

        let minX = Infinity;
        let maxX = -Infinity;
        let minY = Infinity;
        let maxY = -Infinity;

        for (const pt of points) {
            if (pt.x < minX) minX = pt.x;
            if (pt.x > maxX) maxX = pt.x;
            if (pt.y < minY) minY = pt.y;
            if (pt.y > maxY) maxY = pt.y;
        }

        // Separate the true visual dimensions from the padded camera bounding box
        const trueWidth = maxX - minX;
        const trueHeight = maxY - minY;
        const centerX = minX + trueWidth / 2;
        const centerY = minY + trueHeight / 2;

        const zoomWidth = Math.max(trueWidth, FILRODENSWMB.UI.ZOOM.MIN_BOUNDS_SIZE);
        const zoomHeight = Math.max(trueHeight, FILRODENSWMB.UI.ZOOM.MIN_BOUNDS_SIZE);

        // Calculate scale to fit with padding, constrained by maximum zoom limits
        const scaleX = this.app.screen.width / (zoomWidth * FILRODENSWMB.UI.ZOOM.PADDING_FACTOR);
        const scaleY = this.app.screen.height / (zoomHeight * FILRODENSWMB.UI.ZOOM.PADDING_FACTOR);
        const targetScale = Math.min(scaleX, scaleY, FILRODENSWMB.UI.ZOOM.MAX_ZOOM_SCALE);

        // Apply transforms directly to the PIXI stage
        this.stage.scale.set(targetScale);
        this.stage.position.x = this.app.screen.width / 2 - centerX * targetScale;
        this.stage.position.y = this.app.screen.height / 2 - centerY * targetScale;

        // Ensure interactive edit nodes shrink to match the new zoom level
        this.#updateNodeScales();

        // --- Animated Target Highlight ---
        const highlight = new PIXI.Graphics();
        this.#drawHighlightBox(highlight, trueWidth, trueHeight);
        highlight.x = centerX;
        highlight.y = centerY;
        this.stage.addChild(highlight);
        this.#fadeOutHighlight(highlight);
    }

    async updateReferenceImage(path, x, y, scale, alpha) {
        if (!path) {
            this.referenceSprite.texture = PIXI.Texture.EMPTY;
            return;
        }
        const url = platform.assets.url(path);

        try {
            if (!this.referenceSprite.texture.textureCacheIds.includes(url)) {
                const texture = await PIXI.Assets.load(url);
                this.referenceSprite.texture = texture;
            }
        } catch (err) {
            console.error("FWMB | Failed to load reference image:", err);
        }

        this.referenceSprite.x = x;
        this.referenceSprite.y = y;
        this.referenceSprite.scale.set(scale);
        this.referenceSprite.alpha = alpha;
    }

    setReferenceMode(isActive) {
        this.isReferenceMode = isActive;
        const canvasElement = this.app.canvas ?? this.app.view;
        if (isActive) canvasElement.style.cursor = "crosshair";
    }

    /**
     * The brush's outline at the pointer, or hidden.
     *
     * Drawn by the browser as the pointer itself while it fits a pointer's image (Ken, 2026-12-07:
     * the outline drawn on the map trailed a fast pointer, showing only where a quick move started
     * and ended), so it moves with the mouse however fast; the tools' own pointers give way to it
     * (brushCursorCss). A brush too large for that, zoomed in, is drawn on the map as before: its
     * two circles drawn once for a radius and a zoom about the outline's own origin, and only
     * moved as the pointer moves.
     * @param {number|null} x
     * @param {number|null} y
     * @param {number} radius - In map pixels.
     * @param {boolean} isVisible
     */
    updateBrushCursor(x, y, radius, isVisible) {
        const cursor = this.brushCursor;
        if (!isVisible || x === null || y === null) {
            cursor.visible = false;
            this.#brushCss = null;
            return;
        }
        const scale = this.stage.scale.x || 1;
        const css = StudioCanvas.#outlineCursor(radius * scale);
        this.#brushCss = css;
        if (css) {
            cursor.visible = false;
            const canvas = this.app.canvas ?? this.app.view;
            if (canvas && this.#brushCssApplied !== canvas.style.cursor) {
                canvas.style.cursor = css;
                this.#brushCssApplied = canvas.style.cursor;
            }
            return;
        }
        // Each line stays one screen pixel thick whatever the map's zoom, so a new zoom draws it again
        const drawn = this.#brushCursorDrawn;
        if (!drawn || drawn.radius !== radius || drawn.scale !== scale) {
            const thickness = 1 / scale;
            cursor.clear();
            // A white circle with a slight dark edge, to be seen on light terrain too
            cursor.lineStyle({ width: thickness * 3, color: 0x000000, alpha: 0.3 });
            cursor.drawCircle(0, 0, radius);
            cursor.lineStyle({ width: thickness, color: 0xffffff, alpha: 0.9 });
            cursor.drawCircle(0, 0, radius);
            this.#brushCursorDrawn = { radius, scale };
        }
        cursor.position.set(x, y);
        cursor.visible = true;
    }

    /**
     * The pointer a tool shows while its brush is out: the brush's outline, while the browser draws
     * it (see updateBrushCursor), else the tool's own.
     * @param {string} fallback - The tool's pointer for a brush drawn on the map ("none", "crosshair").
     */
    brushCursorCss(fallback) {
        return this.#brushCss ?? fallback;
    }

    /** The radius and zoom the brush's outline was last drawn for (see updateBrushCursor). */
    #brushCursorDrawn = null;

    /** The brush's outline as the pointer, while it fits one (see updateBrushCursor), else null. */
    #brushCss = null;

    /** The canvas's pointer as read back once the outline was set (the browser's own spelling of it). */
    #brushCssApplied = null;

    /** The outline pointers made, by their diameter in screen pixels. */
    static #outlineCursors = new Map();

    /**
     * A pointer drawing a brush's outline of this radius on screen, as the map's outline is drawn (a
     * white ring over a faint dark one) with its hot spot at the centre; null when it is larger
     * than the browser draws a pointer (BRUSH_CSS_MAX_PX device pixels).
     * @param {number} screenRadius - In screen (CSS) pixels.
     * @returns {string|null}
     */
    static #outlineCursor(screenRadius) {
        const diameter = Math.max(2, Math.round(screenRadius * 2));
        const size = diameter + BRUSH_CSS_RING_PX;
        if (size * (globalThis.devicePixelRatio || 1) > BRUSH_CSS_MAX_PX) return null;
        const kept = StudioCanvas.#outlineCursors.get(diameter);
        if (kept) return kept;
        const centre = size / 2;
        const ring = (colour, opacity, width) => `<circle cx="${centre}" cy="${centre}" r="${diameter / 2}" fill="none" stroke="${colour}" stroke-opacity="${opacity}" stroke-width="${width}"/>`;
        const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">${ring("#000", 0.3, 3)}${ring("#fff", 0.9, 1)}</svg>`;
        const hot = Math.floor(centre);
        const css = `url("data:image/svg+xml,${encodeURIComponent(svg)}") ${hot} ${hot}, crosshair`;
        StudioCanvas.#outlineCursors.set(diameter, css);
        return css;
    }

    /**
     * Draws the map's names: standalone labels, and those of the pins, routes, regions and custom
     * rivers (`rivers`: each shown river with its course; see RiverLabels.items). Every
     * label is measured first, then LabelLayout decides where each goes so names do not cover
     * each other or the pins (unless Avoid overlaps is off); a name with no room is not drawn,
     * except faintly while labels are edited, so it can be dragged into place.
     */
    renderLabels(mapLabels = [], mapPins = [], mapRoutes = [], isEditMode = false, meshSession = null, rivers = []) {
        this.layers.labels.removeChildren().forEach((c) => c.destroy({ children: true, texture: true, baseTexture: true }));
        const args = [mapLabels, mapPins, mapRoutes, isEditMode, meshSession, rivers];
        this.#labelArgs = args;
        // The faces the labels are drawn in, so any still loading are drawn again once they arrive
        const drawn = [];

        // Extract native OS root font size to mimic CSS 'rem' behaviour
        const rootFontSize = LabelWidth.rootFontSize();

        // Names grow with the map's pixel size and its symbol size, as pins do
        const resScale = this.#symbolSizeScale();

        const ensureLabelData = (obj) => {
            if (!obj.label) obj.label = {};
            return obj.label;
        };

        // 1. Every label to draw, made and measured
        const items = [];
        const collect = (name, labelData, defaultX, defaultY, parentVis = "all", parentId = null, parentType = "custom", layerId = null, extra = {}) => {
            if (!this.#isVisibleInCurrentPass(labelData?.visibility, parentVis, false) || !name || !this.#labelShown(labelData)) return;
            drawn.push(labelData);
            const text = this.#labelText(name, labelData, rootFontSize, resScale);
            const { w, h } = turnedBox(text.width, text.height, text.rotation);
            items.push({ id: `${parentType}:${parentId ?? labelData.id}`, type: parentType, labelData, text, w, h, length: text.width, thickness: text.height, defaultX, defaultY, parentId, layerId, ...extra });
        };

        // Custom Labels
        mapLabels.forEach((label) => collect(label.name, label, label.x, label.y, "all", label.id, "custom"));

        // Pins' labels: beside the pin, starting just past its right edge (PINS.LABEL_OFFSET) and
        // centred on it vertically, so the gap grows only with the pin
        const pinWidth = (pin) => FILRODENSWMB.SYMBOLS.PIN_PX * FILRODENSWMB.SYMBOLS.UNIT * resScale * (pin.scale || FILRODENSWMB.PINS.DEFAULT_SCALE);
        mapPins.forEach((pin) => {
            if (!pin.icon || !this.#showsName(pin)) return;
            collect(pin.name, ensureLabelData(pin), pin.x + pinWidth(pin) * FILRODENSWMB.PINS.LABEL_OFFSET, pin.y, pin.visibility, pin.id, "pin", null, { pin, pinWidth: pinWidth(pin) });
        });

        // Links' names (Sub B2b3b), as a pin's beside its link, laid out last (LABELS.PLACEMENT.PIN_TIERS.link)
        const linkPins = this.#links.map((link) => ({ id: `link-${link.id}`, x: link.x, y: link.y, icon: true, scale: link.scale, visibility: link.visibility, generated: { tier: "link" } }));
        this.#links.forEach((link, index) => {
            if (!link.name || !link.label) return;
            const pin = linkPins[index];
            collect(link.name, link.label, pin.x + pinWidth(pin) * FILRODENSWMB.PINS.LABEL_OFFSET, pin.y, link.visibility, `link:${link.id}`, "pin", null, { pin, pinWidth: pinWidth(pin) });
        });

        this.#collectMeshLabels(collect, ensureLabelData, mapRoutes, meshSession);

        // Custom rivers' names, along their course (see RiverLabels); placed at its middle without placement
        for (const { river, course } of rivers ?? []) {
            if (!river.label || !course?.length) continue;
            const middle = course[Math.floor(course.length / 2)];
            collect(river.name, river.label, middle.x, middle.y, river.visibility ?? "all", river.id, "river", null, { course });
        }

        // 2. Where each goes
        // Links are icons names keep clear of, as pins are (Sub B2b3b)
        const shownPins = [...mapPins.filter((pin) => pin.icon && this.#isVisibleInCurrentPass(pin.visibility, "all", false)), ...linkPins];
        const layout = this.#labelLayout.layout(items, { pins: shownPins, pinWidth, meshSession, pass: this.renderPassMode, avoid: this.#avoidLabelOverlaps, bounds: { width: this.mapWidth, height: this.mapHeight, inset: this.#nameInset }, obstacles: this.#labelObstacles() });

        // 3. Drawn there; a name with no room only while labels are edited, faintly
        for (const item of items) {
            let position = layout.position(item);
            if (!position && isEditMode) {
                position = { x: item.type === "pin" ? item.defaultX + item.w / 2 : item.defaultX, y: item.defaultY };
                item.text.alpha = FILRODENSWMB.LABELS.PLACEMENT.DROPPED_ALPHA;
            }
            if (!position) {
                item.text.destroy({ texture: true, baseTexture: true });
                continue;
            }
            item.text.x = position.x;
            item.text.y = position.y;
            // A river's name placed on another stretch of its course is turned to follow it
            if (position.rotation !== undefined) item.text.rotation = position.rotation * (Math.PI / 180);
            this.layers.labels.addChild(item.text);
            if (isEditMode) this.#addLabelTarget(item, position);
        }
        this.labelPlacementStats = layout.stats;
        if (this.renderPassMode === "normal") {
            this.labelsWithoutRoom = layout.dropped;
            this.onLabelsPlaced?.(layout.dropped);
        }

        // A face still loading was drawn in the fallback: once it arrives the labels are drawn
        // again, unless they have been drawn since (see LabelFonts)
        LabelFonts.load(drawn).then((asked) => {
            if (!asked || this.#labelArgs !== args || this.#destroyed) return;
            this.forgetLabelPlacements();
            this.renderLabels(...args);
        });
    }

    /** Where the names go (see LabelLayout); kept between draws, so each starts from the last. */
    #labelLayout = new LabelLayout();

    /** Where the names were last placed, each pass's (see LabelLayout.kept): an export drawing other maps puts it back. */
    labelPlacements() {
        return this.#labelLayout.kept();
    }

    /**
     * Lets go of where the names were placed, so the next drawing places them afresh: once their
     * faces have loaded, as names measured in a fallback face were placed at its widths.
     */
    forgetLabelPlacements() {
        this.#labelLayout.restore([]);
    }

    /** Puts back what labelPlacements gave, so the next drawing of the names places them as they were. */
    restoreLabelPlacements(kept) {
        this.#labelLayout.restore(kept);
    }

    /** Whether names avoid each other (the Detail menu's Avoid overlaps). */
    #avoidLabelOverlaps = true;

    /** The labels with no room at the last draw, by "<type>:<owner id>" (see LabelLayout). */
    labelsWithoutRoom = new Set();

    /** How the last placement went (labels, placed, moves, ms; see LabelPlacement), for checking its cost. */
    labelPlacementStats = null;

    /** Called after each studio draw of the labels with those that had no room. */
    onLabelsPlaced = null;

    /** Whether a label's style is on in the Labels menu (see ContentRows). */
    #labelShown = () => true;

    /** Which labels' styles are on in the Labels menu (see ContentRows). */
    setLabelFilter(shown) {
        this.#labelShown = shown ?? (() => true);
    }

    /** The map's symbol size (see SymbolScale): every pin and label is drawn this much bigger. */
    setSymbolScale(scale) {
        this.#symbolScale = Number(scale) > 0 ? scale : 1;
    }

    /** How far in from the map's edges names keep, in map pixels (see MapBorder.nameInset). */
    setNameInset(px) {
        this.#nameInset = Number(px) > 0 ? px : 0;
    }

    /**
     * How big a pin or label of size 1 is drawn, beyond its own size: it grows with the map's
     * pixel size (SYMBOLS) and with the map's symbol size.
     */
    /**
     * Draws the world's links with an end on the map in view (Sub B2b3), each with the icon for
     * the way it leads from this map (B2b3d), in the links' colour and size, at its point in map
     * pixels, the chosen one ringed; none clears them.
     * They are drawn by the studio, not picked by the canvas (the Links tool picks them; see LinkTool).
     * Each is drawn as its visibility allows in the pass (Sub B2b3b), and its name is laid out with
     * the map's other names at the next renderLabels, as a pin's, last of all.
     * @param {{id: string, x: number, y: number, path: string, color: string, scale: number, chosen?: boolean, visibility?: string, name?: string, label?: object}[]} links
     */
    renderLinks(links = []) {
        this.linkContainer.removeChildren().forEach((child) => child.destroy());
        this.linkRing.clear();
        const { PIN_PX, UNIT } = FILRODENSWMB.SYMBOLS;
        const resScale = this.#symbolSizeScale();
        this.#links = links.filter((link) => this.#isVisibleInCurrentPass(link.visibility, "all", false));
        for (const link of this.#links) {
            const sprite = new PIXI.Sprite(CanvasTexture.of(PIXI, platform.assets.url(link.path)));
            if (link.color) sprite.tint = ColorMath.hexToPackedInt(link.color);
            const size = PIN_PX * UNIT * resScale * (link.scale || FILRODENSWMB.PINS.DEFAULT_SCALE);
            sprite.width = size;
            sprite.height = size;
            sprite.anchor.set(0.5);
            sprite.x = link.x;
            sprite.y = link.y;
            this.linkContainer.addChild(sprite);
            if (link.chosen) {
                const width = Math.max(1, size * 0.08);
                this.linkRing.lineStyle({ width: width * 2, color: 0x000000, alpha: 0.6 });
                this.linkRing.drawCircle(link.x, link.y, size * 0.75);
                this.linkRing.lineStyle({ width, color: 0xffffff, alpha: 1 });
                this.linkRing.drawCircle(link.x, link.y, size * 0.75);
            }
        }
    }

    /** The links drawn now (see renderLinks), which names keep clear of and whose names are laid out with the rest. */
    #links = [];

    /** The ids of the links drawn now (Inspect reads only what the map shows). */
    get drawnLinkIds() {
        return new Set(this.#links.map((link) => link.id));
    }

    /** How big a link of scale 1 is drawn on the map now, in map pixels (for the Links tool's picking). */
    linkSize(scale = 1) {
        const { PIN_PX, UNIT } = FILRODENSWMB.SYMBOLS;
        return PIN_PX * UNIT * this.#symbolSizeScale() * (scale || FILRODENSWMB.PINS.DEFAULT_SCALE);
    }

    #symbolSizeScale() {
        return (Math.max(this.mapWidth, this.mapHeight) / FILRODENSWMB.LIMITS.BASELINE_DIMENSION) * this.#symbolScale;
    }

    /** How big a pin or label of size 1 is drawn, beyond its own size (see #symbolSizeScale), for hit tests of their own. */
    get symbolSizeScale() {
        return this.#symbolSizeScale();
    }

    /** Whether a layer of the Show menu (VIEW_LAYERS) is drawn. */
    isLayerShown(layerId) {
        return this.layers?.[layerId]?.visible !== false;
    }

    /**
     * Whether an item of a visibility is drawn on the map being worked on, under the view filters:
     * the rule #isVisibleInCurrentPass applies in the normal pass, with a GM-only parent (a region
     * set or level) making its children GM-only. For reading the map outside editing (Inspect).
     * A container (a region set or level) for everyone is always entered, so its GM-only
     * regions can still be drawn while Everyone is off.
     * @param {string} [visibility] - "all", "gm" or "none".
     * @param {string} [parentVisibility]
     * @param {boolean} [isContainer]
     * @returns {boolean}
     */
    isDrawn(visibility, parentVisibility = "all", isContainer = false) {
        let vis = visibility || "all";
        if (vis !== "none" && parentVisibility === "gm") vis = "gm";
        if (vis === "none") return this.viewFilters.none === true;
        if (isContainer && vis === "all") return true;
        if (vis === "gm") return this.viewFilters.gm;
        return this.viewFilters.all;
    }

    /** Which pins' names the map's detail level shows (see DetailLevel.ofName). */
    setNameFilter(showsName) {
        this.#showsName = showsName ?? (() => true);
    }

    /** Names avoid each other, or are drawn at their first place whatever they cover. */
    setLabelOverlapAvoidance(avoid) {
        this.#avoidLabelOverlaps = avoid !== false;
    }

    /** A label's text, styled and rotated, not yet placed. */
    #labelText(name, labelData, rootFontSize, resScale) {
        const size = (labelData.fontSize || FILRODENSWMB.LABELS.UNSET_SIZE) * FILRODENSWMB.SYMBOLS.UNIT * rootFontSize * resScale;
        const fill = labelData.fillColor || "#ffffff";
        const stroke = ColorMath.getContrastColor(fill);
        // The outline and shadow in proportion to the name, so a small one keeps its letters
        const halo = SymbolScale.labelHalo(size);

        // 1. Setup Base Style
        const styleConfig = {
            fontFamily: LabelFonts.family(labelData),
            fontSize: size,
            fill: fill,
            fontWeight: LabelFonts.weight(labelData),
            fontStyle: LabelFonts.style(labelData),
            stroke: stroke,
            strokeThickness: halo.stroke,
            dropShadow: true,
            dropShadowColor: stroke,
            dropShadowBlur: halo.shadow,
            dropShadowDistance: halo.shadow,
        };

        // 2. Apply Word Wrapping & Justification. The maximum width is a number of characters
        // of this label's own font and size (see LabelWidth), so resizing the label or changing
        // its font keeps its line breaks.
        const wrapWidth = LabelWidth.wrapWidth(labelData, size, resScale);
        if (wrapWidth > 0) {
            styleConfig.wordWrap = true;
            styleConfig.wordWrapWidth = wrapWidth;
            styleConfig.align = labelData.justify || "left";
        }

        const text = new PIXI.Text(name, new PIXI.TextStyle(styleConfig));
        text.anchor.set(0.5);
        text.rotation = (labelData.rotation ?? 0) * (Math.PI / 180);
        return text;
    }

    /**
     * A drawn label can be picked and dragged while labels are edited. Its own position is written
     * only when it is dragged (see #dragHeldItem): until then it follows its pin, route or region.
     */
    #addLabelTarget(item, position) {
        this.interactiveTargets.push({
            target: item.labelData,
            x: position.x,
            y: position.y,
            radius: Math.max(item.text.width, item.text.height) / 2,
            isLabel: true,
            entityType: "label",
            entityId: item.parentId || item.labelData.id,
            parentType: item.type,
            layerId: item.layerId,
            // The turn it is drawn at, which a drag keeps (see #beginDragOnce)
            shownRotation: position.rotation,
        });
    }

    /** What the labels were last drawn from, so they can be drawn again when a face loads. */
    #labelArgs = null;

    /**
     * Route and region labels on the display mesh. A route's label sits above the middle point of
     * its line; a region's at one of its deep places (see LabelLayout). A label the user has moved
     * keeps its own position either way.
     */
    #collectMeshLabels(collect, ensureLabelData, mapRoutes, meshSession) {
        if (!meshSession) return;
        const ROUTE_LABEL_RISE = 15;

        for (const route of mapRoutes) {
            if (!this.#isVisibleInCurrentPass(route.visibility, "all", true)) continue;
            const point = meshSession.routeMidpoint(route);
            if (!point) continue;
            collect(route.name, ensureLabelData(route), point.x, point.y - ROUTE_LABEL_RISE, route.visibility, route.id, "route", null, { route });
        }

        for (const set of meshSession.layerSets) {
            if (!this.#isVisibleInCurrentPass(set.visibility, "all", true)) continue;
            for (const level of set.levels) this.#collectLevelLabels(collect, ensureLabelData, meshSession, set, level);
        }
    }

    #collectLevelLabels(collect, ensureLabelData, meshSession, set, level) {
        if (!this.#showsLevel(set, level)) return;
        const levelVisibility = level.visibility !== "none" && set.visibility === "gm" ? "gm" : level.visibility || "all";
        if (!this.#isVisibleInCurrentPass(levelVisibility, "all", true)) return;
        const depth = set.levels.indexOf(level);

        for (const region of level.regions) {
            let regionVisibility = region.visibility || "all";
            if (regionVisibility !== "none" && levelVisibility === "gm") regionVisibility = "gm";
            if (!this.#isVisibleInCurrentPass(regionVisibility, levelVisibility, true)) continue;

            const anchor = meshSession.labelAnchor(level.id, region.key);
            if (!anchor) continue;
            collect(region.name, ensureLabelData(region), anchor.x, anchor.y, regionVisibility, region.id, "region", level.id, { region: { levelId: level.id, key: region.key, depth } });
        }
    }

    renderCartography(uiState, mapWidth, mapHeight, isEditMode = false, decorations = []) {
        if (!this.layers.cartography) return;
        const args = [uiState, mapWidth, mapHeight, isEditMode, decorations];
        this.#cartographyArgs = args;
        this.layers.cartography.removeChildren().forEach((c) => c.destroy({ children: true }));
        this.#obstacles = [];

        // Delegate to isolated drawing pipelines
        this.#drawCartographyBorder(uiState, mapWidth, mapHeight);
        this.#drawScaleBar(uiState, mapHeight, isEditMode);
        // A decoration's handle (the point it is held by and turns around) shows only in Move, so
        // in Select nothing covers it, such as a compass rose's hub
        this.#drawCartographyDecorations(decorations, isEditMode, mapWidth, isEditMode && uiState.cartographyMode === "move");

        // A drawn decoration's letters in a face still loading were drawn in the fallback: once
        // it arrives the layer is drawn again, unless it has been drawn since (see LabelFonts)
        const faces = decorations.flatMap((decoration) => DrawnDecoration.faces(decoration));
        if (faces.length) {
            LabelFonts.load(faces).then((asked) => {
                if (asked && this.#cartographyArgs === args && !this.#destroyed) this.renderCartography(...args);
            });
        }
    }

    /** The last renderCartography call's arguments, so a face arriving late redraws only the latest. */
    #cartographyArgs = null;

    /**
     * The boxes (centred, in map pixels) of what the cartography layer last drew that names keep
     * clear of: the scale bar and each decoration (see LabelLayout). The studio draws the layer
     * before the labels, so they read the boxes of the same draw.
     */
    #obstacles = [];

    /** A drawn object's box on the map: its own bounds turned, scaled and placed as it is drawn. */
    #boxOf(object, x, y, rotation = 0, scale = 1) {
        const local = object.getLocalBounds();
        if (!(local.width > 1 && local.height > 1)) return null;
        const angle = (rotation * Math.PI) / 180;
        const cos = Math.cos(angle);
        const sin = Math.sin(angle);
        const xs = [];
        const ys = [];
        for (const [u, v] of [[local.x, local.y], [local.x + local.width, local.y], [local.x, local.y + local.height], [local.x + local.width, local.y + local.height]]) {
            xs.push(x + (u * cos - v * sin) * scale);
            ys.push(y + (u * sin + v * cos) * scale);
        }
        const [left, right, top, bottom] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
        return { x: (left + right) / 2, y: (top + bottom) / 2, w: right - left, h: bottom - top };
    }

    /** The obstacles names keep clear of, when the cartography layer is shown. */
    #labelObstacles() {
        return this.layers.cartography?.visible === false ? [] : this.#obstacles;
    }

    /** The open map's name, which a cartouche showing it draws (see setMapName). */
    #mapName = null;

    /** The ids of the cartouches whose text did not fit their widest when last drawn. */
    #overflowing = new Set();

    /**
     * The open map's name has changed (saved, renamed, another map opened): a cartouche showing
     * it is drawn again with the new name.
     * @param {string|null} name - Null for a map never saved.
     */
    setMapName(name) {
        if (name === this.#mapName) return;
        this.#mapName = name;
        const args = this.#cartographyArgs;
        if (args && !this.#destroyed && args[4]?.some((decoration) => decoration.kind === "cartouche")) this.renderCartography(...args);
    }

    /** Whether a cartouche's text did not fit its widest when it was last drawn (for the inspector's hint). */
    isOverflowing(id) {
        return this.#overflowing.has(id);
    }

    #drawCartographyBorder(uiState, mapWidth, mapHeight) {
        if (!uiState.cartographyBorderEnable) return;

        const vectorLayer = new PIXI.Graphics();
        // Over everything on the map, pins and names included, so the frame stays clean (names
        // keep clear of it, see MapBorder.nameInset; a pin at the very edge goes under it)
        this.layers.cartography.addChild(vectorLayer);

        const borderColorHex = ColorMath.hexToPackedInt(uiState.cartographyBorderColor || "#000000");
        const { outer, inner, corner, innerMargin: margin } = borderLines(uiState.cartographyBorderStyle);

        // Each line's width runs inwards from its rectangle (alignment 0)
        vectorLayer.lineStyle(outer, borderColorHex, 1, 0);
        vectorLayer.drawRect(0, 0, mapWidth, mapHeight);
        if (inner > 0) {
            vectorLayer.lineStyle(inner, borderColorHex, 1, 0);
            vectorLayer.drawRect(margin, margin, mapWidth - margin * 2, mapHeight - margin * 2);
        }
        if (corner > 0) {
            vectorLayer.lineStyle(0);
            vectorLayer.beginFill(borderColorHex);
            vectorLayer.drawRect(0, 0, corner, corner);
            vectorLayer.drawRect(mapWidth - corner, 0, corner, corner);
            vectorLayer.drawRect(0, mapHeight - corner, corner, corner);
            vectorLayer.drawRect(mapWidth - corner, mapHeight - corner, corner, corner);
            vectorLayer.endFill();
        }
    }

    #drawScaleBar(uiState, mapHeight, isEditMode) {
        if (!uiState.cartographyScaleEnable) return;

        const scaleContainer = new PIXI.Container();

        // Set position based on UI State
        scaleContainer.x = uiState.cartographyScaleX ?? 50;
        scaleContainer.y = uiState.cartographyScaleY ?? mapHeight - 50;

        // The tick's length and the distance it stands for: the bar's own, or worked out from the
        // world's scale when it matches it (see MapUnit.scaleBarTick); labelled with the map's unit
        const { value: scaleValue, intervalPx: interval } = scaleBarTick(uiState, mapHeight);
        // 0 minor subdivisions is a choice (no minor ticks), so only a missing value takes the default
        const majorTicks = uiState.cartographyScaleMajorTicks || 4;
        const minorTicks = uiState.cartographyScaleMinorTicks ?? 4;
        const unit = mapUnitOf(uiState);

        const height = 10;
        const totalWidth = interval * majorTicks;

        const scaleGraphics = new PIXI.Graphics();

        // Base graphics are drawn relative to 0,0 inside the container
        scaleGraphics.lineStyle(2, 0x000000, 1);
        scaleGraphics.beginFill(0xffffff, 0.9);
        scaleGraphics.drawRect(0, 0, totalWidth, height);
        scaleGraphics.endFill();

        scaleGraphics.beginFill(0x000000, 0.9);
        for (let i = 0; i < majorTicks; i++) {
            if (i % 2 !== 0) scaleGraphics.drawRect(i * interval, 0, interval, height);
        }
        scaleGraphics.endFill();

        if (minorTicks > 0) {
            const minorInterval = interval / minorTicks;
            scaleGraphics.beginFill(0x000000, 0.9);
            for (let i = 0; i < minorTicks; i++) {
                if (i % 2 === 0) {
                    scaleGraphics.drawRect(i * minorInterval, height / 2, minorInterval, height / 2);
                } else {
                    scaleGraphics.drawRect(i * minorInterval, 0, minorInterval, height / 2);
                }
            }
            scaleGraphics.endFill();
        }
        scaleContainer.addChild(scaleGraphics);

        const textStyle = new PIXI.TextStyle({ fontFamily: "Signika", fontSize: 16, fill: "#000000", stroke: "#ffffff", strokeThickness: 4, fontWeight: "bold" });
        const text0 = new PIXI.Text("0", textStyle);
        text0.anchor.set(0.5, 1);
        text0.x = 0;
        text0.y = -5;
        scaleContainer.addChild(text0);

        // Apply the multiplier mathematically
        const textMax = new PIXI.Text(Measure.inUnit(unit, majorTicks * scaleValue), textStyle);
        textMax.anchor.set(0.5, 1);
        textMax.x = totalWidth;
        textMax.y = -5;
        scaleContainer.addChild(textMax);

        this.layers.cartography.addChild(scaleContainer);
        const scaleBox = this.#boxOf(scaleContainer, scaleContainer.x, scaleContainer.y);
        if (scaleBox) this.#obstacles.push(scaleBox);

        if (isEditMode) {
            const scaleDataObj = {
                get x() {
                    return uiState.cartographyScaleX;
                },
                set x(val) {
                    uiState.cartographyScaleX = val;
                },
                get y() {
                    return uiState.cartographyScaleY;
                },
                set y(val) {
                    uiState.cartographyScaleY = val;
                },
            };

            this.interactiveTargets.push({
                target: scaleDataObj,
                x: scaleContainer.x + totalWidth / 2,
                y: scaleContainer.y,
                radius: totalWidth / 2,
                isDecoration: false,
            });
        }
    }

    #drawCartographyDecorations(decorations, isEditMode, mapWidth, showHandles) {
        this.#overflowing.clear();
        decorations.forEach((dec) => {
            if (!this.#isVisibleInCurrentPass(dec.visibility, "all", false)) return;
            if (DrawnDecoration.isDrawn(dec)) {
                this.#drawDrawnDecoration(dec, isEditMode, mapWidth, showHandles);
                return;
            }
            if (!dec.src) return;

            const sprite = new PIXI.Sprite(CanvasTexture.of(PIXI, platform.assets.url(dec.src)));
            sprite.anchor.set(0.5);
            sprite.x = dec.x;
            sprite.y = dec.y;
            sprite.rotation = dec.rotation * (Math.PI / 180);
            sprite.scale.set(dec.scale || 1);
            sprite.alpha = dec.opacity ?? 1; // Allow opacity fading

            this.layers.cartography.addChild(sprite);
            // An image still loading has no size yet, so keeps no names clear until it is drawn again
            const box = this.#boxOf(sprite, dec.x, dec.y, dec.rotation ?? 0, dec.scale || 1);
            if (box) this.#obstacles.push(box);

            if (isEditMode) {
                this.interactiveTargets.push({
                    target: dec,
                    x: dec.x,
                    y: dec.y,
                    // Read when the pointer is tested rather than now: an image still loading has no
                    // size yet, so the whole decoration only becomes a handle once it has loaded
                    get radius() {
                        return sprite.destroyed ? 0 : Math.max(sprite.width / 2, sprite.height / 2, DECORATION_MIN_HIT_RADIUS);
                    },
                    isDecoration: true,
                    entityType: "decoration",
                    entityId: dec.id,
                });
                // A marker on its centre, the point it is held by and turns around; where two
                // decorations overlap, a press picks the one whose centre is nearer
                if (showHandles) this.#createEditNode(this.layers.cartography, dec.x, dec.y, false, false);
            }
        });
    }

    /**
     * A decoration the module draws (see DrawnDecoration): built afresh on each draw, which costs
     * little (a rose is at most about 150 shapes), placed, turned and scaled as an image is.
     */
    #drawDrawnDecoration(dec, isEditMode, mapWidth, showHandles) {
        const { container, reach, overflow } = DrawnDecoration.build(PIXI, dec, { fonts: LabelFonts, localize: (key) => platform.i18n.localize(key), mapWidth, mapName: this.#mapName });
        if (overflow) this.#overflowing.add(dec.id);
        container.position.set(dec.x, dec.y);
        container.rotation = (dec.rotation ?? 0) * (Math.PI / 180);
        container.scale.set(dec.scale || 1);
        container.alpha = dec.opacity ?? 1;
        this.layers.cartography.addChild(container);
        const box = this.#boxOf(container, dec.x, dec.y, dec.rotation ?? 0, dec.scale || 1);
        if (box) this.#obstacles.push(box);
        if (!isEditMode) return;
        this.interactiveTargets.push({
            target: dec,
            x: dec.x,
            y: dec.y,
            // Read when the pointer is tested: the scale may change while it is held
            get radius() {
                return Math.max(reach * (dec.scale || 1), DECORATION_MIN_HIT_RADIUS);
            },
            isDecoration: true,
            entityType: "decoration",
            entityId: dec.id,
        });
        if (showHandles) this.#createEditNode(this.layers.cartography, dec.x, dec.y, false, false);
    }

    /**
     * A few tiles of an export drawn at its scale (see ExportScale), spread over its area (the
     * whole map when none is given), for an
     * estimate of the file's size in each format (see ImageFormat.estimate): drawn as the export
     * of that kind would be, the reference image and the land masks' outlines (and for a scene,
     * the grid) hidden.
     * @param {number} scale
     * @param {object} [options]
     * @param {boolean} [options.forScene]
     * @param {{x: number, y: number, width: number, height: number}} [options.area] - In map pixels.
     * @returns {{tiles: HTMLCanvasElement[], pixels: number}}
     */
    exportSamples(scale, { forScene = false, area = null } = {}) {
        const box = area ?? { x: 0, y: 0, width: this.mapWidth, height: this.mapHeight };
        const left = Math.round(box.x * scale);
        const top = Math.round(box.y * scale);
        const width = Math.max(1, Math.round(box.width * scale));
        const height = Math.max(1, Math.round(box.height * scale));
        // Spread over the area: at the middles of its four quarters
        const places = ExportScale.samples(width, height).map((tile) => ({ ...tile, x: left + tile.x, y: top + tile.y }));
        return this.#withoutWorkingAids(() => ({ tiles: this.#renderForExport(scale, places), pixels: width * height }), forScene ? [this.gridLayer] : []);
    }

    setRenderPass(mode) {
        this.renderPassMode = mode;
        // The Geology map's deposits follow the pass, and come back to the filters with it
        if (this.#geology) this.showGeology(this.#geology);
    }

    setViewFilters(filters) {
        this.viewFilters = { ...this.viewFilters, ...filters };
    }

    /**
     * Whether the map's detail level shows a set's level (see DetailLevel), for the region levels
     * and their labels; the pins and routes are given already filtered.
     * @param {function(object, object): boolean} showsLevel
     */
    setDetailFilter(showsLevel) {
        this.#showsLevel = showsLevel;
    }

    /**
     * Evaluates whether a JSON element should be drawn during the current pass.
     * @param {string} visibility - The visibility of the current element ("all", "gm", "none")
     * @param {string} parentVisibility - The visibility of the parent container ("all", "gm", "none")
     * @param {boolean} isContainer - Whether this element contains children that need evaluation
     */
    #isVisibleInCurrentPass(visibility, parentVisibility = "all", isContainer = false) {
        let vis = visibility || "all";

        // Hierarchical override: If a parent is strictly GM only, children cannot be Player visible.
        if (vis !== "none" && parentVisibility === "gm") {
            vis = "gm";
        }

        // A hidden item is drawn only on the map being worked on, and only while the Hidden view
        // filter is on; an export never includes it
        if (vis === "none") return this.renderPassMode === "normal" && this.viewFilters.none === true;

        // Strict Export Overrides
        if (this.renderPassMode === "player") {
            return vis === "all";
        } else if (this.renderPassMode === "gm") {
            if (isContainer && vis === "all") return true; // Enter generic layers to check for GM secrets
            return vis === "gm";
        }

        // Standard Interactive Mode Filters
        if (isContainer && vis === "all") return true; // Always enter generic layers in interactive mode

        if (vis === "gm") return this.viewFilters.gm;
        return this.viewFilters.all;
    }

    #getCropHitZone(x, y) {
        if (!this.cropBox) return null;

        // Maintain a constant grab radius regardless of zoom level
        const handleR = 10 / this.stage.scale.x;
        const { x: cx, y: cy, width: cw, height: ch } = this.cropBox;

        if (Math.hypot(x - cx, y - cy) < handleR) return "tl";
        if (Math.hypot(x - (cx + cw), y - cy) < handleR) return "tr";
        if (Math.hypot(x - cx, y - (cy + ch)) < handleR) return "bl";
        if (Math.hypot(x - (cx + cw), y - (cy + ch)) < handleR) return "br";

        if (x > cx && x < cx + cw && y > cy && y < cy + ch) return "center";

        return null;
    }

    setCropMode(isActive) {
        this.isCropMode = isActive;
        if (!isActive) {
            this.cropGraphics.clear();
            this.cropBox = null;
        } else if (!this.cropBox) {
            // Initialise default bounding box to 50% of the screen centre
            const w = this.mapWidth * 0.5;
            const h = this.mapHeight * 0.5;
            this.cropBox = { x: (this.mapWidth - w) / 2, y: (this.mapHeight - h) / 2, width: w, height: h };

            this.#drawCropOverlay();
            if (this.onCropUpdate) this.onCropUpdate(this.cropBox);
            if (this.onCropRelease) this.onCropRelease({ ...this.cropBox });
        }
    }

    getCropData() {
        return this.cropBox;
    }

    /**
     * Replaces the crop (while the crop tool is showing) and redraws it, as when the app snaps a
     * crop the user has drawn to the one a regional map will actually use.
     *
     * @param {{x: number, y: number, width: number, height: number}} box - The crop, in map pixels.
     */
    setCropBox(box) {
        if (!this.isCropMode || !box) return;
        this.cropBox = { x: box.x, y: box.y, width: box.width, height: box.height };
        this.#drawCropOverlay();
        if (this.onCropUpdate) this.onCropUpdate(this.cropBox);
    }

    #drawCropOverlay() {
        this.cropGraphics.clear();
        if (!this.cropBox || this.cropBox.width <= 0) return;

        // 1. Darkened negative space mask
        this.cropGraphics.beginFill(0x000000, 0.6);
        this.cropGraphics.drawRect(0, 0, this.mapWidth, this.mapHeight);
        this.cropGraphics.beginHole();
        this.cropGraphics.drawRect(this.cropBox.x, this.cropBox.y, this.cropBox.width, this.cropBox.height);
        this.cropGraphics.endHole();
        this.cropGraphics.endFill();

        // 2. Scale-invariant outline
        const lineW = 2 / this.stage.scale.x;
        this.cropGraphics.lineStyle(lineW, 0xffffff, 1);
        this.cropGraphics.drawRect(this.cropBox.x, this.cropBox.y, this.cropBox.width, this.cropBox.height);

        // 3. Corner handles
        const handleR = 6 / this.stage.scale.x;
        this.cropGraphics.beginFill(0xffffff, 1);
        this.cropGraphics.lineStyle(lineW / 2, 0x000000, 1);

        const corners = [
            { x: this.cropBox.x, y: this.cropBox.y },
            { x: this.cropBox.x + this.cropBox.width, y: this.cropBox.y },
            { x: this.cropBox.x, y: this.cropBox.y + this.cropBox.height },
            { x: this.cropBox.x + this.cropBox.width, y: this.cropBox.y + this.cropBox.height },
        ];

        corners.forEach((c) => this.cropGraphics.drawCircle(c.x, c.y, handleR));
        this.cropGraphics.endFill();
    }

    #updateGlobalMask() {
        if (!this.mapMask) {
            this.mapMask = new PIXI.Graphics();
            this.stage.addChild(this.mapMask);
            this.stage.mask = this.mapMask;
        }

        const buffer = FILRODENSWMB.UI.CANVAS_BUFFER; // Sensible off-canvas boundary

        // Cosmetic only: the buffer is visible while editing (so nodes dragged/placed out there
        // stay visible) and hidden outside edit mode, when it's just simulation headroom the
        // viewer shouldn't see. Interaction (hitArea below) is unaffected by this either way.
        const visualPad = this.isEditMode ? buffer : 0;

        this.mapMask.clear();
        this.mapMask.beginFill(0xffffff);
        this.mapMask.drawRect(-visualPad, -visualPad, this.mapWidth + visualPad * 2, this.mapHeight + visualPad * 2);
        this.mapMask.endFill();

        this.stage.hitArea = new PIXI.Rectangle(-buffer, -buffer, this.mapWidth + buffer * 2, this.mapHeight + buffer * 2);
    }

    /**
     * Draws the fault lines and tectonic features while Rivers and faults is in use (`isEditMode`:
     * the map takes its clicks), with their points as handles only while they are being edited
     * (`showNodes`; not in its Select mode, which picks whole lines). Each is drawn along the
     * curve its terrain follows (`centripetal` from terrain revision 3 on, see CatmullRom).
     */
    renderFaultLines(faults = [], isEditMode = false, activeFaultId = null, showNodes = isEditMode, centripetal = false) {
        if (this.haloGraphics) this.haloGraphics.clear();

        if (this.faultGraphics) {
            this.faultGraphics.clear();
            this.faultGraphics.removeChildren().forEach((c) => c.destroy({ children: true }));
        }

        if (!this.layers.features || !isEditMode) return;

        faults.forEach((fault) => {
            if (!this.#isVisibleInCurrentPass(fault.visibility, "all", false) || !fault.points || fault.points.length === 0) return;

            // 1. Draw Halo and Line ONLY if there are enough points to form a path
            if (fault.points.length >= 2) {
                const rawSpline = this.#getSplinePoints(fault.points, 20, centripetal);

                const spline = [rawSpline[0]];
                for (let i = 1; i < rawSpline.length; i++) {
                    const pt = rawSpline[i];
                    const lastPt = spline.at(-1);
                    if (Math.hypot(pt.x - lastPt.x, pt.y - lastPt.y) > 2 || i === rawSpline.length - 1) {
                        spline.push(pt);
                    }
                }

                const colorHex = typeof fault.color === "string" ? ColorMath.hexToPackedInt(fault.color) : fault.color || 0xffffff;
                const thickness = fault.thickness || FILRODENSWMB.TECTONICS.DEFAULT_THICKNESS;

                // Draw the Area of Effect Halo via circle stamping
                this.haloGraphics.beginFill(colorHex, 1);
                this.haloGraphics.lineStyle(0);

                let lastX = -9999;
                let lastY = -9999;
                const stepThreshold = Math.max(2, thickness * 0.25);

                for (let i = 0; i < spline.length; i++) {
                    const pt = spline[i];
                    if (Math.hypot(pt.x - lastX, pt.y - lastY) > stepThreshold || i === spline.length - 1) {
                        this.haloGraphics.drawCircle(pt.x, pt.y, thickness);
                        lastX = pt.x;
                        lastY = pt.y;
                    }
                }
                this.haloGraphics.endFill();

                // Draw the Core Vector Line
                this.faultGraphics.lineStyle({
                    width: 3,
                    color: colorHex,
                    alpha: 0.85,
                    alignment: 0.5,
                    join: PIXI.LINE_JOIN.ROUND,
                    cap: PIXI.LINE_CAP.ROUND,
                });
                this.#drawVectorPath(this.faultGraphics, spline, "solid", 3);
                // A reversed feature is laid out from its last point to its first, and its markers follow suit
                if (TectonicFeatureEngine.isFeature(fault)) this.#drawFeatureMarkers(fault.type, fault.reversed ? [...spline].reverse() : spline, colorHex);
            }

            // 2. Draw Edit Nodes LAST so they always render on top of the geometry
            if (showNodes) {
                const isActive = fault.id === activeFaultId;
                this.#renderEditNodes(fault.points, this.faultGraphics, isActive, fault, "fault");
            }
        });
    }

    /**
     * Marks a tectonic feature's line with the symbol geological maps use for it, so its type and
     * the direction it was drawn in (which decides which plate a subduction zone's volcanoes stand
     * on, and which end of a hotspot chain is youngest) can be read on the map:
     *   - subduction: triangles on the overriding plate's side (anticlockwise from the drawing
     *     direction, the left-hand side on screen), pointing towards it;
     *   - mountain range: triangles on both sides, as for a thrust belt;
     *   - rift: short ticks on both sides, as for normal faults;
     *   - hotspot chain: arrowheads pointing along the line towards its youngest end.
     *
     * Markers are drawn at a fixed spacing along the spline, sized for the screen at the current
     * zoom, and skip the line's ends so they never sit on an edit node.
     *
     * @param {string} type - The feature type.
     * @param {{x: number, y: number}[]} spline - The drawn line.
     * @param {number} color - The line's colour.
     */
    #drawFeatureMarkers(type, spline, color) {
        const scale = this.stage.scale.x || 1;
        const size = FEATURE_MARKER.SIZE / scale;
        const spacing = FEATURE_MARKER.SPACING / scale;
        const graphics = this.faultGraphics;
        const types = FILRODENSWMB.TECTONICS.FEATURES.TYPES;

        this.#forEachAlongSpline(spline, spacing, (x, y, dx, dy) => {
            // Left of (dx, dy) on screen (y pointing down) is (dy, -dx)
            const nx = dy;
            const ny = -dx;
            if (type === types.SUBDUCTION) this.#drawMarkerTriangle(graphics, x, y, nx, ny, dx, dy, size, color);
            else if (type === types.RANGE) {
                this.#drawMarkerTriangle(graphics, x, y, nx, ny, dx, dy, size, color);
                this.#drawMarkerTriangle(graphics, x, y, -nx, -ny, dx, dy, size, color);
            } else if (type === types.RIFT) this.#drawMarkerTicks(graphics, x, y, nx, ny, size, color);
            else if (type === types.HOTSPOT) this.#drawMarkerArrow(graphics, x, y, dx, dy, size, color);
        });
    }

    /** Calls fn(x, y, dx, dy) every `spacing` pixels along the spline, leaving its ends clear. */
    #forEachAlongSpline(spline, spacing, fn) {
        let travelled = 0;
        let next = spacing / 2;
        for (let i = 0; i < spline.length - 1; i++) {
            const a = spline[i];
            const b = spline[i + 1];
            const length = Math.hypot(b.x - a.x, b.y - a.y);
            if (length === 0) continue;
            const dx = (b.x - a.x) / length;
            const dy = (b.y - a.y) / length;
            while (next <= travelled + length) {
                const along = next - travelled;
                fn(a.x + dx * along, a.y + dy * along, dx, dy);
                next += spacing;
            }
            travelled += length;
        }
    }

    /** A filled triangle standing on the line at (x, y), pointing towards (nx, ny). */
    #drawMarkerTriangle(graphics, x, y, nx, ny, dx, dy, size, color) {
        const half = size * FEATURE_MARKER.TRIANGLE_BASE;
        graphics.lineStyle(0);
        graphics.beginFill(color, FEATURE_MARKER.ALPHA);
        graphics.drawPolygon([x - dx * half, y - dy * half, x + dx * half, y + dy * half, x + nx * size, y + ny * size]);
        graphics.endFill();
    }

    /** A short tick either side of the line at (x, y). */
    #drawMarkerTicks(graphics, x, y, nx, ny, size, color) {
        graphics.lineStyle({ width: FEATURE_MARKER.TICK_WIDTH / (this.stage.scale.x || 1), color, alpha: FEATURE_MARKER.ALPHA });
        graphics.moveTo(x + nx * size * FEATURE_MARKER.TICK_GAP, y + ny * size * FEATURE_MARKER.TICK_GAP);
        graphics.lineTo(x + nx * size, y + ny * size);
        graphics.moveTo(x - nx * size * FEATURE_MARKER.TICK_GAP, y - ny * size * FEATURE_MARKER.TICK_GAP);
        graphics.lineTo(x - nx * size, y - ny * size);
    }

    /** An arrowhead on the line at (x, y), pointing along (dx, dy). */
    #drawMarkerArrow(graphics, x, y, dx, dy, size, color) {
        const back = size * FEATURE_MARKER.ARROW_LENGTH;
        const half = size * FEATURE_MARKER.TRIANGLE_BASE;
        graphics.lineStyle(0);
        graphics.beginFill(color, FEATURE_MARKER.ALPHA);
        graphics.drawPolygon([x + dx * size, y + dy * size, x - dx * back + dy * half, y - dy * back - dx * half, x - dx * back - dy * half, y - dy * back + dx * half]);
        graphics.endFill();
    }

    /**
     * Draws the river guides, as renderFaultLines draws the faults: each along the curve its
     * terrain follows (`centripetal` from terrain revision 3 on, see CatmullRom), the points
     * showing the line as drawn.
     */
    renderManualRivers(rivers = [], isEditMode = false, activeRiverId = null, showNodes = isEditMode, centripetal = false) {
        if (!this.manualRiverGraphics) return;

        // Aggressively purge memory and nested nodes to prevent WebGL leaks
        this.manualRiverGraphics.clear();
        this.manualRiverGraphics.removeChildren().forEach((c) => c.destroy({ children: true }));

        if (!this.layers.features || !isEditMode) return;

        for (const river of rivers) {
            if (!this.#isVisibleInCurrentPass(river.visibility, "all", false) || !river.points || river.points.length === 0) continue;

            const isActive = river.id === activeRiverId;
            const lineColor = isActive ? 0x00e5ff : 0x78aad2;

            this.manualRiverGraphics.lineStyle(FILRODENSWMB.DISPLAY.RIVER_WIDTH, lineColor, 0.8);

            const points = river.points;
            if (points.length === 1) {
                this.manualRiverGraphics.drawCircle(points[0].x, points[0].y, 2);
            } else {
                this.#drawVectorPath(this.manualRiverGraphics, this.#getSplinePoints(points, 20, centripetal), "solid", 2);
            }

            // Draw edit nodes
            if (showNodes) {
                const isActive = river.id === activeRiverId;
                this.#renderEditNodes(points, this.manualRiverGraphics, isActive, river, "river");
            }
        }
    }

    /**
     * Centralised factory to spawn interactive vector nodes, automatically applying inverse scale.
     */
    #createEditNode(parentContainer, x, y, isLast, isActive) {
        const nodeColor = isActive ? 0x00e5ff : 0xffffff;
        const node = new PIXI.Graphics();

        node.beginFill(nodeColor, 0.6);
        node.lineStyle(2, 0x000000, 0.6);
        node.drawCircle(0, 0, isLast ? 8 : 5);
        node.endFill();

        node.x = x;
        node.y = y;
        node.isEditNode = true; // Tag for the scale sweeper

        // Immediately apply inverse scaling so it spawns at the correct visual size
        node.scale.set(1 / (this.stage.scale.x || 1));
        parentContainer.addChild(node);
    }

    /**
     * Centralised helper to generate edit nodes and interactive hit targets for any vector array.
     */
    #renderEditNodes(points, parentContainer, isActive, parentEntity, entityType, layerId = null) {
        if (!points || points.length === 0) return;

        const hitRadius = 10 / (this.stage.scale.x || 1);
        points.forEach((pt, index) => {
            const isLast = isActive && index === points.length - 1;
            this.#createEditNode(parentContainer, pt.x, pt.y, isLast, isActive);
            this.interactiveTargets.push({
                target: pt,
                x: pt.x,
                y: pt.y,
                radius: hitRadius,
                entityType: entityType,
                entityId: parentEntity.id,
                layerId: layerId,
            });
        });
    }

    /**
     * Acts as a dictionary for dash geometries.
     */
    #getLinePattern(style, thickness) {
        if (style === "dotted") return [thickness, thickness * 2];
        if (style === "dashdot") return [thickness * 4, thickness * 2, thickness, thickness * 2];
        return [thickness * 4, thickness * 3]; // Default to dashed
    }

    /**
     * Dedicated inner loop processor. Mutates the 'state' object reference
     * to persist pattern progress across multiple line segments.
     */
    #drawDashSegment(graphics, p1, p2, pattern, state) {
        const dist = Math.hypot(p2.x - p1.x, p2.y - p1.y);
        if (dist === 0) return;

        let remainingDist = dist;
        let currentX = p1.x;
        let currentY = p1.y;

        while (remainingDist > 0) {
            const step = Math.min(remainingDist, pattern[state.dashIdx] - state.dashLen);
            const ratio = step / remainingDist;

            currentX += (p2.x - currentX) * ratio;
            currentY += (p2.y - currentY) * ratio;

            if (state.isDrawing) graphics.lineTo(currentX, currentY);
            else graphics.moveTo(currentX, currentY);

            state.dashLen += step;
            remainingDist -= step;

            if (state.dashLen >= pattern[state.dashIdx]) {
                state.dashLen = 0;
                state.dashIdx = (state.dashIdx + 1) % pattern.length;
                state.isDrawing = !state.isDrawing;
            }
        }
    }

    /**
     * Unified vector path generator.
     */
    #drawVectorPath(graphics, points, style, thickness, isClosed = false) {
        if (!points || points.length < 2) return;

        graphics.moveTo(points[0].x, points[0].y);

        if (style === "solid") {
            for (let i = 1; i < points.length; i++) {
                graphics.lineTo(points[i].x, points[i].y);
            }
            if (isClosed) graphics.closePath();
            return;
        }

        const pattern = this.#getLinePattern(style, thickness);

        // Pass this state object by reference into the segment helper so the dash sequence remains continuous across sharp corners.
        const state = { dashIdx: 0, dashLen: 0, isDrawing: true };
        const limit = isClosed ? points.length + 1 : points.length;

        for (let i = 1; i < limit; i++) {
            const p1 = points[(i - 1) % points.length];
            const p2 = points[i % points.length];
            this.#drawDashSegment(graphics, p1, p2, pattern, state);
        }
    }

    /**
     * Sweeps the stage and forcefully inverts the scale of all edit nodes.
     */
    #updateNodeScales() {
        const invScale = 1 / (this.stage.scale.x || 1);

        const scaleNodes = (container) => {
            if (!container?.children) return;
            for (const child of container.children) {
                if (child.isEditNode) {
                    child.scale.set(invScale);
                } else if (child instanceof PIXI.Container) {
                    scaleNodes(child);
                }
            }
        };

        scaleNodes(this.stage);
        this.regionOverlays.redraw(this.stage.scale.x);
        this.routeOverlays.redraw(this.stage.scale.x);
        this.homelandMarkers.redraw(this.stage.scale.x);
        this.inspectOverlay.redraw(this.stage.scale.x);
        this.geologyLayer.setScale(this.stage.scale.x);
        this.undergroundLayer.setScale(this.stage.scale.x);
        this.#maskEdit?.setScale(this.stage.scale.x);
        this.onCameraMove?.();
    }

    /**
     * Draws a persistently pulsing cyan bounding box and text label to preview an upcoming action.
     */
    showActionPreview(bounds, actionLabel = "") {
        this.clearActionPreview();
        if (!bounds || !this.stage) return;

        const trueWidth = bounds.maxX - bounds.minX;
        const trueHeight = bounds.maxY - bounds.minY;
        const centerX = bounds.minX + trueWidth / 2;
        const centerY = bounds.minY + trueHeight / 2;

        this.actionPreview = new PIXI.Container();

        const invScale = 1 / (this.stage.scale.x || 1);
        const pad = FILRODENSWMB.UI.ZOOM.VISUAL_PADDING * invScale;
        const boxX = -trueWidth / 2 - pad;
        const boxY = -trueHeight / 2 - pad;

        // 1. Draw the bounding box
        const graphics = new PIXI.Graphics();
        this.#drawHighlightBox(graphics, trueWidth, trueHeight);
        this.actionPreview.addChild(graphics);

        // 2. Add the dynamic text label
        if (actionLabel) {
            const textStyle = new PIXI.TextStyle({
                fontFamily: "Signika",
                fontSize: 16 * invScale,
                fill: "#00e5ff",
                fontWeight: "bold",
                stroke: "#000000",
                strokeThickness: 4 * invScale,
                dropShadow: true,
                dropShadowColor: "#000000",
                dropShadowBlur: 2,
                dropShadowDistance: 2 * invScale,
            });

            const text = new PIXI.Text(actionLabel, textStyle);
            // Position slightly inside the top-left corner
            text.x = boxX + 8 * invScale;
            text.y = boxY - text.height - 4 * invScale;

            // Safety fallback: if the box is hard against the top of the map, push the text inside the box
            if (centerY + text.y < 0) {
                text.y = boxY + 8 * invScale;
            }

            this.actionPreview.addChild(text);
        }

        this.actionPreview.x = centerX;
        this.actionPreview.y = centerY;
        this.stage.addChild(this.actionPreview);

        // --- ACCESSIBILITY CHECK ---
        const prefersReducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

        if (!prefersReducedMotion) {
            // Standard smooth pulse for users who haven't opted out of motion
            let elapsed = 0;
            this.previewTick = () => {
                if (this.actionPreview.destroyed) return;
                elapsed += 0.05;
                this.actionPreview.alpha = 0.55 + Math.sin(elapsed) * 0.25;
            };
            this.app.ticker.add(this.previewTick);
        } else {
            // Static, fixed state for users with accessibility preferences
            this.actionPreview.alpha = 0.75;
        }
    }

    /**
     * Clears the action preview and halts its animation ticker.
     */
    clearActionPreview() {
        if (this.previewTick) {
            this.app.ticker.remove(this.previewTick);
            this.previewTick = null;
        }
        if (this.actionPreview) {
            // Must pass { children: true } so the text and graphics nodes are purged from VRAM
            this.actionPreview.destroy({ children: true });
            this.actionPreview = null;
        }
    }
}

// Tectonic feature line markers (see StudioCanvas#drawFeatureMarkers): sizes and spacing in screen
// pixels at the zoom they are drawn at, shapes as shares of the marker size
const FEATURE_MARKER = {
    SIZE: 9,
    SPACING: 48,
    TRIANGLE_BASE: 0.6,
    ARROW_LENGTH: 0.6,
    TICK_GAP: 0.2,
    TICK_WIDTH: 2,
    ALPHA: 0.9,
};
