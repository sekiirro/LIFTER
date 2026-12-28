/**
 * The light in the panes: slow light on water, in the colour of a level. One small WebGL picture is drawn for each pane in turn and
 * handed to that pane's own canvas, so a page full of panes still costs one context. Panes of one picture share their coordinates:
 * the light runs through all of them. Without WebGL the pane keeps its plain CSS gradient.
 */
const VERT = `#version 300 es
void main(){vec2 p=vec2(float((gl_VertexID<<1)&2),float(gl_VertexID&2));gl_Position=vec4(p*2.-1.,0,1);}`;
const FRAG = `#version 300 es
precision highp float;
uniform vec2 S;uniform vec4 O;uniform float K;uniform float T;uniform float F;uniform vec3 A;uniform vec3 B;uniform vec3 L;uniform float M;uniform vec4 P[4];
out vec4 o;
float h2(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
float ns(vec2 p){vec2 i=floor(p),f=fract(p);vec2 u=f*f*f*(f*(f*6.-15.)+10.);return mix(mix(h2(i),h2(i+vec2(1,0)),u.x),mix(h2(i+vec2(0,1)),h2(i+vec2(1,1)),u.x),u.y);}
float fbm(vec2 p){float v=0.,a=.55;mat2 r=mat2(.8,-.6,.6,.8);for(int i=0;i<3;i++){v+=a*ns(p);p=r*p*2.02+11.7;a*=.45;}return v;}
void main(){
 vec2 px=vec2(gl_FragCoord.x,S.y-gl_FragCoord.y)/K+O.xy;
 if(F>.5)px.x=O.z-px.x;
 float ring=0.;vec2 push=vec2(0);
 for(int i=0;i<4;i++){
  vec4 r=P[i];if(r.w<=0.)continue;
  vec2 v=px-r.xy;float d=length(v),f=(d-r.z*560.)/(46.+r.z*120.);
  float a=exp(-f*f)*r.w*exp(-r.z*1.9);
  ring+=a;push+=v/(d+1.)*a*f*26.;
 }
 vec2 p=(px+push)*vec2(.00135,.0024);
 float t=T*.055;
 vec2 w=vec2(fbm(p+vec2(t*.6,0.)),fbm(p+vec2(4.7,1.9-t*.5)))-.5;
 float lit=smoothstep(.34,.78,fbm(p*1.15+w*1.9+vec2(-t*.42,t*.2)));
 float s=fbm(p*vec2(.8,1.7)+w*1.7+vec2(t*.34,-t*.16));
 float silk=exp(-pow((s-.5)/.045,2.))*.6+exp(-pow((s-.4)/.03,2.))*.28;
 float k=smoothstep(-.12,1.08,px.x/O.z+w.x*.55+(px.y/O.w-.5)*.12);
 vec3 c=mix(A,B,k);
 c=mix(c,L,clamp((lit*.62+silk*.42*(.35+lit))*M+ring*.34,0.,1.));
 o=vec4(c+(h2(gl_FragCoord.xy)-.5)/255.,1);
}`;

type Rgb = [number, number, number];
type Pane = {
  canvas: HTMLCanvasElement;
  root: HTMLElement;
  ink: CanvasRenderingContext2D;
  now: number[];
  to: number[];
  seen: boolean;
  dirty: boolean;
};
type Drop = { root: HTMLElement; x: number; y: number; t: number; w: number };
const rgb = (s: string): Rgb => {
  const h = s.trim().slice(1);
  /* The build shortens #ffffff to #fff. */
  const n = parseInt(
    h.length === 3 ? [...h].map((x) => x + x).join('') : h,
    16,
  );
  return [(n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
};
const calm = () =>
  window.matchMedia('(prefers-reduced-motion: reduce)').matches;

class Water {
  private gl: WebGL2RenderingContext | null = null;
  private from: HTMLCanvasElement | null = null;
  private u: Record<string, WebGLUniformLocation | null> = {};
  private panes = new Set<Pane>();
  private drops: Drop[] = [];
  private raf = 0;
  private last = 0;
  private drawn = 0;
  private t = 30;
  private tried = false;
  private build() {
    this.tried = true;
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2', {
      antialias: false,
      alpha: false,
      depth: false,
      stencil: false,
      powerPreference: 'low-power',
    });
    if (!gl) return;
    const p = gl.createProgram()!;
    for (const [type, src] of [
      [gl.VERTEX_SHADER, VERT],
      [gl.FRAGMENT_SHADER, FRAG],
    ] as const) {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, src);
      gl.compileShader(s);
      gl.attachShader(p, s);
    }
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) return;
    gl.useProgram(p);
    for (const k of ['S', 'O', 'K', 'T', 'F', 'A', 'B', 'L', 'M', 'P'])
      this.u[k] = gl.getUniformLocation(p, k);
    canvas.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      this.gl = null;
    });
    canvas.addEventListener('webglcontextrestored', () => {
      this.build();
      this.panes.forEach((x) => (x.dirty = true));
      this.wake();
    });
    this.from = canvas;
    this.gl = gl;
    document.addEventListener('visibilitychange', () => this.wake());
  }
  private colours(canvas: HTMLElement) {
    const c = getComputedStyle(canvas);
    const get = (k: string) => c.getPropertyValue(k);
    return [
      ...rgb(get('--w-a')),
      ...rgb(get('--w-b')),
      ...rgb(get('--w-l')),
      Number(get('--w-m')),
    ];
  }
  add(canvas: HTMLCanvasElement, root: HTMLElement) {
    if (!this.tried) this.build();
    const ink = canvas.getContext('2d', { alpha: true });
    if (!this.gl || !ink) return () => {};
    const to = this.colours(canvas);
    const pane: Pane = {
      canvas,
      root,
      ink,
      now: [...to],
      to,
      seen: true,
      dirty: true,
    };
    this.panes.add(pane);
    const size = new ResizeObserver(() => {
      pane.dirty = true;
      this.paint(pane);
      this.wake();
    });
    size.observe(canvas);
    const io = new IntersectionObserver((e) => {
      pane.seen = e.some((x) => x.isIntersecting);
      this.wake();
    });
    io.observe(canvas);
    /* A change of theme or of level: the colour is read again, and flows to the new one. */
    const mo = new MutationObserver(() => {
      pane.to = this.colours(canvas);
      if (calm()) pane.now = [...pane.to];
      pane.dirty = true;
      this.wake();
    });
    mo.observe(document.documentElement, {
      attributeFilter: ['data-theme', 'class'],
    });
    const level = canvas.closest('[data-lv], [data-hue]');
    if (level) mo.observe(level, { attributeFilter: ['data-lv'] });
    this.paint(pane);
    this.wake();
    return () => {
      this.panes.delete(pane);
      size.disconnect();
      io.disconnect();
      mo.disconnect();
    };
  }
  /** Something was put down here: a ring runs outward through the light. In pixels of the picture, from its leading edge. */
  drop(root: HTMLElement | null, clientX: number, clientY: number, w = 1) {
    if (!root || !this.gl || calm()) return;
    const r = root.getBoundingClientRect();
    const rtl = getComputedStyle(root).direction === 'rtl';
    this.drops = [
      ...this.drops.slice(-3),
      {
        root,
        x: rtl ? r.right - clientX : clientX - r.left,
        y: clientY - r.top,
        t: 0,
        w,
      },
    ];
    this.wake();
  }
  private wake() {
    if (
      !this.raf &&
      this.gl &&
      !document.hidden &&
      [...this.panes].some((p) => p.seen)
    )
      this.raf = requestAnimationFrame(this.frame);
  }
  private frame = (ms: number) => {
    this.raf = 0;
    const dt = Math.min(0.1, (ms - (this.last || ms - 16)) / 1000);
    this.last = ms;
    const still = calm();
    if (!still) this.t += dt;
    this.drops = this.drops.filter((d) => (d.t += dt) < 2.4);
    let flows = false;
    for (const p of this.panes) {
      const k = 1 - Math.exp(-dt * 7);
      p.now.forEach((v, i) => {
        const d = p.to[i]! - v;
        if (Math.abs(d) > 0.001) flows = true;
        p.now[i] = Math.abs(d) > 0.001 ? v + d * k : p.to[i]!;
      });
    }
    /* At rest it moves slowly, so every other or third frame is plenty. */
    const due = this.drops.length > 0 || flows || ms - this.drawn > 38;
    if (due) this.drawn = ms;
    for (const p of this.panes)
      if (p.seen && (p.dirty || (due && !still) || flows)) this.paint(p);
    if (!still || flows) this.wake();
  };
  private paint(p: Pane) {
    const { gl, from, u } = this;
    const w = p.canvas.clientWidth;
    const h = p.canvas.clientHeight;
    if (!gl || !from || !w || !h) return;
    p.dirty = false;
    /* Soft light needs few points. */
    const k = Math.min(0.5, Math.sqrt(160_000 / (w * h)));
    const [cw, ch] = [
      Math.max(2, Math.round(w * k)),
      Math.max(2, Math.round(h * k)),
    ];
    if (p.canvas.width !== cw || p.canvas.height !== ch)
      Object.assign(p.canvas, { width: cw, height: ch });
    if (from.width < cw || from.height < ch)
      Object.assign(from, {
        width: Math.max(from.width, cw),
        height: Math.max(from.height, ch),
      });
    const [a, b] = [
      p.canvas.getBoundingClientRect(),
      p.root.getBoundingClientRect(),
    ];
    const rtl = getComputedStyle(p.root).direction === 'rtl';
    gl.viewport(0, 0, cw, ch);
    gl.uniform2f(u.S!, cw, ch);
    gl.uniform4f(
      u.O!,
      a.left - b.left,
      a.top - b.top,
      Math.max(b.width, 1),
      Math.max(b.height, 1),
    );
    gl.uniform1f(u.K!, k);
    gl.uniform1f(u.T!, this.t);
    gl.uniform1f(u.F!, rtl ? 1 : 0);
    const c = p.now as [
      number,
      number,
      number,
      number,
      number,
      number,
      number,
      number,
      number,
      number,
    ];
    gl.uniform3f(u.A!, c[0], c[1], c[2]);
    gl.uniform3f(u.B!, c[3], c[4], c[5]);
    gl.uniform3f(u.L!, c[6], c[7], c[8]);
    gl.uniform1f(u.M!, c[9]);
    const rings = new Float32Array(16);
    this.drops
      .filter((d) => d.root === p.root)
      .slice(-4)
      .forEach((d, i) => rings.set([d.x, d.y, d.t, d.w], i * 4));
    gl.uniform4fv(u.P!, rings);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    p.ink.drawImage(from, 0, from.height - ch, cw, ch, 0, 0, cw, ch);
  }
}
let one: Water | null = null;
export const water = () => (one ??= new Water());
