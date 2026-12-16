// Closed-loop racing circuit geometry shared between 3D world generation and physics boundary checks.

const TRACK_CONTROL_POINTS = [
  { x: 0, z: 0 },
  { x: 0, z: -95 },
  { x: 22, z: -165 },
  { x: 92, z: -195 },
  { x: 165, z: -175 },
  { x: 195, z: -110 },
  { x: 155, z: -55 },
  { x: 145, z: 10 },
  { x: 185, z: 75 },
  { x: 155, z: 145 },
  { x: 80, z: 170 },
  { x: 15, z: 145 },
  { x: -12, z: 85 },
];

export const TRACK_ROAD_HALF_WIDTH = 9.5;
export const TRACK_KERB_WIDTH = 1.25;
export const TRACK_WALL_HALF_WIDTH = 14.0;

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
 * Generates dense closed-loop centerline samples with tangents and normals.
 */
export function buildTrackSamples(samplesPerSegment = 20) {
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
        z: catmullRom(p0.z, p1.z, p2.z, p3.z, t),
      });
    }
  }

  let totalLength = 0;
  const samples = points.map((pt, idx) => {
    const prev = points[(idx - 1 + points.length) % points.length];
    const next = points[(idx + 1) % points.length];
    const dx = next.x - prev.x;
    const dz = next.z - prev.z;
    const len = Math.hypot(dx, dz) || 1;
    const tx = dx / len;
    const tz = dz / len;
    // Right-hand normal in XZ plane
    const nx = -tz;
    const nz = tx;

    if (idx > 0) {
      totalLength += Math.hypot(pt.x - prev.x, pt.z - prev.z);
    }

    return {
      x: pt.x,
      z: pt.z,
      tx,
      tz,
      nx,
      nz,
      distance: totalLength,
    };
  });

  return { samples, totalLength };
}

export class TrackSampler {
  constructor() {
    const { samples, totalLength } = buildTrackSamples(22);
    this.samples = samples;
    this.totalLength = totalLength;
  }

  /**
   * Finds the closest point on the closed track spline to (x, z).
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
    const cz = curr.z + segZ * proj;
    const dx = x - cx;
    const dz = z - cz;
    const dist = Math.hypot(dx, dz);

    return {
      closestX: cx,
      closestZ: cz,
      offsetX: dx,
      offsetZ: dz,
      distanceFromCenter: dist,
      tangentX: curr.tx,
      tangentZ: curr.tz,
      onAsphalt: dist <= TRACK_ROAD_HALF_WIDTH,
      onKerb: dist > TRACK_ROAD_HALF_WIDTH && dist <= TRACK_ROAD_HALF_WIDTH + TRACK_KERB_WIDTH,
      onGrass: dist > TRACK_ROAD_HALF_WIDTH + TRACK_KERB_WIDTH,
    };
  }
}
