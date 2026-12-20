'use client';

/**
 * Persistent full-screen intake Smoke Shader backdrop.
 * Reuses the exact WebGL GLSL equations and token uniforms from:
 *   - components/auth/SmokeLogin.tsx
 *   - components/cp/core/BrandShader.tsx
 *   - lib/design/shader-uniforms.ts
 * without modifying Login or Registration.
 *
 * Intake adaptations (permanent Training-section configuration across all steps):
 *   - Single fixed canvas (`pointer-events: none`) behind all intake states.
 *   - Physical left-to-right WebGL coordinates preserved identically in RTL and LTR.
 *   - ~70% light / ~74% dark intensity with gentle radial edge mask (`0.62–1.0`).
 *   - ~40% of original animation speed using accumulated delta time so pause/resume never jumps.
 *   - Pauses when document is hidden, honors prefers-reduced-motion, mobile-optimized scale/DPR,
 *     and keeps the D02-002 static theme-matched fallback for unsupported WebGL or black buffers.
 */
import { useEffect, useRef, useState } from 'react';
import { shaderUniforms } from '../../../lib/design/shader-uniforms';
import styles from './IntakeSmokeBackdrop.module.css';

const DESKTOP_RENDER_SCALE = 0.36;
const MOBILE_RENDER_SCALE = 0.28;
const LIGHT_INTENSITY = 0.7;
const DARK_INTENSITY = 0.74;
const SPEED_FACTOR = 0.4;

/** Permanent flow offset & drift direction locked to the Training section look. */
const PERMANENT_FLOW = {
  ox: 0.65,
  oy: -0.25,
  dx: 0.62,
  dy: -0.14,
} as const;

const VERT = 'attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}';

const FRAG = `
precision highp float;
uniform vec2 uRes;
uniform float uTime;
uniform vec2 uMouse;
uniform float uDark;
uniform float uLightIntensity;
uniform float uDarkIntensity;
uniform vec2 uFlowOffset;
uniform vec2 uFlowDir;
uniform vec3 uLightCanvas;
uniform vec3 uLightBg;
uniform vec3 uLightInk;
uniform vec3 uLightAccent;
uniform vec3 uDarkCanvas;
uniform vec3 uDarkBg;
uniform vec3 uDarkSurface;
uniform vec3 uDarkInk;
uniform vec3 uDarkAccent;

float hash(vec2 p){ p = fract(p * vec2(234.34, 435.345)); p += dot(p, p + 34.23); return fract(p.x * p.y); }
float noise(vec2 p){
  vec2 i = floor(p), f = fract(p), u = f * f * (3. - 2. * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), u.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), u.x), u.y);
}
float fbm(vec2 p){
  float v = 0., a = .5;
  mat2 r = mat2(.8, .6, -.6, .8);
  for (int i = 0; i < 5; i++) { v += a * noise(p); p = r * p * 2.02 + vec2(1.7, 9.2); a *= .5; }
  return v;
}

void main(){
  vec2 uv = gl_FragCoord.xy / uRes;
  float ar = uRes.x / max(uRes.y, 1.0);
  vec2 p = vec2(uv.x * ar, uv.y) * 1.25 + uFlowOffset;
  float t = uTime * .07;

  vec2 d = p - (vec2(uMouse.x * ar, uMouse.y) * 1.25 + uFlowOffset);
  float k = exp(-dot(d, d) * 1.6);
  p += vec2(-d.y, d.x) * k * .55;

  vec2 q = vec2(fbm(p + vec2(0., t)), fbm(p + vec2(5.2, 1.3) - t * .8));
  vec2 r = vec2(fbm(p + 3. * q + vec2(1.7, 9.2) + t * 1.2), fbm(p + 3. * q + vec2(8.3, 2.8) - t));
  float f = fbm(p + 2.6 * r + uFlowDir * t);

  float smoke = smoothstep(.3, .85, f);
  smoke *= smoke;
  float wisp = smoothstep(.55, .75, f) * (1. - smoothstep(.75, .95, f));
  float vein = (1. - smoothstep(.0, .04, abs(f - .58))) * smoothstep(.42, .62, r.y);

  vec3 lit = mix(uLightBg, uLightInk, smoke * .86);
  lit = mix(lit, uLightAccent, vein * .7);
  lit += (1. - smoke) * wisp * .03;

  vec3 night = mix(uDarkSurface, uDarkBg, uv.y);
  vec3 drk = night + uDarkInk * smoke * .42 + uDarkInk * wisp * .08;
  drk += uDarkAccent * vein * .75;

  // Gentle radial mask: keeps the center slightly calmer for prolonged reading
  // while preserving visible smoke, blue veins and contrast across the entire viewport.
  float edgeDist = length((uv - 0.5) * vec2(min(ar, 1.85) * 0.72, 1.0));
  float edgeMask = mix(0.62, 1.0, smoothstep(0.08, 0.92, edgeDist));
  float lightStrength = clamp(uLightIntensity * edgeMask, 0.0, 1.0);
  float darkStrength = clamp(uDarkIntensity * edgeMask, 0.0, 1.0);

  vec3 ambientLight = mix(uLightCanvas, lit, lightStrength);
  vec3 ambientDark = mix(uDarkCanvas, drk, darkStrength);
  vec3 col = mix(ambientLight, ambientDark, uDark);
  col += (hash(gl_FragCoord.xy + fract(t)) - .5) / 255.;
  gl_FragColor = vec4(col, 1.);
}`;

function resolveIsDark(): boolean {
  if (typeof document === 'undefined') return true;
  const explicit = document.documentElement.dataset.theme;
  if (explicit === 'dark') return true;
  if (explicit === 'light') return false;
  return window.matchMedia('(prefers-color-scheme: dark)').matches;
}

const rgb = (v: ArrayLike<number>, k = 1) =>
  `rgb(${[0, 1, 2].map((i) => Math.round(Math.min(1, (v[i] ?? 0) * k) * 255)).join(' ')})`;
const mixRgb = (a: ArrayLike<number>, b: ArrayLike<number>, t: number) =>
  [0, 1, 2].map((i) => (a[i] ?? 0) * (1 - t) + (b[i] ?? 0) * t);

function smokeFallbackCss(dark: boolean): string {
  const t = shaderUniforms(dark ? 'dark' : 'light', 'srgb');
  const base = t.background;
  const edge = dark ? mixRgb(base, t.ink, 0.09) : mixRgb(base, t.ink, 0.05);
  const accent = mixRgb(base, t.accentInk, dark ? 0.1 : 0.06);
  return `radial-gradient(100% 80% at 88% 18%, ${rgb(edge)} 0%, transparent 62%), radial-gradient(90% 70% at 14% 86%, ${rgb(accent)} 0%, transparent 60%), ${rgb(base)}`;
}

export function IntakeSmokeBackdrop() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const darkRef = useRef<number>(1);
  const redrawRef = useRef<() => void>(() => {});
  const [fallback, setFallback] = useState<{ dark: boolean } | null>(null);

  useEffect(() => {
    darkRef.current = resolveIsDark() ? 1 : 0;

    const updateTheme = () => {
      darkRef.current = resolveIsDark() ? 1 : 0;
      setFallback((f) => (f ? { dark: darkRef.current === 1 } : f));
      redrawRef.current();
    };

    const observer = new MutationObserver(updateTheme);
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-theme'],
    });
    const mql = window.matchMedia('(prefers-color-scheme: dark)');
    mql.addEventListener('change', updateTheme);

    const canvas = canvasRef.current;
    const gl = canvas?.getContext('webgl', {
      antialias: false,
      alpha: false,
      depth: false,
      powerPreference: 'low-power',
    });
    if (!canvas || !gl) {
      setFallback({ dark: darkRef.current === 1 });
      return () => {
        observer.disconnect();
        mql.removeEventListener('change', updateTheme);
      };
    }

    const compileShader = (type: number, src: string) => {
      const s = gl.createShader(type);
      if (!s) return null;
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
        gl.deleteShader(s);
        return null;
      }
      return s;
    };

    const vs = compileShader(gl.VERTEX_SHADER, VERT);
    const fs = compileShader(gl.FRAGMENT_SHADER, FRAG);
    const program = gl.createProgram();
    if (!vs || !fs || !program) {
      if (vs) gl.deleteShader(vs);
      if (fs) gl.deleteShader(fs);
      if (program) gl.deleteProgram(program);
      setFallback({ dark: darkRef.current === 1 });
      return () => {
        observer.disconnect();
        mql.removeEventListener('change', updateTheme);
      };
    }

    gl.attachShader(program, vs);
    gl.attachShader(program, fs);
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      gl.deleteShader(vs);
      gl.deleteShader(fs);
      gl.deleteProgram(program);
      setFallback({ dark: darkRef.current === 1 });
      return () => {
        observer.disconnect();
        mql.removeEventListener('change', updateTheme);
      };
    }
    gl.useProgram(program);

    const buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 3, -1, -1, 3]),
      gl.STATIC_DRAW,
    );
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

    const uRes = gl.getUniformLocation(program, 'uRes');
    const uTime = gl.getUniformLocation(program, 'uTime');
    const uMouse = gl.getUniformLocation(program, 'uMouse');
    const uDark = gl.getUniformLocation(program, 'uDark');
    const uLightIntensity = gl.getUniformLocation(program, 'uLightIntensity');
    const uDarkIntensity = gl.getUniformLocation(program, 'uDarkIntensity');
    const uFlowOffset = gl.getUniformLocation(program, 'uFlowOffset');
    const uFlowDir = gl.getUniformLocation(program, 'uFlowDir');

    const lightTokens = shaderUniforms('light', 'srgb');
    const darkTokens = shaderUniforms('dark', 'srgb');
    const set3 = (name: string, v: number[]) =>
      gl.uniform3fv(gl.getUniformLocation(program, name), v);
    set3('uLightCanvas', lightTokens.background);
    set3('uLightBg', lightTokens.surface);
    set3('uLightInk', lightTokens.ink);
    set3('uLightAccent', lightTokens.accentInk);
    set3('uDarkCanvas', darkTokens.background);
    set3('uDarkBg', darkTokens.background);
    set3('uDarkSurface', darkTokens.surface);
    set3('uDarkInk', darkTokens.ink);
    set3('uDarkAccent', darkTokens.accentInk);
    gl.uniform1f(uLightIntensity, LIGHT_INTENSITY);
    gl.uniform1f(uDarkIntensity, DARK_INTENSITY);
    gl.uniform2f(uFlowOffset, PERMANENT_FLOW.ox, PERMANENT_FLOW.oy);
    gl.uniform2f(uFlowDir, PERMANENT_FLOW.dx, PERMANENT_FLOW.dy);

    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
    const mouse = { x: 0.72, y: 0.38, tx: 0.72, ty: 0.38 };
    let shade = darkRef.current;
    let time = 40;
    let raf = 0;
    let last = 0;
    let probes = 0;
    let failed = false;

    const probe = () => {
      if (failed || shade > 0.5 || probes > 6) return;
      probes += 1;
      const px = new Uint8Array(4);
      gl.readPixels(
        Math.floor(canvas.width / 2),
        Math.floor(canvas.height / 2),
        1,
        1,
        gl.RGBA,
        gl.UNSIGNED_BYTE,
        px,
      );
      if ((px[0] ?? 0) + (px[1] ?? 0) + (px[2] ?? 0) < 24) {
        failed = true;
        cancelAnimationFrame(raf);
        setFallback({ dark: false });
      }
    };

    const draw = () => {
      if (failed) return;
      gl.uniform2f(uRes, canvas.width, canvas.height);
      gl.uniform1f(uTime, time);
      gl.uniform2f(uMouse, mouse.x, mouse.y);
      gl.uniform1f(uDark, shade);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      probe();
    };

    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      if (document.hidden || reduce.matches || failed) return;
      if (last > 0 && now - last < 1000 / 30 - 2) return;
      const dt = last > 0 ? Math.min((now - last) / 1000, 0.1) : 1 / 30;
      last = now;
      time += dt * SPEED_FACTOR;

      mouse.x += (mouse.tx - mouse.x) * Math.min(1, dt * 1.6);
      mouse.y += (mouse.ty - mouse.y) * Math.min(1, dt * 1.6);
      shade += (darkRef.current - shade) * Math.min(1, dt * 3.5);
      draw();
    };

    const play = () => {
      cancelAnimationFrame(raf);
      if (failed) return;
      if (reduce.matches) {
        shade = darkRef.current;
        draw();
        return;
      }
      if (document.hidden) return;
      last = 0;
      raf = requestAnimationFrame(loop);
    };

    redrawRef.current = () => {
      if (failed) return;
      const inViewTransition =
        Boolean(
          (
            document as Document & {
              activeViewTransition?: unknown;
            }
          ).activeViewTransition,
        ) || Boolean(document.documentElement.dataset.cpVt);
      if (!reduce.matches && !inViewTransition) return;
      shade = darkRef.current;
      draw();
    };

    const onMove = (e: PointerEvent) => {
      if (document.hidden || reduce.matches) return;
      const w = window.innerWidth;
      const h = window.innerHeight;
      if (w <= 0 || h <= 0) return;
      mouse.tx = e.clientX / w;
      mouse.ty = 1 - e.clientY / h;
    };

    const resize = () => {
      const compact = window.innerWidth <= 640;
      const dpr = Math.min(window.devicePixelRatio || 1, compact ? 1.25 : 1.5);
      const scale =
        dpr * (compact ? MOBILE_RENDER_SCALE : DESKTOP_RENDER_SCALE);
      canvas.width = Math.max(1, Math.round(canvas.clientWidth * scale));
      canvas.height = Math.max(1, Math.round(canvas.clientHeight * scale));
      gl.viewport(0, 0, canvas.width, canvas.height);
      draw();
    };

    const onIrisSnap = () => {
      darkRef.current = resolveIsDark() ? 1 : 0;
      if (failed) return;
      shade = darkRef.current;
      draw();
    };

    const ro = new ResizeObserver(resize);
    ro.observe(canvas);
    window.addEventListener('pointermove', onMove, { passive: true });
    window.addEventListener('lifter:theme-iris-snap', onIrisSnap);
    document.addEventListener('visibilitychange', play);
    reduce.addEventListener('change', play);
    resize();
    play();

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('lifter:theme-iris-snap', onIrisSnap);
      reduce.removeEventListener('change', play);
      observer.disconnect();
      mql.removeEventListener('change', updateTheme);
      if (buffer) gl.deleteBuffer(buffer);
      gl.deleteShader(vs);
      gl.deleteShader(fs);
      gl.deleteProgram(program);
    };
  }, []);

  return (
    <div
      className={styles.backdrop}
      aria-hidden="true"
      data-intake-smoke-root=""
    >
      <canvas
        ref={canvasRef}
        data-intake-smoke-canvas=""
        className={styles.canvas}
        hidden={fallback !== null}
      />
      {fallback ? (
        <div
          data-smoke-fallback=""
          className={styles.fallback}
          style={{ background: smokeFallbackCss(fallback.dark) }}
        />
      ) : null}
    </div>
  );
}
