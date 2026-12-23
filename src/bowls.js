// 유약 사발 다섯 개. 작업대를 미끄러져 들어오고, 고른 것이 떠올라 그릇 위로 기울며 유약을 붓는다.
import * as THREE from 'three';
import { LIGHT } from './light.js';
import { TABLE } from './studio.js';

const TOP = 4.9; // 사발 높이
const PROFILE = [[0.01, 0.35], [1.7, 0.35], [1.75, 0], [2.15, 0], [2.2, 0.5], [3.2, 1.3], [4.1, 2.7], [4.5, 4.2], [4.62, 4.75], [4.52, 4.93], [4.34, 4.8], [4.22, 4.2], [3.8, 2.8], [2.9, 1.5], [0.01, 0.95]]; // prettier-ignore
const LEVEL = 3.7;
const clamp = (x, a, b) => Math.min(b, Math.max(a, x)),
  mix = (a, b, t) => a + (b - a) * t,
  ease = t => ((t = clamp(t, 0, 1)), t * t * (3 - 2 * t));

export function createBowls(U, glazes) {
  const smoothed = new THREE.SplineCurve(PROFILE.slice(4).map(p => new THREE.Vector2(...p))).getPoints(44),
    body = new THREE.LatheGeometry([...PROFILE.slice(0, 4).map(p => new THREE.Vector2(...p)), ...smoothed], 56),
    pool = new THREE.CircleGeometry(4.12, 48).rotateX(-Math.PI / 2).translate(0, LEVEL, 0);
  const shader = (fragment, extra = {}) =>
    new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3,
      side: THREE.DoubleSide,
      uniforms: { ...U, ...extra },
      vertexShader: `centroid out vec3 vP,vN,vO; void main(){ vec4 p=modelMatrix*vec4(position,1.); vP=p.xyz; vO=position; vN=mat3(modelMatrix)*normal; gl_Position=projectionMatrix*viewMatrix*p; }`,
      fragmentShader: `precision highp float; centroid in vec3 vP,vN,vO; layout(location=0) out vec4 outColor; uniform sampler2D tIrr; uniform samplerCube tEnv; ${LIGHT}
        const float PI=3.14159265; vec4 irr(vec3 n){ return texture(tIrr,vec2(atan(n.z,n.x)/(2.*PI)+.5,acos(clamp(n.y,-1.,1.))/PI)); }
        vec3 lit(vec3 c,vec3 n,vec3 V,float ao,float rough,float spec){ vec4 I=irr(n); float s=max(0.,dot(n,SUN)); if(s>0.) s*=sunbeam(vP)*potClear(vP,SUN,.03,.2,false,10); vec3 col=c*((I.rgb+SKY*I.a)*ao*bellShade(vP)+SUNLIGHT*s*smoothstep(.3,.8,ao)+fireLight(vP,n));
          float F=spec+(1.-spec)*pow(1.-saturate1(dot(n,V)),5.)*(1.-rough*.9); col+=textureLod(tEnv,reflect(-V,n),rough*6.5).rgb*F*ao; vec3 H=normalize(V+SUN); float a=max(.006,rough*rough),d=saturate1(dot(n,H)); d=d*d*(a*a-1.)+1.; return min(col+SUNLIGHT*s*min(6.,F*a*a/(4.*d*d+1e-4)),vec3(12.)); }
        ${fragment}`,
    });
  const clay = shader(`uniform vec3 raw; uniform float nth; void main(){ vec3 V=normalize(cameraPosition-vP),n=normalize(vN); if(dot(n,V)<0.) n=-n; float r=length(vO.xz), a=atan(vO.z,vO.x); bool in_=vO.y>.9&&r<mix(2.,4.45,smoothstep(.9,4.8,vO.y));
      vec4 k=texture(tNoise,vec2(a*.32+nth*.37,vO.y*.09)), g=texture(tNoise,vec2(a*1.6,vO.y*.5+nth)); vec3 c=mix(vec3(.155,.098,.066),vec3(.225,.150,.105),k.r)*(.82+.36*g.b); n=normalize(n+vec3(0.,1.,0.)*(texture(tNoise,vec2(nth*.2,vO.y*.16)).b-.5)*.12);
      // 유약이 넘쳐 흐른 자국
      float spill=smoothstep(.02,.0,(4.9-vO.y)/5.-(texture(tNoise,vec2(a*.55+nth*.31,.2)).r-.42)*.75); if(in_) spill=smoothstep(${(LEVEL + 0.1).toFixed(1)}-1.,${LEVEL.toFixed(1)}+.5,vO.y+1.); c=mix(c,raw*(.8+.25*g.b),spill*.94);
      float ao=(in_?.72:1.)*mix(.32,1.,smoothstep(-.4,3.4,vO.y)); outColor=vec4(lit(c,n,V,ao,mix(.62,.5,spill),.04),1.); }`, { raw: { value: null }, nth: { value: 0 } }), // prettier-ignore
    liquid = shader(`uniform vec3 raw; uniform float nth,stir; void main(){ vec3 V=normalize(cameraPosition-vP); float r=length(vO.xz); vec2 w=vec2(texture(tNoise,vO.xz*.022+nth+time*.006).r,texture(tNoise,vO.xz*.022+nth*1.7-time*.005).g)-.5; vec3 n=normalize(normalize(vN)+vec3(w.x,0.,w.y)*(.10+stir*.5));
      vec4 k=texture(tNoise,vO.xz*.035+nth); vec3 c=raw*(.80+.22*k.r); c*=mix(.62,1.,smoothstep(4.15,3.5,r)); outColor=vec4(lit(c,n,V,.86,.13,.03),1.); }`, { raw: { value: null }, nth: { value: 0 }, stir: { value: 0 } }); // prettier-ignore
  const group = new THREE.Group();
  group.visible = false;
  const uniforms = (m, i) => {
    const { glslVersion, side, vertexShader, fragmentShader } = m; // clone()은 함께 쓰는 빛까지 복사해 버린다
    const own = { raw: { value: new THREE.Vector3(...glazes[i].raw) }, nth: { value: i * 0.618 }, stir: { value: 0 } };
    return new THREE.ShaderMaterial({ glslVersion, side, vertexShader, fragmentShader, uniforms: { ...m.uniforms, ...own } });
  };
  const list = glazes.map((_, i) => {
    const holder = new THREE.Group(),
      a = new THREE.Mesh(body, uniforms(clay, i)),
      b = new THREE.Mesh(pool, uniforms(liquid, i));
    holder.add(a, b);
    a.frustumCulled = b.frustumCulled = false;
    group.add(holder);
    return { holder, stir: b.material.uniforms.stir, home: new THREE.Vector3(), away: new THREE.Vector3(), at: new THREE.Vector3() };
  });
  // 작업대에 닿은 그늘
  const spots = glazes.map(() => new THREE.Vector4(0, 0, 0, 0)),
    shade = new THREE.Mesh(
      new THREE.PlaneGeometry(260, 200).rotateX(-Math.PI / 2),
      new THREE.ShaderMaterial({
        glslVersion: THREE.GLSL3,
        transparent: true,
        depthWrite: false,
        uniforms: { spots: { value: spots } },
        vertexShader: `out vec2 vP; void main(){ vec3 p=position+vec3(0.,${(TABLE + 0.07).toFixed(2)},0.); vP=p.xz; gl_Position=projectionMatrix*viewMatrix*vec4(p,1.); }`,
        fragmentShader: `precision highp float; in vec2 vP; out vec4 o; uniform vec4 spots[${glazes.length}]; void main(){ float k=1.; for(int i=0;i<${glazes.length};i++){ vec2 d=vP-spots[i].xy; float up=spots[i].z; float l=length(d-vec2(1.1,-.5)*(1.+up*.4)); k*=1.-(.80*smoothstep(3.4+up*.5,1.4,length(d))+.46*smoothstep(8.5+up,2.,l))*exp(-up*.22); } if(k>.995) discard; o=vec4(.05,.03,.015,1.-k); }`,
      }),
    );
  shade.frustumCulled = false;
  shade.renderOrder = 5;
  group.add(shade);
  // 쏟아지는 줄기
  const flow = { from: new THREE.Vector3(), to: 0, tail: 0, thick: 0 },
    stream = new THREE.Mesh(
      new THREE.CylinderGeometry(1, 1, 1, 14, 24, true).translate(0, -0.5, 0),
      shader(`uniform vec3 raw; void main(){ vec3 V=normalize(cameraPosition-vP),n=normalize(vN); if(dot(n,V)<0.) n=-n; n=normalize(n+vec3(0.,texture(tNoise,vec2(.3,vP.y*.03+time*1.6)).r-.5,0.)*.5); outColor=vec4(lit(raw*.86,n,V,1.,.12,.04),1.); }`, { raw: { value: new THREE.Vector3() } }), // prettier-ignore
    );
  stream.frustumCulled = false;
  stream.visible = false;
  group.add(stream);

  let shown = 0,
    wanted = 0,
    pouring = null;
  const q = new THREE.Vector3();
  return {
    group,
    list,
    get busy() {
      return pouring !== null;
    },
    get here() {
      return shown;
    },
    show: on => (wanted = on ? 1 : 0),
    place(i, home, away) {
      list[i].home.copy(home);
      list[i].away.copy(away);
    },
    // rim: 유약이 닿을 테두리 자리, side: 사발이 다가오는 쪽(수평 방향)
    pour(i, rim, side) {
      pouring = { i, t: 0, rim, side };
    },
    // 붓던 것을 그만둔다
    stop: () => (pouring = null),
    // 부은 정도 0~1을 돌려준다. 붓고 있지 않으면 null
    step(dt) {
      shown = clamp(shown + (wanted ? dt / 1.5 : -dt / 1.1), 0, 1);
      group.visible = shown > 0;
      if (!group.visible) {
        pouring = null;
        return null;
      }
      let poured = null;
      stream.visible = false;
      if (pouring) {
        pouring.t += dt;
        poured = clamp((pouring.t - 1.0) / 1.7, 0, 1);
      }
      list.forEach((b, i) => {
        const k = ease(clamp(shown * 1.5 - i * 0.125, 0, 1));
        b.at.lerpVectors(b.away, b.home, 1 - (1 - k) ** 1.6);
        let tilt = 0,
          up = 0;
        if (pouring?.i === i) {
          const t = pouring.t,
            go = ease(t / 0.95) * (1 - ease((t - 2.75) / 1.05)),
            { rim, side } = pouring;
          tilt = ease((t - 0.7) / 0.45) * (1 - ease((t - 2.45) / 0.45)) * 1.12;
          // 기울어도 입술이 테두리 바로 위에 오게 한다
          q.set(rim.x + side.x * 6.2, rim.y + 4.7, rim.z + side.z * 6.2);
          up = go;
          const arc = Math.sin(Math.min(1, go) * Math.PI) * 5;
          b.at.lerp(q, go);
          b.at.y += arc * (go < 1 ? 1 : 0);
          b.stir.value = Math.min(1, tilt);
          const start = clamp((t - 0.98) / 0.22, 0, 1),
            end = clamp((t - 2.42) / 0.25, 0, 1);
          if (start > 0 && end < 1) {
            // 기울어진 사발의 입술
            const reach = 4.5 * Math.cos(tilt) + 4.75 * Math.sin(tilt),
              top = b.at.y + 4.75 * Math.cos(tilt) - 4.5 * Math.sin(tilt) + 0.15,
              length = Math.max(0.1, top - rim.y + 0.3);
            stream.visible = true;
            stream.position.set(b.at.x - side.x * reach, top - length * end, b.at.z - side.z * reach);
            const w = 0.36 * (1 - end * 0.6) * (0.7 + 0.3 * start);
            stream.scale.set(w, length * Math.max(0.01, start - end), w);
            stream.material.uniforms.raw.value.fromArray(glazes[i].raw);
          }
          if (t > 3.9) pouring = null;
        }
        b.holder.position.copy(b.at);
        b.holder.quaternion.setFromAxisAngle(pouring ? q.set(pouring.side.z, 0, -pouring.side.x).negate() : q.set(1, 0, 0), up ? tilt : 0);
        spots[i].set(b.at.x, b.at.z, Math.max(0, b.at.y - TABLE), 0);
      });
      group.updateMatrixWorld(true);
      return poured;
    },
    middle: (i, to) => to.copy(list[i].at).setY(list[i].at.y + TOP * 0.5),
  };
}
