/**
 * The town outside a hold's great gate: an ordinary surface settlement, drawn by the town engine
 * as any other is, built against the foot of the mountain as a coastal town is along its shore.
 * The hold's mountainside is its "sea": the face the hold's gate level drew (town/Cave.js) is its
 * waterline, so the two meet exactly. Its walls run to the rock, which closes the ring on that side;
 * one road leaves it on the surface road's bearing and another climbs to the great gate.
 *
 * Its fields grow its own food and the share of the hold's that comes through the gate.
 *
 * From P-towns' `outside.mjs` (L-under a). Pure: the hold's figures and its gate level in, the
 * town's input out.
 */
import { compass, exitPoint, makeNoise } from "./Geometry.js";
import { planOf } from "./LocalInput.js";
import * as ExactMath from "../../../kernel/util/ExactMath.js";

export const OUTSIDE = Object.freeze({
    /** Its market stands this far (m) out from the mountain's foot, by the gate. */
    CENTRE_INLAND: 80,
    /** The lie of the land before the mountain, where the surface reading gives none: falling away from it (m a km). */
    SLOPE_M_PER_KM: 30,
    /** The store a place keeps above its people's need (Supply.js RESERVE). */
    RESERVE: 0.15,
});

/**
 * @param {object} source
 * @param {object} source.spec - The hold's input (Underground.js).
 * @param {object} source.face - The mountain's foot (town/Cave.js's `outside`, or `mountainFace` below).
 * @param {number[]} source.gateP - The great gate, on the face.
 * @param {object} source.frame - The town's frame (the gate level's, or one of its own).
 * @param {number} source.people - The town's people.
 * @param {number} source.feeds - People of the hold its fields feed besides its own.
 * @param {string} source.name
 */
export function outsideInput({ spec, face, gateP, frame, people, feeds, name }) {
    // Laid out as a walled town however few its people, its houses close inside its wall (a
    // village's plan spreads along its roads with its crofts, and walls little of it)
    const tier = people >= 8000 ? "city" : "town";
    const kind = people >= 8000 ? planOf(tier, people) : "town";
    // The surface cell's reading at the cave mouth (the T0 reading, as a surface town's), where the
    // layer carries one; the stand-ins give a few fields of it
    const surface = spec.surface ?? {};
    const relief = surface.relief ?? {};
    // Its roads: the surface roads leaving the cell (the gate road among them), and one up to the gate
    const surfaceRoads = (surface.routes ?? []).filter((r) => r.transport === "road").map((r) => ({ bearing: r.bearing, class: r.class === "main" ? "main" : "minor" }));
    if (!surfaceRoads.some((r) => r.bearing === spec.gateBearing)) surfaceRoads.unshift({ bearing: spec.gateBearing, class: "main" });
    const river = surface.rivers?.through?.[0] ?? null;
    return {
        id: `${spec.place.id}:outside`,
        name,
        seed: `${spec.seed}:outside`,
        population: people,
        tier,
        kind,
        // Walled, as a hold's outer works are: the mountain closes the ring on its side
        walled: true,
        capital: false,
        fortified: false,
        port: false,
        riverPort: false,
        shore: { body: "mountain", face, centreInland: OUTSIDE.CENTRE_INLAND, centreNear: gateP },
        roads: [...surfaceRoads, { bearing: (spec.gateBearing + 180) % 360, class: "main", to: gateP }],
        waterRoutes: [],
        // A river through the surface cell runs past the town, as a surface town's does
        river: river ? { from: river.from, to: river.to, widthM: river.widthM ?? 10, upstreamKm: river.upstreamKm, rises: river.rises, endsIn: river.endsIn } : null,
        otherRivers: (surface.rivers?.through ?? []).slice(1).map((o) => ({ from: o.from, to: o.to, widthM: o.widthM })),
        water: null,
        kindOfPlace: "mountain foot",
        // The surface cell's lie where the layer reads it; else falling away from the mountain
        relief: { heightM: relief.heightM ?? surface.heightM ?? 400, slopeMPerKm: relief.slopeMPerKm ?? OUTSIDE.SLOPE_M_PER_KM, downhill: relief.downhill ?? spec.gateBearing, lie: relief.lie ?? "flat" },
        climate: surface.climate ?? { temperature: 0.5, moisture: 0.5 },
        biome: surface.biome ?? "GRASSLAND",
        // Lanes towards the surface's neighbouring places, where the reading names them
        neighbours: surface.neighbours ?? [],
        frame,
        frameShare: null,
        ownShare: null,
        ownFood: people * (1 + OUTSIDE.RESERVE) + feeds,
        supply: null,
        // The farms of the country round it are not drawn: its people are the hold's, counted once
        countryDensity: 0,
        security: spec.security ?? 0.5,
        // The surface cell's mix of cultures where the layer carries one (the people of the land
        // before the gate), else the hold's
        cultures: surface.cultures ?? spec.cultures ?? [{ name: "Local", share: 1, openness: 0.5, nameBase: "English" }],
    };
}

/**
 * A mountain's foot for a town before the gate of a place drawn on an open cavern floor, whose
 * floor is a level of its own: on the Entrance level, which shares the place's frame (L-under,
 * decision 78), the land before the mountain reaches in from the frame's edge on the gate's side
 * as a carved hold's gate level has it (town/Cave.js), its foot wandering, straighter by the gate,
 * so the floor's gate road below and the gate above line up. `contains` is the open land.
 */
const FACE = Object.freeze({ SHARE: 0.4, WANDER: 0.35, STRAIGHT: 500, FINE: 8 });

export function mountainFace(seed, bearing, frame) {
    const noise = makeNoise(`${seed}:face`);
    const u = compass(bearing);
    const v = [-u[1], u[0]];
    const half = [frame.width / 2, frame.height / 2];
    const edge = exitPoint([0, 0], u, half, 0);
    const depth = FACE.SHARE * Math.min(frame.width, frame.height);
    const reach = edge[0] * u[0] + edge[1] * u[1] - depth;
    const at = (t) => {
        const fade = Math.min(1, (Math.abs(t) / FACE.STRAIGHT) ** 2);
        return reach + fade * FACE.WANDER * depth * (noise.fbm(t / 520 + 31.1, 6.6, 3) - 0.5) * 2 + FACE.FINE * (noise.value(t / 70 + 2.2, 4.4) - 0.5) * 2;
    };
    const span = ExactMath.hypot(frame.width, frame.height) / 2 + 40;
    const face = [];
    for (let t = -span; t <= span; t += 10) face.push([u[0] * at(t) + v[0] * t, u[1] * at(t) + v[1] * t]);
    const far = ExactMath.hypot(frame.width, frame.height);
    const poly = [...face, [face[face.length - 1][0] + u[0] * far, face[face.length - 1][1] + u[1] * far], [face[0][0] + u[0] * far, face[0][1] + u[1] * far]];
    return {
        bearing,
        u,
        v,
        reach,
        depth,
        at,
        face: face.filter((p) => Math.abs(p[0]) <= half[0] && Math.abs(p[1]) <= half[1]),
        poly,
        into: (p) => p[0] * u[0] + p[1] * u[1] - at(p[0] * v[0] + p[1] * v[1]),
        contains: (p) => p[0] * u[0] + p[1] * u[1] > at(p[0] * v[0] + p[1] * v[1]),
        gate: [u[0] * at(0), u[1] * at(0)],
    };
}
