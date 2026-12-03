"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { subsolar } from "@/lib/astro";

/**
 * The night-side Earth: NASA Black Marble city lights where it is night, a dimmed Blue Marble where it is day,
 * the live OVATION oval drawn as light, and the chosen place pinned. Orthographic projection in a fragment
 * shader, so the globe can turn smoothly to a new place and be dragged. Tap without dragging to pick a spot.
 */

const VERT = `attribute vec2 p; varying vec2 uv; void main(){ uv = p; gl_Position = vec4(p, 0.0, 1.0); }`;
const FRAG = `
precision highp float;
varying vec2 uv;
uniform sampler2D night, day, oval;
uniform vec3 C, E, N, S;
uniform float aspect, scale, red, hasOval;
const float PI = 3.141592653589793;
void main() {
  vec2 q = vec2(uv.x * aspect, uv.y) / scale;
  float r2 = dot(q, q);
  if (r2 > 1.0) {
    float rim = smoothstep(1.035, 1.0, sqrt(r2));
    gl_FragColor = vec4(vec3(0.20, 0.32, 0.55) * rim * 0.55, rim * 0.55);
    return;
  }
  float z = sqrt(1.0 - r2);
  vec3 P = z * C + q.x * E + q.y * N;
  float lat = asin(clamp(P.z, -1.0, 1.0));
  float lon = atan(P.y, P.x);
  vec2 tex = vec2(lon / (2.0 * PI) + 0.5, 0.5 - lat / PI);
  float cz = dot(P, S);
  float dayf = smoothstep(-0.12, 0.08, cz);
  vec3 nightc = texture2D(night, tex).rgb;
  vec3 dayc = texture2D(day, tex).rgb; dayc = mix(vec3(dot(dayc, vec3(0.3, 0.5, 0.2))), dayc, 0.55) * 0.3;
  vec3 col = mix(nightc * 1.15, dayc, dayf);
  if (hasOval > 0.5) {
    float lon360 = mod(degrees(lon) + 360.0, 360.0);
    float a = texture2D(oval, vec2((lon360 + 0.5) / 360.0, (degrees(lat) + 90.5) / 181.0)).r * 100.0;
    float g = smoothstep(2.0, 22.0, a) * (0.3 + 0.7 * (1.0 - dayf));
    float rr = smoothstep(45.0, 90.0, a);
    col = mix(col, mix(vec3(0.42, 0.98, 0.6), vec3(1.0, 0.4, 0.32), rr), g * 0.85);
  }
  float limb = smoothstep(0.0, 0.25, z);
  col *= 0.55 + 0.45 * limb;
  if (red > 0.5) { float l = dot(col, vec3(0.3, 0.55, 0.15)); col = vec3(l * 0.9, l * 0.08, l * 0.06); }
  gl_FragColor = vec4(col, 1.0);
}`;

export type Place = { name: string; lat: number; lon: number };
type Props = {
  place: Place;
  ovalCells: number[] | null;
  red: boolean;
  onPick: (lat: number, lon: number) => void;
  label: React.ReactNode;
  timeMs: number;
};

const RAD = Math.PI / 180;
const viewCentre = (p: Place) => ({ lat: p.lat >= 0 ? (p.lat + 72) / 2 : (p.lat - 72) / 2, lon: p.lon });

function basis(lat: number, lon: number) {
  const f = lat * RAD, l = lon * RAD;
  return {
    C: [Math.cos(f) * Math.cos(l), Math.cos(f) * Math.sin(l), Math.sin(f)],
    E: [-Math.sin(l), Math.cos(l), 0],
    N: [-Math.sin(f) * Math.cos(l), -Math.sin(f) * Math.sin(l), Math.cos(f)],
  };
}
const vec = (lat: number, lon: number) => [Math.cos(lat * RAD) * Math.cos(lon * RAD), Math.cos(lat * RAD) * Math.sin(lon * RAD), Math.sin(lat * RAD)];
const dot = (a: number[], b: number[]) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

export function Globe({ place, ovalCells, red, onPick, label, timeMs }: Props) {
  const wrap = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const gl = useRef<{ ctx: WebGLRenderingContext; prog: WebGLProgram; tex: WebGLTexture[]; ready: number } | null>(null);
  const view = useRef(viewCentre(place));
  const [pin, setPin] = useState<{ x: number; y: number; visible: boolean } | null>(null);
  const [failed, setFailed] = useState(false);
  const draw = useRef<() => void>(() => {});

  // set up WebGL once
  useEffect(() => {
    const cv = canvas.current!;
    if (gl.current) return;
    const ctx = cv.getContext("webgl", { premultipliedAlpha: false, antialias: true });
    if (!ctx) { setFailed(true); return; }
    const sh = (type: number, src: string) => {
      const s = ctx.createShader(type)!;
      ctx.shaderSource(s, src);
      ctx.compileShader(s);
      return s;
    };
    const prog = ctx.createProgram()!;
    ctx.attachShader(prog, sh(ctx.VERTEX_SHADER, VERT));
    ctx.attachShader(prog, sh(ctx.FRAGMENT_SHADER, FRAG));
    ctx.linkProgram(prog);
    if (!ctx.getProgramParameter(prog, ctx.LINK_STATUS)) { setFailed(true); return; }
    ctx.useProgram(prog);
    const buf = ctx.createBuffer();
    ctx.bindBuffer(ctx.ARRAY_BUFFER, buf);
    ctx.bufferData(ctx.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), ctx.STATIC_DRAW);
    const loc = ctx.getAttribLocation(prog, "p");
    ctx.enableVertexAttribArray(loc);
    ctx.vertexAttribPointer(loc, 2, ctx.FLOAT, false, 0, 0);
    const tex = [0, 1, 2].map((i) => {
      const t = ctx.createTexture()!;
      ctx.activeTexture(ctx.TEXTURE0 + i);
      ctx.bindTexture(ctx.TEXTURE_2D, t);
      ctx.texParameteri(ctx.TEXTURE_2D, ctx.TEXTURE_WRAP_S, ctx.CLAMP_TO_EDGE);
      ctx.texParameteri(ctx.TEXTURE_2D, ctx.TEXTURE_WRAP_T, ctx.CLAMP_TO_EDGE);
      ctx.texParameteri(ctx.TEXTURE_2D, ctx.TEXTURE_MIN_FILTER, ctx.LINEAR);
      ctx.texParameteri(ctx.TEXTURE_2D, ctx.TEXTURE_MAG_FILTER, ctx.LINEAR);
      ctx.texImage2D(ctx.TEXTURE_2D, 0, ctx.RGB, 1, 1, 0, ctx.RGB, ctx.UNSIGNED_BYTE, new Uint8Array([5, 8, 15]));
      return t;
    });
    ["night", "day", "oval"].forEach((n, i) => ctx.uniform1i(ctx.getUniformLocation(prog, n), i));
    gl.current = { ctx, prog, tex, ready: 0 };
    const load = (src: string, i: number) => {
      const img = new Image();
      img.onload = () => {
        ctx.activeTexture(ctx.TEXTURE0 + i);
        ctx.bindTexture(ctx.TEXTURE_2D, tex[i]);
        ctx.texImage2D(ctx.TEXTURE_2D, 0, ctx.RGB, ctx.RGB, ctx.UNSIGNED_BYTE, img);
        gl.current!.ready++;
        draw.current();
      };
      img.src = src;
    };
    load("/earth/night-3600.jpg", 0);
    load("/earth/day-2048.jpg", 1);
    // no loseContext() on cleanup: React re-runs effects in development and would get the dead context back
  }, []);

  // OVATION texture
  useEffect(() => {
    const g = gl.current;
    if (!g) return;
    const data = new Uint8Array(360 * 181);
    if (ovalCells) for (let i = 0; i < ovalCells.length; i += 3) {
      const lon = ((ovalCells[i] % 360) + 360) % 360, lat = ovalCells[i + 1], v = ovalCells[i + 2];
      data[(lat + 90) * 360 + lon] = Math.min(255, Math.round(v * 2.55));
    }
    g.ctx.activeTexture(g.ctx.TEXTURE2);
    g.ctx.bindTexture(g.ctx.TEXTURE_2D, g.tex[2]);
    g.ctx.pixelStorei(g.ctx.UNPACK_ALIGNMENT, 1);
    g.ctx.texImage2D(g.ctx.TEXTURE_2D, 0, g.ctx.LUMINANCE, 360, 181, 0, g.ctx.LUMINANCE, g.ctx.UNSIGNED_BYTE, data);
    draw.current();
  }, [ovalCells]);

  // the draw function reads the latest props through refs
  const props = useRef({ place, red, timeMs, hasOval: !!ovalCells });
  const drawNow = () => {
    const g = gl.current, cv = canvas.current, w = wrap.current;
    if (!g || !cv || !w) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const W = w.clientWidth, Hh = w.clientHeight;
    if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(Hh * dpr)) {
      cv.width = Math.round(W * dpr);
      cv.height = Math.round(Hh * dpr);
    }
    const { ctx, prog } = g;
    ctx.viewport(0, 0, cv.width, cv.height);
    const u = (n: string) => ctx.getUniformLocation(prog, n);
    const b = basis(view.current.lat, view.current.lon);
    const [sl, so] = subsolar(props.current.timeMs / 1000);
    ctx.uniform3fv(u("C"), b.C);
    ctx.uniform3fv(u("E"), b.E);
    ctx.uniform3fv(u("N"), b.N);
    ctx.uniform3fv(u("S"), vec(sl, so));
    ctx.uniform1f(u("aspect"), W / Hh);
    const scale = Math.min(1, (Math.min(W, Hh) / Hh) * 0.92);
    ctx.uniform1f(u("scale"), scale);
    ctx.uniform1f(u("red"), props.current.red ? 1 : 0);
    ctx.uniform1f(u("hasOval"), props.current.hasOval ? 1 : 0);
    ctx.clearColor(0, 0, 0, 0);
    ctx.clear(ctx.COLOR_BUFFER_BIT);
    ctx.drawArrays(ctx.TRIANGLE_STRIP, 0, 4);
    // pin position in CSS pixels
    const P = vec(props.current.place.lat, props.current.place.lon);
    const x = dot(P, b.E), y = dot(P, b.N), z = dot(P, b.C);
    const R = (Hh / 2) * scale;
    setPin({ x: W / 2 + x * R, y: Hh / 2 - y * R, visible: z > 0.05 });
  };
  // hand the latest props and draw function to the long-lived effects below (they run after this one)
  useLayoutEffect(() => {
    props.current = { place, red, timeMs, hasOval: !!ovalCells };
    draw.current = drawNow;
  });

  // turn to a new place
  useEffect(() => {
    const target = viewCentre(place);
    const from = { ...view.current };
    const dLon = ((target.lon - from.lon + 540) % 360) - 180;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const dur = reduce ? 0 : Math.min(1400, 320 + (Math.hypot(dLon, target.lat - from.lat) / 30) * 320);
    const t0 = performance.now();
    let raf = 0;
    const step = (now: number) => {
      const k = dur ? Math.min(1, (now - t0) / dur) : 1;
      const e = 1 - Math.pow(1 - k, 4);
      view.current = { lat: from.lat + (target.lat - from.lat) * e, lon: from.lon + dLon * e };
      draw.current();
      if (k < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [place]);

  useEffect(() => { draw.current(); }, [red, timeMs]);
  useEffect(() => {
    const ro = new ResizeObserver(() => draw.current());
    ro.observe(wrap.current!);
    return () => ro.disconnect();
  }, []);

  // drag to turn, tap to pick
  const drag = useRef<{ x: number; y: number; lat: number; lon: number; moved: boolean } | null>(null);
  const onDown = (e: React.PointerEvent) => {
    drag.current = { x: e.clientX, y: e.clientY, ...view.current, moved: false };
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
  };
  const onMove = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    const dx = e.clientX - d.x, dy = e.clientY - d.y;
    if (Math.hypot(dx, dy) > 4) d.moved = true;
    if (!d.moved) return;
    const k = 180 / (wrap.current!.clientHeight * 0.92);
    view.current = { lat: Math.max(-89, Math.min(89, d.lat + dy * k)), lon: d.lon - dx * k };
    draw.current();
  };
  const onUp = (e: React.PointerEvent) => {
    const d = drag.current;
    drag.current = null;
    if (!d || d.moved) return;
    const w = wrap.current!, rect = w.getBoundingClientRect();
    const scale = Math.min(1, (Math.min(w.clientWidth, w.clientHeight) / w.clientHeight) * 0.92);
    const R = (w.clientHeight / 2) * scale;
    const x = (e.clientX - rect.left - w.clientWidth / 2) / R, y = -(e.clientY - rect.top - w.clientHeight / 2) / R;
    if (x * x + y * y > 1) return;
    const z = Math.sqrt(1 - x * x - y * y);
    const b = basis(view.current.lat, view.current.lon);
    const P = [0, 1, 2].map((i) => z * b.C[i] + x * b.E[i] + y * b.N[i]);
    onPick(Math.asin(P[2]) / RAD, Math.atan2(P[1], P[0]) / RAD);
  };

  return (
    <div ref={wrap} className="absolute inset-0 touch-none select-none">
      <canvas
        ref={canvas}
        className="absolute inset-0 h-full w-full cursor-grab active:cursor-grabbing"
        role="img"
        aria-label={`Night-side Earth with the live auroral oval; ${place.name} is marked`}
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
      />
      {failed && <p className="absolute inset-x-4 top-1/2 text-center text-muted">This browser cannot draw the globe (WebGL is off). The odds below still work.</p>}
      {pin?.visible && (
        <div className="pointer-events-none absolute" style={{ left: pin.x, top: pin.y }}>
          <span className="absolute -left-[7px] -top-[7px] block size-[14px] rounded-full border-2 border-you bg-bg" />
          <span className="absolute -left-[3px] -top-[3px] block size-[6px] rounded-full bg-you" />
          {label}
        </div>
      )}
    </div>
  );
}
