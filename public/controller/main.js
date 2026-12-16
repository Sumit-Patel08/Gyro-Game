/* global io */
import { SensorProcessor, clamp, getScreenOrientationAngle } from '/controller/sensorProcessor.js';

const startOverlay = document.getElementById('startOverlay');
const overlayRoomLabel = document.getElementById('overlayRoomLabel');
const overlayStatus = document.getElementById('overlayStatus');
const manualJoinForm = document.getElementById('manualJoinForm');
const manualRoomInput = document.getElementById('manualRoomInput');
const enableSensorsBtn = document.getElementById('enableSensorsBtn');
const useTouchFallbackBtn = document.getElementById('useTouchFallbackBtn');
const rotateNotice = document.getElementById('rotateNotice');

const connDot = document.getElementById('connDot');
const roomBadge = document.getElementById('roomBadge');
const pingBadge = document.getElementById('pingBadge');
const wakeBadge = document.getElementById('wakeBadge');
const tiltDegLabel = document.getElementById('tiltDegLabel');
const steerNormLabel = document.getElementById('steerNormLabel');
const steerRawMarker = document.getElementById('steerRawMarker');
const steerFill = document.getElementById('steerFill');
const modeToggleBtn = document.getElementById('modeToggleBtn');

const throttlePedal = document.getElementById('throttlePedal');
const throttleFill = document.getElementById('throttleFill');
const throttlePct = document.getElementById('throttlePct');
const brakePedal = document.getElementById('brakePedal');
const brakeFill = document.getElementById('brakeFill');
const brakePct = document.getElementById('brakePct');
const handbrakeBtn = document.getElementById('handbrakeBtn');

const gearButtons = Array.from(document.querySelectorAll('.gear-btn'));
const touchSteerPanel = document.getElementById('touchSteerPanel');
const touchSteerVal = document.getElementById('touchSteerVal');
const touchSteerSlider = document.getElementById('touchSteerSlider');
const touchSteerThumb = document.getElementById('touchSteerThumb');
const steerLeftBtn = document.getElementById('steerLeftBtn');
const steerRightBtn = document.getElementById('steerRightBtn');

const calibrateBtn = document.getElementById('calibrateBtn');
const sensitivitySlider = document.getElementById('sensitivitySlider');
const sensitivityVal = document.getElementById('sensitivityVal');
const deadzoneBtn = document.getElementById('deadzoneBtn');
const sensorModeText = document.getElementById('sensorModeText');

const DEADZONE_PRESETS = [3, 5, 1, 0];
const TELEMETRY_HZ = 60;

const urlParams = new URLSearchParams(window.location.search);
let activeRoomId = (urlParams.get('room') || '').trim().toUpperCase();

if (!activeRoomId) {
  manualJoinForm.classList.remove('hidden');
}

function updateRoomLabels(roomId) {
  const display = roomId || '------';
  overlayRoomLabel.textContent = `Room: ${display}`;
  roomBadge.textContent = `ROOM ${display}`;
}
updateRoomLabels(activeRoomId);

const processor = new SensorProcessor({
  maxTiltDeg: 45,
  deadzoneDeg: 3,
  emaAlpha: 0.28,
});

const controllerState = {
  paired: false,
  mode: 'gyro', // 'gyro' | 'touch'
  gyroAvailable: false,
  gyroEventsCount: 0,
  steer: 0,
  rawSteer: 0,
  rawDeg: 0,
  throttle: 0,
  brake: 0,
  handbrake: 0,
  gear: 'P',
  deadzoneIndex: 0,
  touchSliderSteer: 0,
  nudgeSteer: 0,
  seq: 0,
  wakeLock: null,
};

function haptic(ms = 14) {
  if (typeof navigator.vibrate === 'function') {
    navigator.vibrate(ms);
  }
}

function setConnectionVisual(kind) {
  connDot.className = `conn-dot conn-${kind}`;
}

function checkOrientationBanner() {
  const isPortrait = window.innerHeight > window.innerWidth;
  rotateNotice.classList.toggle('hidden', !isPortrait);
}
window.addEventListener('resize', checkOrientationBanner);
window.addEventListener('orientationchange', checkOrientationBanner);
checkOrientationBanner();

// Prevent iOS Safari pinch-zoom gestures
document.addEventListener('gesturestart', (e) => e.preventDefault(), { passive: false });

async function acquireWakeLock() {
  if (!('wakeLock' in navigator)) {
    wakeBadge.textContent = 'Wake: N/A';
    return;
  }
  try {
    controllerState.wakeLock = await navigator.wakeLock.request('screen');
    wakeBadge.textContent = 'Wake: ON';
    controllerState.wakeLock.addEventListener('release', () => {
      wakeBadge.textContent = 'Wake: OFF';
    });
  } catch {
    wakeBadge.textContent = 'Wake: Fallback';
  }
}

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && controllerState.paired) {
    acquireWakeLock();
  }
});

// Socket.IO connection
const socket = io({
  transports: ['websocket', 'polling'],
});

function joinRoom(roomId) {
  activeRoomId = roomId.trim().toUpperCase();
  updateRoomLabels(activeRoomId);
  if (!activeRoomId) {
    overlayStatus.textContent = 'Enter the 6-character room code shown on your desktop.';
    manualJoinForm.classList.remove('hidden');
    return false;
  }
  setConnectionVisual('pending');
  socket.emit('room:join', { roomId: activeRoomId });
  return true;
}

socket.on('connect', () => {
  if (activeRoomId) {
    joinRoom(activeRoomId);
  }
});

socket.on('room:joined', ({ roomId }) => {
  controllerState.paired = true;
  setConnectionVisual('ok');
  updateRoomLabels(roomId);
  overlayStatus.textContent = 'Paired with desktop!';
});

socket.on('room:error', ({ message }) => {
  controllerState.paired = false;
  setConnectionVisual('err');
  overlayStatus.textContent = message || 'Failed to pair room.';
  manualJoinForm.classList.remove('hidden');
  startOverlay.classList.remove('hidden');
});

socket.on('room:closed', ({ message }) => {
  controllerState.paired = false;
  setConnectionVisual('err');
  overlayStatus.textContent = message || 'Desktop closed the session.';
  startOverlay.classList.remove('hidden');
});

socket.on('room:superseded', ({ message }) => {
  controllerState.paired = false;
  setConnectionVisual('err');
  overlayStatus.textContent = message || 'Another device paired with this room.';
  startOverlay.classList.remove('hidden');
});

socket.on('disconnect', () => {
  controllerState.paired = false;
  setConnectionVisual('pending');
  pingBadge.textContent = '-- ms';
});

// RTT Ping loop (1 Hz)
let lastMeasuredRttMs = null;
setInterval(() => {
  if (!socket.connected || !controllerState.paired) return;
  const clientTs = performance.now();
  socket.emit('controller:ping', { clientTs, lastRttMs: lastMeasuredRttMs }, (res) => {
    if (res && typeof res.clientTs === 'number') {
      const rtt = Math.max(1, Math.round(performance.now() - res.clientTs));
      lastMeasuredRttMs = rtt;
      pingBadge.textContent = `${rtt} ms`;
    }
  });
}, 1000);

// Sensor Handling & Mode Switching
function setSteeringMode(mode, reasonText) {
  controllerState.mode = mode;
  const isTouch = mode === 'touch';
  touchSteerPanel.classList.toggle('hidden', !isTouch);
  modeToggleBtn.textContent = isTouch ? 'Touch Steer' : 'Gyro: ON';
  sensorModeText.textContent = reasonText || (isTouch ? 'Touch fallback active' : 'Gyro active');
  if (isTouch) {
    controllerState.rawDeg = 0;
  }
}

function handleDeviceOrientation(event) {
  if (event.beta === null || event.gamma === null) return;
  controllerState.gyroEventsCount += 1;
  controllerState.gyroAvailable = true;

  if (controllerState.mode !== 'gyro') return;

  const angle = getScreenOrientationAngle();
  const res = processor.processOrientation(event.beta, event.gamma, angle);
  controllerState.rawDeg = res.relativeDeg;
  controllerState.rawSteer = res.rawNormalized;
  controllerState.steer = res.steer;
  sensorModeText.textContent = `Gyro ${angle}°`;
}

let orientationListenerAttached = false;
function attachOrientationListener() {
  if (orientationListenerAttached) return;
  window.addEventListener('deviceorientation', handleDeviceOrientation, true);
  orientationListenerAttached = true;
}

async function requestMotionPermissionAndStart(preferTouchOnly = false) {
  if (!activeRoomId && manualRoomInput.value.trim()) {
    const nextCode = manualRoomInput.value.trim().toUpperCase();
    const nextUrl = new URL(window.location.href);
    nextUrl.searchParams.set('room', nextCode);
    window.history.replaceState({}, '', nextUrl.toString());
    joinRoom(nextCode);
  }

  if (!activeRoomId) {
    overlayStatus.textContent = 'Please enter a valid Room Code first.';
    return;
  }

  // Attempt landscape lock (gracefully ignored where unsupported, e.g. iOS Safari)
  try {
    if (screen.orientation?.lock) {
      await screen.orientation.lock('landscape');
    }
  } catch {
    // Expected on iOS Safari
  }

  await acquireWakeLock();
  haptic(20);

  if (preferTouchOnly) {
    setSteeringMode('touch', 'Touch steering enabled');
    startOverlay.classList.add('hidden');
    return;
  }

  if (typeof window.DeviceOrientationEvent === 'undefined') {
    setSteeringMode('touch', 'No gyro sensor — Touch fallback');
    startOverlay.classList.add('hidden');
    return;
  }

  try {
    if (typeof window.DeviceOrientationEvent.requestPermission === 'function') {
      const permission = await window.DeviceOrientationEvent.requestPermission();
      if (permission !== 'granted') {
        setSteeringMode('touch', 'Motion denied — Touch fallback');
        startOverlay.classList.add('hidden');
        return;
      }
    }

    attachOrientationListener();
    setSteeringMode('gyro', 'Calibrating gyro...');
    startOverlay.classList.add('hidden');

    // Auto-fallback if device has no gyro hardware (events never fire within 1.5s)
    const countBefore = controllerState.gyroEventsCount;
    setTimeout(() => {
      if (controllerState.gyroEventsCount === countBefore && controllerState.mode === 'gyro') {
        setSteeringMode('touch', 'No gyro events — Touch fallback');
      } else if (controllerState.gyroEventsCount > countBefore) {
        processor.calibrateCenter();
      }
    }, 1500);
  } catch (err) {
    console.warn('[Controller] Motion permission error:', err);
    setSteeringMode('touch', 'Sensor error — Touch fallback');
    startOverlay.classList.add('hidden');
  }
}

enableSensorsBtn.addEventListener('click', () => requestMotionPermissionAndStart(false));
useTouchFallbackBtn.addEventListener('click', () => requestMotionPermissionAndStart(true));

modeToggleBtn.addEventListener('click', () => {
  haptic(12);
  if (controllerState.mode === 'gyro') {
    setSteeringMode('touch', 'Touch steering enabled');
  } else {
    attachOrientationListener();
    setSteeringMode('gyro', controllerState.gyroAvailable ? 'Gyro active' : 'Waiting for gyro...');
  }
});

// Multi-Touch PointerEvents Analog Pedals
function bindAnalogPedal(el, fillEl, pctEl, onValue) {
  const activePointers = new Map();

  function computeFromEvent(e) {
    const rect = el.getBoundingClientRect();
    // Touching bottom gives ~0.35 minimum engagement; sliding up increases smoothly to 1.00
    const normalizedY = 1 - clamp((e.clientY - rect.top) / Math.max(1, rect.height), 0, 1);
    return clamp(0.3 + normalizedY * 0.7, 0.25, 1);
  }

  function updatePedal() {
    let maxVal = 0;
    for (const val of activePointers.values()) {
      if (val > maxVal) maxVal = val;
    }
    onValue(maxVal);
    const pct = Math.round(maxVal * 100);
    fillEl.style.height = `${pct}%`;
    pctEl.textContent = `${pct}%`;
  }

  el.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    el.setPointerCapture(e.pointerId);
    activePointers.set(e.pointerId, computeFromEvent(e));
    haptic(10);
    updatePedal();
  });

  el.addEventListener('pointermove', (e) => {
    if (!activePointers.has(e.pointerId)) return;
    activePointers.set(e.pointerId, computeFromEvent(e));
    updatePedal();
  });

  const release = (e) => {
    if (activePointers.delete(e.pointerId)) {
      updatePedal();
    }
  };
  el.addEventListener('pointerup', release);
  el.addEventListener('pointercancel', release);
}

bindAnalogPedal(throttlePedal, throttleFill, throttlePct, (val) => {
  controllerState.throttle = val;
});

bindAnalogPedal(brakePedal, brakeFill, brakePct, (val) => {
  controllerState.brake = val;
});

// Handbrake multi-touch button
const handbrakePointers = new Set();
handbrakeBtn.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  handbrakeBtn.setPointerCapture(e.pointerId);
  handbrakePointers.add(e.pointerId);
  controllerState.handbrake = 1;
  handbrakeBtn.classList.add('active');
  haptic(18);
});
const releaseHandbrake = (e) => {
  handbrakePointers.delete(e.pointerId);
  if (handbrakePointers.size === 0) {
    controllerState.handbrake = 0;
    handbrakeBtn.classList.remove('active');
  }
};
handbrakeBtn.addEventListener('pointerup', releaseHandbrake);
handbrakeBtn.addEventListener('pointercancel', releaseHandbrake);

// Touch Steering Slider + Nudge Buttons
let touchSteerPointerId = null;
function updateTouchSliderFromEvent(e) {
  const rect = touchSteerSlider.getBoundingClientRect();
  const norm = clamp(((e.clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1, -1, 1);
  controllerState.touchSliderSteer = norm;
  const pct = 50 + norm * 45;
  touchSteerThumb.style.left = `${pct}%`;
}

touchSteerSlider.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  touchSteerPointerId = e.pointerId;
  touchSteerSlider.setPointerCapture(e.pointerId);
  updateTouchSliderFromEvent(e);
});
touchSteerSlider.addEventListener('pointermove', (e) => {
  if (e.pointerId !== touchSteerPointerId) return;
  updateTouchSliderFromEvent(e);
});
const resetTouchSlider = (e) => {
  if (e.pointerId !== touchSteerPointerId) return;
  touchSteerPointerId = null;
  controllerState.touchSliderSteer = 0;
  touchSteerThumb.style.left = '50%';
};
touchSteerSlider.addEventListener('pointerup', resetTouchSlider);
touchSteerSlider.addEventListener('pointercancel', resetTouchSlider);

function bindSteerNudge(btn, value) {
  btn.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    btn.setPointerCapture(e.pointerId);
    controllerState.nudgeSteer = value;
  });
  const stopNudge = () => {
    if (controllerState.nudgeSteer === value) controllerState.nudgeSteer = 0;
  };
  btn.addEventListener('pointerup', stopNudge);
  btn.addEventListener('pointercancel', stopNudge);
}
bindSteerNudge(steerLeftBtn, -1);
bindSteerNudge(steerRightBtn, 1);

// Gear Selector (P / R / N / D)
gearButtons.forEach((btn) => {
  btn.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    const gear = btn.dataset.gear;
    if (!gear) return;
    controllerState.gear = gear;
    gearButtons.forEach((b) => b.classList.toggle('active', b === btn));
    haptic(16);
  });
});

// Calibration, Sensitivity & Deadzone
calibrateBtn.addEventListener('click', () => {
  processor.calibrateCenter();
  controllerState.steer = 0;
  controllerState.rawSteer = 0;
  haptic(25);
  calibrateBtn.classList.add('flash');
  calibrateBtn.textContent = 'Centered!';
  setTimeout(() => {
    calibrateBtn.classList.remove('flash');
    calibrateBtn.textContent = 'Calibrate Center';
  }, 500);
});

sensitivitySlider.addEventListener('input', () => {
  const maxTilt = Number(sensitivitySlider.value);
  processor.setMaxTiltDeg(maxTilt);
  sensitivityVal.textContent = `${maxTilt}°`;
});

deadzoneBtn.addEventListener('click', () => {
  controllerState.deadzoneIndex = (controllerState.deadzoneIndex + 1) % DEADZONE_PRESETS.length;
  const dz = DEADZONE_PRESETS[controllerState.deadzoneIndex];
  processor.setDeadzoneDeg(dz);
  deadzoneBtn.textContent = dz === 0 ? 'Deadzone: OFF' : `Deadzone: ±${dz}°`;
  haptic(10);
});

// Render Gauge & 60Hz Volatile Emit Loop
function renderSteeringGauge(steer, rawSteer, deg) {
  tiltDegLabel.textContent = `${deg >= 0 ? '+' : ''}${deg.toFixed(1)}°`;
  steerNormLabel.textContent = `${steer >= 0 ? '+' : ''}${steer.toFixed(2)}`;
  touchSteerVal.textContent = steer.toFixed(2);

  const rawPct = 50 + clamp(rawSteer, -1, 1) * 50;
  steerRawMarker.style.left = `${rawPct}%`;

  const magPct = Math.abs(steer) * 50;
  if (steer >= 0) {
    steerFill.style.left = '50%';
    steerFill.style.width = `${magPct}%`;
  } else {
    steerFill.style.left = `${50 - magPct}%`;
    steerFill.style.width = `${magPct}%`;
  }
}

setInterval(() => {
  if (controllerState.mode === 'touch') {
    const target = clamp(controllerState.touchSliderSteer + controllerState.nudgeSteer, -1, 1);
    controllerState.rawSteer = target;
    controllerState.steer = target;
    controllerState.rawDeg = target * processor.maxTiltDeg;
  }

  renderSteeringGauge(controllerState.steer, controllerState.rawSteer, controllerState.rawDeg);

  if (!socket.connected || !controllerState.paired) return;

  controllerState.seq = (controllerState.seq + 1) & 0xffff;
  // Compact volatile emit at ~60Hz so stale packets drop instead of queuing latency
  socket.volatile.emit('ctrl:t', [
    Math.round(controllerState.steer * 1000) / 1000,
    Math.round(controllerState.rawSteer * 1000) / 1000,
    Math.round(controllerState.rawDeg * 10) / 10,
    Math.round(controllerState.throttle * 1000) / 1000,
    Math.round(controllerState.brake * 1000) / 1000,
    controllerState.handbrake ? 1 : 0,
    controllerState.gear,
    controllerState.seq,
  ]);
}, 1000 / TELEMETRY_HZ);
