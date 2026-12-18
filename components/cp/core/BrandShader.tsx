'use client';

import { useEffect, useRef } from 'react';
import { shaderUniforms } from '../../../lib/design/shader-uniforms';
import styles from './BrandShader.module.css';

/**
 * Registration smoke panel (P3-2, PO 2026-12-13: "same animated shader as the
 * new Login page"). The fragment shader, token colours (shaderUniforms),
 * pointer swirl, 30 fps cap, 0.4 render scale and theme crossfade mirror
 * components/auth/SmokeCanvas exactly (that file is PO-owned and not
 * exported, so its shader is mirrored here verbatim, not edited).
 * Added for the client journey / phones: pauses when offscreen or the tab is
 * hidden and caps DPR at 1.5.
 */
const RENDER_SCALE = 0.4;
const VERT = 'attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}';

const FRAG = `
precision highp float;
uniform vec2 uRes;
uniform float uTime;
uniform vec2 uMouse;
uniform float uDark;
uniform vec3 uLightBg;
uniform vec3 uLightInk;
uniform vec3 uLightAccent;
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
  float ar = uRes.x / uRes.y;
  vec2 p = vec2(uv.x * ar, uv.y) * 1.25;
  float t = uTime * .07;

  vec2 d = p - vec2(uMouse.x * ar, uMouse.y) * 1.25;
  float k = exp(-dot(d, d) * 1.6);
  p += vec2(-d.y, d.x) * k * .55;

  vec2 q = vec2(fbm(p + vec2(0., t)), fbm(p + vec2(5.2, 1.3) - t * .8));
  vec2 r = vec2(fbm(p + 3. * q + vec2(1.7, 9.2) + t * 1.2), fbm(p + 3. * q + vec2(8.3, 2.8) - t));
  float f = fbm(p + 2.6 * r + vec2(t * .4, -t * .3));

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

  vec3 col = mix(lit, drk, uDark);
  col += (hash(gl_FragCoord.xy + fract(t)) - .5) / 255.;
  gl_FragColor = vec4(col, 1.);
}`;

function resolveIsDark(): boolean {
  const explicit = document.documentElement.dataset.theme;
  if (explicit === 'dark') return true;
  if (explicit === 'light') return false;
  return window.matchMedia('(prefers-color-scheme: dark)').matches;
}

export function BrandShader({ className }: { className?: string }) {
  const ref = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = ref.current;
    const gl = canvas?.getContext('webgl', {
      antialias: false,
      alpha: false,
      depth: false,
    });
    if (!canvas || !gl) return;

    const compile = (type: number, src: string) => {
      const s = gl.createShader(type);
      if (!s) return null;
      gl.shaderSource(s, src);
      gl.compileShader(s);
      return s;
    };
    const vs = compile(gl.VERTEX_SHADER, VERT);
    const fs = compile(gl.FRAGMENT_SHADER, FRAG);
    const program = gl.createProgram();
    if (!vs || !fs || !program) return;
    gl.attachShader(program, vs);
    gl.attachShader(program, fs);
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return;
    gl.useProgram(program);

    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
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
    const light = shaderUniforms('light', 'srgb');
    const dark = shaderUniforms('dark', 'srgb');
    const set3 = (name: string, v: number[]) =>
      gl.uniform3fv(gl.getUniformLocation(program, name), v);
    set3('uLightBg', light.surface);
    set3('uLightInk', light.ink);
    set3('uLightAccent', light.accentInk);
    set3('uDarkBg', dark.background);
    set3('uDarkSurface', dark.surface);
    set3('uDarkInk', dark.ink);
    set3('uDarkAccent', dark.accentInk);

    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
    const start = performance.now();
    const mouse = { x: 0.7, y: 0.4, tx: 0.7, ty: 0.4 };
    let target = resolveIsDark() ? 1 : 0;
    let shade = target;
    let time = 40;
    let raf = 0;
    let last = 0;
    let onScreen = true;

    const draw = () => {
      gl.uniform2f(uRes, canvas.width, canvas.height);
      gl.uniform1f(uTime, time);
      gl.uniform2f(uMouse, mouse.x, mouse.y);
      gl.uniform1f(uDark, shade);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    };
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      if (now - last < 1000 / 30 - 2) return;
      const dt = Math.min((now - last) / 1000, 0.1);
      last = now;
      time = 40 + (now - start) / 1000;
      mouse.x += (mouse.tx - mouse.x) * Math.min(1, dt * 2.2);
      mouse.y += (mouse.ty - mouse.y) * Math.min(1, dt * 2.2);
      shade += (target - shade) * Math.min(1, dt * 3.5);
      draw();
    };
    const play = () => {
      cancelAnimationFrame(raf);
      if (reduce.matches || !onScreen || document.hidden) {
        shade = reduce.matches ? target : shade;
        draw();
        return;
      }
      last = performance.now();
      raf = requestAnimationFrame(loop);
    };
    const onTheme = () => {
      target = resolveIsDark() ? 1 : 0;
      if (reduce.matches || !onScreen) {
        shade = target;
        draw();
      }
    };
    const onMove = (e: PointerEvent) => {
      const b = canvas.getBoundingClientRect();
      if (b.width <= 0 || b.height <= 0) return;
      mouse.tx = (e.clientX - b.left) / b.width;
      mouse.ty = 1 - (e.clientY - b.top) / b.height;
    };
    const ro = new ResizeObserver(() => {
      const s = Math.min(window.devicePixelRatio || 1, 1.5) * RENDER_SCALE;
      canvas.width = Math.max(1, Math.round(canvas.clientWidth * s));
      canvas.height = Math.max(1, Math.round(canvas.clientHeight * s));
      gl.viewport(0, 0, canvas.width, canvas.height);
      draw();
    });
    const io = new IntersectionObserver(([entry]) => {
      onScreen = !!entry?.isIntersecting;
      play();
    });
    const mo = new MutationObserver(onTheme);
    const mql = window.matchMedia('(prefers-color-scheme: dark)');

    ro.observe(canvas);
    io.observe(canvas);
    mo.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-theme'],
    });
    mql.addEventListener('change', onTheme);
    canvas.addEventListener('pointermove', onMove);
    document.addEventListener('visibilitychange', play);
    reduce.addEventListener('change', play);
    play();

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      io.disconnect();
      mo.disconnect();
      mql.removeEventListener('change', onTheme);
      canvas.removeEventListener('pointermove', onMove);
      document.removeEventListener('visibilitychange', play);
      reduce.removeEventListener('change', play);
    };
  }, []);

  return (
    <div className={`${styles.host} ${className ?? ''}`} aria-hidden>
      <canvas ref={ref} className={styles.canvas} />
    </div>
  );
}
