// 선물 상자: 오동나무 몸통과 뚜껑, 쪽빛 끈. 끈이 풀리고, 뚜껑이 미끄러져 나가고, 몸통이 위로 빠지며 그릇이 드러난다.
// 같은 움직임을 거꾸로 돌리면 보내는 사람의 그릇이 포장된다.
import * as THREE from 'three';
import { LIGHT } from './light.js';

const clamp = (x, a, b) => Math.min(b, Math.max(a, x)),
  mix = (a, b, t) => a + (b - a) * t,
  ease = t => ((t = clamp(t, 0, 1)), t * t * (3 - 2 * t));
const WALL = 0.95, // 판의 두께
  LID = 1.3,
  BAND = 0.78; // 끈 너비의 절반
export const OPEN = { look: 1.3, lift: 3.3, shown: 4.7, end: 5.4 }; // 초

/* ---------- 모양 ---------- */
// 모서리를 둥글린 판. 빛이 모서리에서 가늘게 맺힌다
function slab([x0, x1], [y0, y1], [z0, z1], r = 0.14) {
  const half = [(x1 - x0) / 2, (y1 - y0) / 2, (z1 - z0) / 2],
    mid = [(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2],
    P = [],
    N = [],
    X = [];
  for (let axis = 0; axis < 3; axis++)
    for (const side of [1, -1]) {
      const [b, c] = [(axis + 1) % 3, (axis + 2) % 3],
        line = h => [-h, -h + r * 0.4, -h + r, h - r, h - r * 0.4, h],
        base = P.length / 3;
      for (const v of line(half[c]))
        for (const u of line(half[b])) {
          const p = [];
          p[axis] = side * half[axis];
          p[b] = u;
          p[c] = v;
          const q = p.map((x, i) => clamp(x, -half[i] + r, half[i] - r)),
            n = p.map((x, i) => x - q[i]),
            l = Math.hypot(...n);
          P.push(...q.map((x, i) => mid[i] + x + (n[i] / l) * r));
          N.push(...n.map(x => x / l));
        }
      for (let j = 0; j < 5; j++)
        for (let i = 0; i < 5; i++) {
          const k = base + j * 6 + i;
          X.push(...(side > 0 ? [k, k + 1, k + 7, k, k + 7, k + 6] : [k, k + 7, k + 1, k, k + 6, k + 7]));
        }
    }
  return { P, N, X };
}
function join(parts) {
  const P = [],
    N = [],
    K = [],
    X = [];
  parts.forEach(([s, kind]) => {
    const base = P.length / 3;
    P.push(...s.P);
    N.push(...s.N);
    for (let i = 0; i < s.P.length / 3; i++) K.push(kind);
    X.push(...s.X.map(i => i + base));
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
  g.setAttribute('kind', new THREE.Float32BufferAttribute(K, 1));
  g.setIndex(X);
  return g;
}
// 줄을 따라가는 띠. path: 가운데 점들, wide: 띠가 누운 쪽, way: 띠의 길이를 재기 시작하는 값
function strip(path, wide, half = BAND) {
  const P = [],
    N = [],
    S = [],
    X = [],
    a = new THREE.Vector3(),
    n = new THREE.Vector3();
  let s = 0;
  path.forEach((p, i) => {
    if (i) s += p.distanceTo(path[i - 1]);
    a.copy(path[Math.min(path.length - 1, i + 1)]).sub(path[Math.max(0, i - 1)]);
    const w = typeof wide === 'function' ? wide(i / (path.length - 1)) : wide;
    n.crossVectors(w, a).normalize();
    for (let k = 0; k <= 4; k++) {
      const x = k / 2 - 1,
        rise = -0.09 * x * x; // 가운데가 살짝 도톰하다
      P.push(p.x + w.x * x * half + n.x * rise, p.y + w.y * x * half + n.y * rise, p.z + w.z * x * half + n.z * rise);
      N.push(n.x + w.x * x * 0.3, n.y + w.y * x * 0.3, n.z + w.z * x * 0.3);
      S.push(s, x);
      if (i && k < 4) {
        const q = i * 5 + k;
        X.push(q - 5, q - 4, q + 1, q - 5, q + 1, q);
      }
    }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
  g.setAttribute('run', new THREE.Float32BufferAttribute(S, 2));
  g.setIndex(X);
  return g;
}

/* ---------- 상자 ---------- */
export function createBox(U) {
  const own = { pull: { value: 0 }, tied: { value: 1 }, shape: { value: new THREE.Vector3() }, tName: { value: null } };
  const shader = (head, vertex, fragment) =>
    new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3,
      side: THREE.DoubleSide,
      uniforms: { ...U, ...own },
      vertexShader: `centroid out vec3 vP,vN,vO,vM; ${head.replaceAll('IO', 'out')} void main(){ vec3 o=position; vO=o; vM=normal; ${vertex} vec4 p=modelMatrix*vec4(o,1.); vP=p.xyz; vN=mat3(modelMatrix)*normal; gl_Position=projectionMatrix*viewMatrix*p; }`,
      fragmentShader: `precision highp float; centroid in vec3 vP,vN,vO,vM; ${head.replace(/^in [^;]*;/gm, '').replaceAll('IO', 'in')} layout(location=0) out vec4 outColor; uniform sampler2D tIrr; uniform samplerCube tEnv; ${LIGHT}
        const float PI=3.14159265; vec4 T(vec2 p){ return texture(tNoise,p); }
        vec3 lit(vec3 c,vec3 n,vec3 V,float ao,float sunK,float rough,float spec){ vec4 I=texture(tIrr,vec2(atan(n.z,n.x)/(2.*PI)+.5,acos(clamp(n.y,-1.,1.))/PI)); float s=max(0.,dot(n,SUN))*sunK; if(s>0.) s*=sunbeam(vP); vec3 col=c*((I.rgb+SKY*I.a)*ao+SUNLIGHT*s);
          float F=spec+(1.-spec)*pow(1.-saturate1(dot(n,V)),5.)*(1.-rough*.9); col+=textureLod(tEnv,reflect(-V,n),rough*6.5).rgb*F*ao; vec3 H=normalize(V+SUN); float a=rough*rough,d=saturate1(dot(n,H)); d=d*d*(a*a-1.)+1.; return min(col+SUNLIGHT*s*min(4.,F*a*a/(4.*d*d+1e-4)),vec3(12.)); }
        ${fragment}`,
    });
  // shape: (몸통의 절반 너비, 키, 0). kind: 0 앞뒤 판, 1 옆 판, 2 뚜껑, 3 뚜껑 양 끝을 잡는 판
  const wood = shader(
    `in float kind; flat IO int vK; uniform vec3 shape; uniform float pull,tied;`,
    `vK=int(kind+.5);`,
    `void main(){ vec3 V=normalize(cameraPosition-vP),n=normalize(vN),m=normalize(vM); float a=shape.x; bool lid=vK>1;
      // 나뭇결: 몸통은 가로로, 뚜껑은 앞뒤로 흐른다
      vec3 q=vO; vec2 p; bool end_=false; float seam=0.;
      if(!lid){ bool sideways=abs(m.x)>abs(m.z); float along=sideways?q.z:q.x, tooth=fract(q.y/3.1+.25); float edge=a-abs(along);
        // 모서리의 사개맞춤: 두 판의 손가락이 번갈아 물린다
        bool mine=sideways?tooth<.5:tooth>=.5; if(abs(m.y)<.6&&edge<${WALL.toFixed(2)}&&max(abs(q.x),abs(q.z))>a-.2&&!mine) end_=true;
        float line=min(abs(tooth-.5),min(tooth,1.-tooth))*3.1; seam=abs(m.y)<.6&&max(abs(q.x),abs(q.z))>a-.2?max(smoothstep(.05,.015,abs(edge-${WALL.toFixed(2)})),step(edge,${WALL.toFixed(2)})*smoothstep(.05,.015,line)):0.;
        p=vec2(along+(sideways?37.:0.)+sign(m.x+m.z)*13.,q.y); if(abs(m.y)>.6) p=vec2(q.x+q.z,abs(q.x)>abs(q.z)?q.x:q.z); }
      else { float cut=abs(q.x)-(a-1.9); bool cap=cut>0.; p=cap?vec2(q.z+61.,q.x+q.y):vec2(q.x+23.,q.z+q.y*1.); { float fw=fwidth(cut); seam=m.y>.5?smoothstep(.05+fw,.015,abs(cut))*min(1.,.05/(fw+.01)):0.; } if(abs(m.x)>.6&&!cap) end_=true; if(cap&&abs(m.z)>.6) end_=true; }
      float w=T(p*vec2(.0023,.016)).r, ring=T(vec2(p.x*.0017,p.y*.036+w*.30)).g, fine=T(vec2(p.x*.008,p.y*.26)).b, hair=T(vec2(p.x*.02+.3,p.y*.8)).b;
      float t=smoothstep(.34,.70,ring); vec3 c=mix(vec3(.56,.41,.255),vec3(.40,.262,.148),t*.72+.22*(fine-.5)); c*=.88+.24*hair; c*=.90+.2*w;
      if(end_){ float g=T(p*vec2(.09,.13)).b; c=mix(vec3(.36,.235,.135),vec3(.27,.17,.095),g)*(.9+.2*w); }
      c*=1.-.62*seam;
      n=normalize(n+vec3(0.,1.,0.)*(fine-.5)*.05+normalize(vec3(n.z,0.,-n.x)+1e-4)*(hair-.5)*.04);
      // 가려진 정도: 물레에 닿은 아래쪽, 뚜껑 밑, 끈의 둘레, 열린 속
      vec3 wP=vP; float ao=1.,sunK=1.; bool in_=!lid&&max(abs(q.x),abs(q.z))<a-.4&&abs(m.y)<.6;
      if(in_){ float deep=(shape.y-q.y)/(2.*a); ao=mix(.62,.09,smoothstep(0.,1.1,deep)); float up=(uBox.z-wP.y)/SUN.y; vec2 h=boxed(wP.xz+SUN.xz*up); float room=a-${WALL.toFixed(2)}; h=smoothstep(room+.4,room-.4,abs(h)); sunK=h.x*h.y*step(uBox.w,1.5)*potClear(wP,SUN,.03,.4,false,12); c*=.95; }
      else { if(!lid) ao*=mix(.42,1.,smoothstep(-.6,4.5,wP.y))*mix(mix(1.,.62,step(1.5,uBox.w)),1.,smoothstep(0.,1.1,shape.y-q.y));
        float b=lid?(m.y>.5?min(abs(q.x),abs(q.z)):abs(m.x)>.6?abs(q.z):abs(q.x)):(abs(m.x)>abs(m.z)?abs(q.z):abs(q.x)); float s=lid?max(abs(q.x),abs(q.z)):a+shape.y-q.y; ao*=1.-.42*smoothstep(${(BAND + 0.75).toFixed(2)},${BAND.toFixed(2)},b)*step(pull,s);
        if(lid&&m.y>.5) ao*=1.-.38*tied*smoothstep(6.,1.,length(q.xz)); if(lid&&m.y<-.5) ao*=.5; }
      outColor=vec4(lit(c,n,V,ao,sunK,.56+.2*t,.04),1.); }`,
  );
  const cord = shader(
    `in vec2 run; centroid IO vec2 vR; uniform float pull;`,
    `vR=run; if(pull>.01) o+=normal*1.5*exp(-max(0.,run.x-pull)*.55)*smoothstep(0.,2.,pull);`,
    `uniform float loose; void main(){ if(vR.x<pull) discard; vec3 V=normalize(cameraPosition-vP),n=normalize(vN); if(dot(n,V)<0.) n=-n; float x=vR.y*${BAND.toFixed(2)};
      // 두 겹으로 짠 무명 끈: 씨실과 날실, 가장자리의 흰 줄
      float weft=abs(fract(vR.x*5.5+step(0.,sin(x*34.))*.5)-.5)*2., warp=.5+.5*cos(x*34.); float px=length(vec2(dFdx(vR.x),dFdy(vR.x)))*5.5; float weave=mix(weft*.6+warp*.4,.5,smoothstep(.25,.7,px)); vec4 k=T(vR*vec2(.03,.2));
      vec3 c=mix(vec3(.030,.052,.118),vec3(.066,.098,.190),weave)*(.8+.4*k.r); float fw=fwidth(x), pale=smoothstep(.035+fw,.0,abs(abs(x)-${(BAND * 0.72).toFixed(3)})-.035)*min(1.,.07/(fw+.02)); c=mix(c,vec3(.52,.47,.38)*(.72+.4*weave),pale);
      n=normalize(n+(weave-.5)*.22*normalize(cross(n,vec3(.3,1.,.2))));
      float ao=mix(.55,1.,smoothstep(-.4,4.,vP.y))*mix(.62,1.,smoothstep(1.,.72,abs(vR.y))); outColor=vec4(lit(c,n,V,ao,1.,.86,.035),1.); }`,
  );
  const paper = shader(
    `centroid IO vec2 vU; uniform sampler2D tName;`,
    `vU=uv; o.z+=.32*(1.-uv.y)*(1.-uv.y);`,
    `void main(){ vec3 V=normalize(cameraPosition-vP),n=normalize(vN); if(dot(n,V)<0.) n=-n; vec4 k=T(vU*vec2(.21,.5)),f=T(vU*vec2(.9,.6)+.3); float ink=texture(tName,vU).r; vec3 c=vec3(.93,.885,.78)*(.92+.14*k.r)*(.95+.1*f.b); c=mix(c,vec3(.045,.036,.032),ink*(.86+.2*k.g)); n=normalize(n+vec3(f.r-.5,f.g-.5,0.)*.09); outColor=vec4(lit(c,n,V,.94,1.,.9,.03),1.); }`,
  );

  const group = new THREE.Group(),
    body = new THREE.Mesh(undefined, wood),
    lid = new THREE.Group(),
    top = new THREE.Mesh(undefined, wood),
    straps = new THREE.Group(),
    bow = new THREE.Group();
  const page = document.createElement('canvas');
  [page.width, page.height] = [256, 640];
  const written = new THREE.CanvasTexture(page);
  written.anisotropy = 4;
  own.tName.value = written;
  const tag = new THREE.Mesh(new THREE.PlaneGeometry(4.4, 11, 1, 10).translate(0, -5.5, 0), paper),
    thread = new THREE.Mesh(undefined, cord);
  lid.add(top, tag);
  group.add(body, lid, straps, bow);
  group.visible = false;

  const v = (x, y, z) => new THREE.Vector3(x, y, z),
    Y = v(0, 1, 0);
  let half = 10,
    tall = 20,
    loops = [],
    tails = [];
  const clear = g => {
    for (const m of [...g.children]) {
      m.geometry.dispose();
      g.remove(m);
    }
  };
  // 그릇에 꼭 맞는 상자를 짠다
  function fit(H, R) {
    half = Math.max(8.2, R + 1.3 + WALL);
    tall = H + 1.6;
    const a = half,
      b = half - WALL;
    own.shape.value.set(a, tall, 0);
    body.geometry?.dispose();
    body.geometry = join([
      [slab([-a, a], [0, tall], [b, a]), 0],
      [slab([-a, a], [0, tall], [-a, -b]), 0],
      [slab([b, a], [0, tall], [-b - 0.1, b + 0.1]), 1],
      [slab([-a, -b], [0, tall], [-b - 0.1, b + 0.1]), 1],
    ]);
    top.geometry?.dispose();
    const c = a + 0.28;
    top.geometry = join([
      [slab([-c, c], [0, LID], [-c, c], 0.24), 2],
      [slab([-b + 0.15, b - 0.15], [-0.8, 0.1], [-b + 0.15, b - 0.15]), 2],
    ]);
    clear(straps);
    clear(bow);
    const up = tall + LID + 0.1;
    [0, 1, 2, 3].forEach(k => {
      const d = v(Math.cos((k * Math.PI) / 2), 0, Math.sin((k * Math.PI) / 2)),
        out = c + 0.1,
        lift = k % 2 ? 0.05 : 0,
        path = [];
      for (let i = 0; i <= 12; i++) path.push(d.clone().multiplyScalar((out - 0.35) * (i / 12)).setY(up + lift)); // prettier-ignore
      for (let i = 1; i <= 6; i++) {
        const t = (i / 6) * (Math.PI / 2);
        path.push(
          d
            .clone()
            .multiplyScalar(out - 0.35 + 0.35 * Math.sin(t))
            .setY(up + lift - 0.35 + 0.35 * Math.cos(t)),
        );
      }
      // 뚜껑 턱을 지나 몸통에 붙어 내려간다
      for (let i = 1; i <= 22; i++) {
        const y = mix(up - 0.35, -0.02, i / 22);
        path.push(
          d
            .clone()
            .multiplyScalar(mix(out, a + 0.12, ease((tall + 0.2 - y) / 2.4)))
            .setY(y),
        );
      }
      straps.add(new THREE.Mesh(strip(path, v(-d.z, 0, d.x).negate()), cord));
    });
    // 나비매듭: 고리 둘과 늘어진 두 끝, 가운데를 감은 매듭. 끈의 넓은 면이 앞을 보게 살짝 눕는다
    loops = [1, -1].map(side => {
      const path = [];
      for (let i = 0; i <= 36; i++) {
        const t = (i / 36) * Math.PI * 2,
          r = 6.6 * Math.sin(t / 2) ** 1.15,
          open = Math.sin(t) * (1.5 * Math.sin(t / 2) + 0.3);
        path.push(v(side * r, 1 + 1.15 * Math.sin(t / 2) + open, 0.5 + r * 0.2 - open * 0.55));
      }
      return new THREE.Mesh(
        strip(path, u => v(-0.2 * side, -0.5 - 0.12 * Math.sin(u * Math.PI), 0.82).normalize(), BAND * 1.25),
        cord,
      );
    });
    tails = [1, -1].map(side => {
      const path = [];
      for (let i = 0; i <= 20; i++) {
        const t = i / 20;
        path.push(v(side * (0.2 + 4.4 * t), 0.75 + 0.85 * Math.sin(t * 2.8) - 0.5 * t, 0.7 + 5.2 * t ** 1.15));
      }
      return new THREE.Mesh(
        strip(
          path,
          v(0.76 * side, 0, -0.65)
            .multiplyScalar(-side)
            .normalize(),
          BAND * 1.2,
        ),
        cord,
      );
    });
    const knot = [];
    for (let i = 0; i <= 18; i++) {
      const t = (i / 18) * Math.PI * 2 - Math.PI / 2;
      knot.push(v(0.12 * Math.sin(t * 2), 1.02 + 0.98 * Math.sin(t), 0.35 + 1.15 * Math.cos(t)));
    }
    bow.add(...loops, ...tails, new THREE.Mesh(strip(knot, v(1, 0, 0), BAND * 1.3), cord));
    bow.position.y = up;
    for (const m of [body, top, tag, thread, ...straps.children, ...bow.children]) m.frustumCulled = false;
    tag.scale.setScalar(Math.min(1.05, (tall - 0.8) / 11));
    tag.position.set(0.35, LID - 0.2, c + 0.24);
    tag.rotation.z = -0.045;
  }
  // 종이 꼬리표에 이름을 세로로 쓴다
  function write(name) {
    const g = page.getContext('2d'),
      letters = Array.from(name);
    g.fillStyle = '#000';
    g.fillRect(0, 0, 256, 640);
    tag.visible = letters.length > 0;
    const columns = letters.length > 6 ? 2 : 1,
      rows = Math.ceil(letters.length / columns),
      size = Math.min(columns > 1 ? 92 : 128, 540 / Math.max(rows, 1) / 1.08);
    g.fillStyle = '#fff';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.font = `${size}px 'Apple Myungjo', AppleMyungjo, 'Noto Serif KR', 'Noto Serif CJK KR', 'Nanum Myeongjo', Batang, serif`;
    letters.forEach((letter, i) => {
      const column = Math.floor(i / rows),
        x = columns > 1 ? 128 + (column ? -1 : 1) * size * 0.58 : 128;
      g.fillText(letter, x, 320 + ((i % rows) - (rows - 1) / 2) * size * 1.08);
    });
    written.needsUpdate = true;
  }
  write('');

  const right = new THREE.Vector3();
  let t = 0;
  return {
    group,
    fit,
    write,
    get t() {
      return t;
    },
    get half() {
      return half;
    },
    get tall() {
      return tall + LID;
    },
    // at: 0 묶인 상자 ~ OPEN.end 다 열림. null이면 치운다. turn: 상자가 돌아간 각도, to: 뚜껑이 미끄러져 갈 쪽(수평 방향)
    pose(at, turn = 0, to = right.set(1, 0, 0), sway = 0) {
      group.visible = at !== null && at < OPEN.end;
      if (!group.visible) {
        U.uBox.value.w = 0;
        return;
      }
      t = at;
      group.rotation.y = turn;
      U.uBoxTurn.value.set(Math.cos(turn), Math.sin(turn));
      const untie = ease(t / 0.75),
        slip = clamp((t - 0.5) / 0.95, 0, 1) ** 1.7,
        rise = ease((t - 1.35) / 0.6),
        slide = clamp((t - 1.6) / 1.7, 0, 1),
        lift = clamp((t - OPEN.lift) / (OPEN.end - OPEN.lift), 0, 1);
      own.tied.value = 1 - untie;
      own.pull.value = slip * (half + tall + LID + 2);
      straps.visible = slip < 1;
      bow.visible = untie < 1;
      loops.forEach((m, i) => m.scale.setScalar(Math.max(0.02, (1 - untie) * (1 + 0.012 * Math.sin(sway * 1.3 + i * 2)))));
      tails.forEach((m, i) => {
        m.scale.setScalar(mix(1 + 0.4 * Math.sin(untie * Math.PI), 0.02, ease(untie * 2 - 1)));
        m.rotation.x = 0.03 * Math.sin(sway * 0.9 + i * 1.7);
      });
      // 뚜껑은 살짝 들렸다가 옆으로 미끄러져 나간다
      const away = ease(slide ** 1.3) * 95,
        c = Math.cos(turn),
        s = Math.sin(turn);
      lid.position.set((to.x * c - to.z * s) * away, tall + 2.6 * rise + 5 * slide * slide, (to.x * s + to.z * c) * away);
      lid.rotation.z = -0.1 * rise * slide;
      lid.visible = slide < 1;
      tag.rotation.x = 0.02 * Math.sin(sway * 1.1) + 0.12 * rise;
      // 바닥이 없는 몸통이 무겁게 떠올라 화면 밖으로 나간다
      const y = 92 * lift ** 2.1 * (1.4 - 0.4 * lift);
      body.position.y = y;
      group.updateMatrixWorld(true);
      U.uBox.value.set(half, y, y + tall + (lid.visible && slide < 0.12 ? LID : 0), slide < 0.12 ? 2 : 1);
    },
  };
}
