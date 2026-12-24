import { canvasGrid } from "./canvas-grid.ts";
import { FRAGMENT_SHADER, VERTEX_SHADER } from "./summoning-circle.ts";

const REVEAL_SECONDS = 1.1;
const FRAME_MS = 66;
// Time stands still while the page is hidden, so nothing jumps when it is seen again.
const LONGEST_FRAME_MS = 100;

// Dissolves the summoning circle into the page's own background, which stays where there is no WebGL,
// and then day into night and back.
export function createPainter(canvas: HTMLCanvasElement, startsByDay: boolean) {
  const gl = canvas.getContext("webgl2", {
    antialias: false,
    depth: false,
    powerPreference: "low-power",
    preserveDrawingBuffer: true,
  });
  if (!gl) {
    return null;
  }

  const stillness = window.matchMedia("(prefers-reduced-motion: reduce)");
  let day = startsByDay;
  let scene = createScene(gl);
  let seconds = 0;
  let revealFrom = 0;
  let lastFrame: number | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let frame = 0;

  function draw() {
    if (!gl || !scene) {
      return false;
    }
    const reveal = stillness.matches ? 1 : Math.min(1, (seconds - revealFrom) / REVEAL_SECONDS);
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.useProgram(scene.program);
    gl.uniform2f(scene.size, canvas.width, canvas.height);
    gl.uniform1f(scene.time, seconds);
    gl.uniform1i(scene.day, day ? 1 : 0);
    gl.uniform1f(scene.reveal, 1 - (1 - reveal) ** 2);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    return reveal < 1;
  }

  function animate(now: number) {
    seconds += Math.min(now - (lastFrame ?? now), LONGEST_FRAME_MS) / 1000;
    lastFrame = now;
    if (draw()) {
      frame = requestAnimationFrame(animate);
    } else {
      timer = setTimeout(() => {
        frame = requestAnimationFrame(animate);
      }, FRAME_MS);
    }
  }

  function stop() {
    cancelAnimationFrame(frame);
    clearTimeout(timer);
    lastFrame = undefined;
  }

  function start() {
    stop();
    draw();
    if (scene && !stillness.matches) {
      frame = requestAnimationFrame(animate);
    }
  }

  function resize() {
    if (fitToParent(canvas)) {
      draw();
    }
  }

  function lose(event: Event) {
    // Lets the browser restore the context.
    event.preventDefault();
    stop();
  }

  function restore() {
    scene = gl && createScene(gl);
    start();
  }

  fitToParent(canvas);
  window.addEventListener("resize", resize);
  stillness.addEventListener("change", start);
  canvas.addEventListener("webglcontextlost", lose);
  canvas.addEventListener("webglcontextrestored", restore);
  start();

  return {
    setDay(next: boolean) {
      if (day !== next) {
        day = next;
        revealFrom = seconds;
        start();
      }
    },
    destroy() {
      stop();
      window.removeEventListener("resize", resize);
      stillness.removeEventListener("change", start);
      canvas.removeEventListener("webglcontextlost", lose);
      canvas.removeEventListener("webglcontextrestored", restore);
      gl.deleteProgram(scene?.program ?? null);
    },
  };
}

function createScene(gl: WebGL2RenderingContext) {
  const program = createProgram(gl);
  return (
    program && {
      program,
      size: gl.getUniformLocation(program, "uSize"),
      time: gl.getUniformLocation(program, "uTime"),
      day: gl.getUniformLocation(program, "uDay"),
      reveal: gl.getUniformLocation(program, "uReveal"),
    }
  );
}

function fitToParent(canvas: HTMLCanvasElement) {
  const { clientWidth = 0, clientHeight = 0 } = canvas.parentElement ?? {};
  const { pixel, columns, rows } = canvasGrid(
    clientWidth,
    clientHeight,
    window.devicePixelRatio || 1,
  );
  canvas.style.setProperty("width", `${columns * pixel}px`);
  canvas.style.setProperty("height", `${rows * pixel}px`);
  if (canvas.width === columns && canvas.height === rows) {
    return false;
  }
  canvas.width = columns;
  canvas.height = rows;
  return true;
}

function createProgram(gl: WebGL2RenderingContext) {
  const program = gl.createProgram();
  for (const [type, source] of [
    [gl.VERTEX_SHADER, VERTEX_SHADER],
    [gl.FRAGMENT_SHADER, FRAGMENT_SHADER],
  ] as const) {
    const shader = gl.createShader(type);
    if (!shader) {
      return null;
    }
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
    gl.deleteShader(shader);
  }
  gl.linkProgram(program);
  if (gl.getProgramParameter(program, gl.LINK_STATUS) === true) {
    return program;
  }
  if (!gl.isContextLost()) {
    const logs = (gl.getAttachedShaders(program) ?? []).map((shader) =>
      gl.getShaderInfoLog(shader),
    );
    console.error("Could not draw the background:", ...logs);
  }
  gl.deleteProgram(program);
  return null;
}
