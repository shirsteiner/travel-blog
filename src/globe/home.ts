// Runs the home page: spinning, zooming, opening a trip, and the photo window.
import { makeGlobe, type Colours, type Spot } from './draw';
import { playIntro } from './intro';
import { clamp, type Pin, type View } from './world';

export interface Photo {
  src: string;
  srcset: string;
  alt: string;
  tall: boolean;
}
export interface Trip extends Spot {
  name: string;
  details: string;
  summary: string;
  /** Link to the written post, or empty if there's no writing. */
  story: string;
  photos: Photo[];
}

const $ = <T extends HTMLElement>(selector: string) => document.querySelector<T>(selector)!;
const trips: Trip[] = JSON.parse($('#trip-data').textContent!);
const stage = $('#stage');
const canvas = $<HTMLCanvasElement>('#globe');
const windowEl = $<HTMLDialogElement>('#trip');
const photosEl = $('#photos');
const nextEl = $('#next');
const storyEl = $<HTMLAnchorElement>('#trip-story');
const reduced = matchMedia('(prefers-reduced-motion: reduce)');

// Start facing the part of the world with the most trips
const gapTo = (from: Trip, t: Trip) => ((t.lon - from.lon + 540) % 360) - 180;
const near = trips.map((from) => trips.map((t) => gapTo(from, t)).filter((gap) => Math.abs(gap) < 25));
const busiest = near.reduce((best, gaps, i) => (gaps.length > near[best].length ? i : best), 0);
const startLon = trips.length ? trips[busiest].lon + near[busiest].reduce((a, b) => a + b, 0) / near[busiest].length : 0;

const view: View = {
  w: 1, h: 1, cx: 0, cy: 0, R: 1, baseR: 1,
  lon: startLon, lat: 22, speed: 0, time: 0, dt: 0,
  pointer: null, hover: -1, calm: reduced.matches,
};
reduced.addEventListener('change', () => (view.calm = reduced.matches));

// --- Colours, read from tokens.css
const converter = document.createElement('canvas').getContext('2d')!;
function readColours(): Colours {
  const css = getComputedStyle(document.documentElement);
  const read = (name: string) => {
    converter.fillStyle = '#000000';
    converter.fillStyle = css.getPropertyValue(name).trim();
    return converter.fillStyle as string; // always comes back as six digits
  };
  return {
    paper: read('--color-bg'),
    ink: read('--color-text'),
    sea: read('--globe-sea'),
    land: [1, 2, 3, 4, 5, 6].map((n) => read(`--globe-land-${n}`)),
    shade: read('--globe-shade'),
    dots: read('--globe-dots'),
  };
}

let globe: ReturnType<typeof makeGlobe> | undefined;
try {
  globe = makeGlobe(canvas, trips, readColours());
} catch (error) {
  console.error(error);
  $('#hint').textContent = "The globe can't be drawn in this browser. Pick a place from the list instead.";
}
// While designing: recolour the globe as soon as tokens.css is saved
import.meta.hot?.on('vite:afterUpdate', () => globe?.recolour(readColours()));

let zoom = 1;
let zoomGoal = 1;
let tilt = 0; // vertical spin speed
let flight: { lon: number; lat: number; dLon: number; dLat: number; start: number; done: () => void } | null = null;
let idleSince = 0;
let dragged = false;

// --- Pins: real buttons that sit on top of the balloons, so keyboards work too
const pins: Pin[] = trips.map(() => ({ x: 0, y: 0, r: 0, show: false }));
const pinButtons = trips.map((trip, i) => {
  const b = document.createElement('button');
  b.className = 'pin';
  b.hidden = true;
  b.style.zIndex = String(Math.round((90 - trip.lat) * 100)); // same order as they're drawn
  const label = document.createElement('span');
  label.textContent = trip.name;
  b.append(label);
  b.setAttribute('aria-label', `Open photos from ${trip.name}`);
  b.addEventListener('pointerenter', () => (view.hover = i));
  b.addEventListener('pointerleave', () => (view.hover = -1));
  b.addEventListener('focus', () => b.matches(':focus-visible') && (view.hover = i));
  b.addEventListener('blur', () => (view.hover = -1));
  b.addEventListener('click', () => !dragged && visit(i));
  stage.append(b);
  return b;
});
document.querySelectorAll('#places button').forEach((b, i) => b.addEventListener('click', () => visit(i)));

/** Turns the globe to a trip, then opens it. */
function visit(i: number) {
  const trip = trips[i];
  const arrive = () => {
    globe?.pick(i, view.time);
    setTimeout(() => openWindow(i), view.calm ? 0 : 420);
  };
  if (view.calm || !globe) {
    [view.lon, view.lat] = [trip.lon, trip.lat];
    return arrive();
  }
  const dLon = ((trip.lon - view.lon + 540) % 360) - 180;
  flight = { lon: view.lon, lat: view.lat, dLon, dLat: trip.lat - view.lat, start: view.time, done: arrive };
}

// --- Photo window
let current = 0;
function openWindow(i: number) {
  if (windowEl.open) return;
  current = i;
  const trip = trips[i];
  $('#trip-name').textContent = trip.name;
  $('#trip-details').textContent = trip.details;
  $('#trip-summary').textContent = trip.summary;
  storyEl.hidden = !trip.story;
  if (trip.story) storyEl.href = trip.story;
  nextEl.hidden = trips.length < 2;
  nextEl.textContent = `Next: ${trips[(i + 1) % trips.length].name}`;
  photosEl.replaceChildren(
    ...trip.photos.map(({ src, srcset, alt, tall }) => {
      const b = document.createElement('button');
      b.className = 'photo';
      b.classList.toggle('tall', tall);
      const img = new Image();
      Object.assign(img, { alt, sizes: '15rem', srcset, src });
      b.append(img);
      b.addEventListener('click', () => feature(b));
      return b;
    }),
  );
  feature(photosEl.firstElementChild as HTMLElement);
  // Where the window grows from
  windowEl.style.setProperty('--from-x', `${pins[i].x - view.w / 2}px`);
  windowEl.style.setProperty('--from-y', `${pins[i].y - view.h / 2}px`);
  windowEl.showModal();
}
/** Makes one photo the big one, and arranges the rest around it. */
function feature(photo: HTMLElement) {
  const all = [...photosEl.children] as HTMLElement[];
  const rest = all.filter((p) => p !== photo);
  const tall = photo.classList.contains('tall');
  all.forEach((p) => {
    p.setAttribute('aria-pressed', String(p === photo));
    p.style.gridColumn = '';
  });
  photo.querySelector('img')!.sizes = '(max-width: 760px) 100vw, 46rem';
  // Upright photos get the others beside them; wide ones get a row underneath
  const beside = rest.length > 3 ? 2 : 1;
  photosEl.classList.toggle('tall', tall);
  photosEl.classList.toggle('single', rest.length === 0);
  photosEl.style.setProperty('--row', String(Math.min(5, Math.max(1, rest.length))));
  photosEl.style.setProperty('--beside', String(beside));
  photosEl.style.setProperty('--rows', String(Math.max(1, Math.ceil(rest.length / beside))));
  if (tall && beside === 2 && rest.length % 2) rest[rest.length - 1].style.gridColumn = 'span 2';
}
windowEl.addEventListener('keydown', (e) => {
  const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
  if (!step) return;
  const all = [...photosEl.children] as HTMLElement[];
  const now = all.findIndex((p) => p.getAttribute('aria-pressed') === 'true');
  feature(all[(now + step + all.length) % all.length]);
});
windowEl.addEventListener('click', (e) => e.target === windowEl && windowEl.close());
$('#close').addEventListener('click', () => windowEl.close());
nextEl.addEventListener('click', () => {
  windowEl.close();
  visit((current + 1) % trips.length);
});

// --- Spin and zoom
const touches = new Map<number, { x: number; y: number }>();
let travel = 0;
let pinch = 0;
const spread = () => {
  const [a, b] = [...touches.values()];
  return Math.hypot(a.x - b.x, a.y - b.y);
};
const setZoom = (z: number) => (zoomGoal = clamp(z, 0.75, 4));

stage.addEventListener('pointerdown', (e) => {
  touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (touches.size === 1) {
    dragged = false;
    travel = 0;
  }
  if (touches.size === 2) pinch = spread();
  flight = null;
  view.speed = tilt = 0;
});
addEventListener('pointermove', (e) => {
  const last = touches.get(e.pointerId);
  if (!last) return;
  const [dx, dy] = [e.clientX - last.x, e.clientY - last.y];
  touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (touches.size === 2) {
    const now = spread();
    setZoom((zoomGoal * now) / (pinch || now));
    pinch = now;
    dragged = true;
    return;
  }
  travel += Math.hypot(dx, dy);
  if (travel > 6) {
    dragged = true;
    stage.classList.add('dragging');
  }
  const degrees = 57.3 / view.R;
  view.lon -= dx * degrees;
  view.lat = clamp(view.lat + dy * degrees, -80, 80);
  const dt = Math.max(view.dt, 0.008);
  view.speed = view.speed * 0.7 + ((-dx * degrees) / dt) * 0.3;
  tilt = tilt * 0.7 + ((dy * degrees) / dt) * 0.3;
  idleSince = view.time;
});
const release = (e: PointerEvent) => {
  if (!touches.delete(e.pointerId)) return;
  stage.classList.remove('dragging');
  if (view.time - idleSince > 0.1) view.speed = tilt = 0;
  idleSince = view.time;
};
addEventListener('pointerup', release);
addEventListener('pointercancel', release);

stage.addEventListener(
  'wheel',
  (e) => {
    e.preventDefault();
    setZoom(zoomGoal * Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0016)));
  },
  { passive: false },
);
$('#zoom-in').addEventListener('click', () => setZoom(zoomGoal * 1.5));
$('#zoom-out').addEventListener('click', () => setZoom(zoomGoal / 1.5));
stage.addEventListener('keydown', (e) => {
  const step = 12 / zoom;
  if (e.key === 'ArrowLeft') view.lon -= step;
  else if (e.key === 'ArrowRight') view.lon += step;
  else if (e.key === 'ArrowUp') view.lat = clamp(view.lat + step, -80, 80);
  else if (e.key === 'ArrowDown') view.lat = clamp(view.lat - step, -80, 80);
  else if (e.key === '+' || e.key === '=') setZoom(zoomGoal * 1.3);
  else if (e.key === '-') setZoom(zoomGoal / 1.3);
  else return;
  e.preventDefault();
  flight = null;
  idleSince = view.time;
});

// --- Size and position of the globe on the page
new ResizeObserver(() => {
  const box = stage.getBoundingClientRect();
  [view.w, view.h] = [box.width, box.height];
  view.baseR = Math.min(view.w * 0.43, view.h * 0.4);
  view.cx = view.w / 2;
  view.cy = view.h * 0.565;
  globe?.resize(view.w, view.h, Math.min(devicePixelRatio, 2));
}).observe(stage);

// --- Opening title
if (document.documentElement.classList.contains('intro')) {
  const { paper, ink } = readColours();
  if (!view.calm) {
    zoom = zoomGoal = 0.75;
    view.lon += 32; // turns into place while the title is up
    view.speed = -55;
  }
  playIntro({
    canvas: $<HTMLCanvasElement>('#opening'),
    title: $('h1').textContent!,
    font: getComputedStyle($('h1')).fontFamily,
    paper,
    ink,
    calm: view.calm,
    onFlight(progress) {
      $('#opening').classList.add('ready');
      if (!view.calm) zoomGoal = 0.75 + 0.25 * progress;
    },
    onDone() {
      document.documentElement.classList.remove('intro');
      zoomGoal = 1;
    },
  });
}

// --- Every frame
function frame(ms: number) {
  const now = ms / 1000;
  view.dt = clamp(now - view.time, 0, 0.05);
  view.time = now;

  if (flight) {
    const t = clamp((now - flight.start) / 0.95, 0, 1);
    const e = t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2;
    view.lon = flight.lon + flight.dLon * e;
    view.lat = flight.lat + flight.dLat * e;
    view.speed = tilt = 0;
    if (t === 1) {
      const { done } = flight;
      flight = null;
      idleSince = now;
      done();
    }
  } else if (touches.size === 0) {
    // Drifts slowly when nobody is touching it
    const resting = view.calm || windowEl.open || view.hover >= 0 || zoom > 1.4 || now - idleSince < 1.2;
    const settle = 1 - Math.exp(-view.dt * 2.2);
    view.speed += ((resting ? 0 : -7) - view.speed) * settle;
    tilt -= tilt * settle;
    if (view.calm) view.speed = tilt = 0;
    view.lon += view.speed * view.dt;
    view.lat = clamp(view.lat + tilt * view.dt, -80, 80);
  }
  view.lon = ((view.lon + 540) % 360) - 180;
  zoom += (zoomGoal - zoom) * (view.calm ? 1 : 1 - Math.exp(-view.dt * 9));
  view.R = view.baseR * zoom;
  document.body.classList.toggle('zoomed', zoom > 1.12);

  globe?.draw(view, pins);
  pins.forEach((p, i) => {
    const b = pinButtons[i];
    b.hidden = !p.show;
    const size = Math.max(44, p.r * 2);
    b.style.width = b.style.height = `${size}px`;
    b.style.transform = `translate(${p.x - size / 2}px, ${p.y - size / 2}px)`;
  });
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
