const FORWARD_GEARS = ['1', '2', '3', '4', '5'];

export class KeyboardController {
  constructor() {
    this.keys = new Set();
    this.gear = '1';
    this.active = false;
    this.onCameraCycle = null;
    this.onResetCar = null;
    this.onHeadlightsToggle = null;

    window.addEventListener('keydown', (e) => this.handleKeyDown(e));
    window.addEventListener('keyup', (e) => this.handleKeyUp(e));
    window.addEventListener('blur', () => this.keys.clear());
  }

  upshift() {
    if (this.gear === 'R') this.gear = 'N';
    else if (this.gear === 'N') this.gear = '1';
    else {
      const idx = FORWARD_GEARS.indexOf(this.gear);
      if (idx >= 0 && idx < FORWARD_GEARS.length - 1) {
        this.gear = FORWARD_GEARS[idx + 1];
      }
    }
  }

  downshift() {
    if (this.gear === '1') this.gear = 'N';
    else if (this.gear === 'N') this.gear = 'R';
    else {
      const idx = FORWARD_GEARS.indexOf(this.gear);
      if (idx > 0) {
        this.gear = FORWARD_GEARS[idx - 1];
      }
    }
  }

  handleKeyDown(e) {
    if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT')) {
      return;
    }

    const code = e.code;
    if (
      ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(
        code
      )
    ) {
      e.preventDefault();
      this.active = true;
    }

    this.keys.add(code);

    if (code === 'Digit1') this.gear = '1';
    else if (code === 'Digit2') this.gear = '2';
    else if (code === 'Digit3') this.gear = '3';
    else if (code === 'Digit4') this.gear = '4';
    else if (code === 'Digit5') this.gear = '5';
    else if (code === 'KeyR' && !e.repeat) this.gear = 'R';
    else if (code === 'KeyN' && !e.repeat) this.gear = 'N';
    else if (code === 'KeyE' && !e.repeat) this.upshift();
    else if (code === 'KeyQ' && !e.repeat) this.downshift();
    else if (code === 'KeyC' && !e.repeat) this.onCameraCycle?.();
    else if (code === 'KeyF' && !e.repeat) this.onResetCar?.();
    else if (code === 'KeyH' && !e.repeat) this.onHeadlightsToggle?.();
  }

  handleKeyUp(e) {
    this.keys.delete(e.code);
  }

  isPressed(code) {
    return this.keys.has(code);
  }

  hasDrivingInput() {
    return (
      this.isPressed('KeyW') ||
      this.isPressed('KeyS') ||
      this.isPressed('KeyA') ||
      this.isPressed('KeyD') ||
      this.isPressed('ArrowUp') ||
      this.isPressed('ArrowDown') ||
      this.isPressed('ArrowLeft') ||
      this.isPressed('ArrowRight') ||
      this.isPressed('Space') ||
      this.isPressed('ShiftLeft') ||
      this.isPressed('ShiftRight')
    );
  }

  getState(currentSpeed = 0) {
    const up = this.isPressed('KeyW') || this.isPressed('ArrowUp');
    const down = this.isPressed('KeyS') || this.isPressed('ArrowDown');
    const left = this.isPressed('KeyA') || this.isPressed('ArrowLeft');
    const right = this.isPressed('KeyD') || this.isPressed('ArrowRight');
    const space = this.isPressed('Space');
    const shift = this.isPressed('ShiftLeft') || this.isPressed('ShiftRight');

    let steer = 0;
    if (left) steer -= 1;
    if (right) steer += 1;

    let gear = this.gear;
    let throttle = up ? 1 : 0;
    let brake = down ? 1 : 0;

    // Convenience: holding S from a stop in forward gear smoothly engages Reverse on keyboard
    if (FORWARD_GEARS.includes(gear) && down && currentSpeed <= 0.4) {
      gear = 'R';
      throttle = 1;
      brake = 0;
    } else if (gear === 'R' && up && currentSpeed >= -0.4) {
      gear = '1';
      throttle = 1;
      brake = 0;
    }

    if (shift) {
      brake = 1;
    }

    return {
      steer,
      throttle,
      brake,
      handbrake: space ? 1 : 0,
      gear,
    };
  }
}

