/**
 * The light of the Daylight page: one hue, no edges. Every business is a sheet that stands on its own hem. The sheet glows where
 * its figure ends and dissolves behind it; the hem is LIFTER's part of it. A sheet in the list and the opened one are the same
 * thing with other measures, so opening is a movement and never a swap.
 *
 * Every measure is a critically damped spring: it can be sent somewhere else at any moment and keeps its speed.
 */
export type Sheet = {
  /** Where it stands, from the top of the page. */
  y: number;
  /** How far the light climbs. */
  h: number;
  /** Where the bright part ends, from the side the light comes from. */
  tip: number;
  /** Where the faint part ends: room that is not taken yet. */
  reach: number;
  /** LIFTER's part, in pixels. */
  hem: number;
  gain: number;
  /** 0: it ends. 1: it has no end, it dissolves. */
  open: number;
  /** Looked at. */
  lit: number;
  /** Where the measuring starts. Before it there is only a hint of light, so a small figure looks small. */
  from: number;
};
const KEYS = [
  'y',
  'h',
  'tip',
  'reach',
  'hem',
  'gain',
  'open',
  'lit',
  'from',
] as const;
type Live = {
  at: Float64Array;
  to: Float64Array;
  v: Float64Array;
  w: Float64Array;
  gone: boolean;
  /** Seconds before it sets out. */ wait: number;
};
const MOST = 40;
const REST: Sheet = {
  y: 0,
  h: 70,
  tip: 0,
  reach: 0,
  hem: 0,
  gain: 0,
  open: 0,
  lit: 0,
  from: 0,
};

const VERT = `#version 300 es
void main(){vec2 p=vec2(float((gl_VertexID<<1)&2),float(gl_VertexID&2));gl_Position=vec4(p*2.-1.,0,1);}`;
const FRAG = `#version 300 es
precision highp float;
uniform vec2 R;uniform float K;uniform float T;uniform float D;uniform float F;uniform vec3 G;uniform vec4 P;
uniform int N;uniform vec4 A[${MOST}];uniform vec4 B[${MOST}];uniform float C[${MOST}];
out vec4 o;
float h2(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
float ns(vec2 p){vec2 i=floor(p),f=fract(p);vec2 u=f*f*(3.-2.*f);return mix(mix(h2(i),h2(i+vec2(1,0)),u.x),mix(h2(i+vec2(0,1)),h2(i+vec2(1,1)),u.x),u.y);}
float fbm(vec2 p){float v=0.,a=.5;mat2 r=mat2(.8,-.6,.6,.8);for(int i=0;i<3;i++){v+=a*ns(p);p=r*p*2.03+11.7;a*=.5;}return v;}
vec3 rgb(vec3 c){float a=c.x+.3963377774*c.y+.2158037573*c.z,b=c.x-.1055613458*c.y-.0638541728*c.z,d=c.x-.0894841775*c.y-1.291485548*c.z;a=a*a*a;b=b*b*b;d=d*d*d;
 vec3 l=max(vec3(4.0767416621*a-3.3077115913*b+.2309699292*d,-1.2684380046*a+2.6097574011*b-.3413193965*d,-.0041960863*a-.7034186147*b+1.707614701*d),0.);
 return mix(l*12.92,1.055*pow(l,vec3(1./2.4))-.055,step(.0031308,l));}
vec3 lch(float l,float c,float g){float a=radians(g);return vec3(l,c*cos(a),c*sin(a));}
void main(){
 vec2 px=vec2(gl_FragCoord.x,K*R.y-gl_FragCoord.y)/K;
 float x=F>.5?R.x-px.x:px.x,y=px.y;
 vec2 w=vec2(fbm(vec2(x*.0015,y*.0023)+vec2(0,T*.021)),fbm(vec2(x*.0015,y*.0023)+vec2(5.2,1.3-T*.017)))-.5;
 float a=0.;
 for(int i=0;i<N;i++){
  vec4 A_=A[i],B_=B[i];
  float H=A_.y,big=clamp((H-110.)/200.,0.,1.);
  float yy=y+w.y*(7.+15.*big),u=(A_.x-yy)/H;
  if(u<-1.1||u>3.6)continue;
  float xx=x+w.x*(15.+14.*big),up=max(u,0.);
  float bow=H*(mix(.9,.56,big)*up*up+mix(.25,.12,big)*up);
  float nose=A_.z-bow,e=xx-nose;
  float back=clamp(xx/max(A_.z,1.),0.,1.);
  float wide=mix(20.+H*.16*(1.+up),240.,B_.z);
  float tip=e<0.?1.:exp(-pow(e/wide,1.45));
  float glow=e<0.?exp(e/(110.+A_.z*mix(.30,.44,big))):1.;
  float top=(A_.x-B_.x-yy)/H;
  float rise=top>0.?exp(-pow(top*mix(1.2,1.62,big),1.2)):1.;
  float soft=3.2+H*.022;
  float under=exp(-pow(max(yy-A_.x,0.)/soft,1.5));
  // before the measuring starts it is only a hint
  float near=C[i]>0.?mix(.24,1.,smoothstep(C[i]-140.,C[i]+56.,xx)):1.;
  glow*=near;
  float s=(mix(.07,.12,big)*back+mix(.56,.42,big)*glow*smoothstep(0.,.3,back))*tip*rise*under;
  // room that is not taken yet
  float far=max(A_.w,A_.z),ef=xx-(far-bow);
  float room=(ef<0.?1.:exp(-pow(ef/(18.+H*.12),1.6)))*(1.-tip*.85)*smoothstep(0.,60.,far-A_.z);
  float rim=exp(-pow(ef/(30.+H*.2),2.))*.62+.38;
  s+=room*rise*under*rim*mix(.21,.33,big);
  // LIFTER's part
  float edge=mix(1.4,6.,big);
  float hem=smoothstep(-edge,edge,yy-(A_.x-B_.x))*under*tip*smoothstep(0.,2.,B_.x);
  float hs=hem*(mix(.0,.26,big)*back+mix(.52*glow,.50*glow,big));
  s=s+(1.-s)*hs*.9;
  s+=exp(-pow(max(yy-A_.x,0.)/(H*.24),.9))*step(A_.x,yy)*.07*glow*tip*big;
  s*=1.+mix(.3,.42,big)*B_.w;
  a=a+(1.-a)*clamp(s*B_.y,0.,1.);
 }
 // the hand warms what it passes over
 if(P.z>0.){vec2 d=(vec2(x,y)-P.xy)/vec2(330.,150.);a+=(1.-a)*P.z*.055*exp(-dot(d,d));}
 // the room it all hangs in
 vec2 q=vec2(x/R.x,y/R.y);
 float air=exp(-pow(length((q-vec2(.16,.10)+w*.16)*vec2(1.05,1.35))/.6,2.))*G.x;
 // nothing touches a border of the page
 float mask=smoothstep(0.,72.,y)*smoothstep(0.,130.,R.y-y)*mix(.0,1.,smoothstep(0.,40.,x))*smoothstep(0.,190.,R.x-x);
 a*=mask;air*=mask;
 vec3 c;
 if(D>.5){float k=clamp(a,0.,1.);c=lch(mix(G.y,.70,pow(k,1.03)),.092*smoothstep(0.,.5,k)*(1.-.5*smoothstep(.55,1.,k)),256.-5.*k);c+=lch(.052*air,.017*air,256.)*(1.-k);}
 else{float k=clamp(a,0.,1.);c=lch(mix(G.y,.715,pow(k,1.12)),.118*pow(k,.96),255.-3.*k);c+=vec3(-.016*air,-.001*air,-.011*air)*(1.-k);}
 // a still, fine grain: without it a dark gradient steps
 vec3 l=rgb(c)+(h2(gl_FragCoord.xy)+h2(gl_FragCoord.yx*1.31+7.)-1.)*G.z;
 o=vec4(l,1);
}`;

export type Pace = 'calm' | 'open' | 'hand' | 'quick';
/** Seconds a spring takes to nearly arrive. The text beside the light uses the same ones, see `springEase`. */
export const PACE: Record<Pace, number> = {
  calm: 0.62,
  open: 0.74,
  hand: 0.1,
  quick: 0.34,
};
/** The same critically damped spring as a CSS easing, so words and light travel as one. */
export function springEase(pace: Pace) {
  const ms = Math.round(PACE[pace] * 1500);
  const w = (2 * Math.PI) / PACE[pace];
  const pts = Array.from({ length: 33 }, (_, i) => {
    const t = ((i / 32) * ms) / 1000;
    return i === 32 ? 1 : +(1 - Math.exp(-w * t) * (1 + w * t)).toFixed(4);
  });
  return { duration: ms, easing: `linear(${pts.join(', ')})` };
}

export class Light {
  private sheets = new Map<string, Live>();
  private gl: WebGL2RenderingContext | null = null;
  private u: Record<string, WebGLUniformLocation | null> = {};
  private raf = 0;
  private last = 0;
  private drawn = 0;
  private t = 40;
  private size = { w: 1, h: 1, k: 1 };
  private hand = { x: 0, y: 0, on: 0, tx: 0, ty: 0, to: 0 };
  private seen = true;
  private stop: (() => void)[] = [];
  dark = true;
  rtl = false;
  still = false;
  /** How much of the light fills the air around the sheets. */
  air = 1;
  works = false;
  private a = new Float32Array(MOST * 4);
  private b = new Float32Array(MOST * 4);
  private c = new Float32Array(MOST);

  constructor(
    private canvas: HTMLCanvasElement,
    private root: HTMLElement,
  ) {
    this.build();
    const size = new ResizeObserver(() => this.wake());
    size.observe(canvas);
    const io = new IntersectionObserver((e) => {
      this.seen = e.some((x) => x.isIntersecting);
      this.wake();
    });
    io.observe(canvas);
    const wake = () => this.wake();
    const lost = (e: Event) => {
      e.preventDefault();
      this.gl = null;
    };
    const back = () => {
      this.build();
      this.wake();
    };
    document.addEventListener('visibilitychange', wake);
    window.addEventListener('scroll', wake, { passive: true });
    canvas.addEventListener('webglcontextlost', lost);
    canvas.addEventListener('webglcontextrestored', back);
    this.stop.push(
      () => size.disconnect(),
      () => io.disconnect(),
      () => document.removeEventListener('visibilitychange', wake),
      () => window.removeEventListener('scroll', wake),
      () => canvas.removeEventListener('webglcontextlost', lost),
      () => canvas.removeEventListener('webglcontextrestored', back),
      () => cancelAnimationFrame(this.raf),
    );
  }
  private build() {
    const gl = this.canvas.getContext('webgl2', {
      antialias: false,
      alpha: false,
      depth: false,
      stencil: false,
      powerPreference: 'low-power',
    });
    this.works = false;
    if (!gl) return;
    const make = (type: number, src: string) => {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, src);
      gl.compileShader(s);
      return s;
    };
    const p = gl.createProgram()!;
    gl.attachShader(p, make(gl.VERTEX_SHADER, VERT));
    gl.attachShader(p, make(gl.FRAGMENT_SHADER, FRAG));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) return;
    gl.useProgram(p);
    for (const k of ['R', 'K', 'T', 'D', 'F', 'G', 'P', 'N', 'A', 'B', 'C'])
      this.u[k] = gl.getUniformLocation(p, k);
    this.gl = gl;
    this.works = true;
  }
  look(dark: boolean, rtl: boolean, still: boolean) {
    Object.assign(this, { dark, rtl, still });
    this.wake();
  }
  /** Sends a sheet somewhere. One that is not there yet starts from `from`, or grows out of its own hem. */
  set(
    id: string,
    to: Partial<Sheet>,
    pace: Pace = 'calm',
    from?: Partial<Sheet>,
    /** What has not set out yet still waits for its turn, unless it is taken by hand or opened. */ wait?: number,
  ) {
    let s = this.sheets.get(id);
    if (!s) {
      const start = {
        ...REST,
        ...to,
        tip: (to.tip ?? 0) * 0.55,
        reach: (to.tip ?? 0) * 0.55,
        h: (to.h ?? 70) * 0.7,
        gain: 0,
        hem: 0,
        ...from,
      };
      s = {
        at: Float64Array.from(KEYS, (k) => start[k]),
        to: Float64Array.from(KEYS, (k) => ({ ...REST, ...to })[k]),
        v: new Float64Array(KEYS.length),
        w: new Float64Array(KEYS.length),
        gone: false,
        wait: 0,
      };
      this.sheets.set(id, s);
    }
    s.gone = false;
    s.wait = wait ?? (pace === 'calm' || pace === 'quick' ? s.wait : 0);
    const w = (2 * Math.PI) / PACE[pace];
    KEYS.forEach((k, i) => {
      if (to[k] === undefined) return;
      s.to[i] = to[k];
      s.w[i] = w;
    });
    for (let i = 0; i < KEYS.length; i++) s.w[i] ||= w;
    if (this.still) {
      s.at.set(s.to);
      s.v.fill(0);
    }
    this.wake();
  }
  /** Puts it there at once, as when the page is laid out again under a still picture. */
  place(id: string, now: Partial<Sheet>) {
    const s = this.sheets.get(id);
    if (!s) return this.set(id, now);
    KEYS.forEach((k, i) => {
      if (now[k] === undefined) return;
      s.at[i] = s.to[i] = now[k];
      s.v[i] = 0;
    });
    this.wake();
  }
  has(id: string) {
    return this.sheets.has(id);
  }
  now(id: string): Sheet | null {
    const s = this.sheets.get(id);
    return s
      ? (Object.fromEntries(KEYS.map((k, i) => [k, s.at[i]])) as Sheet)
      : null;
  }
  ids() {
    return [...this.sheets.keys()];
  }
  drop(id: string, pace: Pace = 'calm', to: Partial<Sheet> = {}) {
    const s = this.sheets.get(id);
    if (!s) return;
    this.set(id, { ...to, gain: 0 }, pace);
    s.gone = true;
    s.wait = 0;
    if (this.still) this.sheets.delete(id);
  }
  /** The same sheet under another name, as when a new workspace takes its place among the others. */
  rename(from: string, to: string) {
    const s = this.sheets.get(from);
    if (!s) return;
    this.sheets.delete(from);
    this.sheets.set(to, s);
  }
  /** Two sheets trade names: the page stays where it is and what it is about changes. */
  swap(a: string, b: string) {
    const [x, y] = [this.sheets.get(a), this.sheets.get(b)];
    if (!x) return;
    this.sheets.set(b, x);
    if (y) this.sheets.set(a, y);
    else this.sheets.delete(a);
  }
  /** The page jumped under the light: it is still seen where it was, and still goes where it was sent on the page. */
  shift(dy: number) {
    if (!dy) return;
    for (const s of this.sheets.values()) s.at[0]! += dy;
    this.wake();
  }
  /** Where the hand is, from the corner of the canvas. */
  point(x: number | null, y = 0) {
    this.hand.to = x === null ? 0 : 1;
    if (x !== null) {
      if (this.hand.on < 0.02) Object.assign(this.hand, { x, y });
      Object.assign(this.hand, { tx: x, ty: y });
    }
    this.wake();
  }
  wake() {
    if (!this.raf && this.seen && !document.hidden)
      this.raf = requestAnimationFrame(this.frame);
  }
  private step(dt: number) {
    let moving = false;
    for (const [id, s] of this.sheets) {
      if (s.wait > 0) {
        s.wait -= dt;
        moving = true;
        continue;
      }
      for (let i = 0; i < KEYS.length; i++) {
        const w = s.w[i]!;
        const d = s.at[i]! - s.to[i]!;
        const v = s.v[i]!;
        if (
          Math.abs(d) < (i > 4 && i < 8 ? 0.0005 : 0.02) &&
          Math.abs(v) < (i > 4 && i < 8 ? 0.001 : 0.05)
        ) {
          s.at[i] = s.to[i]!;
          s.v[i] = 0;
          continue;
        }
        moving = true;
        /* The exact answer for a critically damped spring, so it never depends on the frame rate. */
        const c = v + w * d;
        const e = Math.exp(-w * dt);
        s.at[i] = s.to[i]! + (d + c * dt) * e;
        s.v[i] = (v - c * w * dt) * e;
      }
      if (s.gone && s.at[5]! < 0.004) this.sheets.delete(id);
    }
    const h = this.hand;
    const k = 1 - Math.exp(-dt * 9);
    h.x += (h.tx - h.x) * k;
    h.y += (h.ty - h.y) * k;
    h.on += (h.to - h.on) * (1 - Math.exp(-dt * 5));
    if (h.to === 0 && h.on < 0.004) h.on = 0;
    return (
      moving ||
      Math.abs(h.to - h.on) > 0.01 ||
      Math.hypot(h.tx - h.x, h.ty - h.y) > 0.6
    );
  }
  private frame = (ms: number) => {
    this.raf = 0;
    /* `data-rate` slows it down together with everything else when a movement is being looked at. */
    const dt =
      Math.min(0.12, Math.max(0.001, (ms - (this.last || ms - 16)) / 1000)) *
      Number(this.canvas.dataset.rate ?? 1);
    this.last = ms;
    const moving = this.step(dt);
    if (!this.still) this.t += dt;
    /* At rest only the air moves, slowly, so a third of the frames is plenty. */
    const rect = this.root.getBoundingClientRect();
    const scrolled = rect.top !== this.top;
    if (moving || scrolled || this.still || ms - this.drawn > 40) {
      this.drawn = ms;
      this.top = rect.top;
      this.paint(rect);
    }
    if (!this.still || moving) this.wake();
  };
  private top = NaN;
  private paint(root: DOMRect) {
    const { gl, canvas, u } = this;
    if (!gl) return;
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    if (!w || !h) return;
    /* Soft light needs no more than this many points, whatever the screen. */
    const k = Math.min(
      window.devicePixelRatio || 1,
      Math.sqrt(2_100_000 / (w * h)),
    );
    if (this.size.w !== w || this.size.h !== h || this.size.k !== k) {
      this.size = { w, h, k };
      canvas.width = Math.round(w * k);
      canvas.height = Math.round(h * k);
    }
    const off = root.top - canvas.getBoundingClientRect().top;
    const list = [...this.sheets.values()]
      .map((s) => s.at)
      .filter(
        (s) =>
          s[5]! > 0.004 &&
          s[0]! + off > -s[1]! * 0.4 &&
          s[0]! + off - s[1]! * 3.4 < h,
      )
      .sort((p, q) => p[0]! - q[0]!)
      .slice(0, MOST);
    list.forEach((s, i) => {
      this.a.set([s[0]! + off, Math.max(8, s[1]!), s[2]!, s[3]!], i * 4);
      this.b.set([s[4]!, s[5]!, s[6]!, s[7]!], i * 4);
      this.c[i] = s[8]!;
    });
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.uniform2f(u.R!, w, h);
    gl.uniform1f(u.K!, k);
    gl.uniform1f(u.T!, this.t);
    gl.uniform1f(u.D!, this.dark ? 1 : 0);
    gl.uniform1f(u.F!, this.rtl ? 1 : 0);
    gl.uniform3f(
      u.G!,
      this.air,
      this.dark ? 0.145 : 0.971,
      this.dark ? 0.0065 : 0.0045,
    );
    gl.uniform4f(u.P!, this.hand.x, this.hand.y, this.hand.on, 0);
    gl.uniform1i(u.N!, list.length);
    gl.uniform4fv(u.A!, this.a);
    gl.uniform4fv(u.B!, this.b);
    gl.uniform1fv(u.C!, this.c);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  end() {
    this.stop.forEach((f) => f());
  }
}
