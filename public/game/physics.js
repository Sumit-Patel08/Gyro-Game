import { TRACK_WALL_HALF_WIDTH, TrackSampler } from './track.js';

function clamp(v, min, max) {
  return Math.min(max, Math.max(min, v));
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

export class VehiclePhysics {
  constructor(trackSampler = new TrackSampler()) {
    this.track = trackSampler;
    this.reset();
  }

  reset() {
    // Spawn on the start/finish straight facing -Z
    this.x = 0;
    this.y = 0;
    this.z = 0;
    this.heading = 0; // Three.js rotation.y: 0 faces -Z

    this.vx = 0;
    this.vz = 0;
    this.yawRate = 0;

    this.speed = 0; // signed forward speed (m/s)
    this.speedKmh = 0;
    this.lateralSpeed = 0;
    this.wheelRotation = 0;
    this.visualSteerAngle = 0;

    // Suspension dynamics
    this.pitch = 0;
    this.roll = 0;
    this.prevForwardSpeed = 0;

    // Powertrain
    this.gear = 'P';
    this.rpm = 850;
    this.autoStep = 1;
    this.drifting = false;
    this.surface = 'asphalt';
    this.hitWall = false;
  }

  /**
   * Advances vehicle physics by a fixed timestep dt (seconds).
   */
  step(input, dt) {
    const steerInput = clamp(Number(input.steer) || 0, -1, 1);
    const throttle = clamp(Number(input.throttle) || 0, 0, 1);
    const brake = clamp(Number(input.brake) || 0, 0, 1);
    const handbrake = Boolean(input.handbrake);
    const gear = input.gear || 'D';
    this.gear = gear;

    // Car local basis in XZ plane (Three.js rotation.y = heading)
    const fwdX = -Math.sin(this.heading);
    const fwdZ = -Math.cos(this.heading);
    const rightX = Math.cos(this.heading);
    const rightZ = -Math.sin(this.heading);

    let vForward = this.vx * fwdX + this.vz * fwdZ;
    let vLateral = this.vx * rightX + this.vz * rightZ;

    // Track surface query
    const trackInfo = this.track.queryPosition(this.x, this.z);
    this.surface = trackInfo.onAsphalt ? 'asphalt' : trackInfo.onKerb ? 'kerb' : 'grass';

    // Longitudinal acceleration force
    let longAccel = 0;
    const maxForwardSpeed = 52; // ~187 km/h
    const maxReverseSpeed = 18; // ~65 km/h

    if (gear === 'P') {
      // Park lock holds car firmly stationary
      const parkDecel = 70 * dt;
      if (Math.abs(vForward) <= parkDecel) vForward = 0;
      else vForward -= Math.sign(vForward) * parkDecel;
    } else if (gear === 'D') {
      if (throttle > 0) {
        const speedRatio = clamp(Math.max(0, vForward) / maxForwardSpeed, 0, 1);
        const engineTorque = 19.5 * (1 - 0.68 * speedRatio * speedRatio);
        longAccel += throttle * engineTorque;
      }
      if (brake > 0) {
        if (vForward > 0.25) {
          longAccel -= brake * 30;
        } else {
          // Hold stationary at zero if braking while stopped in D
          const hold = 24 * dt;
          if (Math.abs(vForward) <= hold) vForward = 0;
        }
      }
    } else if (gear === 'R') {
      if (throttle > 0) {
        const revRatio = clamp(Math.max(0, -vForward) / maxReverseSpeed, 0, 1);
        const revTorque = 13.5 * (1 - 0.72 * revRatio);
        longAccel -= throttle * revTorque;
      }
      if (brake > 0) {
        if (vForward < -0.25) {
          longAccel += brake * 28;
        } else {
          const hold = 24 * dt;
          if (Math.abs(vForward) <= hold) vForward = 0;
        }
      }
    } else if (gear === 'N') {
      if (brake > 0 && Math.abs(vForward) > 0.05) {
        longAccel -= Math.sign(vForward) * brake * 26;
      }
    }

    // Handbrake braking force
    if (handbrake && Math.abs(vForward) > 0.05) {
      longAccel -= Math.sign(vForward) * 16;
    }

    // Rolling resistance + grass drag + aerodynamic drag
    const surfaceDrag = this.surface === 'grass' ? 2.4 : this.surface === 'kerb' ? 0.55 : 0.35;
    const aeroDrag = 0.0042 * vForward * Math.abs(vForward);
    longAccel -= vForward * surfaceDrag + aeroDrag;

    vForward += longAccel * dt;

    // Clean zero-snap when stopped without throttle
    if (throttle === 0 && Math.abs(vForward) < 0.12 && (brake > 0 || handbrake || gear === 'P')) {
      vForward = 0;
    }

    // Speed-sensitive steering geometry
    const absSpeed = Math.abs(vForward);
    const maxWheelSteer = 0.52;
    const speedAttenuation = 1 / (1 + absSpeed * 0.032);
    const targetVisualSteer = steerInput * maxWheelSteer * clamp(0.45 + speedAttenuation * 0.55, 0.38, 1);
    this.visualSteerAngle = lerp(this.visualSteerAngle, targetVisualSteer, clamp(14 * dt, 0, 1));

    // Steering yaw rate (zero when parked/stationary)
    const wheelBase = 2.65;
    const steerSensitivity = (absSpeed / wheelBase) * clamp(1.15 - absSpeed * 0.011, 0.42, 1.15);
    const directionSign = vForward >= -0.05 ? 1 : -1;
    const driftBoost = handbrake && absSpeed > 5 ? 1.32 : 1.0;

    let targetYawRate = 0;
    if (absSpeed > 0.2 && gear !== 'P') {
      // Positive steerInput = turn RIGHT -> decrease Three.js heading
      targetYawRate = -steerInput * maxWheelSteer * speedAttenuation * steerSensitivity * directionSign * driftBoost;
      targetYawRate = clamp(targetYawRate, -2.8, 2.8);
    }

    this.yawRate = lerp(this.yawRate, targetYawRate, clamp((handbrake ? 7 : 12) * dt, 0, 1));
    this.heading += this.yawRate * dt;

    // Lateral tire grip (reduced during handbrake for drifting)
    const lateralGrip = handbrake ? 2.4 : this.surface === 'grass' ? 6.5 : 11.2;
    vLateral -= vLateral * clamp(lateralGrip * dt, 0, 1);

    // Induce slight outward tail slip during aggressive handbrake turns
    if (handbrake && absSpeed > 6 && Math.abs(steerInput) > 0.15) {
      vLateral += -steerInput * Math.min(absSpeed, 25) * 0.38 * dt;
    }

    this.drifting = Math.abs(vLateral) > 2.2 || (handbrake && absSpeed > 5);

    // Reconstruct world velocity from updated heading + local components
    const newFwdX = -Math.sin(this.heading);
    const newFwdZ = -Math.cos(this.heading);
    const newRightX = Math.cos(this.heading);
    const newRightZ = -Math.sin(this.heading);

    this.vx = newFwdX * vForward + newRightX * vLateral;
    this.vz = newFwdZ * vForward + newRightZ * vLateral;

    this.x += this.vx * dt;
    this.z += this.vz * dt;

    // Outer track guardrail boundary collision (soft elastic push-back + friction)
    this.hitWall = false;
    const postTrack = this.track.queryPosition(this.x, this.z);
    if (postTrack.distanceFromCenter > TRACK_WALL_HALF_WIDTH) {
      this.hitWall = true;
      const nx = postTrack.offsetX / (postTrack.distanceFromCenter || 1);
      const nz = postTrack.offsetZ / (postTrack.distanceFromCenter || 1);
      this.x = postTrack.closestX + nx * TRACK_WALL_HALF_WIDTH;
      this.z = postTrack.closestZ + nz * TRACK_WALL_HALF_WIDTH;

      // Remove outward normal velocity component and scrub speed slightly
      const vn = this.vx * nx + this.vz * nz;
      if (vn > 0) {
        this.vx -= 1.25 * vn * nx;
        this.vz -= 1.25 * vn * nz;
      }
      this.vx *= 0.88;
      this.vz *= 0.88;
      vForward *= 0.88;
    }

    // Wheel spin & suspension pitch/roll
    this.speed = vForward;
    this.speedKmh = Math.abs(vForward) * 3.6;
    this.lateralSpeed = vLateral;
    this.wheelRotation += (vForward / 0.34) * dt;

    const actualLongAccel = (vForward - this.prevForwardSpeed) / dt;
    this.prevForwardSpeed = vForward;

    const targetPitch = clamp(actualLongAccel * 0.0022, -0.055, 0.055);
    const targetRoll = clamp(-vForward * this.yawRate * 0.0038, -0.08, 0.08);
    this.pitch = lerp(this.pitch, targetPitch, clamp(10 * dt, 0, 1));
    this.roll = lerp(this.roll, targetRoll, clamp(10 * dt, 0, 1));

    // Subtle kerb/grass chassis vibration height
    const rumbleAmp = this.surface === 'kerb' ? 0.018 : this.surface === 'grass' ? 0.025 : 0;
    this.y = rumbleAmp > 0 && absSpeed > 1 ? Math.sin(this.wheelRotation * 3.5) * rumbleAmp : 0;

    // Simulated RPM & 6-speed auto gear step
    this.updatePowertrainRpm(throttle, gear, absSpeed, dt);
  }

  updatePowertrainRpm(throttle, gear, absSpeed, dt) {
    let targetRpm = 850;
    if (gear === 'P' || gear === 'N') {
      targetRpm = 850 + throttle * 4600;
      this.autoStep = 1;
    } else if (gear === 'R') {
      targetRpm = 950 + clamp(absSpeed / 18, 0, 1) * 5400;
      this.autoStep = 1;
    } else {
      const kmh = absSpeed * 3.6;
      const thresholds = [0, 32, 62, 95, 130, 162, 210];
      let step = 1;
      while (step < 6 && kmh > thresholds[step]) {
        step += 1;
      }
      this.autoStep = step;
      const low = thresholds[step - 1] * 0.72;
      const high = thresholds[step];
      const gearFrac = clamp((kmh - low) / Math.max(10, high - low), 0, 1);
      targetRpm = 1400 + gearFrac * 5400 + throttle * 450;
      if (kmh < 2 && throttle < 0.05) {
        targetRpm = 850;
      }
    }
    this.rpm = lerp(this.rpm, clamp(targetRpm, 820, 7400), clamp(10 * dt, 0, 1));
  }
}
