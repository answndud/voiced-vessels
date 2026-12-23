// 가마: 줄에 매달려 내려와 그릇을 씌우는 종. 앞에 아치 모양 문이 있어 불 속의 그릇이 보인다.
import * as THREE from 'three';
import { BELL, DOOR, LIGHT } from './light.js';

const { out, inn, tall } = BELL;
const SPRING = 17, // 문이 곧게 올라가는 높이
  CROWN = 30, // 아치 꼭대기
  WIDE = 0.66, // 문 너비의 절반(라디안)
  FACE = Math.atan2(DOOR[2], DOOR[0]);
const gap = y => (y <= SPRING ? WIDE : y >= CROWN ? 0 : WIDE * Math.sqrt(1 - ((y - SPRING) / (CROWN - SPRING)) ** 2));

// 불을 때는 차례(초): 가마가 내려옴, 가장 뜨거움, 유약이 녹음, 가마가 떠나기 시작, 다 떠남, 다 식음
export const BURN = { down: 2.2, hot: 6.6, melt: 5.8, lift: 8.4, gone: 10.9, calm: 13.8 };
export function createKiln(U) {
  const P = [],
    N = [],
    K = [], // 재질: 0 바깥 철판, 1 안쪽 벽돌, 2 문틀, 3 쇠띠, 4 줄
    X = [];
  const point = (r, y, a, n, k) => (P.push(Math.cos(a) * r, y, Math.sin(a) * r), N.push(...n), K.push(k), P.length / 3 - 1);
  // rows: [반지름, 높이, 법선(바깥, 위)]. 문이 난 만큼 비우고 두른다
  function around(rows, k, flip, open = true, segments = 96) {
    let before = null;
    for (const [r, y, nr, ny] of rows) {
      const g = open ? gap(y) : 0,
        line = [];
      for (let i = 0; i <= segments; i++) {
        const a = FACE + g + ((Math.PI * 2 - g * 2) * i) / segments;
        line.push(point(r, y, a, [Math.cos(a) * nr, ny, Math.sin(a) * nr], k));
      }
      if (before)
        for (let i = 0; i < segments; i++) {
          const [a, b, c, d] = [before[i], before[i + 1], line[i], line[i + 1]];
          X.push(...(flip ? [a, b, c, b, d, c] : [a, c, b, b, c, d]));
        }
      before = line;
    }
  }
  const levels = [];
  for (let i = 0; i <= 8; i++) levels.push((SPRING * i) / 8);
  for (let i = 1; i <= 26; i++) levels.push(SPRING + (CROWN - SPRING) * Math.sin(((i / 26) * Math.PI) / 2));
  const wall = [...levels, CROWN + 1.5];
  around(
    wall.map(y => [out, y, 1, 0]),
    0,
  );
  around(
    wall.map(y => [inn, y, -1, 0]),
    1,
    true,
  );
  // 지붕: 바깥은 완만한 원뿔, 안은 둥근 천장
  around([[out, CROWN + 1.5, 1, 0], [out, CROWN + 3, 0.9, 0.4], [out - 0.6, CROWN + 3.8, 0.4, 0.9], [9, tall - 1, 0.25, 0.97], [3, tall, 0.2, 0.98], [3, tall + 1.6, 1, 0], [0.01, tall + 1.8, 0, 1]], 0, false, false); // prettier-ignore
  const dome = [];
  for (let i = 0; i <= 10; i++) {
    const a = ((i / 10) * Math.PI) / 2;
    dome.push([Math.max(0.01, inn * Math.cos(a)), CROWN + 1.5 + 5.2 * Math.sin(a), -Math.cos(a), -Math.sin(a)]);
  }
  around(dome, 1, true, false);
  around([[inn, 0, 0, -1], [out, 0, 0, -1]], 2, false); // prettier-ignore
  // 문틀: 벽돌의 두께
  for (const side of [1, -1]) {
    let before = null;
    levels.forEach((y, i) => {
      const a = FACE + side * gap(y),
        next = levels[Math.min(levels.length - 1, i + 1)],
        prev = levels[Math.max(0, i - 1)],
        lean = ((gap(next) - gap(prev)) * out) / (next - prev || 1),
        l = Math.hypot(1, lean),
        n = [(side * Math.sin(a)) / l, lean / l, (-side * Math.cos(a)) / l];
      const line = [point(out, y, a, n, 2), point((out + inn) / 2, y, a, n, 2), point(inn, y, a, n, 2)];
      if (before)
        for (let j = 0; j < 2; j++) {
          const [p, q, r, s] = [before[j], before[j + 1], line[j], line[j + 1]];
          X.push(...(side > 0 ? [p, q, r, q, s, r] : [p, r, q, q, r, s]));
        }
      before = line;
    });
  }
  for (const y of [1.6, CROWN + 0.6]) {
    const t = 0.32,
      h = 0.95;
    around([[out, y - h, 0, -1], [out + t, y - h, 0.7, -0.7], [out + t, y + h, 0.7, 0.7], [out, y + h, 0, 1]], 3, false, y < CROWN); // prettier-ignore
  }
  around([[0.42, tall + 1, 1, 0], [0.42, 150, 1, 0]], 4, false, false, 10); // prettier-ignore

  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
  g.setAttribute('kind', new THREE.Float32BufferAttribute(K, 1));
  g.setIndex(X);
  const mesh = new THREE.Mesh(
    g,
    new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3,
      side: THREE.DoubleSide,
      uniforms: U,
      vertexShader: `uniform float uBell; in float kind; centroid out vec3 vP,vN,vO; flat out int vK;
        void main(){ vO=position; vP=position+vec3(0.,uBell,0.); vN=normal; vK=int(kind+.5); gl_Position=projectionMatrix*viewMatrix*vec4(vP,1.); }`,
      fragmentShader: `precision highp float; centroid in vec3 vP,vN,vO; flat in int vK; layout(location=0) out vec4 outColor;
        uniform samplerCube tEnv; uniform sampler2D tIrr;
        ${LIGHT}
        const float PI=3.14159265;
        vec4 T(vec2 p){ return texture(tNoise,p); }
        // 벽돌 켜: x 줄눈까지의 거리, yz 벽돌 번호
        vec3 brick(vec2 p){ p/=vec2(6.2,3.05); float row=floor(p.y); p.x+=.5*mod(row,2.)+.13*sin(row*7.); vec2 q=fract(p); vec2 e=min(q,1.-q)*vec2(6.2,3.05); return vec3(min(e.x,e.y),floor(p.x),row); }
        void main(){
          vec3 V=normalize(cameraPosition-vP), n=normalize(vN); float a=atan(vO.z,vO.x), r=length(vO.xz); vec2 p=vec2(a*(vK==1?${inn.toFixed(1)}:${out.toFixed(1)}),vO.y); if(vK==0&&vO.y>${(CROWN + 3).toFixed(1)}) p=vO.xz;
          vec3 side=normalize(vec3(-n.z,0.,n.x)+1e-5), up=vec3(0.,1.,0.);
          vec4 big=T(p*.011), mid=T(p*.05+.3), fin=T(p*.21); vec3 c; float rough=.9, spec=.04, hot=0.;
          if(vK==0||vK==3){ // 오래 쓴 철판: 그을음, 녹, 문 둘레의 열 자국
            float rust=smoothstep(.45,.72,big.r*.55+mid.g*.45); c=mix(vec3(.088,.084,.082),vec3(.19,.088,.045),rust*.75); c*=.7+.6*fin.b;
            float da=abs(mod(a-${FACE.toFixed(4)}+PI,2.*PI)-PI); float door=max(0.,da-${WIDE}*sqrt(max(0.,1.-pow(max(0.,vO.y-${SPRING}.)/${CROWN - SPRING}.,2.))))*${out.toFixed(1)}+max(0.,vO.y-${CROWN}.); if(vK==0&&vO.y<${(CROWN + 3).toFixed(1)}){ c=mix(c,vec3(.27,.225,.19)*(.7+.6*mid.r),smoothstep(5.5,.3,door+3.*(mid.r-.5))*.7); hot=smoothstep(3.6,0.,door)*.10; }
            n=normalize(n+(side*(mid.r-.5)+up*(mid.g-.5))*.16+side*(fin.r-.5)*.10); rough=mix(.62,.88,rust); spec=mix(.14,.04,rust); if(vK==3){ c*=.75; rough=.55; spec=.26; }
            if(vK==0&&vO.y<${CROWN}.){ vec2 b=vec2(fract(a*8./PI+.5)-.5,0.); float rivet=length(vec2(b.x*${(out * Math.PI) / 8 > 0 ? ((out * Math.PI) / 8).toFixed(2) : '7.7'},vO.y-27.6)); c*=1.-.5*smoothstep(.55,.4,rivet)*step(.28,rivet); } }
          else if(vK==4){ c=vec3(.22,.17,.11)*(.6+.8*T(vec2(a*.2+vO.y*.12,vO.y*.02)).b); }
          else { vec3 b=brick(vK==2?vec2(r*1.6+a*3.,vO.y):p); float id=fract(sin(b.y*12.9+b.z*78.2)*437.5); float joint=smoothstep(.05,.22,b.x+.12*(mid.r-.5));
            c=mix(vec3(.62,.49,.34),vec3(.74,.62,.46),id)*(.72+.42*mid.r)*(.8+.4*fin.b); c=mix(c*.55,c,joint); c=mix(c,vec3(.16,.12,.10),.5*smoothstep(.50,.75,big.g+.1*mid.r)); n=normalize(n+(side*(fin.r-.5)+up*(fin.g-.5))*.35*joint+up*(1.-joint)*.2);
            hot=(vK==1?1.:.34*smoothstep(${out.toFixed(1)},${inn.toFixed(1)},r)+.10)*mix(mix(.6,.90,heat),1.,joint)*mix(.90,1.06,id)*(.86+.28*mid.r); }
          vec4 I=texture(tIrr,vec2(atan(n.z,n.x)/(2.*PI)+.5,acos(clamp(n.y,-1.,1.))/PI)); vec3 E=I.rgb+SKY*I.a;
          bool in_=vK==1||(vK==2&&r<${((out + inn) / 2).toFixed(1)}); E*=vK==1?.30:vK==2?.45:1.; float sun=max(0.,dot(n,SUN)); if(vK==1||vK==2) sun=0.; if(sun>0.) sun*=sunbeam(vP); E+=SUNLIGHT*sun;
          // 불길은 아래에서 위로 핥으며 오른다
          float t=heat; if(vK==1||vK==2){ float lick=T(vec2(a*.42,vO.y*.013-time*.21)).r*.6+T(vec2(a*1.1+.3,vO.y*.035-time*.47)).g*.4; t=heat*(.80+.36*lick)*mix(1.06,.90,clamp(vO.y/36.,0.,1.)); }
          vec3 col=c*E; vec3 R=reflect(-V,n); if(vK==0||vK==3){ float F=spec+(1.-spec)*pow(1.-saturate1(dot(n,V)),5.)*(1.-rough); col+=textureLod(tEnv,R,rough*6.5).rgb*F*(vK==3?.8:.6); vec3 H=normalize(V+SUN); float k=rough*rough,d=saturate1(dot(n,H)); d=d*d*(k*k-1.)+1.; col+=SUNLIGHT*sun*min(4.,F*k*k/(4.*d*d+1e-4)); }
          col+=ember(t)*hot*(vK==1?.92:1.); outColor=vec4(min(col,vec3(14.)),1.);
        }`,
    }),
  );
  mesh.frustumCulled = false;
  mesh.visible = false;
  return mesh;
}
