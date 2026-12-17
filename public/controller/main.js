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
const speedChip = document.getElementById('speedChip');
const tiltDegLabel = document.getElementById('tiltDegLabel');
const steerNormLabel = document.getElementById('steerNormLabel');
const steerRawMarker = document.getElementById('steerRawMarker');
const steerFill = document.getElementById('steerFill');
const modeToggleBtn = document.getElementById('modeToggleBtn');
const shiftLeds = Array.from(document.querySelectorAll('#shiftLedBar .led'));

const throttlePedal = document.getElementById('throttlePedal');
const throttleFill = document.getElementById('throttleFill');
const throttlePct = document.getElementById('throttlePct');
const brakePedal = document.getElementById('brakePedal');
const brakeFill = document.getElementById('brakeFill');
const brakePct = document.getElementById('brakePct');
const handbrakeBtn = document.getElementById('handbrakeBtn');

const downshiftBtn = document.getElementById('downshiftBtn');
const upshiftBtn = document.getElementById('upshiftBtn');
const activeGearDisplay = document.getElementById('activeGearDisplay');
const gearPips = Array.from(document.querySelectorAll('#gearPips .pip'));
const auxGearBtns = Array.from(document.querySelectorAll('.aux-gear-btn'));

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
const FORWARD_GEARS = ['1', '2', '3', '4', '5'];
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
  hasAutoCalibrated: false,
  steer: 0,
  rawSteer: 0,
  rawDeg: 0,
  throttle: 0,
  brake: 0,
  handbrake: 0,
  gear: '1',
  deadzoneIndex: 0,
  touchSliderSteer: 0,
  nudgeSteer: 0,
  seq: 0,
  wakeLock: null,
};

function isIosNonSafariBrowser() {
  const ua = navigator.userAgent || '';
  const isIos = /iPhone|iPad|iPod/i.test(ua);
  const isThirdPartyIos = /CriOS|FxiOS|EdgiOS|OPiOS/i.test(ua);
  return isIos && isThirdPartyIos;
}

function haptic(ms = 14) {
  if (typeof navigator.vibrate === 'function') {
    navigator.vibrate(ms);
  }
}

function setConnectionVisual(kind) {
  connDot.className = `conn-dot conn-${kind}`;
}

function renderGearUI() {
  const g = controllerState.gear;
  activeGearDisplay.textContent = g;
  activeGearDisplay.style.color =
    g === 'R' ? '#f59e0b' : g === 'N' ? '#94a3b8' : '#38bdf8';

  gearPips.forEach((pip) => {
    pip.classList.toggle('active', pip.dataset.g === g);
  });

  auxGearBtns.forEach((btn) => {
    const bg = btn.dataset.gear;
    btn.classList.toggle(
      'active',
      bg === g || (bg === '1' && FORWARD_GEARS.includes(g))
    );
  });
}
renderGearUI();

function setGear(nextGear) {
  if (!['R', 'N', '1', '2', '3', '4', '5'].includes(nextGear)) return;
  if (controllerState.gear === nextGear) return;
  controllerState.gear = nextGear;
  renderGearUI();
  haptic(18);
}

function upshift() {
  const g = controllerState.gear;
  if (g === 'R') setGear('N');
  else if (g === 'N') setGear('1');
  else {
    const idx = FORWARD_GEARS.indexOf(g);
    if (idx >= 0 && idx < FORWARD_GEARS.length - 1) {
      setGear(FORWARD_GEARS[idx + 1]);
    }
  }
}

function downshift() {
  const g = controllerState.gear;
  if (g === '1') setGear('N');
  else if (g === 'N') setGear('R');
  else {
    const idx = FORWARD_GEARS.indexOf(g);
    if (idx > 0) {
      setGear(FORWARD_GEARS[idx - 1]);
    }
  }
}

function checkOrientationBanner() {
  const isPortrait = window.innerHeight > window.innerWidth;
  rotateNotice.classList.toggle('hidden', !isPortrait);
}
window.addEventListener('resize', checkOrientationBanner);
window.addEventListener('orientationchange', checkOrientationBanner);
checkOrientationBanner();

document.addEventListener('gesturestart', (e) => e.preventDefault(), { passive: false });

async function acquireWakeLock() {
  if (!('wakeLock' in navigator)) return;
  try {
    controllerState.wakeLock = await navigator.wakeLock.request('screen');
  } catch {
    // Graceful fallback
  }
}

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && controllerState.paired) {
    acquireWakeLock();
  }
});

// Socket.IO Connection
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

// Desktop -> Controller HUD Sync ([speedKmh, rpm, gear])
socket.on('ctrl:hud', (payload) => {
  if (!Array.isArray(payload) || payload.length < 3) return;
  const speed = Math.round(Number(payload[0]) || 0);
  const rpm = Number(payload[1]) || 880;
  speedChip.textContent = `${speed} KM/H`;

  const litCount = Math.round(clamp((rpm - 2600) / 4800, 0, 1) * shiftLeds.length);
  shiftLeds.forEach((led, idx) => {
    led.className = 'led';
    if (idx < litCount) {
      if (idx < 3) led.classList.add('on-green');
      else if (idx < 6) led.classList.add('on-amber');
      else led.classList.add('on-red');
    }
  });

  const shouldShift = rpm > 6700 && FORWARD_GEARS.includes(controllerState.gear) && controllerState.gear !== '5';
  upshiftBtn.classList.toggle('shift-alert', shouldShift);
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

  const angle = getScreenOrientationAngle();
  const res = processor.processOrientation(event.beta, event.gamma, angle);

  if (!controllerState.hasAutoCalibrated) {
    controllerState.hasAutoCalibrated = true;
    processor.calibrateCenter();
    controllerState.rawDeg = 0;
    controllerState.rawSteer = 0;
    controllerState.steer = 0;
    return;
  }

  if (controllerState.mode !== 'gyro') return;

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

function requestIosOrientationPermissionSync() {
  if (
    typeof window.DeviceOrientationEvent !== 'undefined' &&
    typeof window.DeviceOrientationEvent.requestPermission === 'function'
  ) {
    try {
      return window.DeviceOrientationEvent.requestPermission();
    } catch (err) {
      return Promise.reject(err);
    }
  }
  return null;
}

async function activateControllerSession(preferTouchOnly = false, permissionPromise = null) {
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

  if (!preferTouchOnly) {
    if (!window.isSecureContext) {
      setSteeringMode('touch', 'HTTPS required for gyro — Touch fallback');
      startOverlay.classList.add('hidden');
    } else if (typeof window.DeviceOrientationEvent === 'undefined') {
      setSteeringMode('touch', 'No gyro sensor — Touch fallback');
      startOverlay.classList.add('hidden');
    } else {
      let granted = true;
      if (permissionPromise) {
        try {
          const permission = await permissionPromise;
          granted = permission === 'granted';
        } catch {
          granted = false;
        }
      }

      if (!granted) {
        const msg = isIosNonSafariBrowser()
          ? 'Open in Safari for iOS gyro — Touch fallback'
          : 'Motion denied — Touch fallback';
        setSteeringMode('touch', msg);
        startOverlay.classList.add('hidden');
      } else {
        attachOrientationListener();
        setSteeringMode('gyro', 'Waiting for gyro...');
        startOverlay.classList.add('hidden');

        const countBefore = controllerState.gyroEventsCount;
        setTimeout(() => {
          if (controllerState.gyroEventsCount === countBefore && controllerState.mode === 'gyro') {
            const msg = isIosNonSafariBrowser()
              ? 'Use Safari on iPhone for gyro — Touch fallback'
              : 'No gyro events — Touch fallback';
            setSteeringMode('touch', msg);
          }
        }, 1600);
      }
    }
  } else {
    setSteeringMode('touch', 'Touch steering enabled');
    startOverlay.classList.add('hidden');
  }

  try {
    if (screen.orientation?.lock) {
      await screen.orientation.lock('landscape');
    }
  } catch {
    // Expected on iOS Safari
  }
  await acquireWakeLock();
  haptic(20);
}

enableSensorsBtn.addEventListener('click', () => {
  const permissionPromise = requestIosOrientationPermissionSync();
  activateControllerSession(false, permissionPromise);
});

useTouchFallbackBtn.addEventListener('click', () => {
  activateControllerSession(true, null);
});

modeToggleBtn.addEventListener('click', async () => {
  if (controllerState.mode === 'gyro') {
    haptic(12);
    setSteeringMode('touch', 'Touch steering enabled');
    return;
  }

  const permissionPromise = !controllerState.gyroAvailable
    ? requestIosOrientationPermissionSync()
    : null;
  haptic(12);

  if (permissionPromise) {
    try {
      const permission = await permissionPromise;
      if (permission !== 'granted') {
        const msg = isIosNonSafariBrowser()
          ? 'Open in Safari for iOS gyro'
          : 'Motion permission denied';
        setSteeringMode('touch', msg);
        return;
      }
    } catch {
      const msg = isIosNonSafariBrowser()
        ? 'Open in Safari for iOS gyro'
        : 'Gyro blocked in browser';
      setSteeringMode('touch', msg);
      return;
    }
  }

  attachOrientationListener();
  setSteeringMode('gyro', controllerState.gyroAvailable ? 'Gyro active' : 'Waiting for gyro...');

  if (!controllerState.gyroAvailable) {
    const countBefore = controllerState.gyroEventsCount;
    setTimeout(() => {
      if (controllerState.gyroEventsCount === countBefore && controllerState.mode === 'gyro') {
        const msg = isIosNonSafariBrowser()
          ? 'Use Safari on iPhone for gyro'
          : 'No gyro events — Touch fallback';
        setSteeringMode('touch', msg);
      }
    }, 1500);
  }
});

// Paddle Shifters (1-5 Upshift / Downshift + R/N)
upshiftBtn.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  upshiftBtn.classList.add('pressed');
  upshift();
});
const releaseUp = () => upshiftBtn.classList.remove('pressed');
upshiftBtn.addEventListener('pointerup', releaseUp);
upshiftBtn.addEventListener('pointercancel', releaseUp);

downshiftBtn.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  downshiftBtn.classList.add('pressed');
  downshift();
});
const releaseDown = () => downshiftBtn.classList.remove('pressed');
downshiftBtn.addEventListener('pointerup', releaseDown);
downshiftBtn.addEventListener('pointercancel', releaseDown);

auxGearBtns.forEach((btn) => {
  btn.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    const g = btn.dataset.gear;
    if (g) setGear(g);
  });
});

// Multi-Touch PointerEvents Analog Pedals
function bindAnalogPedal(el, fillEl, pctEl, onValue) {
  const activePointers = new Map();

  function computeFromEvent(e) {
    const rect = el.getBoundingClientRect();
    const normalizedY = 1 - clamp((e.clientY - rect.top) / Math.max(1, rect.height), 0, 1);
    return clamp(0.32 + normalizedY * 0.68, 0.25, 1);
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
  deadzoneBtn.textContent = dz === 0 ? 'DZ: OFF' : `DZ: ±${dz}°`;
  haptic(10);
});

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

