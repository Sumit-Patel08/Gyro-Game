import * as THREE from '/vendor/three/three.module.js';

function clamp(v, min, max) {
  return Math.min(max, Math.max(min, v));
}

export class CameraRig {
  constructor(camera, domElement) {
    this.camera = camera;
    this.modes = ['chase', 'hood', 'orbit'];
    this.modeIndex = 0;

    this.currentPos = new THREE.Vector3(0, 3.2, 8);
    this.currentLookAt = new THREE.Vector3(0, 1, -6);

    this.orbitYaw = 0.4;
    this.orbitPitch = 0.32;
    this.orbitDist = 9.5;
    this.dragging = false;
    this.lastX = 0;
    this.lastY = 0;

    if (domElement) {
      domElement.addEventListener('pointerdown', (e) => {
        if (this.getMode() !== 'orbit') return;
        this.dragging = true;
        this.lastX = e.clientX;
        this.lastY = e.clientY;
      });
      window.addEventListener('pointermove', (e) => {
        if (!this.dragging) return;
        const dx = e.clientX - this.lastX;
        const dy = e.clientY - this.lastY;
        this.lastX = e.clientX;
        this.lastY = e.clientY;
        this.orbitYaw -= dx * 0.007;
        this.orbitPitch = clamp(this.orbitPitch + dy * 0.005, 0.1, 1.15);
      });
      window.addEventListener('pointerup', () => {
        this.dragging = false;
      });
      domElement.addEventListener(
        'wheel',
        (e) => {
          if (this.getMode() !== 'orbit') return;
          e.preventDefault();
          this.orbitDist = clamp(this.orbitDist + e.deltaY * 0.008, 4.5, 24);
        },
        { passive: false }
      );
    }
  }

  getMode() {
    return this.modes[this.modeIndex];
  }

  cycleMode() {
    this.modeIndex = (this.modeIndex + 1) % this.modes.length;
    return this.getMode();
  }

  update(physicsState, dt) {
    const mode = this.getMode();
    const fwdX = -Math.sin(physicsState.heading);
    const fwdZ = -Math.cos(physicsState.heading);
    const slopeSin = Math.sin(physicsState.roadPitch || 0);
    const speedNorm = clamp(physicsState.speedKmh / 300, 0, 1);

    // Subtle high-speed & collision shake (NFS style)
    const shakeAmp =
      (physicsState.impactStrength || 0) * 0.24 + (speedNorm > 0.72 ? (speedNorm - 0.72) * 0.07 : 0);
    const shakeX = shakeAmp > 0 ? (Math.random() - 0.5) * shakeAmp : 0;
    const shakeY = shakeAmp > 0 ? (Math.random() - 0.5) * shakeAmp : 0;

    if (mode === 'hood') {
      this.currentPos.set(
        physicsState.x + fwdX * 0.35 + shakeX * 0.4,
        physicsState.y + 1.38 + shakeY * 0.4,
        physicsState.z + fwdZ * 0.35
      );
      this.currentLookAt.set(
        physicsState.x + fwdX * 22,
        physicsState.y + 1.2 + slopeSin * 22,
        physicsState.z + fwdZ * 22
      );
      this.camera.position.copy(this.currentPos);
      this.camera.lookAt(this.currentLookAt);
      this.camera.fov = 66 + speedNorm * 16;
      this.camera.updateProjectionMatrix();
      return;
    }

    if (mode === 'orbit') {
      const totalYaw = physicsState.heading + this.orbitYaw;
      const horiz = Math.cos(this.orbitPitch) * this.orbitDist;
      const vert = Math.sin(this.orbitPitch) * this.orbitDist;
      const targetPos = new THREE.Vector3(
        physicsState.x + Math.sin(totalYaw) * horiz,
        physicsState.y + 0.9 + vert,
        physicsState.z + Math.cos(totalYaw) * horiz
      );
      const targetLook = new THREE.Vector3(physicsState.x, physicsState.y + 0.9, physicsState.z);
      this.currentPos.lerp(targetPos, clamp(10 * dt, 0, 1));
      this.currentLookAt.lerp(targetLook, clamp(12 * dt, 0, 1));
      this.camera.position.copy(this.currentPos);
      this.camera.lookAt(this.currentLookAt);
      this.camera.fov = 60;
      this.camera.updateProjectionMatrix();
      return;
    }

    // Dynamic NFS/Asphalt-style spring-damped Chase Camera
    const chaseDist = 6.9 + speedNorm * 1.9;
    const chaseHeight = 2.55 + speedNorm * 0.35 - slopeSin * 2.2;

    const desiredPos = new THREE.Vector3(
      physicsState.x - fwdX * chaseDist + shakeX,
      physicsState.y + chaseHeight + shakeY,
      physicsState.z - fwdZ * chaseDist
    );
    const desiredLook = new THREE.Vector3(
      physicsState.x + fwdX * 8.0,
      physicsState.y + 1.15 + slopeSin * 8.0,
      physicsState.z + fwdZ * 8.0
    );

    const posAlpha = 1 - Math.exp(-9.5 * dt);
    const lookAlpha = 1 - Math.exp(-13.5 * dt);
    this.currentPos.lerp(desiredPos, posAlpha);
    this.currentLookAt.lerp(desiredLook, lookAlpha);

    this.camera.position.copy(this.currentPos);
    this.camera.lookAt(this.currentLookAt);

    const targetFov = 58 + speedNorm * 22;
    if (Math.abs(this.camera.fov - targetFov) > 0.05) {
      this.camera.fov += (targetFov - this.camera.fov) * clamp(7 * dt, 0, 1);
      this.camera.updateProjectionMatrix();
    }
  }
}

