// 화면 전체가 함께 쓰는 것: 렌더러, 카메라, 초점 흐림과 빛 번짐, 마무리 보정, 해상도 조절.
import * as THREE from 'three';
import { LIGHT, ROOM, SKY, SUN, WINDOW } from './light.js';

export const canvas = document.getElementById('view');
export const small = Math.min(innerWidth, innerHeight) < 700;
export const renderer = new THREE.WebGLRenderer({
  canvas,
  antialias: false,
  alpha: false,
  depth: false,
  powerPreference: 'high-performance',
});
renderer.autoClear = false;
renderer.toneMapping = THREE.NoToneMapping;
renderer.outputColorSpace = THREE.LinearSRGBColorSpace; // 마지막 보정에서 직접 바꾼다
renderer.setClearColor('#000', 1);
export const camera = new THREE.PerspectiveCamera(24, 1, 4, 700);

const VERT = `out vec2 vUv; void main(){ vUv=position.xy*.5+.5; gl_Position=vec4(position.xy,0.,1.);}`;
const HEAD = `precision highp float; in vec2 vUv; layout(location=0) out vec4 outColor;`;
const full = (uniforms, body) =>
  new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3,
    depthTest: false,
    depthWrite: false,
    uniforms,
    vertexShader: VERT,
    fragmentShader: HEAD + body,
  });
const target = (w, h, o) => new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, depthBuffer: false, ...o });
const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)),
  quadScene = new THREE.Scene().add(quad),
  flat = new THREE.Camera();
quad.frustumCulled = false;
export function pass(material, to) {
  quad.material = material;
  renderer.setRenderTarget(to);
  renderer.render(quadScene, flat);
}

/* ---------- 한 번만 계산하는 빛 ---------- */
// 물레 자리에서 본 방(반사용), 방향마다 모은 빛(바탕용), 붙박이 물건의 햇빛 그림자
export function prepareLight(U, scene, studio) {
  const cam = new THREE.OrthographicCamera(-125, 125, 105, -105, 1, 420),
    c = new THREE.Vector3(20, 15, -30);
  cam.position.copy(c).addScaledVector(new THREE.Vector3(...SUN), 210);
  cam.lookAt(c);
  cam.updateMatrixWorld();
  const size = small ? 1024 : 2048,
    sun = new THREE.WebGLRenderTarget(size, size, { depthTexture: new THREE.DepthTexture(size, size, THREE.UnsignedIntType) });
  sun.depthTexture.minFilter = sun.depthTexture.magFilter = THREE.NearestFilter;
  const keep = studio.material;
  studio.material = new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3,
    side: THREE.DoubleSide,
    vertexShader: `in float mat; out float vX; flat out int vM; void main(){ vX=position.x; vM=int(mat+.5); gl_Position=projectionMatrix*viewMatrix*vec4(position,1.); }`,
    fragmentShader: `precision highp float; in float vX; flat in int vM; out vec4 o; void main(){ if(vM==8||(vX<${(WINDOW.wall + 0.6).toFixed(1)}&&(vM==0||vM==2||vM==1))) discard; o=vec4(1.); }`,
  });
  renderer.setRenderTarget(sun);
  renderer.clear();
  renderer.render(scene, cam);
  studio.material.dispose();
  studio.material = keep;
  U.sunVP.value.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
  U.tSun.value = sun.depthTexture;

  const cube = new THREE.WebGLCubeRenderTarget(small ? 256 : 512, {
    type: THREE.HalfFloatType,
    generateMipmaps: true,
    minFilter: THREE.LinearMipmapLinearFilter,
    magFilter: THREE.LinearFilter,
  });
  const eye = new THREE.CubeCamera(2, 700, cube);
  eye.position.set(0, 11, 0);
  U.gloss.value = 0;
  renderer.autoClear = true;
  eye.update(renderer, scene);
  renderer.autoClear = false;
  U.gloss.value = 1;
  U.tEnv.value = cube.texture;

  const irr = target(48, 24, { wrapS: THREE.RepeatWrapping }),
    W = WINDOW;
  pass(
    full(
      { tEnv: U.tEnv },
      `uniform samplerCube tEnv; const float PI=3.14159265;
      void main(){ float ph=(vUv.x-.5)*2.*PI, th=vUv.y*PI; vec3 n=vec3(sin(th)*cos(ph),cos(th),sin(th)*sin(ph)); vec3 rest=vec3(0.); float win=0.;
        const int A=72,B=36; for(int i=0;i<A;i++) for(int j=0;j<B;j++){ float y=1.-2.*(float(j)+.5)/float(B), a=2.*PI*(float(i)+.5)/float(A); float s=sqrt(1.-y*y); vec3 d=vec3(s*cos(a),y,s*sin(a)); float c=dot(n,d); if(c<=0.) continue;
          vec3 L=textureLod(tEnv,d,${small ? '3.' : '4.'}).rgb; bool pane=false; if(d.x<0.){ float t=${(W.x + 3).toFixed(1)}/d.x; float py=11.+d.y*t,pz=d.z*t; pane=py>${W.y0}.&&py<${W.y1}.&&pz>${W.z0}.&&pz<${W.z1}.; }
          if(pane) win+=dot(L,vec3(.333))*c; else rest+=L*c; }
        float k=4.*PI/float(A*B)/PI; outColor=vec4(rest*k,win*k/${(SKY.reduce((a, b) => a + b) / 3).toFixed(3)}); }`,
    ),
    irr,
  );
  U.tIrr.value = irr.texture;
}

// 물레 윗면과 작업대에 그릇이 드리우는 부드러운 그늘. 그릇 모양이 바뀔 때만 다시 계산한다
let shadeMat;
export function shadeUnder(U) {
  if (!shadeMat) {
    const n = small ? 112 : 176;
    U.tPot.value = (shadeMat = { to: target(n * 2, n) }).to.texture;
    const W = WINDOW;
    shadeMat.mat = full(
      U,
      `${LIGHT}
      void main(){ bool up=vUv.x<.5; vec2 q=vec2(fract(vUv.x*2.),vUv.y); vec3 p=vec3((q.x-.5)*80.,up?.03:-5.47,(q.y-.5)*80.);
        float w=0.,t=0.; for(int i=0;i<5;i++) for(int j=0;j<4;j++){ vec3 o=vec3(${W.x}.,mix(${W.y0}.,${W.y1}.,(float(j)+.5)/4.),mix(${W.z0}.,${W.z1}.,(float(i)+.5)/5.))-p; float l=length(o); vec3 d=o/l; float k=d.y*-d.x/(l*l); t+=k; w+=k*potClear(p,d,.14,.2,false,14); }
        float s=0.; for(int i=0;i<24;i++){ float u=(float(i)+.5)/24.,a=float(i)*2.39996; float r=sqrt(u); s+=potClear(p,vec3(r*cos(a),sqrt(1.-u),r*sin(a)),.3,.2,false,12); }
        outColor=vec4(w/t,mix(s/24.,1.,.12),0.,1.); }`,
    );
  }
  pass(shadeMat.mat, shadeMat.to);
}

/* ---------- 마무리 ---------- */
const mips = { minFilter: THREE.LinearMipmapLinearFilter, generateMipmaps: true };
const rtScene = new THREE.WebGLRenderTarget(4, 4, {
    type: THREE.HalfFloatType,
    samples: 4,
    depthTexture: new THREE.DepthTexture(4, 4, THREE.UnsignedIntType),
  }),
  rtHalf = target(4, 4, mips),
  rtBlur = target(4, 4),
  rtAir = target(4, 4),
  rtDone = target(4, 4);
const texel = { value: new THREE.Vector2() },
  focus = { value: 90 },
  lens = { value: 0.03 },
  inv = { value: new THREE.Matrix4() },
  eye = { value: new THREE.Vector3() },
  aspect = { value: 1 };
const DEPTH = `uniform sampler2D tDepth; uniform float focus,lens; float far(vec2 u){ float z=texture(tDepth,u).r*2.-1.; return 2.*4.*700./(704.-z*696.); }
float coc(float z){ float k=1.-focus/z; return clamp((abs(k)-.13)*(k>0.?1.:1.2),0.,.62)*lens; }`; // 화면 높이에 대한 흐림 반지름
const common = { t: { value: rtScene.texture }, tDepth: { value: rtScene.depthTexture }, tHalf: { value: rtHalf.texture }, tBlur: { value: rtBlur.texture }, tAir: { value: rtAir.texture }, texel, focus, lens, aspect }; // prettier-ignore
const halfMat = full(common, `uniform sampler2D t; uniform vec2 texel; ${DEPTH} void main(){ vec3 c=vec3(0.); float k=1.,w=0.; for(int i=0;i<4;i++){ vec2 u=vUv+(vec2(i&1,i>>1)-.5)*texel; vec3 s=texture(t,u).rgb; float m=1./(1.+max(s.r,max(s.g,s.b))*.15); c+=s*m; w+=m; k=min(k,coc(far(u))); } outColor=vec4(c/w,k); }`); // prettier-ignore
const blurMat = full(
  common,
  `uniform sampler2D tHalf; uniform float aspect,lens;
  void main(){ vec4 me=textureLod(tHalf,vUv,0.); vec3 sum=me.rgb; float w=1.; float R=lens*.62, a=6.283*fract(52.9829*fract(dot(gl_FragCoord.xy,vec2(.06711,.00584))));
    if(me.a>.0005) for(int i=0;i<40;i++){ float r=sqrt((float(i)+.5)/40.); float th=float(i)*2.39996+a; vec2 o=vec2(cos(th)/aspect,sin(th))*r*me.a; vec4 s=textureLod(tHalf,vUv+o,clamp(log2(me.a*900./7.),0.,2.)); float k=smoothstep(.0,.0025,s.a-r*me.a*.55)*(1.+dot(s.rgb,vec3(.06))); sum+=s.rgb*k; w+=k; }
    outColor=vec4(sum/w,me.a); }`,
);
// 창으로 든 햇빛이 공기 중의 고운 흙먼지에 비친다
const air = U =>
  full(
    { ...U, ...common, inv, eye },
    `${LIGHT} ${DEPTH} uniform mat4 inv; uniform vec3 eye; void main(){ vec4 f=inv*vec4(vUv*2.-1.,1.,1.); vec3 d=normalize(f.xyz/f.w-eye); vec4 g=inv*vec4(0.,0.,1.,1.); float len=min(far(vUv)/max(.2,dot(d,normalize(g.xyz/g.w-eye))),230.); float j=fract(52.9829*fract(dot(gl_FragCoord.xy,vec2(.06711,.00584)))),s=0.;
      for(int i=0;i<20;i++){ vec3 p=eye+d*(30.+(len-30.)*(float(i)+j)/20.); if(p.x>${ROOM.x0}.) s+=sunbeam(p)*(.7+.6*textureLod(tNoise,p.xy*.004+p.z*.003+time*.002,1.).r); } outColor=vec4(s/20.*max(0.,len-30.)/200.); }`,
  );
// open: 눈이 불빛에 맞춰 조리개를 조이는 정도, fire: 뜨거운 공기의 아지랑이
export const tone = { open: { value: 1 }, fire: { value: 0 } };
const finalMat = full(
  { ...common, time: { value: 0 }, haze: { value: 0.1 }, open: tone.open, fire: tone.fire },
  `uniform sampler2D t,tHalf,tBlur,tAir; uniform vec2 texel; uniform float time,aspect,haze,open,fire; ${DEPTH}
  // AgX(Troy Sobotka)의 곡선을 다항식으로 옮긴 것. 밝은 곳이 사진처럼 부드럽게 색을 잃는다
  vec3 agx(vec3 c){ const mat3 A=mat3(.842479062253094,.0423282422610123,.0423756549057051,.0784335999999992,.878468636469772,.0784336,.0792237451477643,.0791661274605434,.879142973793104); const mat3 Z=mat3(1.19687900512017,-.0528968517574562,-.0529716355144438,-.0980208811401368,1.15190312990417,-.0980434501171241,-.0990297440797205,-.0989611768448433,1.15107367264116);
    c=A*c; c=clamp((log2(max(c,1e-6))+12.47393)/(4.026069+12.47393),0.,1.); vec3 x2=c*c,x4=x2*x2; c=15.5*x4*x2-40.14*x4*c+31.96*x4-6.868*x2*c+.4298*x2+.1191*c-.00232; float l=dot(c,vec3(.2126,.7152,.0722)); c=pow(max(c,0.),vec3(1.62)); l=pow(max(l,0.),1.62); c=l+(c-l)*1.22; return clamp(Z*c,0.,1.); }
  void main(){ vec2 vUv=vUv; if(fire>.01) vUv+=vec2(sin(vUv.y*47.-time*7.+sin(vUv.x*19.+time*3.)*2.),.35*sin(vUv.x*31.+time*5.))*.0006*fire*smoothstep(.62,.1,length((vUv-.5)*vec2(aspect,1.)));
    vec3 c=texture(t,vUv).rgb; vec3 lo=(texture(t,vUv+vec2(texel.x,0.)).rgb+texture(t,vUv-vec2(texel.x,0.)).rgb+texture(t,vUv+vec2(0.,texel.y)).rgb+texture(t,vUv-vec2(0.,texel.y)).rgb)*.25; c=max(vec3(0.),c+clamp((c-lo)*.45,-.10*min(lo,c),.10*min(lo,c*2.)));
    vec4 b=texture(tBlur,vUv);
    // 흐린 배경은 절반 크기라 경계가 거칠다. 또렷한 물건의 윤곽은 원래 크기의 거리로 지킨다
    float own=min(coc(far(vUv)),min(min(coc(far(vUv+vec2(texel.x,0.))),coc(far(vUv-vec2(texel.x,0.)))),min(coc(far(vUv+vec2(0.,texel.y))),coc(far(vUv-vec2(0.,texel.y))))));
    float here=coc(far(vUv)); c=mix(c,b.rgb,max(smoothstep(.0004,.0022,min(b.a,own)),.75*smoothstep(.0004,.0022,min(b.a,here)))); // 윤곽에 붙은 배경도 흐린 것에 가깝게 둔다. 그러지 않으면 또렷한 배경이 검은 점으로 남는다
    vec3 glow=textureLod(tHalf,vUv,3.).rgb*.3+textureLod(tHalf,vUv,4.5).rgb*.4+textureLod(tHalf,vUv,6.).rgb*.3; c=mix(c,glow,.055+.16*fire);
    vec2 o=texel*6.; float a=(texture(tAir,vUv+o).r+texture(tAir,vUv-o).r+texture(tAir,vUv+vec2(o.x,-o.y)).r+texture(tAir,vUv+vec2(-o.x,o.y)).r)*.25; c+=vec3(1.,.86,.66)*a*haze;
    vec2 d=vUv-.5; d.x*=mix(1.,aspect,.5); c*=1.-smoothstep(.3,1.15,length(d))*.42;
    c=agx(c*open*vec3(1.36,1.42,1.54)); outColor=vec4(c,dot(c,vec3(.3,.59,.11))); }`,
);
// 마지막으로 윤곽의 계단을 편다(FXAA). 눈에 보이는 밝기로 바꾼 뒤라야 밝은 테두리도 매끈해진다. 고운 알갱이는 그 위에 얹는다
const smoothMat = full(
  { t: { value: rtDone.texture }, texel, time: finalMat.uniforms.time },
  `uniform sampler2D t; uniform vec2 texel; uniform float time;
  void main(){ vec4 m=texture(t,vUv); float a=texture(t,vUv+vec2(-.75,-.75)*texel).a, b=texture(t,vUv+vec2(.75,-.75)*texel).a, c=texture(t,vUv+vec2(-.75,.75)*texel).a, d=texture(t,vUv+vec2(.75,.75)*texel).a;
    float lo=min(m.a,min(min(a,b),min(c,d))), hi=max(m.a,max(max(a,b),max(c,d))); vec3 o=m.rgb;
    if(hi-lo>max(.035,hi*.09)){ vec2 e=vec2(-((a+b)-(c+d)),(a+c)-(b+d)); float k=max((a+b+c+d)*.03,.008); e=clamp(e/(min(abs(e.x),abs(e.y))+k),-6.,6.)*texel;
      vec4 p=.5*(texture(t,vUv-e*.1667)+texture(t,vUv+e*.1667)), q=p*.5+.25*(texture(t,vUv-e*.5)+texture(t,vUv+e*.5)); o=q.a<lo||q.a>hi?p.rgb:q.rgb; }
    float g=fract(sin(dot(gl_FragCoord.xy+fract(time)*91.,vec2(12.9898,78.233)))*43758.5453); outColor=vec4(o+(g-.5)*.014,1.); }`,
);
let airMat;
export const skip = {}; // 검사용: 어느 단계가 무거운지 잴 때 쓴다
export function draw(U, scene, distance) {
  focus.value = distance;
  lens.value = 0.03;
  eye.value.copy(camera.position);
  inv.value.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).invert();
  renderer.setRenderTarget(rtScene);
  renderer.clear();
  renderer.render(scene, camera);
  if (!skip.half) pass(halfMat, rtHalf);
  if (!skip.blur) pass(blurMat, rtBlur);
  if (!skip.air) pass((airMat ||= air(U)), rtAir);
  finalMat.uniforms.time.value = U.time.value;
  pass(finalMat, rtDone);
  pass(smoothMat, null);
}

/* ---------- 해상도: 예산 안에서 그리고, 느리면 스스로 낮춘다 ---------- */
const BUDGET = small ? 560e3 : 1350e3;
let scale = 0,
  pace = [],
  calm = 0, // 여유가 이어진 횟수
  patience = 4; // 다시 올려 보기까지 기다리는 횟수
const top = () => Math.min(1, Math.sqrt(BUDGET / (canvas.width * canvas.height)));
function apply() {
  const W = Math.round(canvas.width * scale),
    H = Math.round(canvas.height * scale);
  rtScene.setSize(W, H);
  rtDone.setSize(W, H);
  rtHalf.setSize(W >> 1, H >> 1);
  rtBlur.setSize(W >> 1, H >> 1);
  rtAir.setSize(W >> 2, H >> 2);
  texel.value.set(1 / W, 1 / H);
}
export function resize() {
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, small ? 1.75 : 1.5));
  renderer.setSize(innerWidth, innerHeight, false);
  camera.aspect = aspect.value = innerWidth / innerHeight;
  scale = scale ? Math.min(scale, top()) : top();
  apply();
}
// 사진을 찍는 동안만 크기를 바꾼다. 인자 없이 부르면 원래대로
let kept = 0;
export function resizeTo(w, h) {
  if (!w) {
    scale = kept;
    return resize();
  }
  kept = scale;
  renderer.setPixelRatio(1);
  renderer.setSize(w, h, false);
  camera.aspect = aspect.value = w / h;
  scale = 1;
  apply();
}
// 24장마다 가운뎃값으로 속도를 본다. 느릴수록 크게 낮추고, 탭을 떠난 구간(400ms 이상)만 세지 않는다
export function tune(ms) {
  if (ms > 400) return;
  pace.push(ms);
  if (pace.length < 24) return;
  const usual = pace.sort((a, b) => a - b)[12],
    floor = top() * (usual > 40 ? 0.42 : 0.6);
  pace = [];
  if (usual > 18.5 && scale > floor) {
    scale = Math.max(floor, scale * Math.max(0.65, Math.min(0.92, Math.sqrt(16 / usual))));
    apply();
    // 올렸다가 곧 느려졌다면 다음에는 더 오래 기다린다
    if (calm < 0) patience = Math.min(64, patience * 2);
    calm = 0;
  } else if (usual < 17.6 && scale < top()) {
    // 잠깐 바빴던 것뿐이면 다시 또렷하게 돌아간다
    if (++calm >= patience) {
      scale = Math.min(top(), scale * 1.12);
      apply();
      calm = -4;
    }
  } else calm = 0;
}
export const currentScale = () => scale;
