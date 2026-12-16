import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SensorProcessor,
  computeSteeringRollDeg,
  normalizeOrientationAngle,
} from '../public/controller/sensorProcessor.js';
import { VehiclePhysics } from '../public/game/physics.js';
import { TRACK_WALL_HALF_WIDTH, TrackSampler } from '../public/game/track.js';
import { RoomManager } from '../dist/server/rooms.js';
import { discoverLanInterfaces } from '../dist/server/network.js';

test('SensorProcessor: landscape 90 vs -90/270 steers left (-) and right (+) consistently', () => {
  assert.equal(normalizeOrientationAngle(-90), 270);
  assert.equal(normalizeOrientationAngle(90), 90);

  // Landscape-Left (90 deg): positive beta = clockwise / steer right (+), negative = left (-)
  const right90 = computeSteeringRollDeg(22, -60, 90);
  const left90 = computeSteeringRollDeg(-22, -60, 90);
  assert.ok(right90 > 20 && right90 < 24, `Expected ~+22 deg, got ${right90}`);
  assert.ok(left90 < -20 && left90 > -24, `Expected ~-22 deg, got ${left90}`);

  // Landscape-Right (-90 / 270 deg): axis flips cleanly so right is still (+) and left is still (-)
  const right270 = computeSteeringRollDeg(-22, 60, 270);
  const left270 = computeSteeringRollDeg(22, 60, -90);
  assert.ok(right270 > 20 && right270 < 24, `Expected ~+22 deg, got ${right270}`);
  assert.ok(left270 < -20 && left270 > -24, `Expected ~-22 deg, got ${left270}`);
});

test('SensorProcessor: gimbal-lock continuity near vertical pitch (|gamma| ~ 90 deg)', () => {
  const beforeFlip = computeSteeringRollDeg(18, -89, 90);
  const afterFlip = computeSteeringRollDeg(162, -85, 90);
  assert.ok(
    Math.abs(beforeFlip - afterFlip) < 0.5,
    `Expected continuous roll across Euler flip, got ${beforeFlip} vs ${afterFlip}`
  );
});

test('SensorProcessor: calibration offset tare, deadzone, EMA smoothing, and [-1, 1] clamping', () => {
  const proc = new SensorProcessor({ maxTiltDeg: 45, deadzoneDeg: 3, emaAlpha: 0.5 });

  // Hold phone tilted +12 deg as resting "center"
  proc.processOrientation(12, -50, 90);
  const offset = proc.calibrateCenter();
  assert.ok(Math.abs(offset - 12) < 0.1);

  // Within +/-3 deg of calibrated center -> deadzone outputs exact 0
  const insideDeadzone = proc.processOrientation(14.5, -50, 90);
  assert.equal(insideDeadzone.steer, 0);

  // Extreme tilt (+85 deg) -> strictly clamped to +1.0 after EMA settles
  let latest = 0;
  for (let i = 0; i < 40; i++) {
    latest = proc.processOrientation(85, -50, 90).steer;
  }
  assert.ok(latest <= 1 && latest > 0.99, `Expected clamped +1, got ${latest}`);

  // Extreme opposite tilt (-85 deg) -> strictly clamped to -1.0
  for (let i = 0; i < 40; i++) {
    latest = proc.processOrientation(-85, -50, 90).steer;
  }
  assert.ok(latest >= -1 && latest < -0.99, `Expected clamped -1, got ${latest}`);
});

test('VehiclePhysics: gears (P/R/D), steering yaw sign, drift, and track boundary clamp', () => {
  const sampler = new TrackSampler();
  const physics = new VehiclePhysics(sampler);

  // 1. Park holds car stationary even with throttle
  for (let i = 0; i < 30; i++) {
    physics.step({ steer: 0, throttle: 1, brake: 0, handbrake: 0, gear: 'P' }, 1 / 60);
  }
  assert.equal(physics.speed, 0);

  // 2. Drive accelerates forward (-Z)
  for (let i = 0; i < 120; i++) {
    physics.step({ steer: 0, throttle: 1, brake: 0, handbrake: 0, gear: 'D' }, 1 / 60);
  }
  assert.ok(physics.speed > 15, `Expected forward speed > 15 m/s, got ${physics.speed}`);
  assert.ok(physics.z < -10, `Expected forward travel along -Z, got z=${physics.z}`);

  // 3. Positive steer turns right (heading decreases in Three.js)
  const headingBefore = physics.heading;
  for (let i = 0; i < 30; i++) {
    physics.step({ steer: 0.8, throttle: 0.5, brake: 0, handbrake: 1, gear: 'D' }, 1 / 60);
  }
  assert.ok(physics.heading < headingBefore, 'Positive steer should turn car right (decrease heading)');
  assert.ok(physics.drifting, 'Handbrake turn at speed should engage drift state');

  // 4. Outer wall collision clamps vehicle inside TRACK_WALL_HALF_WIDTH
  physics.x = 500;
  physics.z = 500;
  physics.vx = 40;
  physics.vz = 40;
  physics.step({ steer: 0, throttle: 0, brake: 0, handbrake: 0, gear: 'N' }, 1 / 60);
  const query = sampler.queryPosition(physics.x, physics.z);
  assert.ok(
    query.distanceFromCenter <= TRACK_WALL_HALF_WIDTH + 0.01,
    `Expected wall clamp <= ${TRACK_WALL_HALF_WIDTH}, got ${query.distanceFromCenter}`
  );
});

test('RoomManager & LAN discovery: room lifecycle and virtual adapter filtering', () => {
  const rm = new RoomManager();
  const room = rm.createRoom('desktop-1');
  assert.match(room.roomId, /^[A-Z0-9]{6}$/);

  const badJoin = rm.joinController('NOPE99', 'ctrl-1', 'iPhone');
  assert.equal(badJoin.ok, false);

  const okJoin = rm.joinController(room.roomId, 'ctrl-1', 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0)');
  assert.equal(okJoin.ok, true);
  assert.equal(okJoin.room.controllerMeta?.deviceLabel, 'iPhone (Safari)');

  // Superseded controller takeover
  const takeover = rm.joinController(room.roomId, 'ctrl-2', 'Mozilla/5.0 (iPhone)');
  assert.equal(takeover.ok, true);
  assert.equal(takeover.supersededControllerId, 'ctrl-1');

  const disc = rm.handleDisconnect('ctrl-2');
  assert.equal(disc?.role, 'controller');

  const network = discoverLanInterfaces();
  for (const iface of network.interfaces) {
    assert.ok(!iface.address.startsWith('127.'), 'Loopback should be excluded');
    assert.ok(!iface.address.startsWith('169.254.'), 'Link-local APIPA should be excluded');
  }
});
