// Focusing a text field there opens the on-screen keyboard.
export function isTouchScreen(): boolean {
  return window.matchMedia("(pointer: coarse)").matches;
}
