// Whether every room of an underground level can be walked to, promoted from the towns prototype
// (tools/reach.mjs): a flood over the level's open floor (on a 5 m grid, finer for a mine's narrow
// ways) from its plaza, or from a mine's first shaft or adit, and a test of a point in every
// chamber, hall, side cavern, landing, gallery, tunnel and stope. Rivers are crossed (by bridge or
// ford); lakes and pools are not. Used by underground.test.mjs.

/** A point in a region that is open floor: its middle, or the first open one on rings round it. */
function sampleIn(contains, c, r, passable) {
    if (contains(c) && passable(c)) return c;
    for (let ring = 1; ring <= 8; ring++) {
        for (let k = 0; k < 16; k++) {
            const a = (k / 16) * 2 * Math.PI;
            const p = [c[0] + Math.cos(a) * r * (ring / 9), c[1] + Math.sin(a) * r * (ring / 9)];
            if (contains(p) && passable(p)) return p;
        }
    }
    return null;
}

export function reachability(frame, passable, start, rooms, STEP = 5) {
    const W = frame.width;
    const H = frame.height;
    const NX = Math.ceil(W / STEP);
    const NY = Math.ceil(H / STEP);
    const cell = (p) => {
        const i = Math.floor((p[0] + W / 2) / STEP);
        const j = Math.floor((p[1] + H / 2) / STEP);
        return i < 0 || j < 0 || i >= NX || j >= NY ? -1 : j * NX + i;
    };
    const at = (k) => [-W / 2 + ((k % NX) + 0.5) * STEP, -H / 2 + (Math.floor(k / NX) + 0.5) * STEP];
    // Tested only as the flood reaches a cell (0 untested, 1 open, 2 not), so the rock is never walked
    const open = new Uint8Array(NX * NY);
    const isOpen = (k) => {
        if (!open[k]) open[k] = passable(at(k)) ? 1 : 2;
        return open[k] === 1;
    };
    const seen = new Uint8Array(NX * NY);
    const queue = new Int32Array(NX * NY);
    let head = 0;
    let tail = 0;
    const first = cell(start);
    if (first >= 0) {
        open[first] = 1;
        seen[first] = 1;
        queue[tail++] = first;
    }
    while (head < tail) {
        const k = queue[head++];
        const i = k % NX;
        const j = (k / NX) | 0;
        for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
            const ni = i + di;
            const nj = j + dj;
            if (ni < 0 || nj < 0 || ni >= NX || nj >= NY) continue;
            const m = nj * NX + ni;
            if (seen[m] || !isOpen(m)) continue;
            seen[m] = 1;
            queue[tail++] = m;
        }
    }
    // A room is reached if a cell next to its sample point is (the grid is coarser than a narrow way)
    const reached = (p) => {
        const k = cell(p);
        if (k < 0) return false;
        const i = k % NX;
        const j = (k / NX) | 0;
        for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) if (seen[(j + dj) * NX + i + di]) return true;
        return false;
    };
    const unreached = rooms.filter((room) => room.p && !reached(room.p)).map((room) => room.name);
    const unsampled = rooms.filter((room) => !room.p).map((room) => room.name);
    return { rooms: rooms.length, unreached, unsampled };
}

/** The rooms of a settled level (a cave-mode town). */
export function levelRooms(town) {
    const shore = town.shore;
    const cave = shore.cave;
    const passable = (p) => !shore.rockAt(p) && !shore.lakeAt(p);
    const rooms = [];
    for (const [k, ch] of cave.chambers.entries()) rooms.push({ name: `${ch.landing ? "landing" : ch.hall ? "hall" : "chamber"} ${k}`, p: sampleIn(ch.contains, ch.c, ch.rMin, passable) });
    for (const [k, s] of cave.sides.entries()) rooms.push({ name: `side cavern ${k}`, p: sampleIn(s.chamber.contains, s.c, s.chamber.rMin, passable) });
    for (const [k, g] of cave.galleries.entries()) rooms.push({ name: `gallery ${k}`, p: g.points[Math.floor(g.points.length / 2)] });
    for (const [k, t] of cave.tunnels.entries()) {
        const inside = t.points.filter((p) => Math.abs(p[0]) < town.frame.width / 2 - 10 && Math.abs(p[1]) < town.frame.height / 2 - 10);
        rooms.push({ name: `tunnel ${k}`, p: inside[Math.floor(inside.length / 2)] });
    }
    return { passable, start: town.centre, rooms };
}

/** The rooms of a mine. */
export function mineRooms(mine) {
    const passable = (p) => mine.openAt(p);
    const rooms = [];
    for (const [k, pit] of mine.pits.entries()) rooms.push({ name: `pit bottom ${k}`, p: sampleIn(pit.contains, pit.c, pit.rMin, passable) });
    for (const [k, st] of mine.stopes.entries()) rooms.push({ name: `stope ${k}`, p: st.c });
    for (const [k, w] of mine.ways.entries()) rooms.push({ name: `${w.kind} ${k}`, p: w.points[Math.floor(w.points.length / 2)] });
    const start = mine.pits[0]?.c ?? mine.ways.find((w) => w.kind === "adit")?.points[0] ?? mine.ways[0].points[0];
    return { passable, start, rooms };
}
