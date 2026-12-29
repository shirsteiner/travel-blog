// Draws the globe in flat, dotted ink, with each trip's photo floating above it as a balloon.
import { flatMap, makeSphere } from './sphere';
import { clamp, fit, layer, random, toVec, turner, type Pin, type View } from './world';

/** Colours come from src/styles/tokens.css. */
export interface Colours {
  paper: string;
  sea: string;
  land: string[];
  shade: string;
  dots: string;
  ink: string;
}
export interface Spot {
  lon: number;
  lat: number;
  /** Photo shown inside the balloon */
  balloon: string;
}

/** Balloon radius for a globe of radius R: small enough to share the globe, growing as you zoom in. */
const balloonSize = (R: number) => clamp(R * 0.085, 18, 54);

const surface = `
uniform vec3 sea, shade, land[6];

vec3 flatColour(vec2 p) {
  vec2 at = unwrap(p);
  vec3 a = texture(map, at).rgb, b = texture(tint, at).rgb;
  if (dot(a + b, vec3(1.)) < .5) return sea;
  float most = max(max(max(a.r, a.g), a.b), max(max(b.r, b.g), b.b));
  return most == a.r ? land[0] : most == a.g ? land[1] : most == a.b ? land[2]
       : most == b.r ? land[3] : most == b.g ? land[4] : land[5];
}

void main() {
  vec2 p = place(gl_FragCoord.xy);
  float globe = disc(p, 1.);
  if (globe == 0.) { result = vec4(0.); return; }

  float e = .125 / (R * dpr);
  vec3 colour = .25 * (flatColour(p + vec2(3., 1.) * e) + flatColour(p + vec2(-1., 3.) * e)
                     + flatColour(p + vec2(1., -3.) * e) + flatColour(p + vec2(-3., -1.) * e));

  // Shadow side, as fine dots on a tilted grid
  mat2 tilt = mat2(.913, .408, -.408, .913);
  float cell = .0145;
  vec2 centre = transpose(tilt) * ((floor(tilt * p / cell) + .5) * cell);
  float d = dot(centre, centre);
  if (d < .99) {
    float light = dot(vec3(centre, sqrt(1. - d)), vec3(-.5, .55, .67));
    float r = cell * .66 * clamp(.62 - light, 0., .8);
    if (r > .0006) colour *= mix(vec3(1.), shade, clamp((r - length(p - centre)) * R * dpr + .5, 0., 1.));
  }
  result = vec4(colour * globe, globe);
}`;

export function makeGlobe(canvas: HTMLCanvasElement, trips: Spot[], theme: Colours) {
  const ctx = canvas.getContext('2d')!;
  const spots = trips.map((t) => toVec(t.lon, t.lat));
  // Six country groups, stored in the red, green and blue of two maps
  const masks = (first: number) =>
    flatMap((map, group, outline) => {
      map.globalCompositeOperation = 'lighter';
      map.fillStyle = ['#f00', '#0f0', '#00f'][group - first] ?? '#000';
      map.fill(outline);
    });
  const globeColours = () => ({
    sea: theme.sea,
    shade: theme.shade,
    ...Object.fromEntries(theme.land.map((hex, i) => [`land[${i}]`, hex])),
  });
  const sphere = makeSphere(surface, masks(0), masks(3), globeColours());

  // ---- Balloons, drawn once each at a generous size
  const Q = 130;
  const [BW, BH] = [Q * 2.2, Q * 2.75];
  const covers = trips.map((t) => Object.assign(new Image(), { src: t.balloon }));
  const inflate = (img: HTMLImageElement) => {
    const skin = layer(BW, BH, 1);
    const c = skin.ctx;
    if (img.naturalWidth) {
      c.translate(BW / 2, Q * 1.06);
      c.fillStyle = theme.ink;
      c.beginPath();
      c.moveTo(0, Q * 1.3);
      c.lineTo(-Q * 0.055, Q * 1.42);
      c.lineTo(Q * 0.055, Q * 1.42);
      c.fill();
      c.beginPath();
      c.moveTo(0, Q * 1.34);
      c.bezierCurveTo(-Q * 0.34, Q * 1.12, -Q, Q * 0.62, -Q, 0);
      c.arc(0, 0, Q, Math.PI, 0);
      c.bezierCurveTo(Q, Q * 0.62, Q * 0.34, Q * 1.12, 0, Q * 1.34);
      c.clip();
      const scale = Math.max((Q * 2) / img.naturalWidth, (Q * 2.4) / img.naturalHeight);
      const [iw, ih] = [img.naturalWidth * scale, img.naturalHeight * scale];
      c.drawImage(img, -iw / 2, Q * 0.18 - ih / 2, iw, ih);
      // The same dotted shadow as the globe
      c.globalCompositeOperation = 'multiply';
      c.fillStyle = theme.shade;
      const cell = Q * 0.062;
      for (let i = -32; i <= 32; i++)
        for (let j = -32; j <= 32; j++) {
          const [x, y] = [(i * 0.913 - j * 0.408) * cell, (i * 0.408 + j * 0.913) * cell];
          const [nx, ny] = [x / Q, y / (Q * 1.2)];
          const d = nx * nx + ny * ny;
          const light = -0.5 * nx - 0.55 * ny + 0.67 * Math.sqrt(Math.max(0, 1 - d));
          const r = cell * 0.62 * clamp(0.5 - light, 0, 0.8);
          if (r < 0.4) continue;
          c.beginPath();
          c.arc(x, y, r, 0, 7);
          c.fill();
        }
      c.globalCompositeOperation = 'soft-light';
      const glow = c.createRadialGradient(-Q * 0.35, -Q * 0.4, 0, -Q * 0.35, -Q * 0.4, Q * 1.1);
      glow.addColorStop(0, 'rgba(255, 255, 255, .75)');
      glow.addColorStop(1, 'rgba(255, 255, 255, 0)');
      c.fillStyle = glow;
      c.fillRect(-BW, -BH, BW * 2, BH * 2);
    }
    return skin.canvas;
  };
  let skins = covers.map(inflate);
  covers.forEach((img, i) => (img.onload = () => (skins[i] = inflate(img))));
  const state = trips.map(() => ({ x: 0, y: 0, vx: 0, vy: 0, size: 1, placed: false, opened: -99 }));

  // Spacing between balloons. Zoomed out they overlap freely; zooming in moves them apart.
  // It depends only on the zoom, so turning the globe never shuffles them.
  let offsets = trips.map(() => [0, 0]);
  let spacedAt = -1;
  function spread(R: number, baseR: number, base: number) {
    if (Math.abs(R - spacedAt) < 0.5) return offsets;
    spacedAt = R;
    offsets = trips.map(() => [0, 0]);
    const apart = base * 2.25 * clamp((R / baseR - 1.15) / 1.1, 0, 1);
    if (apart === 0) return offsets;
    const rad = Math.PI / 180;
    for (let pass = 0; pass < 40; pass++)
      for (let a = 0; a < trips.length; a++)
        for (let b = a + 1; b < trips.length; b++) {
          const east = ((trips[b].lon - trips[a].lon + 540) % 360) - 180;
          const north = trips[b].lat - trips[a].lat;
          if (Math.abs(east) > 40 || Math.abs(north) > 40) continue;
          const across = east * rad * Math.cos(((trips[a].lat + trips[b].lat) / 2) * rad) * R;
          const dx = across + offsets[b][0] - offsets[a][0] || 0.1;
          const dy = (offsets[b][1] - offsets[a][1] - north * rad * R) * 0.8;
          const gap = Math.hypot(dx, dy);
          const push = (Math.max(0, apart - gap) / gap) * 0.5;
          offsets[a][0] -= dx * push;
          offsets[a][1] -= dy * push;
          offsets[b][0] += dx * push;
          offsets[b][1] += dy * push;
        }
    return offsets;
  }

  let [w, h, ratio] = [1, 1, 1];
  let backdrop = layer(1, 1, 1);
  function paintBackdrop() {
    backdrop = layer(w, h, ratio);
    const c = backdrop.ctx;
    c.fillStyle = theme.paper;
    c.fillRect(0, 0, w, h);
    c.fillStyle = theme.dots;
    const cell = 9;
    const n = Math.ceil((w + h) / cell);
    for (let i = -n; i <= n; i++)
      for (let j = -n; j <= n; j++) {
        const [x, y] = [(i * 0.913 - j * 0.408) * cell, (i * 0.408 + j * 0.913) * cell];
        if (x < -5 || y < -5 || x > w + 5 || y > h + 5) continue;
        const far = Math.hypot((x - w * 0.98) / Math.max(w, h), (y - h * 1.02) / Math.max(w, h));
        const r = cell * 0.5 * clamp(1 - far / 0.72, 0, 0.85);
        if (r < 0.35) continue;
        c.beginPath();
        c.arc(x, y, r, 0, 7);
        c.fill();
      }
    const rnd = random(9);
    c.fillStyle = 'rgba(120, 95, 90, .13)';
    for (let i = 0; i < (w * h) / 260; i++) c.fillRect(rnd() * w, rnd() * h, 1, 1);
  }

  return {
    resize(nw: number, nh: number, dpr: number) {
      [w, h, ratio] = [nw, nh, dpr];
      fit(ctx, w, h, dpr);
      sphere.resize(w, h, dpr);
      paintBackdrop();
      state.forEach((s) => (s.placed = false));
    },
    recolour(next: Colours) {
      theme = next;
      sphere.recolour(globeColours());
      skins = covers.map(inflate);
      paintBackdrop();
    },
    /** A trip was clicked. */
    pick(i: number, time: number) {
      state[i].opened = time;
    },
    draw(v: View, pins: Pin[]) {
      const { cx, cy, R, dt } = v;
      const turn = turner(v.lon, v.lat);
      const base = balloonSize(R);

      const offsets = spread(R, v.baseR, base);

      // Where each balloon wants to be: above its city, plus its share of the spacing
      const goals = spots.map((p, i) => {
        const [x, y, z] = turn(p);
        const bob = v.calm ? 0 : Math.sin(v.time * 0.8 + i * 1.7) * base * 0.05;
        const [ax, ay] = [cx + x * R, cy - y * R];
        const there = clamp(z * 4 + 1, 0, 1);
        const [ox, oy] = offsets[i];
        return { i, z, ax, ay, x: ax + x * R * 0.12 + ox * there, y: ay - y * R * 0.08 - base * 2.35 + bob + oy * there };
      });
      const balloons = goals.map((g) => {
        const s = state[g.i];
        if (!s.placed || v.calm) Object.assign(s, { x: g.x, y: g.y, vx: 0, vy: 0, placed: true });
        s.vx += ((g.x - s.x) * 30 - s.vx * 8) * dt;
        s.vy += ((g.y - s.y) * 30 - s.vy * 8) * dt;
        s.x += s.vx * dt;
        s.y += s.vy * dt;
        s.size += ((v.hover === g.i ? 1.14 : 1) - s.size) * Math.min(1, dt * 10);
        // A clicked balloon swells and fades as its window opens, then returns
        const since = v.time - s.opened;
        const open = clamp(since / 0.45, 0, 1);
        const back = clamp((since - 1.6) / 0.8, 0, 1);
        const alpha = since < 1.6 ? 1 - open : back;
        const r = base * s.size * (since < 1.6 ? 1 + open * 0.5 : 0.9 + back * 0.1);
        const clear = Math.hypot(s.x - cx, s.y - cy) > R;
        Object.assign(pins[g.i], { x: s.x, y: s.y, r: r * 1.1, show: alpha > 0.5 && (g.z > -0.02 || (clear && g.z > -0.4)) });
        return { ...g, s, r, alpha };
      });

      const float = ({ i, ax, ay, r, s, alpha }: (typeof balloons)[number]) => {
        if (alpha <= 0) return;
        const lean = clamp(s.vx * 0.0009, -0.28, 0.28);
        const [kx, ky] = [s.x - Math.sin(lean) * r * 1.42, s.y + Math.cos(lean) * r * 1.42];
        ctx.globalAlpha = alpha;
        ctx.strokeStyle = theme.ink;
        ctx.lineWidth = 0.9;
        ctx.beginPath();
        ctx.moveTo(ax, ay);
        ctx.quadraticCurveTo(kx - s.vx * 0.03, (ay + ky) / 2 + 4, kx, ky);
        ctx.stroke();
        ctx.save();
        ctx.translate(s.x, s.y);
        ctx.rotate(lean);
        const k = r / Q;
        ctx.drawImage(skins[i], (-BW / 2) * k, -Q * 1.06 * k, BW * k, BH * k);
        ctx.restore();
        ctx.globalAlpha = 1;
      };

      ctx.drawImage(backdrop.canvas, 0, 0, w, h);
      balloons.filter((b) => b.z <= 0).forEach(float);
      sphere.draw(v);
      ctx.drawImage(sphere.canvas, 0, 0, w, h);
      // Southern balloons in front, so the order never flickers; the one pointed at goes on top
      const depth = (i: number) => (i === v.hover ? -99 : trips[i].lat);
      const near = balloons.filter((b) => b.z > 0).sort((a, b) => depth(b.i) - depth(a.i));
      ctx.fillStyle = theme.ink;
      for (const b of near) {
        ctx.beginPath();
        ctx.arc(b.ax, b.ay, 2.6, 0, 7);
        ctx.fill();
      }
      near.forEach(float);
    },
  };
}
