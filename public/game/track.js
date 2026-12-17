// Long 3D Alpine Mountain Circuit geometry, elevation profile, hurdles, and checkpoints.

const TRACK_CONTROL_POINTS = [
  { x: 0, y: 0, z: 0 },
  { x: 0, y: 2, z: -155 },
  { x: 14, y: 14, z: -305 },
  { x: 95, y: 29, z: -415 },
  { x: 240, y: 38, z: -425 },
  { x: 368, y: 32, z: -345 },
  { x: 408, y: 21, z: -205 },
  { x: 326, y: 13, z: -98 },
  { x: 382, y: 9, z: 22 },
  { x: 312, y: 17, z: 152 },
  { x: 172, y: 11, z: 218 },
  { x: 38, y: 3, z: 182 },
  { x: -12, y: 0, z: 92 },
];

export const TRACK_ROAD_HALF_WIDTH = 10.5;
export const TRACK_KERB_WIDTH = 1.4;
export const TRACK_WALL_HALF_WIDTH = 14.5;

function catmullRom(p0, p1, p2, p3, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  return (
    0.5 *
    (2 * p1 +
      (-p0 + p2) * t +
      (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 +
      (-p0 + 3 * p1 - 3 * p2 + p3) * t3)
  );
}

/**
 * Generates dense closed-loop 3D centerline samples with tangents, normals, slope, and cumulative distance.
 */
export function buildTrackSamples(samplesPerSegment = 28) {
  const n = TRACK_CONTROL_POINTS.length;
  const points = [];

  for (let i = 0; i < n; i++) {
    const p0 = TRACK_CONTROL_POINTS[(i - 1 + n) % n];
    const p1 = TRACK_CONTROL_POINTS[i];
    const p2 = TRACK_CONTROL_POINTS[(i + 1) % n];
    const p3 = TRACK_CONTROL_POINTS[(i + 2) % n];

    for (let s = 0; s < samplesPerSegment; s++) {
      const t = s / samplesPerSegment;
      points.push({
        x: catmullRom(p0.x, p1.x, p2.x, p3.x, t),
        y: catmullRom(p0.y, p1.y, p2.y, p3.y, t),
        z: catmullRom(p0.z, p1.z, p2.z, p3.z, t),
      });
    }
  }

  let totalLength = 0;
  const samples = points.map((pt, idx) => {
    const prev = points[(idx - 1 + points.length) % points.length];
    const next = points[(idx + 1) % points.length];
    const dx = next.x - prev.x;
    const dy = next.y - prev.y;
    const dz = next.z - prev.z;
    const horizLen = Math.hypot(dx, dz) || 1;

    const tx = dx / horizLen;
    const tz = dz / horizLen;
    // Right-hand lateral normal in XZ plane
    const nx = -tz;
    const nz = tx;
    const slope = dy / horizLen;

    if (idx > 0) {
      totalLength += Math.hypot(pt.x - prev.x, pt.y - prev.y, pt.z - prev.z);
    }

    return {
      index: idx,
      x: pt.x,
      y: pt.y,
      z: pt.z,
      tx,
      tz,
      nx,
      nz,
      slope,
      distance: totalLength,
    };
  });

  // Add closing segment length
  const first = samples[0];
  const last = samples[samples.length - 1];
  totalLength += Math.hypot(first.x - last.x, first.y - last.y, first.z - last.z);

  return { samples, totalLength };
}

/**
 * Generates deterministic track hurdles (concrete chicanes & knockable cone gates)
 * positioned cleanly along the mountain highway while leaving fast navigable lines.
 */
export function buildTrackHurdles(samples) {
  const hurdles = [];
  const count = samples.length;

  // Chicane concrete barriers placed strategically on fast sections
  const barrierPlacements = [
    { frac: 0.08, lateral: 4.4 },
    { frac: 0.14, lateral: -4.4 },
    { frac: 0.27, lateral: 0.0 },   // Center split chicane on high ridge!
    { frac: 0.36, lateral: -4.8 },
    { frac: 0.45, lateral: 4.6 },
    { frac: 0.62, lateral: -4.2 },
    { frac: 0.74, lateral: 4.5 },
    { frac: 0.87, lateral: -4.6 },
  ];

  barrierPlacements.forEach((spec, idx) => {
    const s = samples[Math.floor(spec.frac * count) % count];
    hurdles.push({
      id: `barrier-${idx}`,
      type: 'barrier',
      x: s.x + s.nx * spec.lateral,
      y: s.y,
      z: s.z + s.nz * spec.lateral,
      yaw: Math.atan2(-s.tx, -s.tz),
      radius: 2.35, // effective collision radius for solid barrier
      halfWidth: 2.2,
      halfDepth: 0.7,
      knocked: false,
      vx: 0,
      vy: 0,
      vz: 0,
    });
  });

  // Knockable orange racing cone slalom clusters
  const coneGroups = [
    { frac: 0.045, offsets: [-5.5, 0, 5.5] },
    { frac: 0.21, offsets: [-3.5, 3.5] },
    { frac: 0.315, offsets: [-6.0, 6.0] },
    { frac: 0.52, offsets: [-4.0, 0, 4.0] },
    { frac: 0.68, offsets: [-5.0, 5.0] },
    { frac: 0.81, offsets: [-3.2, 3.2] },
    { frac: 0.93, offsets: [-5.2, 0] },
  ];

  let coneId = 0;
  for (const grp of coneGroups) {
    const baseIdx = Math.floor(grp.frac * count) % count;
    grp.offsets.forEach((lat, step) => {
      const s = samples[(baseIdx + step * 3) % count];
      hurdles.push({
        id: `cone-${coneId++}`,
        type: 'cone',
        homeX: s.x + s.nx * lat,
        homeY: s.y,
        homeZ: s.z + s.nz * lat,
        x: s.x + s.nx * lat,
        y: s.y,
        z: s.z + s.nz * lat,
        yaw: 0,
        radius: 0.65,
        knocked: false,
        vx: 0,
        vy: 0,
        vz: 0,
        rx: 0,
        rz: 0,
      });
    });
  }

  return hurdles;
}

export class TrackSampler {
  constructor() {
    const { samples, totalLength } = buildTrackSamples(28);
    this.samples = samples;
    this.totalLength = totalLength;
  }

  /**
   * Finds the closest point on the closed 3D track spline to (x, z),
   * returning interpolated elevation y, road slope, tangent, and surface type.
   */
  queryPosition(x, z) {
    let bestIdx = 0;
    let bestDistSq = Infinity;

    for (let i = 0; i < this.samples.length; i++) {
      const s = this.samples[i];
      const dx = x - s.x;
      const dz = z - s.z;
      const dSq = dx * dx + dz * dz;
      if (dSq < bestDistSq) {
        bestDistSq = dSq;
        bestIdx = i;
      }
    }

    const curr = this.samples[bestIdx];
    const next = this.samples[(bestIdx + 1) % this.samples.length];
    const segX = next.x - curr.x;
    const segZ = next.z - curr.z;
    const segLenSq = segX * segX + segZ * segZ || 1;
    const proj = Math.max(0, Math.min(1, ((x - curr.x) * segX + (z - curr.z) * segZ) / segLenSq));

    const cx = curr.x + segX * proj;
    const cy = curr.y + (next.y - curr.y) * proj;
    const cz = curr.z + segZ * proj;
    const dx = x - cx;
    const dz = z - cz;
    const dist = Math.hypot(dx, dz);

    const progress = (bestIdx + proj) / this.samples.length;

    return {
      closestX: cx,
      closestY: cy,
      closestZ: cz,
      offsetX: dx,
      offsetZ: dz,
      distanceFromCenter: dist,
      tangentX: curr.tx,
      tangentZ: curr.tz,
      slope: curr.slope + (next.slope - curr.slope) * proj,
      progress,
      onAsphalt: dist <= TRACK_ROAD_HALF_WIDTH,
      onKerb: dist > TRACK_ROAD_HALF_WIDTH && dist <= TRACK_ROAD_HALF_WIDTH + TRACK_KERB_WIDTH,
      onGrass: dist > TRACK_ROAD_HALF_WIDTH + TRACK_KERB_WIDTH,
    };
  }
}
