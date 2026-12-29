// Wraps a flat map around a sphere on the graphics card. You shouldn't need to change this file.
import { geoEquirectangular, geoPath } from 'd3-geo';
import { groups, rad, type View } from './world';

const W = 4096;
const H = 2048;

/** Paints a flat world map. `paint` is called once per colour group. */
export function flatMap(paint: (ctx: CanvasRenderingContext2D, group: number, outline: Path2D) => void) {
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d')!;
  ctx.fillRect(0, 0, W, H);
  ctx.lineJoin = 'round';
  const projection = geoEquirectangular().scale(W / (2 * Math.PI)).translate([W / 2, H / 2]);
  groups.forEach((g, i) => {
    const outline = new Path2D();
    geoPath(projection, outline as unknown as CanvasRenderingContext2D)(g);
    paint(ctx, i, outline);
  });
  return canvas;
}

const vertex = `#version 300 es
in vec2 corner;
void main() { gl_Position = vec4(corner, 0., 1.); }`;

// Helpers for the drawing code in draw.ts. Positions are in globe radii from the centre, y up.
const shared = `#version 300 es
precision highp float;
uniform vec2 middle, facing;
uniform float dpr, R;
uniform sampler2D map, tint;
out vec4 result;

vec2 place(vec2 pixel) { return (pixel / dpr - middle) / R; }

// Map position for a point on the disc
vec2 unwrap(vec2 p) {
  float z = sqrt(max(0., 1. - dot(p, p)));
  float y = p.y * cos(facing.y) + z * sin(facing.y);
  float z1 = -p.y * sin(facing.y) + z * cos(facing.y);
  vec2 t = vec2(p.x * cos(facing.x) + z1 * sin(facing.x), -p.x * sin(facing.x) + z1 * cos(facing.x));
  return vec2(atan(t.x, t.y) / 6.2831853 + .5, .5 - asin(clamp(y, -1., 1.)) / 3.14159265);
}
float disc(vec2 p, float r) { return clamp((r - length(p)) * R * dpr + .5, 0., 1.); }
`;

export function makeSphere(fragment: string, map: HTMLCanvasElement, tint?: HTMLCanvasElement, colours: Record<string, string> = {}) {
  const canvas = document.createElement('canvas');
  const gl = canvas.getContext('webgl2', { antialias: false, premultipliedAlpha: true });
  if (!gl) throw new Error('WebGL 2 is not available');

  const program = gl.createProgram()!;
  for (const [type, source] of [
    [gl.VERTEX_SHADER, vertex],
    [gl.FRAGMENT_SHADER, shared + fragment],
  ] as const) {
    const shader = gl.createShader(type)!;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader) ?? 'Shader failed');
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  gl.useProgram(program);

  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const corner = gl.getAttribLocation(program, 'corner');
  gl.enableVertexAttribArray(corner);
  gl.vertexAttribPointer(corner, 2, gl.FLOAT, false, 0, 0);

  [map, tint].forEach((image, unit) => {
    if (!image) return;
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.uniform1i(gl.getUniformLocation(program, unit ? 'tint' : 'map'), unit);
  });
  // Takes its colours as ordinary hex codes
  const recolour = (next: Record<string, string>) => {
    for (const [name, hex] of Object.entries(next)) {
      const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
      gl.uniform3f(gl.getUniformLocation(program, name), r, g, b);
    }
  };
  recolour(colours);
  const at = (name: string) => gl.getUniformLocation(program, name);
  const spots = { middle: at('middle'), facing: at('facing'), dpr: at('dpr'), R: at('R') };
  let ratio = 1;

  return {
    canvas,
    recolour,
    resize(w: number, h: number, dpr: number) {
      ratio = dpr;
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      gl.viewport(0, 0, canvas.width, canvas.height);
    },
    draw(v: View) {
      gl.uniform2f(spots.middle, v.cx, v.h - v.cy);
      gl.uniform2f(spots.facing, v.lon * rad, v.lat * rad);
      gl.uniform1f(spots.dpr, ratio);
      gl.uniform1f(spots.R, v.R);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
  };
}
