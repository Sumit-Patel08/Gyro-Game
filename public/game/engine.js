import * as THREE from '/vendor/three/three.module.js';
import { VehiclePhysics } from './physics.js';
import { TrackSampler } from './track.js';
import { createCarModel } from './carModel.js';
import { createSunsetEnvironment, createWorld } from './world.js';
import { CameraRig } from './cameraRig.js';

const FIXED_DT = 1 / 60;

export class DrivingEngine {
  constructor(canvasContainer, options = {}) {
    this.container = canvasContainer;
    this.getInputs = options.getInputs || (() => ({ steer: 0, throttle: 0, brake: 0, handbrake: 0, gear: '1' }));
    this.onTelemetry = options.onTelemetry || null;

    this.trackSampler = new TrackSampler();
    this.physics = new VehiclePhysics(this.trackSampler);

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(
      canvasContainer.clientWidth || window.innerWidth,
      canvasContainer.clientHeight || window.innerHeight
    );
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.15;
    canvasContainer.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.environment = createSunsetEnvironment(this.renderer);
    this.camera = new THREE.PerspectiveCamera(
      58,
      (canvasContainer.clientWidth || window.innerWidth) /
        Math.max(1, canvasContainer.clientHeight || window.innerHeight),
      0.2,
      1250
    );

    this.world = createWorld(this.scene, this.trackSampler, this.physics.hurdles);
    this.car = createCarModel();
    this.car.setHeadlights(true);
    this.scene.add(this.car.root);

    this.cameraRig = new CameraRig(this.camera, this.renderer.domElement);

    this.running = false;
    this.rafId = null;
    this.lastTimeMs = 0;
    this.accumulator = 0;
    this.fps = 60;
    this.frameCounter = 0;
    this.fpsWindowStart = performance.now();

    this.resizeHandler = () => this.handleResize();
    window.addEventListener('resize', this.resizeHandler);
  }

  handleResize() {
    const w = this.container.clientWidth || window.innerWidth;
    const h = Math.max(1, this.container.clientHeight || window.innerHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  }

  cycleCamera() {
    return this.cameraRig.cycleMode();
  }

  toggleHeadlights() {
    return this.car.toggleHeadlights();
  }

  resetVehicle() {
    this.physics.reset();
  }

  start() {
    if (this.running) return;
    this.running = true;
    this.lastTimeMs = performance.now();
    this.fpsWindowStart = this.lastTimeMs;

    const tick = (nowMs) => {
      if (!this.running) return;
      const rawDt = Math.min(0.08, Math.max(0, (nowMs - this.lastTimeMs) / 1000));
      this.lastTimeMs = nowMs;
      this.accumulator += rawDt;

      let latestInputs = this.getInputs(this.physics);
      while (this.accumulator >= FIXED_DT) {
        latestInputs = this.getInputs(this.physics);
        this.physics.step(latestInputs, FIXED_DT);
        this.accumulator -= FIXED_DT;
      }

      this.car.update(this.physics, latestInputs);
      this.world.update(this.physics, rawDt);
      this.cameraRig.update(this.physics, rawDt);

      this.renderer.render(this.scene, this.camera);

      this.frameCounter += 1;
      if (nowMs - this.fpsWindowStart >= 500) {
        this.fps = Math.round((this.frameCounter * 1000) / (nowMs - this.fpsWindowStart));
        this.frameCounter = 0;
        this.fpsWindowStart = nowMs;
      }

      if (this.onTelemetry) {
        this.onTelemetry(this.physics, latestInputs, {
          fps: this.fps,
          cameraMode: this.cameraRig.getMode(),
          drawCalls: this.renderer.info.render.calls,
          triangles: this.renderer.info.render.triangles,
        });
      }

      this.rafId = requestAnimationFrame(tick);
    };

    this.rafId = requestAnimationFrame(tick);
  }

  stop() {
    this.running = false;
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }
}

