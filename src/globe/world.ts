// Map data and the maths behind the globe. You shouldn't need to change this file.
import type { FeatureCollection, Geometry } from 'geojson';
import { feature, neighbors } from 'topojson-client';
import atlas from 'world-atlas/countries-110m.json';

/** The state of the globe on each frame. Sizes are in CSS pixels. */
export interface View {
  w: number;
  h: number;
  cx: number;
  cy: number;
  /** Globe radius now, and its radius before zooming. */
  R: number;
  baseR: number;
  /** The point facing the viewer, in degrees. */
  lon: number;
  lat: number;
  /** Spin speed in degrees per second. */
  speed: number;
  time: number;
  dt: number;
  pointer: { x: number; y: number } | null;
  hover: number;
  calm: boolean;
}

/** Where a pin ended up on screen, so it can be clicked. */
export interface Pin {
  x: number;
  y: number;
  r: number;
  show: boolean;
}

const topology = atlas as any;
const countries = feature(topology, topology.objects.countries) as unknown as FeatureCollection<Geometry>;
const GROUPS = 6;

/** A colour number from 0 to 5 per country, never the same as a neighbour's. */
const colourOf: number[] = [];
const touching = neighbors(topology.objects.countries.geometries);
countries.features.forEach((_, i) => {
  const taken = new Set(touching[i].map((n) => colourOf[n]));
  let c = (i * 5) % GROUPS;
  for (let tries = 0; taken.has(c) && tries < GROUPS; tries++) c = (c + 1) % GROUPS;
  colourOf[i] = c;
});

export const groups = Array.from({ length: GROUPS }, (_, g): FeatureCollection<Geometry> => ({
  type: 'FeatureCollection',
  features: countries.features.filter((_, i) => colourOf[i] === g),
}));

export const rad = Math.PI / 180;
type Vec = [number, number, number];

export const toVec = (lon: number, lat: number): Vec => [
  Math.cos(lat * rad) * Math.sin(lon * rad),
  Math.sin(lat * rad),
  Math.cos(lat * rad) * Math.cos(lon * rad),
];

/** Returns a function turning a point on the sphere to face the viewer (x right, y up, z towards you). */
export function turner(lon: number, lat: number) {
  const [sl, cl, sp, cp] = [Math.sin(lon * rad), Math.cos(lon * rad), Math.sin(lat * rad), Math.cos(lat * rad)];
  return ([x, y, z]: Vec): Vec => {
    const x1 = x * cl - z * sl;
    const z1 = x * sl + z * cl;
    return [x1, y * cp - z1 * sp, y * sp + z1 * cp];
  };
}

/** Repeatable random numbers, so a globe looks the same on every visit. */
export function random(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));

/** Sizes a 2D canvas for sharp drawing in CSS pixels. */
export function fit(ctx: CanvasRenderingContext2D, w: number, h: number, dpr: number) {
  ctx.canvas.width = Math.round(w * dpr);
  ctx.canvas.height = Math.round(h * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}

export function layer(w: number, h: number, dpr: number) {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(w * dpr));
  canvas.height = Math.max(1, Math.round(h * dpr));
  const ctx = canvas.getContext('2d')!;
  ctx.scale(dpr, dpr);
  return { canvas, ctx };
}
