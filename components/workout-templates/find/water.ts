/**
 * The room the body stands in: still, shallow water with light in it. It is background and stays background: slow, pale,
 * and never brighter than the body. The same technique as the Daylight page (one triangle, colours mixed in OKLab, a fine
 * grain against steps), drawn small and stretched, because nothing in it has an edge.
 *
 * What it may cost is fixed: at most 230,000 points, 24 pictures a second, nothing while it is out of sight, and one still
 * picture when movement is not wanted or the computer cannot keep up.
 */
const VERT = `#version 300 es
void main(){vec2 p=vec2(float((gl_VertexID<<1)&2),float(gl_VertexID&2));gl_Position=vec4(p*2.-1.,0,1);}`;
const FRAG = `#version 300 es
precision highp float;
uniform vec2 R;uniform float K;uniform float T;uniform float D;uniform vec4 B;uniform vec4 P;
out vec4 o;
float h2(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
float ns(vec2 p){vec2 i=floor(p),f=fract(p);vec2 u=f*f*f*(f*(f*6.-15.)+10.);return mix(mix(h2(i),h2(i+vec2(1,0)),u.x),mix(h2(i+vec2(0,1)),h2(i+vec2(1,1)),u.x),u.y);}
float fbm(vec2 p){float v=0.,a=.55;mat2 r=mat2(.8,-.6,.6,.8);for(int i=0;i<3;i++){v+=a*ns(p);p=r*p*2.02+9.1;a*=.45;}return v;}
vec3 rgb(vec3 c){float a=c.x+.3963377774*c.y+.2158037573*c.z,b=c.x-.1055613458*c.y-.0638541728*c.z,d=c.x-.0894841775*c.y-1.291485548*c.z;a=a*a*a;b=b*b*b;d=d*d*d;
 vec3 l=max(vec3(4.0767416621*a-3.3077115913*b+.2309699292*d,-1.2684380046*a+2.6097574011*b-.3413193965*d,-.0041960863*a-.7034186147*b+1.707614701*d),0.);
 return mix(l*12.92,1.055*pow(l,vec3(1./2.4))-.055,step(.0031308,l));}
vec3 lch(float l,float c,float g){float a=radians(g);return vec3(l,c*cos(a),c*sin(a));}
void main(){
 vec2 px=vec2(gl_FragCoord.x,K*R.y-gl_FragCoord.y)/K;
 vec2 q=px/760.;
 // a ring that runs out from what was just chosen
 float d=distance(px,P.xy),age=P.z,front=age*430.,ring=0.;
 if(age<2.6){float g=(d-front)/(46.+age*70.);ring=exp(-g*g)*exp(-age*1.7)*P.w;q+=normalize(px-P.xy+.001)*ring*.05;}
 vec2 w=vec2(fbm(q*1.15+vec2(0.,T*.028)),fbm(q*1.15+vec2(4.7-T*.022,1.9)));
 float flow=fbm(q*vec2(.95,1.5)+w*1.35+vec2(T*.016,-T*.02));
 // two slow sheets of ripples; where they meet the light gathers
 float a=abs(ns(q*3.1+w*2.1+vec2(T*.05,0.))-.5),b=abs(ns(q*3.7-w*1.8+vec2(0.,T*.043)+7.3)-.5);
 float vein=pow(clamp(1.-(a+b)*2.1,0.,1.),5.);
 // the light behind the body, as high as most of the work stands
 vec2 e=(px-B.xy)/B.zw;
 float halo=exp(-dot(e,e)*1.25);
 float deep=smoothstep(.45,1.08,px.y/R.y);
 vec3 c;
 if(D>.5){
  float l=.178+.05*flow+.115*halo+.018*vein*(.35+halo)-.05*deep+.05*ring;
  c=lch(l,.018+.030*halo+.018*flow,252.);
 }else{
  float s=smoothstep(.34,.82,flow),far=1.-halo;
  float l=.990-.030*s*(.45+.55*far)-.016*deep+.016*vein-.018*ring;
  c=lch(min(l,.998),.003+.017*s*(.4+.6*far)+.009*deep+.010*ring,238.);
 }
 vec3 col=rgb(c)+(h2(gl_FragCoord.xy)+h2(gl_FragCoord.yx*1.31+7.)-1.)*(D>.5?.006:.0035);
 o=vec4(col,1.);
}`;
const MOST = 230_000,
  GAP = 1000 / 24;

export class Water {
  private gl: WebGL2RenderingContext | null = null;
  private u: Record<string, WebGLUniformLocation | null> = {};
  private raf = 0;
  private late: ReturnType<typeof setTimeout> | undefined;
  private last = 0;
  private t = 30;
  private seen = true;
  /** Told by the observer: asking the page for it in every picture would lay it out again. */
  private size = [0, 0];
  private slow = 0;
  private body = [0, 0, 1, 1];
  private to = [0, 0, 1, 1];
  private drop = { x: 0, y: 0, at: -1e9 };
  private stop: (() => void)[] = [];
  private dark = false;
  private still = false;
  constructor(private canvas: HTMLCanvasElement) {
    this.build();
    const size = new ResizeObserver(([e]) => {
      this.size = [e!.contentRect.width, e!.contentRect.height];
      this.wake(true);
    });
    size.observe(canvas);
    const io = new IntersectionObserver((e) => {
      this.seen = e.some((x) => x.isIntersecting);
      this.wake(true);
    });
    io.observe(canvas);
    const wake = () => this.wake(true);
    const lost = (e: Event) => {
      e.preventDefault();
      this.gl = null;
      delete canvas.dataset.on;
    };
    const back = () => {
      this.build();
      this.wake(true);
    };
    document.addEventListener('visibilitychange', wake);
    canvas.addEventListener('webglcontextlost', lost);
    canvas.addEventListener('webglcontextrestored', back);
    this.stop.push(
      () => size.disconnect(),
      () => io.disconnect(),
      () => document.removeEventListener('visibilitychange', wake),
      () => canvas.removeEventListener('webglcontextlost', lost),
      () => canvas.removeEventListener('webglcontextrestored', back),
      () => cancelAnimationFrame(this.raf),
      () => clearTimeout(this.late),
    );
  }
  private build() {
    const gl = this.canvas.getContext('webgl2', {
      antialias: false,
      alpha: false,
      depth: false,
      stencil: false,
      powerPreference: 'low-power',
      failIfMajorPerformanceCaveat: true,
    });
    this.gl = null;
    if (!gl || gl.isContextLost()) return;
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
    for (const k of ['R', 'K', 'T', 'D', 'B', 'P'])
      this.u[k] = gl.getUniformLocation(p, k);
    this.gl = gl;
  }
  look(dark: boolean, still: boolean) {
    this.dark = dark;
    this.still = still;
    this.wake(true);
  }
  /** Where the body stands and how much room it takes, in pixels of the stage. */
  stand(x: number, y: number, w: number, h: number, jump = false) {
    this.to = [x, y, Math.max(1, w), Math.max(1, h)];
    if (jump || this.still || this.body[2] === 1) this.body = [...this.to];
    this.wake(true);
  }
  /** Something was chosen here. */
  touch(x: number, y: number) {
    if (this.still) return;
    this.drop = { x, y, at: performance.now() };
    this.wake();
  }
  private wake(now = false) {
    if (!this.seen || document.hidden || !this.gl || this.raf) return;
    if (this.still && !now) return;
    clearTimeout(this.late);
    this.raf = requestAnimationFrame(this.frame);
  }
  private frame = (ms: number) => {
    this.raf = 0;
    const gap = ms - (this.last || ms - GAP),
      dt = Math.min(0.1, gap / 1000);
    this.last = ms;
    /* A computer that cannot keep up gets a still picture. One slow moment is not enough to say so. */
    this.slow =
      gap > 140 && gap < 1000 ? this.slow + 1 : Math.max(0, this.slow - 0.25);
    if (this.slow > 12) this.still = true;
    const k = 1 - Math.exp(-dt * 5);
    this.body = this.body.map((v, i) => v + (this.to[i]! - v) * k);
    if (!this.still) this.t += dt;
    this.paint(ms);
    if (!this.still) this.late = setTimeout(() => this.wake(), GAP - 8);
  };
  private paint(ms: number) {
    const { gl, canvas, u } = this;
    if (!gl) return;
    const [w, h] = this.size as [number, number];
    if (!w || !h) return;
    const k = Math.min(1, Math.sqrt(MOST / (w * h)));
    const cw = Math.round(w * k),
      ch = Math.round(h * k);
    if (canvas.width !== cw || canvas.height !== ch) {
      canvas.width = cw;
      canvas.height = ch;
    }
    gl.viewport(0, 0, cw, ch);
    gl.uniform2f(u.R!, w, h);
    gl.uniform1f(u.K!, k);
    gl.uniform1f(u.T!, this.t);
    gl.uniform1f(u.D!, this.dark ? 1 : 0);
    gl.uniform4f(
      u.B!,
      this.body[0]!,
      this.body[1]!,
      this.body[2]!,
      this.body[3]!,
    );
    gl.uniform4f(
      u.P!,
      this.drop.x,
      this.drop.y,
      Math.min(9, (ms - this.drop.at) / 1000),
      1,
    );
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    canvas.dataset.on = '';
  }
  end() {
    this.stop.forEach((f) => f());
    /* The browser allows only a few of these: one that has left the page is given back. */
    const { gl, canvas } = this;
    setTimeout(
      () =>
        canvas.isConnected ||
        gl?.getExtension('WEBGL_lose_context')?.loseContext(),
    );
  }
}
