import {vi} from "vitest";

// Lottie checks the canvas API during module initialization. jsdom does not
// implement actual drawing; the render smoke test only needs the DOM.
vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
  fillStyle: "",
  fillRect: vi.fn()
});

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
