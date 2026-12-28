/* The light itself, on whatever canvas it is given: in the page, or beside it in light.worker.ts. */
import type { Values } from './shader';

const VERT = 'attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}';
const FRAG = `precision highp float;
uniform vec2 uRes; uniform float uT,uLight,uAmp,uTilt,uBend,uSeed,uWide,uFull; uniform vec2 uCore; uniform vec4 uOn,uAt,uReach,uQuiet;
const vec3 ICE=vec3(.847,.961,.953),SKY=vec3(.243,.639,.882),BLUE=vec3(.141,.459,.769),DEEP=vec3(.102,.361,.675);
float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float fold(float d,float s,float l){return d>0.?exp(-d/l):exp(d/s);}
void main(){
  vec2 uv=gl_FragCoord.xy/uRes; float ar=uRes.x/uRes.y;
  vec2 q=vec2((uv.x-uCore.x)*ar,uv.y-uCore.y);
  float a=uTilt; q=mat2(cos(a),-sin(a),sin(a),cos(a))*q;
  float x=q.x/uWide,y=q.y+uBend*q.x*q.x*.35,t=uT;
  float w1=.17*sin(x*1.9+t*.23+uSeed)+.07*sin(x*3.7-t*.31+1.7+uSeed);
  float w2=.20*sin(x*1.4-t*.19+2.1+uSeed*1.3)+.05*sin(x*4.3+t*.27);
  float w3=.13*sin(x*2.6+t*.17+4.2+uSeed*.7)+.06*sin(x*1.1-t*.21);
  float day=uOn.x>=0.?0.:max(uLight,uFull);
  float L=.95*fold(y-w1,.016+.03*abs(sin(x*1.3+uSeed)),.23+.07*sin(x*1.1+t*.2));
  L+=.62*fold(-(y-w2+.10),.02+.045*abs(cos(x*1.7)),.30);
  L+=.45*fold(y-w3+.17,.03+.05*abs(sin(x*2.3+1.)),.18);
  L*=exp(-x*x*mix(.55,.16,day))*(.35+.65*exp(-y*y*mix(2.3,.8,day)));
  L+=.55*exp(-(x*x*2.2+pow(y-w1*.5,2.)*13.));
  float gate=1.;
  if(uOn.x>=0.){vec4 g=exp(-pow(abs((vec4(uv.x)-uAt)/uReach),vec4(2.4)));gate=clamp(dot(g,uOn),0.,1.25);}
  float r=uOn.x>=0.?length(vec2(pow(abs(uv.x-.5)*2.,4.),(uv.y-.5)*2.08)):length((uv-.5)*vec2(2.04,2.08));
  vec2 lo=smoothstep(uQuiet.xz-.17,uQuiet.xz+.05,uv),hi=smoothstep(uQuiet.yw+vec2(mix(.34,.2,step(1.,uQuiet.y)),.2),uQuiet.yw-.05,uv);
  L*=uAmp*gate*smoothstep(mix(1.03,2.6,day),.36,r)*(1.-.97*lo.x*hi.x*lo.y*hi.y);
  float k=1.-exp(-L*1.35); vec3 c; float al;
  if(uLight<.5){c=mix(DEEP*.5,DEEP,smoothstep(.0,.25,k));c=mix(c,BLUE,smoothstep(.2,.45,k));c=mix(c,SKY,smoothstep(.42,.68,k));c=mix(c,ICE,smoothstep(.68,.98,k));al=smoothstep(.0,.42,k);}
  else{c=mix(ICE,mix(ICE,SKY,.45),smoothstep(.08,.4,k));c=mix(c,SKY,smoothstep(.36,.68,k)*.86);c=mix(c,mix(SKY,BLUE,.62),smoothstep(.66,.99,k)*.7);
    float crest=exp(-abs(y-w1)/.02)+.7*exp(-abs(y-w2+.10)/.024);c=mix(c,vec3(.95,.99,.99),min(.72,crest*.62)*smoothstep(.2,.6,k));al=smoothstep(.02,.5,k)*.94;}
  float n=(hash(gl_FragCoord.xy)-.5)/170.; c+=n; al=clamp(al+n*1.5,0.,1.);
  gl_FragColor=vec4(c*al,al);
}`;

export type Painter = {
  /** Null while the graphics card is still preparing it, false where it cannot be drawn. */ up: () =>
    boolean | null;
  draw: (v: Values, w: number, h: number) => void;
  end: () => void;
};

/** Null where there is no WebGL: the still picture stays. */
export function paintOn(
  canvas: HTMLCanvasElement | OffscreenCanvas,
): Painter | null {
  const gl = canvas.getContext('webgl', {
    premultipliedAlpha: true,
    antialias: false,
    alpha: true,
    powerPreference: 'low-power',
  }) as WebGLRenderingContext | null;
  if (!gl) return null;
  const part = (type: number, src: string) => {
    const s = gl.createShader(type)!;
    gl.shaderSource(s, src);
    gl.compileShader(s);
    return s;
  };
  const prog = gl.createProgram()!;
  gl.attachShader(prog, part(gl.VERTEX_SHADER, VERT));
  gl.attachShader(prog, part(gl.FRAGMENT_SHADER, FRAG));
  gl.linkProgram(prog);
  const beside = gl.getExtension('KHR_parallel_shader_compile');
  const at = (n: string) => gl.getUniformLocation(prog, n);
  const places = () => ({
    res: at('uRes'),
    t: at('uT'),
    light: at('uLight'),
    amp: at('uAmp'),
    tilt: at('uTilt'),
    bend: at('uBend'),
    seed: at('uSeed'),
    wide: at('uWide'),
    full: at('uFull'),
    core: at('uCore'),
    on: at('uOn'),
    at: at('uAt'),
    reach: at('uReach'),
    quiet: at('uQuiet'),
  });
  let u: ReturnType<typeof places> | null = null;
  let failed = false;
  const up = () => {
    if (failed || gl.isContextLost()) return false;
    if (u) return true;
    // Asking how it went waits for the card, so it is asked only once it is done.
    if (beside && !gl.getProgramParameter(prog, beside.COMPLETION_STATUS_KHR))
      return null;
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      failed = true;
      return false;
    }
    gl.useProgram(prog);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 3, -1, -1, 3]),
      gl.STATIC_DRAW,
    );
    const p = gl.getAttribLocation(prog, 'p');
    gl.enableVertexAttribArray(p);
    gl.vertexAttribPointer(p, 2, gl.FLOAT, false, 0, 0);
    u = places();
    return true;
  };
  const draw = (v: Values, w: number, h: number) => {
    if (gl.isContextLost() || !up() || !u) return;
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    gl.viewport(0, 0, w, h);
    gl.uniform2f(u.res, w, h);
    gl.uniform1f(u.t, v.t);
    gl.uniform1f(u.light, v.light);
    gl.uniform1f(u.amp, v.amp);
    gl.uniform1f(u.tilt, v.tilt);
    gl.uniform1f(u.bend, v.bend);
    gl.uniform1f(u.seed, v.seed);
    gl.uniform1f(u.wide, v.wide);
    gl.uniform1f(u.full, v.full);
    gl.uniform2f(u.core, v.core[0], v.core[1]);
    gl.uniform4f(u.on, ...v.on);
    gl.uniform4f(u.at, ...v.at);
    gl.uniform4f(u.reach, ...v.reach);
    gl.uniform4f(u.quiet, ...v.quiet);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };
  return {
    up,
    draw,
    end: () => gl.getExtension('WEBGL_lose_context')?.loseContext(),
  };
}
