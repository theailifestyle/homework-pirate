export type InputAction = "left" | "right" | "forward" | "back";

export class InputController {
  private readonly actionState: Record<InputAction, boolean> = {
    left: false,
    right: false,
    forward: false,
    back: false
  };

  private readonly onKeyDown = (event: KeyboardEvent): void => {
    this.updateFromKeyEvent(event, true);
  };

  private readonly onKeyUp = (event: KeyboardEvent): void => {
    this.updateFromKeyEvent(event, false);
  };

  constructor() {
    window.addEventListener("keydown", this.onKeyDown);
    window.addEventListener("keyup", this.onKeyUp);
  }

  setAction(action: InputAction, active: boolean): void {
    this.actionState[action] = active;
  }

  clear(): void {
    this.actionState.left = false;
    this.actionState.right = false;
    this.actionState.forward = false;
    this.actionState.back = false;
  }

  isDown(action: InputAction): boolean {
    return this.actionState[action];
  }

  dispose(): void {
    window.removeEventListener("keydown", this.onKeyDown);
    window.removeEventListener("keyup", this.onKeyUp);
  }

  private updateFromKeyEvent(event: KeyboardEvent, active: boolean): void {
    switch (event.code) {
      case "ArrowLeft":
      case "KeyA":
        this.actionState.left = active;
        break;
      case "ArrowRight":
      case "KeyD":
        this.actionState.right = active;
        break;
      case "ArrowUp":
      case "KeyW":
        this.actionState.forward = active;
        break;
      case "ArrowDown":
      case "KeyS":
        this.actionState.back = active;
        break;
      default:
        return;
    }

    event.preventDefault();
  }
}
