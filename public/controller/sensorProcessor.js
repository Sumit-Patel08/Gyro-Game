const DEG_TO_RAD = Math.PI / 180;
const RAD_TO_DEG = 180 / Math.PI;

export function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

export function normalizeOrientationAngle(angle) {
  const num = Number(angle);
  if (!Number.isFinite(num)) return 90;
  const mod = ((Math.round(num / 90) * 90) % 360 + 360) % 360;
  if (mod === 0 || mod === 90 || mod === 180 || mod === 270) {
    return mod;
  }
  return 90;
}

export function getScreenOrientationAngle() {
  if (typeof window === 'undefined') return 90;
  if (window.screen?.orientation && typeof window.screen.orientation.angle === 'number') {
    return normalizeOrientationAngle(window.screen.orientation.angle);
  }
  if (typeof window.orientation === 'number') {
    return normalizeOrientationAngle(window.orientation);
  }
  return window.innerWidth >= window.innerHeight ? 90 : 0;
}

/**
 * Gimbal-lock-free steering roll angle extractor from W3C DeviceOrientationEvent (beta, gamma).
 * Uses the world-up gravity projection vector in device coordinates so pitching upright (~90 deg)
 * never causes Euler axis flips, and normalizes landscape angles (90 vs -90/270) so tilting left
 * always produces negative degrees and tilting right always produces positive degrees.
 *
 * @param {number} beta - DeviceOrientation beta in degrees [-180, 180]
 * @param {number} gamma - DeviceOrientation gamma in degrees [-90, 90]
 * @param {number} orientationAngle - Screen orientation angle (0, 90, 180, 270 / -90)
 * @returns {number} Tilt angle in degrees [-90, 90]
 */
export function computeSteeringRollDeg(beta, gamma, orientationAngle = 90) {
  const b = (Number(beta) || 0) * DEG_TO_RAD;
  const g = (Number(gamma) || 0) * DEG_TO_RAD;

  // World UP [0, 0, 1] transformed into device coordinates via (Rx(beta) * Ry(gamma))^T
  const cosB = Math.cos(b);
  const gx = -Math.sin(g) * cosB;
  const gy = Math.sin(b);
  const gz = Math.cos(g) * cosB;

  const angle = normalizeOrientationAngle(orientationAngle);
  let rad = 0;

  if (angle === 90) {
    // Landscape-Left (earpiece on left, charging port on right)
    rad = Math.atan2(gy, Math.hypot(gx, gz));
  } else if (angle === 270) {
    // Landscape-Right (-90 deg, earpiece on right, charging port on left)
    rad = Math.atan2(-gy, Math.hypot(gx, gz));
  } else if (angle === 180) {
    // Upside-down portrait
    rad = Math.atan2(gx, Math.hypot(gy, gz));
  } else {
    // Standard portrait (0 deg)
    rad = Math.atan2(-gx, Math.hypot(gy, gz));
  }

  return clamp(rad * RAD_TO_DEG, -90, 90);
}

export class SensorProcessor {
  /**
   * @param {object} [options]
   * @param {number} [options.maxTiltDeg=45] - Tilt angle for full +/-1 steering lock
   * @param {number} [options.deadzoneDeg=3] - Center deadzone in degrees
   * @param {number} [options.emaAlpha=0.28] - EMA smoothing factor in (0, 1]
   */
  constructor(options = {}) {
    this.maxTiltDeg = clamp(options.maxTiltDeg ?? 45, 15, 80);
    this.deadzoneDeg = clamp(options.deadzoneDeg ?? 3, 0, 15);
    this.emaAlpha = clamp(options.emaAlpha ?? 0.28, 0.05, 1.0);

    this.centerOffsetDeg = 0;
    this.lastRawDeg = 0;
    this.lastRelativeDeg = 0;
    this.rawNormalized = 0;
    this.smoothedSteer = 0;
  }

  setMaxTiltDeg(deg) {
    this.maxTiltDeg = clamp(Number(deg) || 45, 15, 80);
  }

  setDeadzoneDeg(deg) {
    this.deadzoneDeg = clamp(Number(deg) || 0, 0, 15);
  }

  setEmaAlpha(alpha) {
    this.emaAlpha = clamp(Number(alpha) || 0.28, 0.05, 1.0);
  }

  calibrateCenter() {
    this.centerOffsetDeg = this.lastRawDeg;
    this.rawNormalized = 0;
    this.smoothedSteer = 0;
    return this.centerOffsetDeg;
  }

  resetCalibration() {
    this.centerOffsetDeg = 0;
    this.rawNormalized = 0;
    this.smoothedSteer = 0;
  }

  /**
   * Processes a DeviceOrientation reading through calibration tare, rescaled deadzone,
   * clamping, and Exponential Moving Average (EMA) low-pass filtering.
   */
  processOrientation(beta, gamma, orientationAngle = 90) {
    const rawDeg = computeSteeringRollDeg(beta, gamma, orientationAngle);
    this.lastRawDeg = rawDeg;

    const relativeDeg = rawDeg - this.centerOffsetDeg;
    this.lastRelativeDeg = relativeDeg;

    const absRel = Math.abs(relativeDeg);
    let effectiveDeg = 0;
    if (absRel > this.deadzoneDeg) {
      effectiveDeg = Math.sign(relativeDeg) * (absRel - this.deadzoneDeg);
    }

    const effectiveSpan = Math.max(5, this.maxTiltDeg - this.deadzoneDeg);
    const rawNormalized = clamp(effectiveDeg / effectiveSpan, -1, 1);
    this.rawNormalized = rawNormalized;

    let smoothed = this.emaAlpha * rawNormalized + (1 - this.emaAlpha) * this.smoothedSteer;
    if (rawNormalized === 0 && Math.abs(smoothed) < 0.002) {
      smoothed = 0;
    }
    this.smoothedSteer = clamp(smoothed, -1, 1);

    return {
      rawDeg,
      relativeDeg,
      rawNormalized: this.rawNormalized,
      steer: this.smoothedSteer,
      centerOffsetDeg: this.centerOffsetDeg,
    };
  }
}
