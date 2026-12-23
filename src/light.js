// 창문, 해, 하늘. 빛을 미리 계산하는 도구(tools/bake.js)와 셰이더가 같은 값을 쓴다. 길이는 cm, 물레 윗면이 y = 0.
export const WINDOW = { x: -70, wall: -60, z0: -74, z1: 129, y0: 9, y1: 93, cols: 7, rows: 3, bar: 1.5, pier: 4 }; // pier: 두 창 사이의 벽기둥이 차지한 칸
const l = Math.hypot(0.7, 0.47, 0.4);
export const SUN = [-0.7 / l, 0.47 / l, 0.4 / l]; // 해가 있는 쪽
export const SUNLIGHT = [10.4, 8.9, 6.9];
export const SKY = [0.9, 1.0, 1.04]; // 창으로 드는 하늘빛의 색. 세기는 방향에 따라 skylight()
export const skylight = y => 4.6 + 4.2 * Math.max(0, Math.min(1, y * 1.6 + 0.25));
export const ROOM = { x0: -60, x1: 170, y0: -5.5, y1: 128, z0: -92, z1: 170 };

// 창살을 뺀 창문의 열린 자리(0~1)
export function pane(y, z) {
  const W = WINDOW;
  if (y < W.y0 || y > W.y1 || z < W.z0 || z > W.z1) return 0;
  const a = ((z - W.z0) / (W.z1 - W.z0)) * W.cols,
    b = ((y - W.y0) / (W.y1 - W.y0)) * W.rows;
  const da = (Math.abs(a - Math.round(a)) * (W.z1 - W.z0)) / W.cols,
    db = (Math.abs(b - Math.round(b)) * (W.y1 - W.y0)) / W.rows;
  if (Math.floor(a) === W.pier) return 0;
  return da < W.bar || db < W.bar ? 0 : 1;
}

const v3 = a => `vec3(${a.map(n => n.toFixed(5)).join(',')})`;
const f = n => `(${n.toFixed(4)})`;
const W = WINDOW;
// 종 모양 가마의 크기와, 문이 난 쪽(카메라가 있는 쪽)
export const BELL = { out: 19.6, inn: 15.7, tall: 38 };
export const DOOR = [Math.sin((23 * Math.PI) / 180), 0, Math.cos((23 * Math.PI) / 180)];
export const LIGHT = `
const vec3 SUN=${v3(SUN)}, SUNLIGHT=${v3(SUNLIGHT)}, SKY=${v3(SKY)};
uniform sampler2D tNoise, tWalls; uniform float time, uTop, uRmax, uBell, heat; uniform vec4 uBox; uniform vec2 uBoxTurn;
float saturate1(float x){ return clamp(x,0.,1.); }
float cover(float d,float w,float b){ return smoothstep(-b,b,d+w)-smoothstep(-b,b,d-w); }
// 햇빛이 창살과 나뭇잎 사이로 드는 정도. 창에서 멀수록 가장자리가 흐려진다
float sunbeam(vec3 p){
  float t=(${f(W.x)}-p.x)/SUN.x; if(t<0.) return 0.;
  vec3 q=p+SUN*t; float b=t*.0085+.12;
  float a=smoothstep(-b,b,q.z-${f(W.z0)})*smoothstep(-b,b,${f(W.z1)}-q.z)*smoothstep(-b,b,q.y-${f(W.y0)})*smoothstep(-b,b,${f(W.y1)}-q.y);
  float cz=${f((W.z1 - W.z0) / W.cols)}, cy=${f((W.y1 - W.y0) / W.rows)};
  float dz=(q.z-${f(W.z0)})/cz, dy=(q.y-${f(W.y0)})/cy;
  a*=1.-cover((dz-floor(dz+.5))*cz,${f(W.bar)},b); a*=1.-cover((dy-floor(dy+.5))*cy,${f(W.bar)},b);
  a*=1.-cover(q.z-${f(W.z0 + ((W.pier + 0.5) * (W.z1 - W.z0)) / W.cols)},${f((W.z1 - W.z0) / W.cols / 2)},b);
  // 창밖 나무: 큰 가지와 잔잎이 서로 다른 박자로 흔들린다
  vec2 s=vec2(sin(time*.31)+.5*sin(time*.73+1.),sin(time*.23+2.)*.6)*1.1; vec2 l=vec2(q.z,q.y)*.0042;
  float big=textureLod(tNoise,l+s*.0016,2.).r, leaf=textureLod(tNoise,l*2.7+s*.007+.37,2.6).g;
  float shade=smoothstep(.50,.66,big*.62+leaf*.42+(q.y-52.)*.0016);
  return a*(1.-.8*shade);
}
// 가마(위에서 내려와 그릇을 씌우는 종). uBell: 아래 끝의 높이. 내려와 있지 않으면 아주 높다
const float BELL=${f(BELL.out)}, BELLIN=${f(BELL.inn)}, BELLTALL=${f(BELL.tall)};
const vec3 DOOR=${v3(DOOR)};
// 달아오른 물건이 스스로 내는 빛. t: 0 차가움 ~ 1 노란 불빛
vec3 ember(float t){ t=max(t,0.); float a=t*t*t; return vec3(9.*a,3.7*a*t*t,.85*a*a*t*t); }
// 선물 상자. uBox: (절반 너비, 아래 끝, 위 끝, 0 없음 | 1 뚜껑 열림 | 2 닫힘), uBoxTurn: 돌아간 각도의 cos, sin
vec2 boxed(vec2 p){ return vec2(uBoxTurn.x*p.x-uBoxTurn.y*p.y,uBoxTurn.y*p.x+uBoxTurn.x*p.y); }
float boxClear(vec3 p,vec3 d,float soft){
  float a=uBox.x, h=(uBox.z-uBox.y)*.5; vec3 q=vec3(boxed(p.xz),p.y).xzy, w=vec3(boxed(d.xz),d.y).xzy; q.y-=uBox.y+h;
  if(max(abs(q.x),abs(q.z))<a&&abs(q.y)<h){ if(uBox.w>1.5) return 0.; vec2 o=abs(q.xz+w.xz*(h-q.y)/max(w.y,.01)); o=smoothstep(a-.6,a-1.3,o); return o.x*o.y; }
  float mid=-dot(q,w), R=length(vec2(a*1.415,h))+1.5; if(dot(q,q)-mid*mid>R*R||mid<-R) return 1.; float v=1.,t=max(.15,mid-R);
  for(int i=0;i<18;i++){ vec3 e=abs(q+w*t)-vec3(a,h,a); float s=length(max(e,0.))+min(max(e.x,max(e.y,e.z)),0.); v=min(v,s/(t*soft+.12)); if(v<-1.||t>mid+R) break; t+=max(abs(s)*.92,.45); }
  return smoothstep(-1.,1.,v);
}
float boxShade(vec3 p){
  vec2 q=abs(boxed(p.xz))-uBox.x; float far=length(max(q,0.)), gap=uBox.y-p.y;
  if(max(q.x,q.y)<0.&&p.y<uBox.z) return gap>0.?1.-.86*exp(-gap/7.):uBox.w>1.5?.03:mix(.92,.10,smoothstep(0.,1.15,(uBox.z-p.y)/(2.*uBox.x)));
  return 1.-(.50*exp(-far/2.2)+.34*exp(-far/11.))*exp(-max(gap-5.,0.)/9.)*step(p.y,uBox.z);
}
// 햇빛이 가마나 상자에 가리지 않는 정도
float bellClear(vec3 p,vec3 d,float soft){
  if(uBox.w>.5) return boxClear(p,d,soft); if(uBell>90.) return 1.;
  float a=dot(d.xz,d.xz)+1e-5,b=dot(p.xz,d.xz),c=dot(p.xz,p.xz); float t=-b/a, near=sqrt(max(0.,c-b*b/a)), D=sqrt(max(0.,b*b-a*(c-BELL*BELL)))/a; float t1=t+D; if(t1<=0.) return 1.;
  float k=soft*max(t1,1.)+.3, y1=p.y+d.y*t1, y0=c<BELL*BELL?y1:p.y+d.y*(t-D); float lo=min(y0,y1),hi=max(y0,y1);
  return 1.-smoothstep(BELL+k,BELL-k,near)*smoothstep(uBell-k,uBell+k,hi)*smoothstep(uBell+BELLTALL+k,uBell+BELLTALL-k,lo);
}
// 창에서 오는 부드러운 빛이 가마나 상자 안팎에서 남는 정도
float bellShade(vec3 p){
  if(uBox.w>.5) return boxShade(p); if(uBell>90.) return 1.; float r=length(p.xz);
  float in_=smoothstep(uBell-7.,uBell+9.,p.y)*.84, out_=.62*smoothstep(26.,3.,uBell-p.y)*smoothstep(46.,BELL,r);
  return 1.-mix(in_,out_,smoothstep(BELLIN,BELLIN+1.5,r));
}
// 가마 안의 불빛, 그리고 문으로 새어 나온 불빛
vec3 fireLight(vec3 p,vec3 n){
  if(heat<.01||uBell>90.) return vec3(0.); float r=length(p.xz); vec3 e=ember(heat)*(.93+.07*sin(time*7.+sin(time*3.1)*2.));
  float in_=smoothstep(uBell-5.,uBell+5.,p.y)*smoothstep(BELLIN+1.,BELLIN-.5,r);
  vec3 q=DOOR*BELL*.7+vec3(0.,uBell+13.,0.)-p; float l=dot(q,q); q/=sqrt(l); float out_=max(0.,dot(n,q))*max(0.,dot(normalize(p.xz+1e-4),DOOR.xz)-.1)*150./(l+60.)*step(BELLIN,r);
  return e*(in_+out_*.8);
}
vec2 wallAt(float y){ return textureLod(tWalls,vec2(clamp(y/uTop,0.,1.)*(127./128.)+.5/128.,.5),0.).rg; }
// 점 p에서 d 쪽을 볼 때 그릇이 가리지 않는 정도. soft는 빛의 크기(탄젠트). 그릇은 돌림대칭이라 옆모습만으로 계산된다
float potClear(vec3 p,vec3 d,float soft,float start,bool hollow,int steps){
  float R=uRmax+2.+soft*4., a=dot(d.xz,d.xz)+1e-5, b=dot(p.xz,d.xz), c=dot(p.xz,p.xz)-R*R, D=b*b-a*c; if(D<0.) return 1.;
  D=sqrt(D); float t0=max(start,(-b-D)/a), t1=(-b+D)/a, high=uTop+(hollow?.0:1.5);
  if(d.y>1e-4) t1=min(t1,(high-p.y)/d.y); else if(d.y<-1e-4){ if(p.y>high) t0=max(t0,(high-p.y)/d.y); t1=min(t1,-p.y/d.y); }
  if(t1<=t0) return 1.;
  float v=1.; float n=float(steps);
  for(int i=0;i<steps;i++){ float k=(float(i)+.5)/n, t=mix(t0,t1,hollow?k:k*k*.4+k*.6); vec3 q=p+d*t; float rho=length(q.xz); vec2 w=wallAt(q.y);
    float e=hollow? w.y-rho : (q.y>uTop? length(vec2(max(rho-w.x,0.),q.y-uTop)) : rho-w.x);
    v=min(v,e/(t*soft)); }
  return smoothstep(-1.,1.,v);
}
`;

// 여러 결의 잡음을 한 장에 담는다. r: 뭉게구름 같은 큰 결, g: 작은 결, b: 알갱이, a: 금이 간 자리까지의 거리
export function noisePixels(size = 256) {
  const hash = (x, y, s) => {
    let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(s, 1274126177)) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  };
  const value = (u, v, n, s) => {
    const x = u * n,
      y = v * n,
      i = Math.floor(x),
      j = Math.floor(y),
      a = x - i,
      b = y - j,
      p = a * a * a * (a * (a * 6 - 15) + 10),
      q = b * b * b * (b * (b * 6 - 15) + 10);
    const g = (x, y) => hash(((x % n) + n) % n, ((y % n) + n) % n, s);
    const A = g(i, j),
      B = g(i + 1, j),
      C = g(i, j + 1),
      D = g(i + 1, j + 1);
    return A + (B - A) * p + (C - A) * q + (A - B - C + D) * p * q;
  };
  const fbm = (u, v, n, o, s) => {
    let sum = 0,
      amp = 0.5,
      total = 0;
    for (let i = 0; i < o; i++) {
      sum += value(u, v, n << i, s + i) * amp;
      total += amp;
      amp *= 0.52;
    }
    return sum / total;
  };
  const CELLS = 9;
  const crack = (u, v) => {
    const x = u * CELLS + (value(u, v, 7, 90) - 0.5) * 0.5,
      y = v * CELLS + (value(u, v, 7, 91) - 0.5) * 0.5,
      i = Math.floor(x),
      j = Math.floor(y);
    let best = 9,
      mx = 0,
      my = 0;
    const at = (a, b) => {
      const p = ((a % CELLS) + CELLS) % CELLS,
        q = ((b % CELLS) + CELLS) % CELLS;
      return [a + 0.1 + 0.8 * hash(p, q, 7) - x, b + 0.1 + 0.8 * hash(p, q, 8) - y];
    };
    for (let b = -1; b < 2; b++)
      for (let a = -1; a < 2; a++) {
        const [dx, dy] = at(i + a, j + b),
          d = dx * dx + dy * dy;
        if (d < best) {
          best = d;
          mx = dx;
          my = dy;
        }
      }
    let edge = 9;
    for (let b = -2; b < 3; b++)
      for (let a = -2; a < 3; a++) {
        const [dx, dy] = at(i + a, j + b),
          ex = dx - mx,
          ey = dy - my,
          l = Math.hypot(ex, ey);
        if (l > 1e-4) edge = Math.min(edge, ((mx + dx) * ex + (my + dy) * ey) / (2 * l));
      }
    return edge;
  };
  const out = new Float32Array(size * size * 4);
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const u = x / size,
        v = y / size,
        i = (y * size + x) * 4;
      out[i] = fbm(u, v, 4, 5, 1);
      out[i + 1] = fbm(u, v, 9, 4, 20);
      out[i + 2] = fbm(u, v, 48, 2, 40);
      out[i + 3] = crack(u, v);
    }
  return out;
}
