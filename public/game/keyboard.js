export class KeyboardController {
  constructor() {
    this.keys = new Set();
    this.gear = 'D';
    this.active = false;
    this.onCameraCycle = null;
    this.onResetCar = null;
    this.onHeadlightsToggle = null;

    window.addEventListener('keydown', (e) => this.handleKeyDown(e));
    window.addEventListener('keyup', (e) => this.handleKeyUp(e));
    window.addEventListener('blur', () => this.keys.clear());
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

    if (code === 'Digit1') this.gear = 'P';
    else if (code === 'Digit2') this.gear = 'R';
    else if (code === 'Digit3') this.gear = 'N';
    else if (code === 'Digit4') this.gear = 'D';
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

    // Smart automatic D/R shifting on keyboard when pressing W/S unless user explicitly picked P/N
    let gear = this.gear;
    let throttle = up ? 1 : 0;
    let brake = down ? 1 : 0;

    if (gear === 'D' && down && currentSpeed <= 0.4) {
      // Holding S from a stop engages reverse smoothly on keyboard
      gear = 'R';
      throttle = 1;
      brake = 0;
    } else if (gear === 'R' && up && currentSpeed >= -0.4) {
      gear = 'D';
      throttle = 1;
      brake = 0;
    }

    // Shift acts as secondary brake; Space acts as handbrake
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
