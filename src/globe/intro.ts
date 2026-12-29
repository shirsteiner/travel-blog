// The opening: the blog's name fills the screen, then you fly through one of its letters to the globe.
import { clamp } from './world';

// ---- Timing to play with, in seconds ----
const HOLD = 1.7; // how long the title stays before the flight
const FLIGHT = 1.7; // how long the flight takes
// ------------------------------------------

interface Options {
  canvas: HTMLCanvasElement;
  title: string;
  font: string;
  paper: string;
  ink: string;
  /** Skips the flight and simply fades, for people who prefer less motion. */
  calm: boolean;
  /** Called every frame of the flight, from 0 to 1. */
  onFlight(progress: number): void;
  onDone(): void;
}

export function playIntro({ canvas, title, font, paper, ink, calm, onFlight, onDone }: Options) {
  const ctx = canvas.getContext('2d')!;
  const words = title.split(' ');
  const LEADING = 0.98;
  let [w, h, dpr] = [1, 1, 1];
  let lines: string[] = [];
  let size = 1;
  /** The thickest part of a letter near the middle: the spot we fly through. */
  let gate = { x: 0, y: 0, r: 1 };

  const write = (c: CanvasRenderingContext2D) => {
    c.font = `600 ${size}px ${font}`;
    if ('letterSpacing' in c) c.letterSpacing = `${-0.035 * size}px`;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    lines.forEach((line, i) => c.fillText(line, w / 2, h / 2 + (i - (lines.length - 1) / 2) * size * LEADING));
  };

  function arrange() {
    [w, h, dpr] = [innerWidth, innerHeight, Math.min(devicePixelRatio, 1.5)];
    canvas.width = w * dpr;
    canvas.height = h * dpr;
    // Try every way of breaking the title into lines and keep the one that can be biggest
    ctx.font = `600 100px ${font}`;
    if ('letterSpacing' in ctx) ctx.letterSpacing = '-3.5px';
    size = 0;
    let best = 0;
    for (let breaks = 0; breaks < 2 ** Math.min(words.length - 1, 10); breaks++) {
      const attempt = [words[0]];
      words.slice(1).forEach((word, i) => {
        if (breaks & (1 << i)) attempt.push(word);
        else attempt[attempt.length - 1] += ` ${word}`;
      });
      const widest = Math.max(...attempt.map((line) => ctx.measureText(line).width));
      const fits = Math.min((w * 0.88 * 100) / widest, (h * 0.8) / (attempt.length * LEADING));
      // Slightly smaller is fine if it avoids a line ending in a word like "and"
      const loose = attempt.slice(0, -1).filter((line) => /(^| )(and|the|a|of|to)$/i.test(line)).length;
      const score = fits * (1 - 0.15 * loose - 0.02 * attempt.length);
      if (score > best) [best, size, lines] = [score, fits, attempt];
    }

    // Measure how far each inked pixel is from the edge of its letter
    const small = Math.min(1, 700 / w);
    const [sw, sh] = [Math.ceil(w * small), Math.ceil(h * small)];
    const sketch = document.createElement('canvas');
    [sketch.width, sketch.height] = [sw, sh];
    const s = sketch.getContext('2d', { willReadFrequently: true })!;
    s.scale(small, small);
    write(s);
    const pixels = s.getImageData(0, 0, sw, sh).data;
    const depth = new Float32Array(sw * sh);
    for (let i = 0; i < depth.length; i++) depth[i] = pixels[i * 4 + 3] > 200 ? 1e6 : 0;
    const relax = (i: number, j: number, cost: number) => (depth[i] = Math.min(depth[i], depth[j] + cost));
    for (let y = 1; y < sh - 1; y++)
      for (let x = 1; x < sw - 1; x++) {
        const i = y * sw + x;
        if (depth[i]) (relax(i, i - 1, 1), relax(i, i - sw, 1), relax(i, i - sw - 1, 1.41), relax(i, i - sw + 1, 1.41));
      }
    let deepest = -1;
    for (let y = sh - 2; y > 0; y--)
      for (let x = sw - 2; x > 0; x--) {
        const i = y * sw + x;
        if (!depth[i]) continue;
        (relax(i, i + 1, 1), relax(i, i + sw, 1), relax(i, i + sw + 1, 1.41), relax(i, i + sw - 1, 1.41));
        const score = depth[i] * (1 - 0.6 * Math.hypot(x / sw - 0.5, y / sh - 0.5));
        if (score > deepest) {
          deepest = score;
          gate = { x: x / small, y: y / small, r: Math.max(1, (depth[i] - 1) / small) };
        }
      }
  }

  let began = 0;
  let last = 0;
  let calmFrames = 0;
  let waited = 0;
  let takeoff = Infinity;
  let over = false;
  const go = () => (takeoff = Math.min(takeoff, performance.now() / 1000));
  const events = ['pointerdown', 'wheel', 'keydown'] as const;

  function finish() {
    over = true;
    events.forEach((e) => removeEventListener(e, go));
    removeEventListener('resize', arrange);
    onDone();
  }

  function frame() {
    if (over) return;
    const now = performance.now() / 1000;
    if (!began) {
      // Wait for the globe to finish loading, so the opening doesn't stutter
      calmFrames = now - last < 0.05 ? calmFrames + 1 : 0;
      last = now;
      waited ||= now;
      if (calmFrames < 4 && now - waited < 1.5) return void requestAnimationFrame(frame);
      began = now;
      takeoff = Number.isFinite(takeoff) ? now + 0.5 : now + HOLD;
    }
    const shown = clamp((now - began) / 0.5, 0, 1);
    const t = clamp((now - takeoff) / (calm ? 0.6 : FLIGHT), 0, 1);
    const flight = calm ? 0 : t ** 1.9;
    onFlight(calm ? 1 : 1 - (1 - t) ** 3);

    // Grows by the same proportion each moment, which feels like moving forward
    const end = (Math.hypot(w, h) * 0.55) / gate.r;
    const scale = (1 + (calm ? 0 : 0.03 * (now - began))) * end ** flight;
    const [px, py] = [gate.x + (w / 2 - gate.x) * flight, gate.y + (h / 2 - gate.y) * flight];

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.globalCompositeOperation = 'source-over';
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = paper;
    ctx.fillRect(0, 0, w, h);
    // Cut the letters out, so the globe shows through them
    ctx.globalCompositeOperation = 'destination-out';
    ctx.globalAlpha = shown;
    ctx.save();
    ctx.translate(px, py);
    ctx.scale(scale, scale);
    ctx.translate(-gate.x, -gate.y);
    write(ctx);
    ctx.restore();
    // Tint what shows through, so the title is easy to read until we take off
    ctx.globalCompositeOperation = 'destination-over';
    ctx.globalAlpha = (1 - 0.42 * clamp((now - began - 0.4) / 0.8, 0, 1)) * (1 - clamp(t / 0.62, 0, 1));
    ctx.fillStyle = ink;
    ctx.fillRect(0, 0, w, h);
    ctx.globalAlpha = 1;
    canvas.style.opacity = String(calm ? 1 - t : 1 - clamp((t - 0.88) / 0.12, 0, 1));

    if (t === 1) return finish();
    requestAnimationFrame(frame);
  }

  document.fonts.load(`600 40px ${font}`, title).finally(() => {
    arrange();
    addEventListener('resize', arrange);
    events.forEach((e) => addEventListener(e, go, { passive: true }));
    requestAnimationFrame(frame);
  });
}
