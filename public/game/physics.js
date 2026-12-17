import { TRACK_WALL_HALF_WIDTH, TrackSampler, buildTrackHurdles } from './track.js';

function clamp(v, min, max) {
  return Math.min(max, Math.max(min, v));
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

// BMW M5 Competition inspired 5-speed sequential ratios (speed in m/s)
export const GEAR_SPECS = {
  '1': { minSpeed: 0, maxSpeed: 22.0, peakAccel: 28.0 },   // ~79 km/h
  '2': { minSpeed: 8, maxSpeed: 36.0, peakAccel: 23.0 },   // ~130 km/h
  '3': { minSpeed: 18, maxSpeed: 53.0, peakAccel: 19.0 },  // ~191 km/h
  '4': { minSpeed: 30, maxSpeed: 71.0, peakAccel: 16.0 },  // ~255 km/h
  '5': { minSpeed: 42, maxSpeed: 87.5, peakAccel: 14.0 },  // ~315 km/h
};

export const VALID_GEARS = ['R', 'N', '1', '2', '3', '4', '5'];

export class VehiclePhysics {
  constructor(trackSampler = new TrackSampler()) {
    this.track = trackSampler;
    this.hurdles = buildTrackHurdles(this.track.samples);
    this.reset();
  }

  reset() {
    this.x = 0;
    this.y = 0;
    this.z = 0;
    this.heading = 0; // Three.js rotation.y: 0 faces -Z

    this.vx = 0;
    this.vz = 0;
    this.yawRate = 0;

    this.speed = 0;
    this.speedKmh = 0;
    this.lateralSpeed = 0;
    this.wheelRotation = 0;
    this.visualSteerAngle = 0;

    // Suspension & slope pitch/roll
    this.roadPitch = 0;
    this.pitch = 0;
    this.roll = 0;
    this.prevForwardSpeed = 0;

    // Powertrain
    this.gear = '1';
    this.prevGear = '1';
    this.rpm = 900;
    this.shiftFlashTimer = 0;
    this.drifting = false;
    this.surface = 'asphalt';
    this.hitWall = false;
    this.impactStrength = 0;

    // Lap & checkpoint state
    this.trackProgress = 0;
    this.highestSector = 0;
    this.lap = 1;
    this.lapTimeMs = 0;
    this.lastLapMs = null;
    this.bestLapMs = null;
    this.conesKnocked = 0;

    // Restore knockable cones
    for (const h of this.hurdles) {
      if (h.type === 'cone') {
        h.x = h.homeX;
        h.y = h.homeY;
        h.z = h.homeZ;
        h.knocked = false;
        h.vx = 0;
        h.vy = 0;
        h.vz = 0;
        h.rx = 0;
        h.rz = 0;
      }
    }
  }

  /**
   * Advances vehicle physics, 5-speed powertrain, 3D elevation, and hurdle collisions by dt.
   */
  step(input, dt) {
    const steerInput = clamp(Number(input.steer) || 0, -1, 1);
    const throttle = clamp(Number(input.throttle) || 0, 0, 1);
    const brake = clamp(Number(input.brake) || 0, 0, 1);
    const handbrake = Boolean(input.handbrake);

    const requestedGear = String(input.gear || '1');
    const gear = VALID_GEARS.includes(requestedGear) ? requestedGear : '1';

    if (gear !== this.prevGear) {
      if (this.speedKmh > 18 && gear !== 'N') {
        this.shiftFlashTimer = 0.16;
      }
      this.prevGear = gear;
    }
    this.gear = gear;
    if (this.shiftFlashTimer > 0) {
      this.shiftFlashTimer = Math.max(0, this.shiftFlashTimer - dt);
    }

    // Car local basis in XZ plane
    const fwdX = -Math.sin(this.heading);
    const fwdZ = -Math.cos(this.heading);
    const rightX = Math.cos(this.heading);
    const rightZ = -Math.sin(this.heading);

    let vForward = this.vx * fwdX + this.vz * fwdZ;
    let vLateral = this.vx * rightX + this.vz * rightZ;

    // 3D Track surface + slope query
    const trackInfo = this.track.queryPosition(this.x, this.z);
    this.surface = trackInfo.onAsphalt ? 'asphalt' : trackInfo.onKerb ? 'kerb' : 'grass';

    // Align road slope along car forward direction
    const forwardAlignment = fwdX * trackInfo.tangentX + fwdZ * trackInfo.tangentZ;
    const alignedSlope = trackInfo.slope * forwardAlignment;
    this.roadPitch = lerp(this.roadPitch, Math.atan(alignedSlope), clamp(8 * dt, 0, 1));

    // Longitudinal forces
    let longAccel = -9.81 * alignedSlope * 0.65;
    const maxReverseSpeed = 19; // ~68 km/h

    if (gear === 'R') {
      if (throttle > 0) {
        const revRatio = clamp(Math.max(0, -vForward) / maxReverseSpeed, 0, 1);
        longAccel -= throttle * 15.5 * (1 - 0.72 * revRatio);
      }
      if (brake > 0) {
        if (vForward < -0.3) longAccel += brake * 36;
        else vForward = lerp(vForward, 0, clamp(16 * dt, 0, 1));
      }
    } else if (gear === 'N') {
      if (brake > 0 && Math.abs(vForward) > 0.05) {
        longAccel -= Math.sign(vForward) * brake * 36;
      }
    } else {
      // Sequential Forward Gears 1..5
      const spec = GEAR_SPECS[gear];
      if (throttle > 0) {
        if (vForward >= spec.maxSpeed) {
          // Soft rev limiter bounce
          longAccel -= (vForward - spec.maxSpeed) * 14;
        } else {
          // Torque efficiency: drops if lugging in too high a gear at low speed
          const lugFactor =
            vForward < spec.minSpeed
              ? clamp(0.32 + 0.68 * (Math.max(0, vForward) / Math.max(1, spec.minSpeed)), 0.32, 1)
              : 1.0;
          const gearRatioFrac = clamp(Math.max(0, vForward) / spec.maxSpeed, 0, 1);
          const powerCurve = 1 - 0.25 * gearRatioFrac * gearRatioFrac;
          longAccel += throttle * spec.peakAccel * lugFactor * powerCurve;
        }
      }
      if (brake > 0) {
        if (vForward > 0.3) {
          longAccel -= brake * 40; // M Carbon-Ceramic brakes!
        } else {
          vForward = lerp(vForward, 0, clamp(16 * dt, 0, 1));
        }
      }
    }

    // Handbrake initiates rear slip/drift with light scrub (does NOT dead-stop the car)
    if (handbrake && Math.abs(vForward) > 0.5) {
      const hbDecel = throttle > 0.15 ? 1.8 : 5.0;
      longAccel -= Math.sign(vForward) * hbDecel;
    } else if (handbrake && Math.abs(vForward) <= 0.5) {
      vForward = 0;
    }

    // Paved highway + shoulder apron inside barriers: never brake harshly near track edges
    const surfaceDrag = this.surface === 'grass' ? 0.04 : this.surface === 'kerb' ? 0.03 : 0.024;
    const aeroDrag = 0.00102 * vForward * Math.abs(vForward);
    longAccel -= vForward * surfaceDrag + aeroDrag;

    vForward += longAccel * dt;

    if (throttle === 0 && Math.abs(vForward) < 0.14 && brake > 0) {
      vForward = 0;
    }

    // Speed-sensitive steering (stable at 300 km/h, agile in mountain hairpins)
    const absSpeed = Math.abs(vForward);
    const maxWheelSteer = 0.54;
    const speedAttenuation = 1 / (1 + absSpeed * 0.026);
    const targetVisualSteer =
      steerInput * maxWheelSteer * clamp(0.42 + speedAttenuation * 0.58, 0.32, 1);
    this.visualSteerAngle = lerp(this.visualSteerAngle, targetVisualSteer, clamp(15 * dt, 0, 1));

    const wheelBase = 2.98; // BMW M5 F90 wheelbase
    const steerSensitivity = (absSpeed / wheelBase) * clamp(1.2 - absSpeed * 0.0095, 0.36, 1.2);
    const directionSign = vForward >= -0.05 ? 1 : -1;
    const isDriftingInput = handbrake && absSpeed > 4.0;
    const driftBoost = isDriftingInput ? 1.28 : 1.0;

    let targetYawRate = 0;
    if (absSpeed > 0.25) {
      targetYawRate =
        -steerInput * maxWheelSteer * speedAttenuation * steerSensitivity * directionSign * driftBoost;
      const maxYaw = isDriftingInput ? 1.85 : 2.55;
      targetYawRate = clamp(targetYawRate, -maxYaw, maxYaw);
    }

    this.yawRate = lerp(this.yawRate, targetYawRate, clamp((isDriftingInput ? 7.5 : 13) * dt, 0, 1));
    const dYaw = this.yawRate * dt;
    this.heading += dYaw;

    // Preserve world momentum across yaw rotation so turning kicks the tail out naturally
    const cosD = Math.cos(dYaw);
    const sinD = Math.sin(dYaw);
    const rotForward = vForward * cosD - vLateral * sinD;
    const rotLateral = vForward * sinD + vLateral * cosD;
    vForward = rotForward;
    vLateral = rotLateral;

    // Tire lateral grip: crisp in normal driving, controllable powerslide during handbrake drift
    const lateralGrip = isDriftingInput ? 2.6 : 9.2;
    vLateral -= vLateral * clamp(lateralGrip * dt, 0, 1);

    if (isDriftingInput && Math.abs(steerInput) > 0.1) {
      vLateral += -steerInput * Math.min(absSpeed, 28) * 0.22 * dt;
    }

    this.drifting = Math.abs(vLateral) > 2.2 || (isDriftingInput && Math.abs(steerInput) > 0.1);

    // Reconstruct XZ velocity
    const newFwdX = -Math.sin(this.heading);
    const newFwdZ = -Math.cos(this.heading);
    const newRightX = Math.cos(this.heading);
    const newRightZ = -Math.sin(this.heading);

    this.vx = newFwdX * vForward + newRightX * vLateral;
    this.vz = newFwdZ * vForward + newRightZ * vLateral;

    this.x += this.vx * dt;
    this.z += this.vz * dt;

    // Outer mountain guardrail collision
    this.hitWall = false;
    this.impactStrength = Math.max(0, this.impactStrength - dt * 3.5);

    const postTrack = this.track.queryPosition(this.x, this.z);
    if (postTrack.distanceFromCenter > TRACK_WALL_HALF_WIDTH) {
      this.hitWall = true;
      const nx = postTrack.offsetX / (postTrack.distanceFromCenter || 1);
      const nz = postTrack.offsetZ / (postTrack.distanceFromCenter || 1);
      this.x = postTrack.closestX + nx * TRACK_WALL_HALF_WIDTH;
      this.z = postTrack.closestZ + nz * TRACK_WALL_HALF_WIDTH;

      const vn = this.vx * nx + this.vz * nz;
      if (vn > 0) {
        this.impactStrength = clamp(vn / 28, 0.12, 0.8);
        // Asphalt-style wall slide: cancel outward velocity without slamming brakes
        this.vx -= 1.08 * vn * nx;
        this.vz -= 1.08 * vn * nz;
        this.vx *= 0.985;
        this.vz *= 0.985;
      }
    }

    // Track Hurdle & Knockable Cone Collisions
    this.resolveHurdleCollisions(dt);

    // Smooth elevation tracking with zero vertical wheel-rumble bounce
    const finalTrack = this.track.queryPosition(this.x, this.z);
    this.y = lerp(this.y, finalTrack.closestY, clamp(28 * dt, 0, 1));

    this.speed = this.vx * newFwdX + this.vz * newFwdZ;
    this.speedKmh = Math.hypot(this.vx, this.vz) * 3.6;
    this.lateralSpeed = vLateral;
    this.wheelRotation += (this.speed / 0.35) * dt;

    const actualLongAccel = (this.speed - this.prevForwardSpeed) / dt;
    this.prevForwardSpeed = this.speed;

    const targetPitch = clamp(actualLongAccel * 0.0018, -0.055, 0.055);
    const targetRoll = clamp(-this.speed * this.yawRate * 0.0032, -0.085, 0.085);
    this.pitch = lerp(this.pitch, targetPitch, clamp(10 * dt, 0, 1));
    this.roll = lerp(this.roll, targetRoll, clamp(10 * dt, 0, 1));

    // Powertrain RPM & Lap Timer
    this.updatePowertrainRpm(throttle, gear, Math.abs(this.speed), dt);
    this.updateLapProgress(finalTrack.progress, dt);
  }

  resolveHurdleCollisions(dt) {
    const carRadius = 1.45;
    for (const h of this.hurdles) {
      if (h.type === 'cone') {
        if (h.knocked) {
          // Simulate flying cone gravity + ground settle
          if (h.y > h.homeY || h.vy > 0) {
            h.vy -= 22 * dt;
            h.x += h.vx * dt;
            h.y += h.vy * dt;
            h.z += h.vz * dt;
            h.rx += 9 * dt;
            h.rz += 6 * dt;
            if (h.y <= h.homeY) {
              h.y = h.homeY;
              h.vy = 0;
              h.vx *= 0.4;
              h.vz *= 0.4;
            }
          }
          continue;
        }

        const dx = h.x - this.x;
        const dz = h.z - this.z;
        const dist = Math.hypot(dx, dz);
        if (dist < carRadius + h.radius) {
          h.knocked = true;
          this.conesKnocked += 1;
          const speedMag = Math.hypot(this.vx, this.vz);
          const nx = dx / (dist || 1);
          const nz = dz / (dist || 1);
          h.vx = this.vx * 1.25 + nx * (4 + speedMag * 0.35);
          h.vz = this.vz * 1.25 + nz * (4 + speedMag * 0.35);
          h.vy = 5.5 + clamp(speedMag * 0.22, 0, 11);
          this.vx *= 0.975;
          this.vz *= 0.975;
          this.impactStrength = Math.max(this.impactStrength, 0.18);
        }
      } else if (h.type === 'barrier') {
        const dx = this.x - h.x;
        const dz = this.z - h.z;
        const dist = Math.hypot(dx, dz);
        const minDist = carRadius + h.radius;
        if (dist < minDist) {
          const nx = dx / (dist || 1);
          const nz = dz / (dist || 1);
          this.x = h.x + nx * minDist;
          this.z = h.z + nz * minDist;

          const vn = this.vx * nx + this.vz * nz;
          if (vn < 0) {
            this.impactStrength = clamp(-vn / 20, 0.3, 1.0);
            this.vx -= 1.35 * vn * nx;
            this.vz -= 1.35 * vn * nz;
          }
          this.vx *= 0.65;
          this.vz *= 0.65;
          this.hitWall = true;
        }
      }
    }
  }

  updatePowertrainRpm(throttle, gear, absSpeed, dt) {
    let targetRpm = 880;
    if (gear === 'N') {
      targetRpm = 880 + throttle * 5600;
    } else if (gear === 'R') {
      targetRpm = 1000 + clamp(absSpeed / 19, 0, 1) * 5800 + throttle * 350;
    } else {
      const spec = GEAR_SPECS[gear] || GEAR_SPECS['1'];
      const frac = clamp(absSpeed / spec.maxSpeed, 0, 1);
      targetRpm = 1250 + frac * 6050 + throttle * 300;
      if (absSpeed < 1.2 && throttle < 0.05) {
        targetRpm = 880;
      }
    }
    this.rpm = lerp(this.rpm, clamp(targetRpm, 850, 7600), clamp(12 * dt, 0, 1));
  }

  updateLapProgress(progress, dt) {
    this.trackProgress = progress;
    if (this.speed > 1 || this.lapTimeMs > 0) {
      this.lapTimeMs += dt * 1000;
    }

    // Track 4 sequential quarters to validate full lap completion
    const sector = Math.min(3, Math.floor(progress * 4));
    if (sector === this.highestSector + 1) {
      this.highestSector = sector;
    } else if (this.highestSector === 3 && sector === 0 && progress < 0.12) {
      // Completed full mountain lap!
      this.lastLapMs = this.lapTimeMs;
      if (this.bestLapMs === null || this.lapTimeMs < this.bestLapMs) {
        this.bestLapMs = this.lapTimeMs;
      }
      this.lap += 1;
      this.lapTimeMs = 0;
      this.highestSector = 0;
    }
  }
}

