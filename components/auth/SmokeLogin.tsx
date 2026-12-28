'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { shaderUniforms } from '../../lib/design/shader-uniforms';
import type { Locale } from '../../lib/design/preferences';
import { useLocaleMessages } from '../../lib/i18n/LocaleProvider';
import { TypingTextHeadline } from './TypingTextHeadline';
import styles from './smoke-login.module.css';
import { BrandScope } from '../ui/BrandScope';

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

/** D02-002: theme-matched static art used when WebGL is unavailable or renders black (WebKit light mode). */
function smokeFallbackCss(dark: boolean): string {
  const t = shaderUniforms(dark ? 'dark' : 'light', 'srgb');
  const base = t.surface;
  const far = dark
    ? mixRgb(t.surface, t.background, 1)
    : mixRgb(t.surface, t.ink, 0.22);
  const veil = dark
    ? mixRgb(t.surface, t.ink, 0.16)
    : mixRgb(t.surface, t.ink, 0.1);
  return `radial-gradient(120% 90% at 72% 62%, ${rgb(veil)} 0%, transparent 62%), radial-gradient(90% 70% at 20% 85%, ${rgb(mixRgb(base, t.accentInk, 0.18))} 0%, transparent 60%), linear-gradient(170deg, ${rgb(base)} 0%, ${rgb(far)} 100%)`;
}

function SmokeCanvas() {
  const ref = useRef<HTMLCanvasElement | null>(null);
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

    const canvas = ref.current;
    const gl = canvas?.getContext('webgl', {
      antialias: false,
      alpha: false,
      depth: false,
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
      return s;
    };

    const vs = compileShader(gl.VERTEX_SHADER, VERT);
    const fs = compileShader(gl.FRAGMENT_SHADER, FRAG);
    const program = gl.createProgram();
    if (!vs || !fs || !program) {
      return () => {
        observer.disconnect();
        mql.removeEventListener('change', updateTheme);
      };
    }

    gl.attachShader(program, vs);
    gl.attachShader(program, fs);
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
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

    const lightTokens = shaderUniforms('light', 'srgb');
    const darkTokens = shaderUniforms('dark', 'srgb');
    gl.uniform3fv(
      gl.getUniformLocation(program, 'uLightBg'),
      lightTokens.surface,
    );
    gl.uniform3fv(gl.getUniformLocation(program, 'uLightInk'), lightTokens.ink);
    gl.uniform3fv(
      gl.getUniformLocation(program, 'uLightAccent'),
      lightTokens.accentInk,
    );
    gl.uniform3fv(
      gl.getUniformLocation(program, 'uDarkBg'),
      darkTokens.background,
    );
    gl.uniform3fv(
      gl.getUniformLocation(program, 'uDarkSurface'),
      darkTokens.surface,
    );
    gl.uniform3fv(gl.getUniformLocation(program, 'uDarkInk'), darkTokens.ink);
    gl.uniform3fv(
      gl.getUniformLocation(program, 'uDarkAccent'),
      darkTokens.accentInk,
    );

    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
    const start = performance.now();
    const mouse = { x: 0.7, y: 0.4, tx: 0.7, ty: 0.4 };
    let shade = darkRef.current;
    let time = 40;
    let raf = 0;
    let last = 0;

    let probes = 0;
    let failed = false;
    // Light mode can never legitimately be near-black: sample one pixel right after the draw (same task, so
    // the drawing buffer is still readable) and swap to the static fallback if the canvas came out black.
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
      gl.uniform2f(uRes, canvas.width, canvas.height);
      gl.uniform1f(uTime, time);
      gl.uniform2f(uMouse, mouse.x, mouse.y);
      gl.uniform1f(uDark, shade);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      probe();
    };

    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      if (now - last < 1000 / 30 - 2) return;
      const dt = Math.min((now - last) / 1000, 0.1);
      last = now;
      time = 40 + (now - start) / 1000;
      mouse.x += (mouse.tx - mouse.x) * Math.min(1, dt * 2.2);
      mouse.y += (mouse.ty - mouse.y) * Math.min(1, dt * 2.2);
      shade += (darkRef.current - shade) * Math.min(1, dt * 3.5);
      draw();
    };

    const play = () => {
      cancelAnimationFrame(raf);
      if (reduce.matches) draw();
      else raf = requestAnimationFrame(loop);
    };

    redrawRef.current = () => {
      if (!reduce.matches) return;
      shade = darkRef.current;
      draw();
    };

    const onMove = (e: PointerEvent) => {
      const b = canvas.getBoundingClientRect();
      if (b.width <= 0 || b.height <= 0) return;
      mouse.tx = (e.clientX - b.left) / b.width;
      mouse.ty = 1 - (e.clientY - b.top) / b.height;
    };

    const ro = new ResizeObserver(() => {
      const s = Math.min(window.devicePixelRatio || 1, 2) * RENDER_SCALE;
      canvas.width = Math.max(1, Math.round(canvas.clientWidth * s));
      canvas.height = Math.max(1, Math.round(canvas.clientHeight * s));
      gl.viewport(0, 0, canvas.width, canvas.height);
      draw();
    });

    ro.observe(canvas);
    canvas.addEventListener('pointermove', onMove);
    reduce.addEventListener('change', play);
    play();

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      canvas.removeEventListener('pointermove', onMove);
      reduce.removeEventListener('change', play);
      observer.disconnect();
      mql.removeEventListener('change', updateTheme);
    };
  }, []);

  return (
    <>
      <canvas
        ref={ref}
        aria-hidden="true"
        className="absolute inset-0 size-full"
        hidden={fallback !== null}
      />
      {fallback ? (
        <div
          aria-hidden="true"
          data-smoke-fallback=""
          className="absolute inset-0 size-full"
          style={{ background: smokeFallbackCss(fallback.dark) }}
        />
      ) : null}
    </>
  );
}

export function SmokeLoginShell({
  locale: initialLocale,
  preferences,
  children,
  workspaceName,
  brandColor,
  coachImage,
}: {
  locale: Locale;
  preferences: ReactNode;
  children: ReactNode;
  workspaceName?: string | null;
  brandColor?: string;
  coachImage?: string | null;
}) {
  const { locale, messages: m } = useLocaleMessages(initialLocale);
  const dir = locale === 'ar' ? 'rtl' : 'ltr';

  return (
    <BrandScope page color={brandColor}>
      <div data-lifter-brand="" dir={dir} className={styles.shell}>
        <main className={styles.formSection}>
          <header className={styles.topRow}>
            <span className={styles.brand}>
              {workspaceName || m['auth.smokeBrand']}
            </span>
            <div className={styles.prefs}>{preferences}</div>
          </header>
          <div className={styles.formCard}>{children}</div>
        </main>

        <aside
          className={styles.panel}
          data-photo={coachImage ? '' : undefined}
        >
          {coachImage ? (
            // eslint-disable-next-line @next/next/no-img-element -- private proxy endpoint returns workspace-scoped art.
            <img className={styles.coachArt} src={coachImage} alt="" />
          ) : (
            <SmokeCanvas />
          )}
          <div className={styles.copy}>
            <TypingTextHeadline
              text={m['auth.smokeHeadline']}
              className={styles.headline}
            />
            <p className={styles.subline}>{m['auth.smokeSubline']}</p>
          </div>
        </aside>
      </div>
    </BrandScope>
  );
}
