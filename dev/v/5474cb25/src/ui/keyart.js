// The title scene: a salt flat at dawn, three great banners on the wind and a fourth, bare pole.
//
// Own small WebGL2 renderer (no three.js here, so the menu is up before the game code has loaded).
// The sky and the salt are shaders, the mesas and the tiny figures are painted once on 2D canvases,
// and the banners are a real cloth simulation lit from behind by the low sun.
//
//   const art = new KeyArt(hostElement, lead); lead: whose flag stands in front, and lies in the salt after a defeat. art.setMood('title' | 'victory' | 'defeat'); art.start(); art.stop(); art.dispose();
//
// Units are metres: x right, y up, z away from the viewer. Screen positions are fractions of the canvas.
import { bannerSVG } from './banners.js';
import { reducedMotion } from './relations.js';

const FPS = 30, POLE_H = 30, CLOTH_W = 11.4, CLOTH_H = 15, FOCAL = 1.2;
const lerp = (a, b, t) => a + (b - a) * t;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

// ---------------------------------------------------------------- composition
// Three hand-set framings; anything between them is interpolated. px: where each pole stands across the
// screen. base: where its foot touches the salt. The fourth pole is always the last and the furthest.
const FRAMES = [
  { aspect: 0.5, horizon: 0.505, camY: 5.6, sun: 0.46, px: [0.06, 0.41, 0.68, 0.91], base: [0.592, 0.57, 0.556, 0.547] },
  { aspect: 0.92, horizon: 0.565, camY: 6.8, sun: 0.56, px: [0.17, 0.46, 0.69, 0.92], base: [0.71, 0.672, 0.649, 0.638] },
  { aspect: 1.78, horizon: 0.71, camY: 8, sun: 0.61, px: [0.415, 0.63, 0.785, 0.93], base: [0.932, 0.878, 0.846, 0.829] },
];
function frameFor(aspect) {
  const f = FRAMES;
  if (aspect <= f[0].aspect) return f[0];
  if (aspect >= f[2].aspect) return f[2];
  const i = aspect < f[1].aspect ? 0 : 1, a = f[i], b = f[i + 1], t = (aspect - a.aspect) / (b.aspect - a.aspect);
  const mix = k => (Array.isArray(a[k]) ? a[k].map((v, n) => lerp(v, b[k][n], t)) : lerp(a[k], b[k], t));
  return { aspect, horizon: mix('horizon'), camY: mix('camY'), sun: mix('sun'), px: mix('px'), base: mix('base') };
}

// ---------------------------------------------------------------- shaders
const NOISE = `
float hash(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
float noise(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y); }
float fbm(vec2 p){ float v=0.,a=.5; for(int i=0;i<5;i++){ v+=a*noise(p); p=p*2.03+vec2(17.3,9.1); a*=.5; } return v; }`;

const FULL_VS = `#version 300 es
in vec2 aPos; out vec2 vUv; void main(){ vUv=vec2(aPos.x*.5+.5,.5-aPos.y*.5); gl_Position=vec4(aPos,0.,1.); }`; // vUv: 0,0 is top left

const SKY_COLOR = `
uniform float uHorizon,uAspect,uCold; uniform vec2 uSun;
vec3 skyColor(vec2 uv){
  float e=clamp((uHorizon-uv.y)/max(uHorizon,.001),0.,1.);
  float side=(uv.x-uSun.x)*uAspect, near=exp(-side*side*1.15);
  vec3 low=mix(vec3(.50,.335,.245),vec3(1.,.70,.36),near), mid=mix(vec3(.245,.30,.29),vec3(.47,.40,.325),near), high=vec3(.098,.168,.172), top=vec3(.040,.074,.080);
  vec3 c=mix(low,mid,smoothstep(0.,.30,e)); c=mix(c,high,smoothstep(.2,.68,e)); c=mix(c,top,smoothstep(.6,1.,e));
  vec3 cold=mix(vec3(.33,.335,.32),vec3(.060,.080,.085),smoothstep(0.,.8,e))+vec3(.36,.15,.05)*near*exp(-e*6.);
  return mix(c,cold,uCold);
}`;

const SKY_FS = `#version 300 es
precision highp float; in vec2 vUv; out vec4 o; uniform float uTime,uFlick,uSpecks; uniform vec2 uFlickPos; ${NOISE} ${SKY_COLOR}
void main(){
  vec2 uv=vUv; vec3 c=skyColor(uv); float e=(uHorizon-uv.y)/uHorizon;
  vec2 d=vec2((uv.x-uSun.x)*uAspect,uv.y-uSun.y); float r=length(d);
  // long flat clouds, lit from underneath near the sun
  vec2 q=vec2(uv.x*uAspect*1.25+uTime*.0035,uv.y*8.5-uv.x*.55); float n=fbm(q+fbm(q*1.7)*.55);
  float band=smoothstep(.06,.26,e)*(1.-smoothstep(.62,1.,e));
  float cl=smoothstep(.47,.74,n)*band, under=smoothstep(.47,.74,fbm(q+vec2(0.,.42)+fbm(q*1.7)*.55));
  float warm=exp(-r*1.5);
  c=mix(c,c*.60+vec3(.012,.018,.02),cl*.75);
  c+=mix(vec3(.20,.10,.06),vec3(1.,.50,.20),warm)*max(cl-under*.8*band,0.)*(.32+warm*1.1)*(1.-uCold*.85);
  // the sun: a soft disc with haze lying across it, and its glow
  float haze=fbm(vec2(uv.x*uAspect*3.+uTime*.006,uv.y*46.)), sunUp=1.-uCold*.8;
  c+=mix(vec3(.20,.10,.055),vec3(.95,.46,.18),warm)*pow(smoothstep(.5,.8,fbm(vec2(uv.x*uAspect*.9-uTime*.002,uv.y*15.+uv.x*.8)+4.)),1.4)*smoothstep(.05,.2,e)*(1.-smoothstep(.34,.62,e))*(.30+warm*.5)*(1.-uCold*.9);
  float disc=smoothstep(.0325,.0285,length(d*vec2(1.,1.04)))*(.70+.30*haze);
  c=mix(c,vec3(1.,.90,.66),disc*sunUp);
  c+=(vec3(1.,.62,.27)*.42*exp(-r*7.)+vec3(1.,.50,.22)*.20*exp(-r*2.6))*sunUp;
  // far away, high up, something answers
  if(uFlick>.001){ vec2 f=vec2((uv.x-uFlickPos.x)*uAspect,uv.y-uFlickPos.y); float g=exp(-dot(f*vec2(2.1,4.2),f*vec2(2.1,4.2))*3.4);
    float vein=smoothstep(.36,.74,fbm(q*1.6+7.)); c+=vec3(.50,.20,.92)*uFlick*g*(.22+vein*.85);
    c+=vec3(.86,.68,1.)*uFlick*exp(-abs(f.x)*260.)*smoothstep(.10,.0,abs(f.y))*.55; }
  // nine hundred other signals
  if(uSpecks>.001){ vec2 g=vec2(uv.x*uAspect,uv.y)*34., id=floor(g), p=fract(g)-.5; float h=hash(id+3.7);
    vec2 off=vec2(hash(id+1.3),hash(id+8.1))*.84-.42; float on=step(h,.5)*smoothstep(h*1.9,h*1.9+.12,uSpecks*1.15);
    float tw=.55+.45*sin(uTime*(.8+h*2.6)+h*60.); float rr=length(p-off);
    c+=vec3(.76,.46,1.)*on*tw*(smoothstep(.085,.02,rr)+exp(-rr*13.)*.35)*smoothstep(.14,.42,e); }
  c+=(hash(uv*vec2(1931.,1277.)+fract(uTime))-.5)*.012;
  o=vec4(c,1.);
}`;

const GROUND_FS = `#version 300 es
precision highp float; in vec2 vUv; out vec4 o; uniform float uTime,uFocal,uCamX,uCamY,uGlow; uniform vec3 uPoles[4]; uniform vec2 uSunDir; ${NOISE} ${SKY_COLOR}
// nearest and second nearest salt-plate centres: gives the ridge between plates and which way it faces
vec4 plates(vec2 p){ vec2 n=floor(p),f=fract(p),mg,mr; float md=8.;
  for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++){ vec2 g=vec2(i,j),c=n+g,r=g+vec2(hash(c),hash(c+31.7))*.8+.1-f; float d=dot(r,r); if(d<md){md=d;mr=r;mg=g;} }
  float ed=8.; vec2 dir=vec2(0.);
  for(int j=-2;j<=2;j++)for(int i=-2;i<=2;i++){ vec2 g=mg+vec2(i,j),c=n+g,r=g+vec2(hash(c),hash(c+31.7))*.8+.1-f; if(dot(mr-r,mr-r)>.0001){ float d=dot(.5*(mr+r),normalize(r-mr)); if(d<ed){ed=d;dir=normalize(r-mr);} } }
  return vec4(ed,dir,hash(n+mg+5.1)); }
void main(){
  float below=vUv.y-uHorizon; if(below<=0.) discard;
  float z=uFocal*uCamY/max(below,.0004), x=uCamX+(vUv.x-.5)*uAspect/uFocal*z; vec2 p=vec2(x,z);
  float far=smoothstep(60.,420.,z), detail=1.-smoothstep(70.,210.,z);
  vec2 warp=vec2(fbm(p*.21),fbm(p*.21+9.))*1.6;
  vec4 a=plates((p+warp)/5.2), b=plates((p+warp)/1.45+40.);
  vec3 sky=skyColor(vec2(vUv.x,uHorizon-below*.62-.012));
  float worn=fbm(p*.055+3.), grain=fbm(p*vec2(1.7,1.1));
  vec3 salt=mix(vec3(.155,.165,.155),vec3(.30,.285,.25),worn*.7+grain*.35+a.w*.12);
  salt=mix(salt,vec3(.16,.175,.18),uCold*.55);
  // raised rims: bright toward the light, dark behind
  float rim=smoothstep(.105,.0,a.x)*detail, facing=dot(a.yz,uSunDir);
  salt+=vec3(.95,.66,.38)*rim*max(facing,0.)*.40*(1.-uCold*.7); salt*=1.-rim*max(-facing,0.)*.46; salt*=1.-smoothstep(.022,.0,a.x)*detail*.42;
  float rim2=smoothstep(.13,.0,b.x)*(1.-smoothstep(38.,72.,z)); salt*=1.-rim2*.16; salt+=vec3(.5,.36,.22)*rim2*max(dot(b.yz,uSunDir),0.)*.16;
  // a skin of brine in the low places mirrors the sky
  float wet=smoothstep(.50,.66,fbm(p*.034+vec2(2.,uTime*.004)))*.62*smoothstep(.0,.09,a.x);
  float fres=pow(1.-clamp(uCamY/length(vec2(uCamY,z)),0.,1.),2.2);
  vec3 c=mix(salt,sky*.93,clamp(wet*.8+fres*.52,0.,.94));
  // the sun's road across the salt
  float road=(vUv.x-uSun.x)*uAspect, w=.035+below*.62; float glit=exp(-road*road/(w*w));
  float spark=pow(noise(p*vec2(5.,2.2)+uTime*.05),3.)*smoothstep(12.,46.,z);
  c+=vec3(1.,.60,.27)*glit*(.17+.55*spark*detail+wet*.34)*exp(-below*2.4)*(1.-uCold*.9);
  // shadows of the poles run toward the viewer
  float sh=0.;
  for(int i=0;i<4;i++){ vec2 q=p-uPoles[i].xy; float along=-dot(q,uSunDir), across=abs(q.x*uSunDir.y-q.y*uSunDir.x); if(uPoles[i].z>0.) sh=max(sh,smoothstep(.62+along*.012,.16,across)*step(0.,along)*exp(-along*.011)); }
  c*=1.-sh*.52*(1.-uCold*.6);
  // violet spill from the fourth pole
  { vec2 q=p-uPoles[3].xy; c+=vec3(.52,.22,.95)*uGlow*exp(-length(q*vec2(1.,.55))*.085)*.62*uPoles[3].z; }
  c=mix(c,skyColor(vec2(vUv.x,uHorizon-.006)),far*.86);
  o=vec4(c,1.);
}`;

const TEX_VS = `#version 300 es
in vec2 aPos; out vec2 vUv; uniform vec4 uRect; void main(){ vUv=aPos*.5+.5; vUv.y=1.-vUv.y; vec2 s=mix(uRect.xy,uRect.zw,vUv); gl_Position=vec4(s.x*2.-1.,1.-s.y*2.,0.,1.); }`; // uRect: left, top, right, bottom on screen
const TEX_FS = `#version 300 es
precision highp float; in vec2 vUv; out vec4 o; uniform sampler2D uTex; uniform vec4 uTint; void main(){ vec4 t=texture(uTex,vUv); o=vec4(mix(t.rgb,uTint.rgb*t.a,uTint.a),t.a); }`;

const PROJECT = `
uniform float uFocal,uAspect,uHorizon,uCamX,uCamY;
vec4 project(vec3 p){ float fx=.5+(p.x-uCamX)/p.z*uFocal/uAspect, fy=uHorizon-(p.y-uCamY)/p.z*uFocal; return vec4((fx*2.-1.)*p.z,(1.-2.*fy)*p.z,(p.z-10.)/300.*p.z,p.z); }`;

const CLOTH_VS = `#version 300 es
in vec3 aPos,aNormal; in vec2 aUv; out vec3 vN; out vec2 vUv; out float vZ,vY; ${PROJECT}
void main(){ vN=aNormal; vUv=aUv; vZ=aPos.z; vY=aPos.y; gl_Position=project(aPos); }`;
const CLOTH_FS = `#version 300 es
precision highp float; in vec3 vN; in vec2 vUv; in float vZ,vY; out vec4 o; uniform sampler2D uTex; uniform vec3 uSun3; uniform float uCold,uEmber,uHaze,uShade; uniform vec3 uHazeColor;
void main(){
  vec4 t=texture(uTex,vUv); if(t.a<.04) discard; vec3 a=pow(t.rgb/t.a,vec3(2.2));
  vec3 n=normalize(vN); if(n.z>0.) n=-n;                      // toward the viewer
  n=normalize(n*vec3(1.55,1.55,1.));                         // folds read deeper than the mesh is
  float through=max(dot(-n,uSun3),0.), side=max(dot(n,normalize(vec3(uSun3.x*2.4,.35,-.25))),0.);
  float lum=dot(a,vec3(.3,.6,.1)), thick=mix(1.,.62,smoothstep(.06,.0,vUv.x)); // the hem is doubled
  vec3 sky=mix(vec3(.42,.36,.30),vec3(.30,.42,.47),n.y*.5+.5);
  vec3 sun=mix(vec3(1.,.80,.56),vec3(.40,.44,.46),uCold);
  vec3 c=a*sky*.5;
  c+=pow(a,vec3(1.2))*sun*pow(through,4.2)*1.75*thick*(1.-uCold*.62);
  c+=a*sun*side*.8*(1.-uCold*.6);
  c*=mix(1.,smoothstep(.30,.98,-n.z),.72);                    // turned folds fall into shade
  c+=sun*pow(1.-abs(n.z),3.)*.045*(1.-uCold);
  c*=uShade;
  c+=vec3(.46,.13,.95)*uEmber*(1.-smoothstep(.0,.9,t.a))*1.4+vec3(.40,.12,.80)*uEmber*(.10+lum);
  c=pow(c,vec3(1./2.2)); c=mix(c,uHazeColor,uHaze);
  o=vec4(c*t.a,t.a);
}`;

// poles, cables and footings: flat strips shaded as cylinders. aAcross runs -1..1 over the width.
const POLE_VS = `#version 300 es
in vec3 aPos; in float aAcross; in vec4 aColor; out float vA,vY; out vec4 vC; ${PROJECT}
void main(){ vA=aAcross; vC=aColor; vY=aPos.y; gl_Position=project(aPos); }`;
const POLE_FS = `#version 300 es
precision highp float; in float vA,vY; in vec4 vC; out vec4 o; uniform float uHaze,uSide,uGlow,uTime,uCold; uniform vec3 uHazeColor;
void main(){
  float round=sqrt(max(0.,1.-vA*vA)), rim=smoothstep(.30,1.,vA*uSide)*(1.-uCold*.75);
  vec3 c=vC.rgb*(.34+.5*round)+vec3(1.,.62,.30)*rim*.62;
  float run=.55+.45*sin(vY*1.35-uTime*5.)*sin(vY*.31+uTime*1.7);
  c+=mix(vec3(.50,.18,.95),vec3(.92,.78,1.),smoothstep(.5,.0,abs(vA)))*uGlow*(.35+.65*run);
  c=mix(c,uHazeColor,uHaze*(1.-uGlow*.6)); o=vec4(c*vC.a,vC.a);
}`;

const OVER_FS = `#version 300 es
precision highp float; in vec2 vUv; out vec4 o; uniform float uTime,uGlow,uFront; uniform vec2 uGlowPos; ${NOISE} ${SKY_COLOR}
void main(){
  // ground haze that drifts along the horizon, then a slow vignette. Premultiplied output.
  float d=(vUv.y-uHorizon), x=vUv.x*uAspect;
  float lay=exp(-abs(d-.004)*34.)*(.45+.55*fbm(vec2(x*2.1-uTime*.02,d*24.)))+exp(-abs(d)*150.)*.55;
  float near=exp(-pow((vUv.x-uSun.x)*uAspect,2.)*1.6);
  vec3 h=mix(vec3(.55,.42,.33),vec3(1.,.72,.42),near); h=mix(h,vec3(.24,.28,.285),uCold);
  float a=clamp(lay*mix(.46,.72,near)*(1.-uCold*.35),0.,.9);
  if(uFront<.5){ o=vec4(h*a,a); return; }
  a=exp(-abs(d-.03)*16.)*.10*near*(1.-uCold); h=vec3(1.,.66,.36); // a breath of light in front of everything
  vec2 g=vec2((vUv.x-uGlowPos.x)*uAspect,(vUv.y-uGlowPos.y)*.62); float v=uGlow*(exp(-length(g)*8.)*.34+exp(-abs(g.x)*46.)*smoothstep(.36,.0,abs(g.y))*.26);
  vec2 q=vUv-.5; float vig=smoothstep(.42,.98,length(q*vec2(1.,1.08)))*.62;
  vec3 c=h*a+vec3(.58,.26,1.)*v; float k=a; c*=1.-vig; k=k+(1.-k)*vig;
  o=vec4(c,k*(1.-v*.2));
}`;
const MOTE_VS = `#version 300 es
in vec4 aPos; out float vA; uniform float uSize; ${PROJECT} void main(){ vA=aPos.w; gl_Position=project(aPos.xyz); gl_PointSize=clamp(uSize/aPos.z,1.,9.); }`;
const MOTE_FS = `#version 300 es
precision highp float; in float vA; out vec4 o; uniform float uCold; void main(){ float r=length(gl_PointCoord-.5)*2., a=smoothstep(1.,.1,r)*vA; o=vec4(mix(vec3(1.,.78,.5),vec3(.6,.66,.68),uCold)*a,a*.3); }`;

// ---------------------------------------------------------------- cloth
/** A sheet of points joined by lengths (Verlet). Pinned along the pole, pushed by a wind with travelling gusts. */
class Cloth {
  constructor({ w, h, nx, ny, pin, wind = 1, gravity = 5.2, floor = false, seed = 0 }) {
    Object.assign(this, { w, h, nx, ny, wind, gravity, floor, seed });
    const n = (nx + 1) * (ny + 1);
    this.n = n; this.p = new Float32Array(n * 3); this.q = new Float32Array(n * 3); this.normal = new Float32Array(n * 3);
    this.fixed = new Float32Array(n).fill(-1); this.time = seed * 10;
    const uv = new Float32Array(n * 2), idx = [], links = [];
    const id = (i, j) => j * (nx + 1) + i, dx = w / nx, dy = h / ny;
    for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) {
      const k = id(i, j), a = pin(0, j / ny), z = a[2] + 0.35 * Math.sin(i * 0.7 + j * 0.2);
      this.p.set([a[0] + i * dx * 0.96, a[1], z], k * 3);
      if (floor) this.p.set([a[0] + i * dx * 0.55, a[1] - i * dy * 0.5, z + i * 0.05], k * 3);
      uv.set([i / nx, j / ny], k * 2);
      if (i === 0 && pin(0, j / ny)[3] !== false) this.fixed[k] = 1;
      if (i < nx) links.push([k, id(i + 1, j), dx, 1]);
      if (j < ny) links.push([k, id(i, j + 1), dy, 1]);
      if (i < nx && j < ny) {
        const diag = Math.hypot(dx, dy); links.push([k, id(i + 1, j + 1), diag, 0.6], [id(i + 1, j), id(i, j + 1), diag, 0.6]);
        idx.push(k, id(i + 1, j), id(i, j + 1), id(i + 1, j), id(i + 1, j + 1), id(i, j + 1));
      }
      if (i < nx - 1) links.push([k, id(i + 2, j), dx * 2, 0.22]);
      if (j < ny - 1) links.push([k, id(i, j + 2), dy * 2, 0.22]);
    }
    this.q.set(this.p); this.home = this.p.slice(); this.uv = uv; this.index = new Uint16Array(idx);
    this.la = new Uint16Array(links.map(l => l[0])); this.lb = new Uint16Array(links.map(l => l[1]));
    this.len = new Float32Array(links.map(l => l[2])); this.stiff = new Float32Array(links.map(l => l[3]));
  }
  step(dt) {
    const { p, q, normal, fixed, n, seed } = this, t = (this.time += dt), dt2 = dt * dt;
    this.computeNormals();
    const gust = this.wind * (1 + 0.24 * Math.sin(t * 0.43 + seed) + 0.14 * Math.sin(t * 1.07 + seed * 2.3));
    for (let k = 0, i = 0; k < n; k++, i += 3) {
      if (fixed[k] > 0) continue;
      const x = p[i], y = p[i + 1], vx = (x - q[i]) / dt, vy = (y - q[i + 1]) / dt, vz = (p[i + 2] - q[i + 2]) / dt;
      const wx = 15 * gust, wy = (1.9 * Math.sin(x * 0.23 - t * 1.9 + seed * 3) + 1.5) * gust;
      const wz = (8.6 * Math.sin(x * 0.62 - t * 3.1 + y * 0.2 + seed) + 5.2 * Math.sin(x * 1.13 - t * 5.2 - y * 0.24 + seed * 1.7) + 1.4 * Math.sin(t * 0.31 + seed)) * gust;
      const rx = wx - vx, ry = wy - vy, rz = wz - vz, nx = normal[i], ny = normal[i + 1], nz = normal[i + 2];
      const push = (rx * nx + ry * ny + rz * nz) * 1.7;
      const ax = push * nx + rx * 0.13, ay = push * ny + ry * 0.13 - this.gravity, az = push * nz + rz * 0.13;
      const damp = 0.992;
      const px = x + (x - q[i]) * damp + ax * dt2, py = y + (y - q[i + 1]) * damp + ay * dt2, pz = p[i + 2] + (p[i + 2] - q[i + 2]) * damp + az * dt2;
      q[i] = x; q[i + 1] = y; q[i + 2] = p[i + 2]; p[i] = px; p[i + 1] = py; p[i + 2] = pz;
    }
    const { la, lb, len, stiff, home } = this;
    for (let it = 0; it < 6; it++) {
      for (let l = 0; l < la.length; l++) {
        const a = la[l] * 3, b = lb[l] * 3, dx = p[b] - p[a], dy = p[b + 1] - p[a + 1], dz = p[b + 2] - p[a + 2], d = Math.hypot(dx, dy, dz) || 1e-4;
        if (stiff[l] < 0.3 && d > len[l]) continue; // bend links only push
        const k = (d - len[l]) / d * 0.5 * stiff[l], fa = fixed[la[l]] > 0 ? 0 : 1, fb = fixed[lb[l]] > 0 ? 0 : 1, s = fa + fb === 1 ? 2 : 1;
        p[a] += dx * k * fa * s; p[a + 1] += dy * k * fa * s; p[a + 2] += dz * k * fa * s;
        p[b] -= dx * k * fb * s; p[b + 1] -= dy * k * fb * s; p[b + 2] -= dz * k * fb * s;
      }
      if (this.floor) for (let i = 0; i < p.length; i += 3) if (p[i + 1] < 0.05) { p[i + 1] = 0.05; p[i] = lerp(p[i], q[i], 0.7); p[i + 2] = lerp(p[i + 2], q[i + 2], 0.7); }
    }
    for (let k = 0; k < n; k++) if (fixed[k] > 0) { const i = k * 3; p[i] = q[i] = home[i]; p[i + 1] = q[i + 1] = home[i + 1]; p[i + 2] = q[i + 2] = home[i + 2]; }
  }
  shift(dx, dz) { for (const a of [this.p, this.q, this.home]) for (let i = 0; i < a.length; i += 3) { a[i] += dx; a[i + 2] += dz; } }
  computeNormals() {
    const { p, normal, nx, ny } = this, W = nx + 1;
    for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) {
      const l = (j * W + Math.max(0, i - 1)) * 3, r = (j * W + Math.min(nx, i + 1)) * 3, u = (Math.max(0, j - 1) * W + i) * 3, d = (Math.min(ny, j + 1) * W + i) * 3;
      const ax = p[r] - p[l], ay = p[r + 1] - p[l + 1], az = p[r + 2] - p[l + 2], bx = p[d] - p[u], by = p[d + 1] - p[u + 1], bz = p[d + 2] - p[u + 2];
      const x = ay * bz - az * by, y = az * bx - ax * bz, z = ax * by - ay * bx, m = Math.hypot(x, y, z) || 1, k = (j * W + i) * 3;
      normal[k] = x / m; normal[k + 1] = y / m; normal[k + 2] = z / m;
    }
  }
}

// ---------------------------------------------------------------- painted layers
function seeded(s) { return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; }; }
function canvas(w, h) { const c = document.createElement('canvas'); c.width = Math.max(2, Math.round(w)); c.height = Math.max(2, Math.round(h)); return c; }

/** One range of stepped mesas. list: [centre x, width, height] in fractions of the canvas. sun: x of the light. */
function paintMesas(w, h, { list, dark, haze, lit, seed, sun }) {
  const c = canvas(w, h), g = c.getContext('2d'), rnd = seeded(seed);
  for (const [cx, cw, ch] of list) {
    const x0 = (cx - cw / 2) * w, W = cw * w, H = ch * h, base = h, P = [];
    const jag = a => (rnd() - 0.5) * a;
    // talus, cliff, ledge, upper cliff, flat top, and the same down the other side with other proportions
    const L1 = 0.13 + rnd() * 0.05, L2 = L1 + 0.05, L3 = L2 + 0.06 + rnd() * 0.08, R1 = 0.87 - rnd() * 0.05, R2 = R1 - 0.05, R3 = R2 - 0.05 - rnd() * 0.12, ledge = 0.55 + rnd() * 0.14;
    P.push([0, 0], [L1 * 0.55, 0.13], [L1, 0.3 + jag(0.04)], [L1 + 0.02, 0.44], [L2, ledge], [L3 - 0.012, ledge + 0.02], [L3, ledge + 0.1], [L3 + 0.018, 0.93]);
    for (let i = 0; i <= 9; i++) P.push([lerp(L3 + 0.03, R3 - 0.03, i / 9), 0.965 + jag(0.045)]);
    P.push([R3 - 0.015, 0.92], [R3, ledge + 0.12], [R3 + 0.015, ledge + 0.03], [R2, ledge - 0.01], [R1 - 0.018, 0.42], [R1, 0.28 + jag(0.04)], [lerp(R1, 1, 0.45), 0.12], [1, 0]);
    g.save(); g.beginPath(); P.forEach(([x, y], i) => g[i ? 'lineTo' : 'moveTo'](x0 + x * W, base - y * H)); g.closePath(); g.clip();
    const v = g.createLinearGradient(0, base - H, 0, base); v.addColorStop(0, dark); v.addColorStop(1, haze); g.fillStyle = v; g.fillRect(x0, 0, W, h);
    // strata: uneven tonal bands, not ruled lines
    for (let y = 0.1; y < 1;) { const t = 0.02 + rnd() * 0.06, y0 = base - y * H, y1 = base - (y + t) * H; g.fillStyle = rnd() < 0.55 ? `rgba(0,0,0,${0.05 + rnd() * 0.1})` : `rgba(255,214,170,${0.02 + rnd() * 0.05})`; g.beginPath(); g.moveTo(x0, y0); for (let i = 1; i <= 18; i++) g.lineTo(x0 + W * i / 18, y0 + jag(H * 0.016)); for (let i = 18; i >= 0; i--) g.lineTo(x0 + W * i / 18, y1 + jag(H * 0.02)); g.closePath(); g.fill(); y += t + rnd() * 0.07; }
    // gullies down the cliffs
    for (let i = 0; i < 26; i++) { const x = x0 + (0.12 + rnd() * 0.76) * W, top = base - (0.5 + rnd() * 0.46) * H; g.strokeStyle = `rgba(0,0,0,${0.06 + rnd() * 0.13})`; g.lineWidth = 1 + rnd() * W * 0.008; g.beginPath(); g.moveTo(x, top); g.lineTo(x + jag(W * 0.012), top + (0.12 + rnd() * 0.22) * H); g.stroke(); }
    // the side that looks at the sun
    const right = cx < sun, span = W * 0.2, e0 = right ? x0 + R1 * W : x0 + L1 * W, s = g.createLinearGradient(e0, 0, e0 + (right ? -span : span), 0); s.addColorStop(0, lit); s.addColorStop(1, lit.replace(/[\d.]+\)$/, '0)')); g.fillStyle = s; g.fillRect(x0, 0, W, h);
    g.restore();
  }
  return c;
}

/** The people and machines at the foot of a pole, as back-lit shapes. 34 px per metre, ground at the bottom edge. */
const FIG = { w: 30, h: 9, k: 34 };
function paintFigures(kind, side, accent) {
  const { w, h, k } = FIG, shape = canvas(w * k, h * k), g = shape.getContext('2d'), rnd = seeded(kind.length * 977 + 5);
  g.translate(w * k / 2, h * k); g.scale(k, -k); // metres, y up, pole at x = 0
  const poly = (pts, tone = 0) => { g.fillStyle = `rgb(${18 + tone},${21 + tone},${20 + tone})`; g.beginPath(); pts.forEach(([x, y], i) => g[i ? 'lineTo' : 'moveTo'](x, y)); g.closePath(); g.fill(); };
  const disc = (x, y, r, tone = 0) => { g.fillStyle = `rgb(${18 + tone},${21 + tone},${20 + tone})`; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); };
  const bar = (x0, y0, x1, y1, t, tone = 0) => { g.strokeStyle = `rgb(${18 + tone},${21 + tone},${20 + tone})`; g.lineWidth = t; g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke(); };
  const soldier = (x, { s = 1, gear = 'rifle', face = 1 } = {}) => {
    const y = v => v * s, X = v => x + v * s * face;
    poly([[X(-0.27), 0], [X(-0.23), y(0.5)], [X(-0.2), y(0.95)], [X(0.01), y(0.95)], [X(-0.04), y(0.46)], [X(-0.08), 0]]); poly([[X(0.02), 0], [X(0.03), y(0.5)], [X(0), y(0.95)], [X(0.2), y(0.95)], [X(0.19), y(0.46)], [X(0.21), 0]]);
    poly([[X(-0.27), y(0.58)], [X(-0.22), y(1.05)], [X(-0.29), y(1.4)], [X(-0.12), y(1.53)], [X(0.12), y(1.53)], [X(0.28), y(1.41)], [X(0.21), y(1.05)], [X(0.27), y(0.6)]], 5); // belted coat
    disc(X(0.01), y(1.66), 0.115 * s, 3); poly([[X(-0.17), y(1.68)], [X(-0.12), y(1.82)], [X(0.08), y(1.84)], [X(0.19), y(1.7)]]); // helmet with a short brim
    if (gear === 'rifle') bar(X(0.3), y(0.5), X(0.16), y(2.0), 0.07 * s);
    if (gear === 'pike') { bar(X(0.36), 0, X(0.36), y(3.5), 0.055 * s); g.fillStyle = accent; g.fillRect(X(0.36), y(2.95), 0.85 * face, y(0.46)); }
    if (gear === 'shield') poly([[X(0.12), 0.05], [X(0.12), y(1.4)], [X(0.62), y(1.4)], [X(0.62), 0.05]], 12);
  };
  const wheel = (x, r) => { disc(x, r, r); disc(x, r, r * 0.55, 16); disc(x, r, r * 0.2); };
  if (kind === 'solmark') {
    for (const [x, f] of [[-8.6, 1], [6.8, 1]]) { // low tilled-plate tanks
      poly([[x - 3.6, 0.55], [x - 4.0, 1.25], [x - 3.3, 1.85], [x + 2.9, 1.85], [x + 4.1, 1.15], [x + 3.5, 0.55]], 6); poly([[x - 3.4, 0], [x - 4, 0.6], [x - 3.4, 1.05], [x + 3.3, 1.05], [x + 3.9, 0.6], [x + 3.2, 0]]);
      for (let i = -3; i <= 3; i++) disc(x + i * 0.98, 0.46, 0.4, 14);
      poly([[x - 1.9, 1.85], [x - 1.5, 2.75], [x + 0.9, 2.85], [x + 1.7, 1.85]], 9); bar(x + 1.1, 2.4, x + 5.2, 2.72, 0.26); bar(x + 4.7, 2.68, x + 5.3, 2.73, 0.4); bar(x - 1.4, 2.7, x - 1.9, 5.2, 0.05); poly([[x - 3.2, 1.85], [x - 3.2, 2.5], [x - 2.2, 2.5], [x - 2.0, 1.85]], 12); bar(x - 3.6, 1.42, x + 3.3, 1.42, 0.05, 40); g.fillStyle = accent; g.fillRect(x - 1.9, 4.6, 1.0, 0.5); g.fillRect(x + 0.1, 2.28, 0.72, 0.13);
    }
    for (const x of [-3.1, -2.2, -1.3, 1.5, 2.4]) soldier(x, { gear: x === -1.3 ? 'pike' : 'rifle', s: 0.96 + rnd() * 0.1 });
    for (const x of [11.8, 12.7, 13.5]) soldier(x, { s: 0.95 + rnd() * 0.1 });
  } else if (kind === 'varn') {
    const x = 7.2; // a siege walker on four piers
    for (const d of [-3.1, -1.5, 1.7, 3.2]) { poly([[x + d - 0.75, 0], [x + d - 0.55, 1.1], [x + d - 0.4, 2.8], [x + d + 0.5, 2.8], [x + d + 0.55, 1.1], [x + d + 0.75, 0]], d < 0 ? 0 : 7); }
    poly([[x - 4.3, 2.4], [x - 4.5, 4.4], [x - 3.2, 5.2], [x + 3.4, 5.2], [x + 4.6, 4.2], [x + 4.3, 2.4]], 6); poly([[x - 2.3, 5.2], [x - 2.3, 6.7], [x - 1.6, 7.1], [x + 1.5, 7.1], [x + 2.2, 6.4], [x + 2.2, 5.2]], 10); bar(x - 2, 6.1, x - 7.6, 6.5, 0.46); bar(x - 7.0, 6.45, x - 7.9, 6.52, 0.72);
    bar(x + 1.2, 7, x + 1.2, 8.6, 0.09); g.fillStyle = accent; g.fillRect(x + 1.2, 7.8, 1.2, 0.7); g.fillRect(x - 1.7, 6.2, 1.5, 0.16); bar(x - 4.1, 4.1, x + 4.2, 4.1, 0.06, 40); for (let i = -3; i <= 3; i++) disc(x + i * 1.15, 3.1, 0.13, 40);
    for (let i = 0; i < 7; i++) soldier(-9.4 + i * 1.06, { gear: i === 3 ? 'pike' : 'shield', s: 1.02 });
    for (const q of [13.1, 14]) soldier(q, { s: 1.04 });
  } else if (kind === 'tidewright') {
    const x = 6.6; // a ship with wheels under it
    wheel(x - 3.6, 1.35); wheel(x - 0.4, 1.35); wheel(x + 2.8, 1.35);
    poly([[x - 5.4, 2.0], [x - 5.9, 3.7], [x - 1.4, 3.35], [x + 3.4, 3.5], [x + 6.6, 4.5], [x + 4.7, 1.9]], 7); poly([[x - 3.6, 3.4], [x - 3.2, 4.9], [x + 0.6, 4.9], [x + 1.4, 3.4]], 12); bar(x - 1.4, 4.8, x - 1.0, 8.4, 0.12); bar(x - 2.4, 6.6, x + 0.2, 6.9, 0.09); poly([[x - 2.1, 7.4], [x - 0.9, 8.3], [x + 0.1, 7.6], [x - 1, 7.5]], 14); bar(x + 1.3, 3.9, x + 5.2, 4.9, 0.17);
    g.fillStyle = accent; g.fillRect(x - 3.1, 4.05, 2.4, 0.22);
    for (const q of [-4.8, -3.9, -2.6, -1.6, 1.4]) soldier(q, { gear: q === -2.6 ? 'pike' : 'rifle', face: q < -3 ? -1 : 1 });
  } else { // nobody goes near the fourth pole, except this one
    soldier(-5.6, { gear: '', s: 0.98 });
  }
  // rim light: the same shape in warm light, shifted toward the sun and kept only outside the dark one
  const out = canvas(w * k, h * k), o = out.getContext('2d');
  o.drawImage(shape, side * 2.2, -1.6); o.globalCompositeOperation = 'source-in'; o.fillStyle = '#ffb870'; o.fillRect(0, 0, out.width, out.height); o.globalCompositeOperation = 'source-over'; o.drawImage(shape, 0, 0);
  // boots and wheels sink into dust
  o.globalCompositeOperation = 'source-atop'; const d = o.createLinearGradient(0, h * k, 0, h * k - 1.7 * k); d.addColorStop(0, 'rgba(120,92,66,.4)'); d.addColorStop(1, 'rgba(150,112,78,0)'); o.fillStyle = d; o.fillRect(0, 0, out.width, out.height);
  return out;
}

/** Salt drifted over the fallen banner (defeat). */
function paintDrift(w, h) {
  const c = canvas(w, h), g = c.getContext('2d'), rnd = seeded(77);
  for (const [amp, base, top, low] of [[0.5, 0.46, '#6f6a60', '#37342f'], [0.38, 0.66, '#857d6f', '#403c36']]) {
    const y = x => base * h - amp * h * (0.5 * Math.exp(-(((x - 0.36) / 0.13) ** 2)) + 0.62 * Math.exp(-(((x - 0.62) / 0.17) ** 2)) + 0.3 * Math.exp(-(((x - 0.82) / 0.09) ** 2))) * (0.8 + 0.2 * Math.sin(x * 31 + base * 9)) + (Math.abs(x - 0.55) ** 3) * h * 2.2;
    g.beginPath(); g.moveTo(0, h); for (let i = 0; i <= 120; i++) g.lineTo(i / 120 * w, y(i / 120) + (rnd() - 0.5) * 2.5); g.lineTo(w, h); g.closePath();
    const f = g.createLinearGradient(0, 0, 0, h); f.addColorStop(0, top); f.addColorStop(1, low); g.fillStyle = f; g.fill(); g.strokeStyle = 'rgba(255,214,168,.34)'; g.lineWidth = 1.4; g.stroke();
    for (let i = 0; i < 26; i++) { const x = 0.1 + rnd() * 0.8, yy = y(x) + 6 + rnd() * h * 0.3, l = (0.03 + rnd() * 0.08) * w; g.strokeStyle = `rgba(20,18,15,${0.05 + rnd() * 0.12})`; g.lineWidth = 2 + rnd() * 6; g.beginPath(); g.moveTo(x * w - l, yy + 5); g.quadraticCurveTo(x * w, yy - 7, x * w + l, yy + 6); g.stroke(); }
    for (let i = 0; i < 420; i++) { const x = rnd(), yy = y(x) + 2 + rnd() ** 2 * h * 0.32, s = 0.8 + rnd() * 2.4; g.fillStyle = `rgba(232,226,208,${0.05 + rnd() * 0.2})`; g.beginPath(); g.moveTo(x * w, yy); g.lineTo(x * w + s, yy - s * 0.9); g.lineTo(x * w + s * 1.5, yy + s * 0.2); g.closePath(); g.fill(); }
  }
  // fade the lower edge and the ends into the flat
  g.globalCompositeOperation = 'destination-in'; let m = g.createLinearGradient(0, 0, 0, h); m.addColorStop(0.5, '#000'); m.addColorStop(1, 'transparent'); g.fillStyle = m; g.fillRect(0, 0, w, h);
  m = g.createLinearGradient(0, 0, w, 0); m.addColorStop(0, 'transparent'); m.addColorStop(0.2, '#000'); m.addColorStop(0.8, '#000'); m.addColorStop(1, 'transparent'); g.fillStyle = m; g.fillRect(0, 0, w, h);
  return c;
}

/** Draws a banner SVG to a canvas. tear: rips it apart for the defeat scene. crop: keeps only a burnt scrap. */
function bannerCanvas(faction, { tear = false, crop = false } = {}) {
  return new Promise(done => {
    const W = 777, H = 1024, img = new Image(), c = canvas(W, H);
    img.onload = () => {
      const g = c.getContext('2d'), rnd = seeded(5150);
      if (crop) g.drawImage(img, -W * 0.05, -H * 0.18, W * 2.1, H * 2.1); else g.drawImage(img, 0, 0, W, H);
      const rip = pts => { g.beginPath(); pts.forEach(([x, y], i) => g[i ? 'lineTo' : 'moveTo'](x * W, y * H)); g.closePath(); g.fill(); };
      const wedge = (x0, y0, x1, y1, open) => { const a = [], b = []; for (let i = 0; i <= 14; i++) { const t = i / 14, w = open * (1 - t) * (0.75 + rnd() * 0.5), jx = (rnd() - 0.5) * 0.02; a.push([lerp(x0, x1, t) + jx, lerp(y0, y1, t) - w]); b.unshift([lerp(x0, x1, t) + jx, lerp(y0, y1, t) + w]); } rip([...a, ...b]); };
      g.globalCompositeOperation = 'destination-out'; g.fillStyle = '#000';
      if (tear) { wedge(1.02, 0.2, 0.4, 0.3, 0.05); wedge(1.02, 0.55, 0.24, 0.6, 0.075); wedge(0.6, 1.04, 0.52, 0.66, 0.05); wedge(1.02, 0.86, 0.72, 0.8, 0.09); for (const [x, y, r] of [[0.3, 0.42, 0.035], [0.72, 0.42, 0.05], [0.36, 0.8, 0.045]]) rip(Array.from({ length: 12 }, (_, i) => { const a = i / 12 * 6.283, q = r * (0.6 + rnd() * 0.7); return [x + Math.cos(a) * q, y + Math.sin(a) * q * 0.75]; })); }
      if (crop) { const e = [[0, 1.01], [0, 0.86]]; for (let i = 0; i <= 26; i++) { const t = i / 26; e.push([t * 1.01, 0.8 - t * 0.42 + (rnd() - 0.5) * 0.16]); } e.push([1.01, 1.01]); rip(e); wedge(1.02, 0.18, 0.55, 0.26, 0.05); }
      if (tear || crop) { g.globalCompositeOperation = 'source-atop'; g.fillStyle = crop ? 'rgba(4,2,8,.42)' : 'rgba(34,28,22,.34)'; g.fillRect(0, 0, W, H); }
      if (tear) { const m = g.createLinearGradient(0, H * 0.45, 0, H); m.addColorStop(0, 'rgba(190,184,166,0)'); m.addColorStop(1, 'rgba(190,184,166,.45)'); g.fillStyle = m; g.fillRect(0, 0, W, H); }
      done(c);
    };
    img.onerror = () => done(c);
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(bannerSVG(faction, { w: W, h: H, flat: true }));
  });
}

// ---------------------------------------------------------------- the scene
export class KeyArt {
  constructor(host, lead = 'solmark') {
    this.lead = lead; this.order = [lead, ...['solmark', 'varn', 'tidewright'].filter(f => f !== lead), 'scrap'];
    this.host = host; this.mood = 'title'; this.running = false; this.disposed = false; this.ready = false;
    this.canvas = document.createElement('canvas'); this.canvas.className = 'ka-canvas'; this.canvas.setAttribute('aria-hidden', 'true');
    host.appendChild(this.canvas);
    this.still = reducedMotion();
    this.time = 0; this.last = 0; this.mouse = { x: 0, y: 0, tx: 0, ty: 0 };
    this.flick = 0; this.answer = 0; this.nextFlick = 4.5; this.flickAt = -99; this.flickPos = [0.8, 0.13]; this.specks = 0;
    this.onMove = e => { if (e.pointerType !== 'touch') { this.mouse.tx = e.clientX / innerWidth * 2 - 1; this.mouse.ty = e.clientY / innerHeight * 2 - 1; } };
    this.onHide = () => { if (document.hidden) this.pause(); else if (this.running) this.resume(); };
    this.loop = this.loop.bind(this);
    this.observer = typeof ResizeObserver === 'function' ? new ResizeObserver(() => { clearTimeout(this.sizing); this.sizing = setTimeout(() => this.resize(), 150); }) : null; // once the window rests: a new layout is work
    this.observer?.observe(host);
    this.gl = this.canvas.getContext('webgl2', { antialias: true, alpha: false, powerPreference: 'low-power' });
    if (this.gl) { try { this.initGL(); } catch (e) { console.warn('Title scene falls back to a still picture:', e.message); this.gl = null; } }
    if (!this.gl) { const c = this.canvas.cloneNode(); this.canvas.replaceWith(c); this.canvas = c; }
    this.canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); this.lost = true; this.pause(); });
    this.load();
  }

  async load() {
    const keys = ['solmark', 'varn', 'tidewright'];
    this.art = Object.fromEntries((await Promise.all([...keys.map(f => bannerCanvas(f)), bannerCanvas('forsworn', { crop: true }), bannerCanvas(this.lead, { tear: true })])).map((c, i) => [[...keys, 'scrap', 'torn'][i], c]));
    if (this.disposed) return;
    this.ready = true; this.resize(true); this.host.classList.add('ready');
  }

  // ---- public
  setMood(mood) { if (mood === this.mood) return; this.mood = mood; this.specks = 0; if (this.ready) { this.build(); this.draw(); } }
  start() { if (this.disposed) return; this.still = reducedMotion(); if (!this.running) { this.running = true; addEventListener('pointermove', this.onMove, { passive: true }); document.addEventListener('visibilitychange', this.onHide); } this.resize(); this.resume(); }
  stop() { this.running = false; removeEventListener('pointermove', this.onMove); document.removeEventListener('visibilitychange', this.onHide); this.pause(); }
  dispose() { this.stop(); this.disposed = true; clearTimeout(this.sizing); this.observer?.disconnect(); this.gl?.getExtension('WEBGL_lose_context')?.loseContext(); this.gl = null; this.canvas.remove(); }

  resume() { if (this.raf || this.lost || !this.gl) return; this.last = performance.now(); if (this.still) { this.draw(); return; } this.raf = requestAnimationFrame(this.loop); }
  pause() { cancelAnimationFrame(this.raf); this.raf = 0; }

  loop(now) {
    this.raf = requestAnimationFrame(this.loop);
    if (now - this.last < 1000 / FPS - 2) return;
    const dt = Math.min(0.1, (now - this.last) / 1000); this.last = now;
    if (!this.ready) return;
    this.advance(dt); this.draw();
  }

  resize(force = false) {
    if (this.disposed) return;
    const r = this.host.getBoundingClientRect(), W = Math.max(1, r.width), H = Math.max(1, r.height);
    const scale = Math.min(globalThis.devicePixelRatio || 1, 1.5, Math.sqrt(2.6e6 / (W * H))), w = Math.max(2, Math.round(W * scale)), h = Math.max(2, Math.round(H * scale));
    if (!force && w === this.canvas.width && h === this.canvas.height) return;
    this.canvas.width = w; this.canvas.height = h;
    if (!this.ready) return;
    this.build(); this.draw();
  }

  // ---- set-up
  initGL() {
    // hand every program to the driver first and only then ask how it went: asking makes it finish them one at a time
    const gl = this.gl, SOURCES = { sky: [FULL_VS, SKY_FS], ground: [FULL_VS, GROUND_FS], tex: [TEX_VS, TEX_FS], cloth: [CLOTH_VS, CLOTH_FS], pole: [POLE_VS, POLE_FS], over: [FULL_VS, OVER_FS], mote: [MOTE_VS, MOTE_FS] };
    const begun = Object.entries(SOURCES).map(([name, src]) => {
      const p = gl.createProgram();
      const shaders = src.map((text, i) => { const s = gl.createShader(i ? gl.FRAGMENT_SHADER : gl.VERTEX_SHADER); gl.shaderSource(s, text); gl.compileShader(s); gl.attachShader(p, s); return s; });
      gl.linkProgram(p); return { name, p, shaders };
    });
    const finish = ({ p, shaders }) => {
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(shaders.map(s => gl.getShaderInfoLog(s)).join(' ') || gl.getProgramInfoLog(p) || 'link');
      const u = {}, a = {};
      for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) { const n = gl.getActiveUniform(p, i).name.replace('[0]', ''); u[n] = gl.getUniformLocation(p, n); }
      for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_ATTRIBUTES); i++) { const n = gl.getActiveAttrib(p, i).name; a[n] = gl.getAttribLocation(p, n); }
      return { p, u, a };
    };
    this.prog = Object.fromEntries(begun.map(b => [b.name, finish(b)]));
    this.quad = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, this.quad); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); // everything is premultiplied
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
  }
  texture(source, old) {
    const gl = this.gl, t = old || gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source); gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    return t;
  }

  /** Lays the scene out for the current canvas shape and mood. */
  build() {
    const aspect = this.canvas.width / this.canvas.height, f = { ...frameFor(aspect) }, defeat = this.mood === 'defeat';
    if (defeat) { f.horizon = aspect < 0.8 ? 0.42 : 0.6; f.camY = 3.1; f.sun = aspect < 0.8 ? 0.7 : 0.72; }
    if (this.mood === 'victory') { this.answer = 0.62; this.specks = Math.max(this.specks, this.still ? 0.62 : 0.18); if (aspect > 1.3) f.px = [0.485, 0.675, 0.81, 0.935]; } // room for the report on the left
    this.frame = f; this.aspect = aspect; this.cold = defeat ? 1 : 0;
    const depth = b => FOCAL * f.camY / (b - f.horizon), worldX = (sx, z) => (sx - 0.5) * aspect / FOCAL * z;
    const old = this.poles;
    if (defeat) {
      const z = aspect < 0.8 ? 27 : 15.5, x = worldX(aspect < 0.8 ? 0.3 : 0.47, z);
      this.poles = [{ x, z, faction: 'torn', lean: 0.5, height: 9.6 }];
    } else {
      this.poles = f.px.map((sx, i) => { const z = depth(f.base[i]); return { x: worldX(sx, z), z, faction: this.order[i], lean: 0, height: POLE_H }; });
    }
    if (!this.gl) { this.paintStill(); return; }
    const gl = this.gl;
    for (const p of old || []) for (const k of ['vbo', 'nbo', 'ubo', 'ibo', 'strip']) if (p[k]) gl.deleteBuffer(p[k]);
    for (let i = 0; i < 4; i++) gl.disableVertexAttribArray(i); // they still point at those buffers. Every draw switches on what it needs
    this.tex = this.tex || {};
    for (const k of ['solmark', 'varn', 'tidewright', 'scrap', 'torn']) if (!this.tex[k]) this.tex[k] = this.texture(this.art[k]);
    // mesas, repainted because the light side depends on where the sun stands
    const mw = Math.min(2048, Math.max(900, Math.round(this.canvas.width * 1.15))), wide = aspect > 0.8, s = f.sun, scale = wide ? 1 : 1.9;
    const L = (x, w, h) => [x, w * scale, h];
    this.mesas = [
      { shift: 0.006, h: 0.14, src: { seed: 3, sun: s, dark: '#6b5a4a', haze: '#a87e5a', lit: 'rgba(255,196,128,.42)', list: [L(0.3, 0.17, 0.72), L(0.475, 0.12, 0.42), L(0.72, 0.17, 0.62), L(0.9, 0.16, 0.86)] } },
      { shift: 0.013, h: 0.215, src: { seed: 8, sun: s, dark: '#2b2d28', haze: '#6e563f', lit: 'rgba(255,176,104,.4)', list: [L(0.06, 0.34, 0.9), L(0.375, 0.1, 0.36), L(0.82, 0.085, 0.3), L(1.0, 0.17, 0.72)] } },
      { shift: 0.024, h: 0.2, src: { seed: 21, sun: s, dark: '#181e1c', haze: '#4a3f31', lit: 'rgba(255,160,86,.34)', list: [L(0.01, 0.2, 0.62), L(0.225, 0.095, 0.4), L(1.07, 0.12, 0.6)] } },
    ].map((m, i) => { const cold = { dark: ['#2e3434', '#1d2222', '#101413'][i], haze: ['#4f5350', '#3d4140', '#2a2e2c'][i], lit: 'rgba(170,110,70,.22)' }; return { shift: m.shift, h: m.h * (wide ? 1 : 0.62), tex: this.texture(paintMesas(mw, 330, defeat ? { ...m.src, ...cold } : m.src), this.mesas?.[i]?.tex) }; });
    this.poles.forEach((p, i) => this.buildPole(p, i));
    if (!this.motes) { const rnd = seeded(12); this.motes = Array.from({ length: 70 }, () => ({ x: rnd() * 90 - 40, y: rnd() ** 1.6 * 16, z: 16 + rnd() * 60, s: 0.6 + rnd() * 1.4, a: rnd() * 6.28 })); this.moteBuf = gl.createBuffer(); this.moteData = new Float32Array(70 * 4); }
  }

  buildPole(p, i) {
    const gl = this.gl, sun = this.frame.sun, screenX = 0.5 + p.x / p.z * FOCAL / this.aspect, side = screenX < sun ? 1 : -1;
    p.side = side; p.haze = this.mood === 'defeat' ? 0 : clamp((p.z - 40) / 210, 0, 0.3);
    // strips: [x0,y0, x1,y1, half width at each end, colour]
    const v = [], strip = (x0, y0, x1, y1, w0, w1, col, z = p.z) => {
      const l = Math.hypot(x1 - x0, y1 - y0) || 1, nx = (y1 - y0) / l, ny = -(x1 - x0) / l, c = [...col, col[3] === undefined ? 1 : col[3]].slice(0, 4);
      const A = [x0 - nx * w0, y0 - ny * w0, z, -1, ...c], B = [x0 + nx * w0, y0 + ny * w0, z, 1, ...c], C = [x1 - nx * w1, y1 - ny * w1, z, -1, ...c], D = [x1 + nx * w1, y1 + ny * w1, z, 1, ...c];
      v.push(...A, ...B, ...C, ...B, ...D, ...C);
    };
    const wood = [0.34, 0.27, 0.2], iron = [0.2, 0.2, 0.19], copper = [0.62, 0.4, 0.24], burnt = [0.13, 0.115, 0.13], top = [p.x + Math.sin(p.lean) * p.height, Math.cos(p.lean) * p.height];
    const at = k => [lerp(p.x, top[0], k), lerp(0, top[1], k)];
    if (p.lean) { // snapped off, leaning
      strip(...at(0.06), ...at(0.62), 0.24, 0.2, wood); strip(...at(0.62), ...at(1), 0.2, 0.16, wood); strip(...at(1), top[0] + 0.35, top[1] + 0.7, 0.13, 0.02, wood); strip(...at(1), top[0] + 0.1, top[1] + 0.95, 0.07, 0.01, wood); strip(...at(0.3), ...at(0.34), 0.27, 0.27, copper);
    } else {
      const bare = p.faction === 'scrap', col = bare ? burnt : wood;
      for (const [dx, h] of [[-11, 0.64], [11, 0.64], [-7, 0.42], [7, 0.42]]) strip(p.x + dx, 0, p.x, p.height * h, 0.035, 0.03, [0.1, 0.1, 0.09, 0.62], p.z + 0.02);
      strip(p.x, 0, p.x, 1.1, 1.5, 1.2, iron); strip(p.x, 1.1, p.x, 1.7, 0.85, 0.7, copper); strip(p.x, 1.7, p.x, p.height * 0.5, 0.36, 0.29, col); strip(p.x, p.height * 0.5, p.x, p.height, 0.29, 0.2, col);
      strip(p.x, p.height * 0.495, p.x, p.height * 0.515, 0.4, 0.4, iron); strip(p.x, p.height * 0.24, p.x, p.height * 0.25, 0.42, 0.42, iron);
      if (bare) { strip(p.x, p.height, p.x + 0.12, p.height + 0.7, 0.17, 0.03, col); } else { strip(p.x, p.height, p.x, p.height + 0.28, 0.42, 0.42, copper); strip(p.x, p.height + 0.28, p.x, p.height + 1.5, 0.26, 0.01, copper); }
    }
    p.strip = gl.createBuffer(); p.stripCount = v.length / 8; gl.bindBuffer(gl.ARRAY_BUFFER, p.strip); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(v), gl.STATIC_DRAW);
    // cloth. One that already flies moves along with its pole
    const r = 0.24, flying = (this.cloths = this.cloths || {})[p.faction];
    if (flying) { p.cloth = flying.cloth; p.cloth.shift(p.x - flying.x, p.z - flying.z); }
    else if (p.faction === 'scrap') p.cloth = new Cloth({ w: 4.6, h: 5, nx: 9, ny: 10, wind: 0.9, seed: 4.1, pin: (u, t) => [p.x + r, p.height - 0.5 - t * 5, p.z, t < 0.62] });
    else if (p.lean) p.cloth = new Cloth({ w: 7.2, h: 6.4, nx: 18, ny: 16, wind: 0.2, gravity: 8, floor: true, seed: 2, pin: (u, t) => { const k = 0.95 - t * 0.62, [x, y] = at(k); return [x + 0.12, y - 0.1, p.z - 0.2, t < 0.16 || (t > 0.4 && t < 0.52) || t > 0.88]; } });
    else p.cloth = new Cloth({ w: CLOTH_W, h: CLOTH_H, nx: 17, ny: 21, seed: i * 2.7 + 1, pin: (u, t) => [p.x + r, p.height - 0.5 - t * CLOTH_H, p.z] });
    if (!flying) for (let k = 0; k < 420; k++) p.cloth.step(1 / 60); // already flying when the curtain opens
    this.cloths[p.faction] = { cloth: p.cloth, x: p.x, z: p.z };
    p.cloth.computeNormals();
    p.vbo = gl.createBuffer(); p.nbo = gl.createBuffer(); p.ubo = gl.createBuffer(); p.ibo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, p.ubo); gl.bufferData(gl.ARRAY_BUFFER, p.cloth.uv, gl.STATIC_DRAW); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, p.ibo); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, p.cloth.index, gl.STATIC_DRAW);
    this.figures = this.figures || {};
    const key = p.lean ? 'drift' : p.faction + side;
    if (!this.figures[key]) this.figures[key] = this.texture(p.lean ? paintDrift(1200, 300) : paintFigures(p.faction, side, { solmark: '#c98217', varn: '#b23726', tidewright: '#2a74b8' }[p.faction] || '#444'));
    p.figures = this.figures[key];
  }

  // ---- per frame
  advance(dt) {
    this.time += dt; const m = this.mouse, t = this.time, k = 1 - Math.exp(-dt * 2.2);
    m.x += (m.tx - m.x) * k; m.y += (m.ty - m.y) * k;
    for (const p of this.poles) { const n = dt > 0.05 ? 3 : 2; for (let i = 0; i < n; i++) p.cloth.step(Math.min(1 / 60, dt / n)); }
    if (this.mood === 'defeat') return;
    const victory = this.mood === 'victory';
    if (t > this.nextFlick) { this.flickAt = t; this.nextFlick = t + (victory ? 5 : 10) + Math.random() * 7; this.flickPos = [lerp(0.7, 0.97, Math.random()), lerp(0.05, 0.16, Math.random())]; }
    const s = t - this.flickAt, pulse = (a, w) => Math.exp(-(((s - a) / w) ** 2));
    this.flick = s < 2 ? 0.52 * (0.8 * pulse(0.1, 0.05) + 0.45 * pulse(0.28, 0.07) + 1 * pulse(0.52, 0.09) + 0.35 * pulse(0.9, 0.22)) : 0;
    this.answer = s < 4 ? smooth(0.7, 0.95, s) * Math.exp(-Math.max(0, s - 0.95) * 1.5) * (0.82 + 0.18 * Math.sin(s * 37)) : 0;
    if (victory) { this.answer = Math.max(this.answer, 0.62 + 0.14 * Math.sin(t * 1.3)); this.specks = Math.min(1, this.specks + dt / 14); }
  }

  draw() {
    const gl = this.gl; if (!gl || this.lost || !this.ready || !this.poles) return;
    const { prog, frame: f, aspect, time } = this, W = this.canvas.width, H = this.canvas.height;
    const drift = this.still ? 0 : Math.sin(time * 0.11) * 0.45, camX = this.mouse.x * 1.15 + drift, camY = f.camY - this.mouse.y * 0.32, cold = this.cold;
    const sun = [f.sun, f.horizon - (cold ? 0.004 : 0.042)], sun3 = [(f.sun - 0.5) * aspect / FOCAL, 0.2, 1], sl = Math.hypot(...sun3), ground = Math.hypot(sun3[0], 1);
    const hazeColor = cold ? [0.24, 0.28, 0.285] : [0.72, 0.5, 0.34];
    const set = (p, vals) => { gl.useProgram(p.p); for (const k in vals) { const l = p.u[k], v = vals[k]; if (l === undefined) continue; if (typeof v === 'number') gl.uniform1f(l, v); else gl['uniform' + v.length + 'f'](l, ...v); } };
    const base = { uTime: time % 1000, uHorizon: f.horizon, uAspect: aspect, uCold: cold, uSun: sun, uFocal: FOCAL, uCamX: camX, uCamY: camY };
    const quad = p => { gl.bindBuffer(gl.ARRAY_BUFFER, this.quad); gl.enableVertexAttribArray(p.a.aPos); gl.vertexAttribPointer(p.a.aPos, 2, gl.FLOAT, false, 0, 0); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); };
    const last = this.mood === 'defeat' ? null : this.poles[3], glow = last ? this.answer : 0;
    gl.viewport(0, 0, W, H); gl.disable(gl.DEPTH_TEST); gl.depthMask(true); gl.clear(gl.DEPTH_BUFFER_BIT); gl.activeTexture(gl.TEXTURE0);

    set(prog.sky, { ...base, uFlick: this.flick, uFlickPos: this.flickPos, uSpecks: this.specks }); quad(prog.sky);
    const image = (tex, l, t, r, b, tint = [0, 0, 0, 0]) => { gl.bindTexture(gl.TEXTURE_2D, tex); set(prog.tex, { uRect: [l, t, r, b], uTint: tint }); quad(prog.tex); };
    for (const m of this.mesas) { const o = -camX * m.shift; image(m.tex, -0.06 + o, f.horizon - m.h + 0.004, 1.06 + o, f.horizon + 0.004); }

    set(prog.ground, { ...base, uGlow: glow, uSunDir: [sun3[0] / ground, 1 / ground] });
    const poles = new Float32Array(12); this.poles.forEach((p, i) => poles.set([p.x, p.z, 1], i * 3)); gl.uniform3fv(prog.ground.u.uPoles, poles); quad(prog.ground);

    set(prog.over, { ...base, uFront: 0, uGlow: 0, uGlowPos: [0, 0] }); quad(prog.over);

    const sx = (x, z) => 0.5 + (x - camX) / z * FOCAL / aspect, sy = (y, z) => f.horizon - (y - camY) / z * FOCAL;
    for (let i = this.poles.length - 1; i >= 0; i--) {
      const p = this.poles[i], own = p === last ? glow : 0, haze = [...hazeColor, p.haze * 0.9];
      const zf = p.z - 1.2, fig = () => image(p.figures, sx(p.x - FIG.w / 2, zf), sy(FIG.h, zf), sx(p.x + FIG.w / 2, zf), sy(-0.05, zf), haze);
      set(prog.pole, { ...base, uHaze: p.haze, uHazeColor: hazeColor, uSide: p.side, uGlow: own });
      gl.bindBuffer(gl.ARRAY_BUFFER, p.strip); const a = prog.pole.a;
      for (const [loc, n, off] of [[a.aPos, 3, 0], [a.aAcross, 1, 12], [a.aColor, 4, 16]]) { gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, n, gl.FLOAT, false, 32, off); }
      gl.drawArrays(gl.TRIANGLES, 0, p.stripCount);
      this.drawCloth(p, set, { ...base, uSun3: sun3.map(v => v / sl), uHaze: p.haze * 0.8, uHazeColor: hazeColor, uEmber: own, uShade: p === last ? 0.8 : 1 });
      if (p.lean) image(p.figures, sx(p.x - 9, p.z - 1), sy(1.75, p.z - 1), sx(p.x + 14, p.z - 1), sy(-1.7, p.z - 1)); else fig();
    }
    this.drawMotes(set, base, H);
    const top = last ? [sx(last.x, last.z), sy(last.height * 0.72, last.z)] : [0, 0];
    set(prog.over, { ...base, uFront: 1, uGlow: glow, uGlowPos: top }); quad(prog.over);
  }

  drawCloth(p, set, uniforms) {
    const gl = this.gl, pr = this.prog.cloth, c = p.cloth; c.computeNormals();
    gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); set(pr, uniforms); gl.bindTexture(gl.TEXTURE_2D, this.tex[p.faction]);
    for (const [loc, buf, n, data] of [[pr.a.aPos, p.vbo, 3, c.p], [pr.a.aNormal, p.nbo, 3, c.normal], [pr.a.aUv, p.ubo, 2, null]]) { gl.bindBuffer(gl.ARRAY_BUFFER, buf); if (data) gl.bufferData(gl.ARRAY_BUFFER, data, gl.DYNAMIC_DRAW); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, n, gl.FLOAT, false, 0, 0); }
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, p.ibo); gl.drawElements(gl.TRIANGLES, c.index.length, gl.UNSIGNED_SHORT, 0); gl.disable(gl.DEPTH_TEST);
  }
  drawMotes(set, base, H) {
    const gl = this.gl, pr = this.prog.mote, d = this.moteData, t = this.time;
    this.motes.forEach((m, i) => { const x = ((m.x + t * m.s * 1.6 + 50) % 100) - 50 + Math.sin(t * 0.6 + m.a) * 0.6; d.set([x, m.y + Math.sin(t * 0.4 + m.a) * 0.5, m.z, (0.12 + 0.3 * Math.max(0, Math.sin(t * 0.7 + m.a * 3))) * Math.min(1, (50 - Math.abs(x)) / 10)], i * 4); });
    set(pr, { ...base, uSize: H * 0.09 }); gl.bindBuffer(gl.ARRAY_BUFFER, this.moteBuf); gl.bufferData(gl.ARRAY_BUFFER, d, gl.DYNAMIC_DRAW); gl.enableVertexAttribArray(pr.a.aPos); gl.vertexAttribPointer(pr.a.aPos, 4, gl.FLOAT, false, 0, 0); gl.drawArrays(gl.POINTS, 0, this.motes.length);
  }

  /** Without WebGL2: one painted frame with the same composition. */
  paintStill() {
    const g = this.canvas.getContext('2d'); if (!g) return;
    const { frame: f, aspect } = this, W = this.canvas.width, H = this.canvas.height, hy = f.horizon * H, dark = this.cold;
    const sky = g.createLinearGradient(0, 0, 0, hy); (dark ? [[0, '#0b1011'], [1, '#454d4b']] : [[0, '#0a1112'], [0.45, '#1c2d2d'], [0.8, '#5b5a4c'], [1, '#e0a05c']]).forEach(s => sky.addColorStop(...s)); g.fillStyle = sky; g.fillRect(0, 0, W, hy);
    if (!dark) { const s = g.createRadialGradient(f.sun * W, hy - H * 0.04, 0, f.sun * W, hy - H * 0.04, H * 0.5); s.addColorStop(0, 'rgba(255,226,166,1)'); s.addColorStop(0.07, 'rgba(255,190,110,.6)'); s.addColorStop(1, 'rgba(255,160,80,0)'); g.fillStyle = s; g.fillRect(0, 0, W, hy); }
    g.drawImage(paintMesas(W, 300, { seed: 8, sun: f.sun, dark: '#3b3d37', haze: '#8c6c4e', lit: 'rgba(255,176,104,.4)', list: [[0.03, 0.26, 0.9], [0.26, 0.18, 0.6], [0.8, 0.12, 0.42], [1, 0.2, 0.86]] }), 0, hy - H * 0.17, W, H * 0.17);
    const salt = g.createLinearGradient(0, hy, 0, H); (dark ? [[0, '#3c4543'], [1, '#161c1b']] : [[0, '#d09a63'], [0.2, '#8a7358'], [1, '#2f332f']]).forEach(s => salt.addColorStop(...s)); g.fillStyle = salt; g.fillRect(0, hy, W, H - hy);
    const X = (x, z) => (0.5 + x / z * FOCAL / aspect) * W, Y = (y, z) => (f.horizon - (y - f.camY) / z * FOCAL) * H;
    for (const p of [...this.poles].reverse()) {
      g.save(); g.translate(X(p.x, p.z), Y(0, p.z)); const k = FOCAL / p.z * H; g.rotate(p.lean); g.fillStyle = '#2a211a'; g.fillRect(-0.3 * k, -p.height * k, 0.6 * k, p.height * k);
      const [cw, ch] = p.faction === 'scrap' ? [3.6, 4.2] : p.lean ? [6.6, 6.2] : [CLOTH_W, CLOTH_H]; g.drawImage(this.art[p.faction], 0.2 * k, (-p.height + 0.5) * k, cw * k, ch * k); g.restore();
    }
  }
}
