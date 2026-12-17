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

  const right90 = computeSteeringRollDeg(22, -60, 90);
  const left90 = computeSteeringRollDeg(-22, -60, 90);
  assert.ok(right90 > 20 && right90 < 24, `Expected ~+22 deg, got ${right90}`);
  assert.ok(left90 < -20 && left90 > -24, `Expected ~-22 deg, got ${left90}`);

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

  proc.processOrientation(12, -50, 90);
  const offset = proc.calibrateCenter();
  assert.ok(Math.abs(offset - 12) < 0.1);

  const insideDeadzone = proc.processOrientation(14.5, -50, 90);
  assert.equal(insideDeadzone.steer, 0);

  let latest = 0;
  for (let i = 0; i < 40; i++) {
    latest = proc.processOrientation(85, -50, 90).steer;
  }
  assert.ok(latest <= 1 && latest > 0.99, `Expected clamped +1, got ${latest}`);

  for (let i = 0; i < 40; i++) {
    latest = proc.processOrientation(-85, -50, 90).steer;
  }
  assert.ok(latest >= -1 && latest < -0.99, `Expected clamped -1, got ${latest}`);
});

test('VehiclePhysics: M5 5-speed gears, no high-speed bounce, no edge braking, and hurdle collisions', () => {
  const sampler = new TrackSampler();
  assert.ok(sampler.totalLength > 1500, `Expected long mountain circuit > 1.5km, got ${sampler.totalLength}`);

  const physics = new VehiclePhysics(sampler);
  assert.ok(physics.hurdles.length >= 15, 'Expected track hurdles (barriers + cones)');

  // 1. Neutral should not accelerate the car forward
  for (let i = 0; i < 30; i++) {
    physics.step({ steer: 0, throttle: 1, brake: 0, handbrake: 0, gear: 'N' }, 1 / 60);
  }
  assert.ok(Math.abs(physics.speed) < 0.5, 'Neutral should coast without accelerating');

  // 2. Sequential 1 -> 5 shift reaches high BMW M5 Competition speed (> 280 km/h) with smooth Y
  const straightPhysics = new VehiclePhysics({
    samples: [{ x: 0, y: 0, z: 0, tx: 0, tz: -1, nx: 1, nz: 0, slope: 0 }],
    totalLength: 5000,
    queryPosition: () => ({
      closestX: 0,
      closestY: 0,
      closestZ: 0,
      offsetX: 0,
      offsetZ: 0,
      distanceFromCenter: 0,
      tangentX: 0,
      tangentZ: -1,
      slope: 0,
      progress: 0.1,
      onAsphalt: true,
      onKerb: false,
      onGrass: false,
    }),
  });
  const shiftSchedule = [
    { gear: '1', ticks: 65 },
    { gear: '2', ticks: 75 },
    { gear: '3', ticks: 95 },
    { gear: '4', ticks: 120 },
    { gear: '5', ticks: 260 },
  ];
  let maxVerticalJitter = 0;
  let prevY = 0;
  for (const stage of shiftSchedule) {
    for (let i = 0; i < stage.ticks; i++) {
      straightPhysics.step({ steer: 0, throttle: 1, brake: 0, handbrake: 0, gear: stage.gear }, 1 / 60);
      maxVerticalJitter = Math.max(maxVerticalJitter, Math.abs(straightPhysics.y - prevY));
      prevY = straightPhysics.y;
    }
  }
  assert.ok(
    straightPhysics.speedKmh > 280,
    `Expected M5 speed > 280 km/h in 5th gear, got ${straightPhysics.speedKmh}`
  );
  assert.equal(maxVerticalJitter, 0, 'Flat high-speed run must have zero vertical bounce');

  // 3. Handbrake drift at speed slides laterally while keeping momentum (doesn't stop dead)
  physics.reset();
  physics.vx = 0;
  physics.vz = -40; // ~144 km/h
  const headingBefore = physics.heading;
  for (let i = 0; i < 36; i++) {
    physics.step({ steer: 0.85, throttle: 0.9, brake: 0, handbrake: 1, gear: '3' }, 1 / 60);
  }
  assert.ok(physics.heading < headingBefore, 'Positive steer should decrease heading');
  assert.ok(physics.drifting, 'Handbrake corner at speed should engage drift state');
  assert.ok(
    Math.abs(physics.lateralSpeed) > 4.0,
    `Expected strong drift slip > 4 m/s, got ${physics.lateralSpeed}`
  );
  assert.ok(
    physics.speedKmh > 90,
    `Expected handbrake drift to maintain speed > 90 km/h, got ${physics.speedKmh}`
  );

  // 4. Knockable cone hurdle collision launches cone
  const cone = physics.hurdles.find((h) => h.type === 'cone');
  assert.ok(cone, 'Expected at least one cone hurdle');
  physics.x = cone.x;
  physics.z = cone.z + 0.5;
  physics.vx = 0;
  physics.vz = -25;
  physics.step({ steer: 0, throttle: 0, brake: 0, handbrake: 0, gear: '3' }, 1 / 60);
  assert.equal(cone.knocked, true, 'Driving through cone should knock it flying');

  // 5. Outer wall collision clamps position inside TRACK_WALL_HALF_WIDTH
  physics.x = 900;
  physics.z = 900;
  physics.vx = 40;
  physics.vz = 40;
  physics.step({ steer: 0, throttle: 0, brake: 0, handbrake: 0, gear: 'N' }, 1 / 60);
  const query = sampler.queryPosition(physics.x, physics.z);
  assert.ok(
    query.distanceFromCenter <= TRACK_WALL_HALF_WIDTH + 0.01,
    `Expected wall clamp <= ${TRACK_WALL_HALF_WIDTH}, got ${query.distanceFromCenter}`
  );

  // 6. Track edge & guardrail shoulder does NOT harshly brake the car
  physics.reset();
  physics.x = 13.8; // Shoulder apron near guardrail
  physics.z = 0;
  physics.vx = 0;
  physics.vz = -45; // 162 km/h
  for (let i = 0; i < 15; i++) {
    physics.step({ steer: 0, throttle: 1, brake: 0, handbrake: 0, gear: '4' }, 1 / 60);
  }
  assert.ok(
    physics.speedKmh >= 162,
    `Expected car near track edge to keep accelerating cleanly, got ${physics.speedKmh}`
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
