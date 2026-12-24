import {
  AdditiveBlending, BufferAttribute, BufferGeometry, Color, Group, LinearFilter, LinearMipmapLinearFilter, Matrix3, Mesh,
  NoColorSpace, PerspectiveCamera, PlaneGeometry, Points, Scene, ShaderMaterial, Texture, Vector2, Vector3, WebGLRenderer,
} from "three";

/** Size of the logo crop in px, and the grid its depth was saved on. */
const W = 684, H = 974, GX = 172, GY = 245, U = 100;
/** Centre of the carved X, in stone units. */
const X_AT = new Vector3((348 - W / 2) / U, (H / 2 - 571) / U, 2.1);
const FOV = 26, CAM_Z = 40;

const stoneVert = `
varying vec2 vUv; varying vec3 vPos;
void main(){ vUv=uv; vPos=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`;
/* The logo's own colours are the material. Light only changes them when the stone turns away from its resting pose. */
const stoneFrag = `
precision highp float;
varying vec2 vUv; varying vec3 vPos;
uniform sampler2D tMap,tNor,tMask; uniform mat3 uRot; uniform vec3 uLight; uniform float uGlow,uPulse,uFade,uWarm,uClose,uTime; uniform vec2 uX;
float h(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}
float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
void main(){
  vec4 t=texture2D(tMap,vUv);
  float a=smoothstep(.06,.94,t.a); if(a<.012) discard;
  vec3 n0=normalize(texture2D(tNor,vUv).xyz*2.-1.), n=normalize(uRot*n0);
  vec4 m=texture2D(tMask,vUv);
  const vec3 L0=vec3(.36,.42,.83);
  float d=dot(n,normalize(uLight))-dot(n0,normalize(L0));
  vec3 c=t.rgb*(1.+d*.72);
  c+=vec3(1.,.46,.10)*pow(clamp(-n.y*.75-n.z*.15+.05,0.,1.),1.6)*.12*uWarm;
  float g=vn(vPos.xy*26.)*.6+vn(vPos.xy*70.)*.4; c*=1.+(g-.5)*.16*uClose;
  float r=distance((vUv-uX)*vec2(${(W / H).toFixed(4)},1.),vec2(0.));
  float band=exp(-pow((r-uPulse)/.075,2.))*step(.001,uPulse);
  c+=vec3(1.,.60,.18)*band*(.35+.4*max(n.z,0.))*mix(.35,1.,m.g);
  float g1=clamp(uGlow+band*.45,0.,1.5), core=.93+.07*sin(uTime*1.7)+.16*(g-.5);
  c*=1.-.40*clamp(uGlow,0.,1.)*(1.-m.r)*(1.-m.b*.55);
  c+=vec3(1.,.40,.05)*m.b*(1.-m.r)*g1*.62*(.45+.55*m.g);
  vec3 ember=mix(vec3(1.,.50,.06),vec3(1.,.93,.66),smoothstep(.42,.72,t.r)*core);
  c=mix(c,ember,clamp(g1,0.,1.)*m.r);
  gl_FragColor=vec4(clamp(c,0.,1.)*a*uFade,a*uFade);
}`;

const snowVert = `
attribute vec4 aR; uniform float uT,uPx,uH,uSpan; uniform vec2 uSize; varying float vA; varying vec3 vC; uniform vec3 uCold,uWarmC; uniform float uGust;
void main(){
  float sp=.35+aR.x*.65; vec3 p=position;
  p.y=mod(p.y-uT*sp*1.15,uSpan)-uSpan*.5;
  p.x+=sin(uT*.35*sp+aR.y*6.283)*.55+sin(uT*.13+aR.z*9.)*.8+uGust*(1.-sp);
  vec4 mv=modelViewMatrix*vec4(p,1.); gl_Position=projectionMatrix*mv;
  float s=mix(uSize.x,uSize.y,aR.w*aR.w); gl_PointSize=s*uPx*uH/-mv.z;
  float near=exp(-dot(p.xy,p.xy)*.028); vC=mix(uCold,uWarmC,near); vA=(.28+.6*aR.x)*smoothstep(uSpan*.5,uSpan*.42,abs(p.y));
}`;
const snowFrag = `precision mediump float; varying float vA; varying vec3 vC; uniform float uSoft,uO;
void main(){ float r=length(gl_PointCoord-.5)*2.; float a=smoothstep(1.,uSoft,r)*vA*uO; if(a<.004) discard; gl_FragColor=vec4(vC*a,a); }`;

const burstVert = `
attribute vec4 aR; attribute vec3 aV; uniform float uT,uPx,uH; varying float vA; varying float vK;
void main(){ float life=2.6+aR.x*3.4, t=(uT-aR.y*1.5), k=clamp(t/life,0.,1.);
  float e=1.-pow(1.-k,2.4); vec3 p=position+aV*e*(2.2+aR.z*4.); p.y+=k*k*2.4+sin(t*1.4+aR.w*6.)*.16; p.x+=sin(t*.9+aR.z*9.)*.22;
  vec4 mv=modelViewMatrix*vec4(p,1.); gl_Position=projectionMatrix*mv; gl_PointSize=(.045+.11*aR.w*aR.w)*uPx*uH/-mv.z*(1.-k*.5);
  vK=aR.x; vA=t<0.?0.:smoothstep(0.,.06,k)*pow(1.-k,1.3); }`;
const burstFrag = `precision mediump float; varying float vA; varying float vK;
void main(){ vec2 q=abs(gl_PointCoord-.5)*2.; float r=q.x+q.y; float a=smoothstep(1.,.5,r)*vA; if(a<.004) discard; gl_FragColor=vec4(mix(vec3(1.,.55,.12),vec3(1.,.84,.45),vK)*a,a*.55); }`;

const haloFrag = `precision mediump float; varying vec2 vUv; uniform float uO; void main(){ float r=length(vUv-.5)*2.; float a=pow(clamp(1.-r,0.,1.),2.2)*uO; gl_FragColor=vec4(vec3(1.,.50,.12)*a,a*.35); }`;
const haloVert = `varying vec2 vUv; void main(){vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`;

function image(src: string): Promise<HTMLImageElement> {
  return new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = src; });
}
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const clamp01 = (t: number) => Math.min(1, Math.max(0, t));

export interface Slot { x: number; y: number; h: number }

/** The stone, its snow and its light. All motion is driven through `v`. */
export class StoneScene {
  /** Animated by GSAP and scroll. */
  v = { swing: 0, dive: 0, glow: 0, pulse: 0, push: 0, fade: 1, snow: 1, snowBack: 0, halo: 1, yaw: 0, pitch: 0, burst: -1 };
  private r: WebGLRenderer; private s = new Scene(); private cam = new PerspectiveCamera(FOV, 1, 0.02, 200);
  private g = new Group(); private stone!: Mesh<BufferGeometry, ShaderMaterial>;
  private back!: Points<BufferGeometry, ShaderMaterial>; private front!: Points<BufferGeometry, ShaderMaterial>;
  private burst!: Points<BufferGeometry, ShaderMaterial>; private halo!: Mesh<PlaneGeometry, ShaderMaterial>;
  private slot: Slot = { x: 0, y: 0, h: 400 }; private vw = 1; private vh = 1;
  private look = new Vector2(); private aim = new Vector2(); private drag = new Vector2(); private raf = 0; private t0 = performance.now();
  private dead = false; running = true;
  /** When set, time is stepped by hand (used to film the page). */
  clock: number | null = null;

  constructor(private canvas: HTMLCanvasElement, private still: boolean) {
    this.r = new WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: "high-performance" });
    this.r.setClearColor(0, 0);
    this.cam.position.z = CAM_Z;
    this.s.add(this.g);
  }

  async load() {
    const [map, nor, mask, buf] = await Promise.all([
      image("/art/stone.webp"), image("/art/stone-normal.webp"), image("/art/stone-mask.webp"),
      fetch("/art/stone-depth.bin").then((r) => { if (!r.ok) throw new Error("depth"); return r.arrayBuffer(); }),
    ]);
    if (this.dead) return;
    const tex = (i: HTMLImageElement) => { const t = new Texture(i); t.colorSpace = NoColorSpace; t.minFilter = LinearMipmapLinearFilter; t.magFilter = LinearFilter; t.anisotropy = 4; t.premultiplyAlpha = false; t.needsUpdate = true; return t; };
    const D = new Uint16Array(buf), geo = new BufferGeometry(), pos = new Float32Array(GX * GY * 3), uv = new Float32Array(GX * GY * 2), idx: number[] = [];
    for (let j = 0, k = 0; j < GY; j++) for (let i = 0; i < GX; i++, k++) {
      const u = (i + 0.5) / GX, w = (j + 0.5) / GY;
      pos[k * 3] = (u - 0.5) * W / U; pos[k * 3 + 1] = (0.5 - w) * H / U; pos[k * 3 + 2] = D[k] / 200 / U;
      uv[k * 2] = u; uv[k * 2 + 1] = 1 - w;
      if (i < GX - 1 && j < GY - 1) idx.push(k, k + GX, k + 1, k + 1, k + GX, k + GX + 1);
    }
    geo.setAttribute("position", new BufferAttribute(pos, 3)); geo.setAttribute("uv", new BufferAttribute(uv, 2)); geo.setIndex(idx);
    this.stone = new Mesh(geo, new ShaderMaterial({
      vertexShader: stoneVert, fragmentShader: stoneFrag, transparent: true, premultipliedAlpha: true, depthWrite: true, depthTest: true,
      uniforms: { tMap: { value: tex(map) }, tNor: { value: tex(nor) }, tMask: { value: tex(mask) }, uRot: { value: this.stoneRot }, uLight: { value: new Vector3(.36, .42, .83) },
        uGlow: { value: 0 }, uPulse: { value: 0 }, uFade: { value: 1 }, uWarm: { value: 1 }, uClose: { value: 0 }, uTime: { value: 0 }, uX: { value: new Vector2(348 / W, 1 - 571 / H) } },
    }));
    this.stone.position.z = -1; this.g.add(this.stone);

    this.halo = new Mesh(new PlaneGeometry(1, 1), new ShaderMaterial({ vertexShader: haloVert, fragmentShader: haloFrag, transparent: true, depthWrite: false, depthTest: false, premultipliedAlpha: true, blending: AdditiveBlending, uniforms: { uO: { value: .3 } } }));
    this.halo.renderOrder = -2; this.s.add(this.halo);

    const small = Math.min(innerWidth, innerHeight) < 600;
    this.back = this.flakes(small ? 260 : 520, -14, -2, [.035, .13], .35, -1);
    this.front = this.flakes(small ? 26 : 54, 6, 20, [.09, .42], .05, 5);

    const n = small ? 110 : 190, bp = new Float32Array(n * 3), bv = new Float32Array(n * 3), br = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) {
      const arm = Math.random() < .5 ? 1 : -1, q = (Math.random() - .5) * 2;
      bp.set([X_AT.x + q * 1.35, X_AT.y + q * arm * 1.5, X_AT.z - 1.1], i * 3);
      const a = Math.random() * Math.PI * 2, m = .35 + Math.random();
      bv.set([Math.cos(a) * m, Math.sin(a) * m * .8 + .25, .5 + Math.random() * 1.1], i * 3);
      br.set([Math.random(), Math.random(), Math.random(), Math.random()], i * 4);
    }
    const bg = new BufferGeometry(); bg.setAttribute("position", new BufferAttribute(bp, 3)); bg.setAttribute("aV", new BufferAttribute(bv, 3)); bg.setAttribute("aR", new BufferAttribute(br, 4));
    this.burst = new Points(bg, new ShaderMaterial({ vertexShader: burstVert, fragmentShader: burstFrag, transparent: true, depthWrite: false, premultipliedAlpha: true, blending: AdditiveBlending, uniforms: { uT: { value: -1 }, uPx: { value: 1 }, uH: { value: 1 } } }));
    this.burst.frustumCulled = false; this.burst.renderOrder = 6; this.burst.visible = false; this.g.add(this.burst);
    this.resize();
    if (!this.dead) this.loop();
  }
  private stoneRot = new Matrix3();

  private flakes(n: number, z0: number, z1: number, size: [number, number], soft: number, order: number) {
    const p = new Float32Array(n * 3), a = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) { p.set([(Math.random() - .5) * 46, Math.random() * 24, lerp(z0, z1, Math.random())], i * 3); a.set([Math.random(), Math.random(), Math.random(), Math.random()], i * 4); }
    const g = new BufferGeometry(); g.setAttribute("position", new BufferAttribute(p, 3)); g.setAttribute("aR", new BufferAttribute(a, 4));
    const m = new Points(g, new ShaderMaterial({ vertexShader: snowVert, fragmentShader: snowFrag, transparent: true, depthWrite: false, premultipliedAlpha: true,
      uniforms: { uT: { value: 0 }, uPx: { value: 1 }, uH: { value: 1 }, uSpan: { value: 24 }, uSize: { value: new Vector2(...size) }, uSoft: { value: soft }, uO: { value: 1 }, uGust: { value: 0 }, uCold: { value: new Color(.93, .90, .86) }, uWarmC: { value: new Color(1, .80, .52) } } }));
    m.frustumCulled = false; m.renderOrder = order; this.s.add(m); return m;
  }

  resize() {
    this.vw = this.canvas.clientWidth || innerWidth; this.vh = this.canvas.clientHeight || innerHeight;
    this.r.setPixelRatio(Math.min(devicePixelRatio || 1, 2)); this.r.setSize(this.vw, this.vh, false);
    this.cam.aspect = this.vw / this.vh; this.cam.updateProjectionMatrix(); this.cam.updateMatrixWorld();
  }
  setSlot(s: Slot) { this.slot = s; }
  pointer(x: number, y: number) { this.aim.set(x, y); }
  turn(dx: number, dy: number) { this.drag.x = Math.max(-.45, Math.min(.45, this.drag.x + dx)); this.drag.y = Math.max(-.3, Math.min(.3, this.drag.y + dy)); }
  release = false;
  /** True once the stone has moved to its place beside the launch path. */
  second = false;

  private loop = () => { if (this.dead) return; this.raf = requestAnimationFrame(this.loop); if (this.running && !document.hidden && this.clock === null) this.frame((performance.now() - this.t0) / 1000); };

  frame(t: number) {
    if (!this.stone) return;
    const { v, g, cam } = this, idle = this.still ? 0 : 1;
    this.look.lerp(this.aim, .05); if (this.release) this.drag.multiplyScalar(.94);
    const dive = this.second ? 0 : v.dive, calm = 1 - clamp01(dive * 1.6), snow = Math.max(v.snow, v.snowBack);
    // Fit the stone to its slot in the page.
    const visH = 2 * CAM_Z * Math.tan((FOV / 2) * Math.PI / 180), px = visH / this.vh, s = (this.slot.h * px) / (H / U);
    g.scale.setScalar(s);
    g.position.set((this.slot.x - this.vw / 2) * px, (this.vh / 2 - this.slot.y) * px + Math.sin(t * .8) * .16 * s * idle * calm, 0);
    const yaw = (this.second ? v.yaw : v.swing) + (Math.sin(t * .43) * .10 * idle + this.look.x * .22 + this.drag.x) * calm;
    const pitch = (this.second ? 0 : v.pitch) + (Math.sin(t * .57 + 1) * .035 * idle + this.look.y * .10 + this.drag.y) * calm;
    g.rotation.set(pitch, yaw, Math.sin(t * .5) * .012 * idle * calm); g.updateMatrixWorld(true);
    // Fly into the carved X. Distance shrinks exponentially, so the approach feels even.
    const x = X_AT.clone().sub(new Vector3(0, 0, 1)).applyMatrix4(g.matrixWorld);
    const k = clamp01(dive), far = CAM_Z - x.z, near = .85 * s, pan = k * k * (3 - 2 * k);
    cam.position.set(x.x * pan, x.y * pan, x.z + far * Math.pow(near / far, k) - v.push * far * .13);
    cam.updateMatrixWorld();

    const u = this.stone.material.uniforms, e = g.matrixWorld.elements;
    this.stoneRot.fromArray([e[0] / s, e[1] / s, e[2] / s, e[4] / s, e[5] / s, e[6] / s, e[8] / s, e[9] / s, e[10] / s]);
    (u.uLight.value as Vector3).set(.36 + Math.sin(t * .37) * .16 * idle + this.look.x * .25, .42 + Math.sin(t * .29) * .08 * idle, .83);
    u.uTime.value = t * idle; u.uGlow.value = v.glow; u.uPulse.value = v.pulse; u.uFade.value = v.fade; u.uClose.value = clamp01(k * 1.4 - .3);
    this.stone.visible = v.fade > .003;
    const ho = this.halo; ho.position.set(g.position.x, g.position.y - .4 * s, -6); ho.scale.setScalar(s * 24);
    ho.material.uniforms.uO.value = (.17 + .30 * Math.min(1.4, v.glow) + Math.sin(t * .8) * .015 * idle) * v.fade * v.halo * calm;
    const hpx = this.vh / (2 * Math.tan((FOV / 2) * Math.PI / 180)) * this.r.getPixelRatio();
    for (const f of [this.back, this.front]) { const m = f.material.uniforms; m.uT.value = this.still ? 40 : t + 40; m.uH.value = hpx; m.uO.value = snow; m.uGust.value = this.look.x * -.8; f.visible = snow > .01; }
    const b = this.burst; b.visible = v.burst >= 0 && v.fade > .1; if (b.visible) { b.material.uniforms.uT.value = v.burst; b.material.uniforms.uH.value = hpx * s; }
    this.r.render(this.s, cam);
  }
  dispose() { this.dead = true; cancelAnimationFrame(this.raf); this.r.dispose(); }
}
