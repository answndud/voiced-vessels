// 그릇 그리기. 옆모습(shape.js)을 자료 텍스처로 올리면 셰이더가 돌려서 펼친다. 젖은 흙과 구운 청자는 같은 물건의 두 상태다.
import * as THREE from 'three';
import { FOOT, openness, POINTS, PARTS, section, walls } from './shape.js';
import { LIGHT, ROOM } from './light.js';

const INNER = PARTS.foot + PARTS.outer + (PARTS.lip >> 1);

export function createVessel(U, small) {
  const around = small ? 128 : 192;
  const rows = new Float32Array(POINTS * 3 * 4),
    tRows = new THREE.DataTexture(rows, POINTS, 3, THREE.RGBAFormat, THREE.FloatType);
  const wall = new Uint16Array(128 * 2),
    tWalls = new THREE.DataTexture(wall, 128, 1, THREE.RGFormat, THREE.HalfFloatType);
  tWalls.minFilter = tWalls.magFilter = THREE.LinearFilter;
  U.tWalls.value = tWalls;

  const p = [],
    x = [];
  for (let i = 0; i < POINTS; i++) for (let j = 0; j <= around; j++) p.push(i, (j / around) * Math.PI * 2, 0);
  for (let i = 0; i < POINTS - 1; i++)
    for (let j = 0; j < around; j++) {
      const a = i * (around + 1) + j;
      x.push(a, a + around + 1, a + 1, a + 1, a + around + 1, a + around + 2);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  g.setIndex(x);
  const R = ROOM;
  const material = new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3,
    side: THREE.DoubleSide,
    uniforms: Object.assign(U, {
      uLen: { value: 1 },
      tRows: { value: tRows },
      lean: { value: new THREE.Vector4() },
      tIrr: U.tIrr,
      tPaint: { value: null },
      absorb: { value: new THREE.Vector3(0.5, 0.295, 0.365) },
      base: { value: new THREE.Vector3(1, 1, 1) },
      warm: { value: 1 },
    }),
    vertexShader: `precision highp sampler2D; uniform sampler2D tRows; uniform float spin; uniform vec4 lean;
      centroid out vec3 vP,vN; centroid out vec4 vA,vB; centroid out float vTh;
      void main(){ int i=int(position.x+.5); float th=position.y, A=th-spin; vec4 a=texelFetch(tRows,ivec2(i,0),0),b=texelFetch(tRows,ivec2(i,1),0),c=texelFetch(tRows,ivec2(i,2),0);
        float r=a.x,y=a.y; vec2 n=a.zw;
        // 떨림은 벽을 감고 오르는 물결이 된다
        const float K=6.2832/2.5; float ph=y*K+A, wave=b.z*sin(ph), slope=b.z*K*cos(ph), side=b.z*cos(ph)/max(r,1.);
        float egg=1.+smoothstep(0.,.3,b.y)*(lean.x*cos(2.*A+lean.y)+lean.z*cos(3.*A+lean.w));
        r=r*egg+wave; y+=b.y*b.y*(.10+9.*max(0.,lean.x-.007))*cos(A+lean.y)*step(.01,r);
        n=normalize(vec2(n.x,n.y-slope*n.x)); vec2 d=vec2(cos(th),sin(th)); float nt=-side*n.x;
        vN=normalize(vec3(d.x*n.x-d.y*nt,n.y,d.y*n.x+d.x*nt)); vP=vec3(d.x*r,y,d.y*r); vTh=A; vA=b; vB=vec4(c.xyz,float(i)>${(INNER + 0.5).toFixed(1)}?1.:0.);
        gl_Position=projectionMatrix*viewMatrix*vec4(vP,1.); }`,
    fragmentShader: `precision highp float; centroid in vec3 vP,vN; centroid in vec4 vA,vB; centroid in float vTh; uniform float uLen; layout(location=0) out vec4 outColor;
      uniform samplerCube tEnv; uniform sampler2D tIrr,tPaint; uniform vec3 absorb,base; uniform float warm;
      ${LIGHT}
      const float PI=3.14159265;
      vec4 irradiance(vec3 n){ return texture(tIrr,vec2(atan(n.z,n.x)/(2.*PI)+.5,acos(clamp(n.y,-1.,1.))/PI)); }
      // 방을 네모난 상자로 보고, 비치는 자리를 그릇의 위치에 맞춘다
      vec3 mirror(vec3 p,vec3 d,float lod){ vec3 a=(vec3(${R.x0}.,-1.,${R.z0}.)-p)/d, b=(vec3(${R.x1}.,${R.y1}.,${R.z1}.)-p)/d; vec3 m=max(a,b); float t=min(m.x,min(m.y,m.z)); return textureLod(tEnv,p+d*t-vec3(0.,11.,0.),lod).rgb; }
      // 부드럽게 이은 잡음. 가까이 다가가도 각지지 않는다
      vec4 fine(vec2 p){ vec2 q=p*256.+.5,i=floor(q),f=q-i; f=f*f*f*(f*(f*6.-15.)+10.); vec2 u=(i+f-.5)/256.; return textureGrad(tNoise,u,dFdx(p),dFdy(p)); }
      // 그래픽 칩의 보간은 256단계뿐이라 비친 창문이 톱니처럼 뜯긴다. 완만한 굴곡은 직접 잇는다
      vec2 exact(vec2 p){ vec2 q=p*256.-.5,i=floor(q),f=q-i; f=f*f*f*(f*(f*6.-15.)+10.); ivec2 a=ivec2(i)&255,b=(a+1)&255;
        return mix(mix(texelFetch(tNoise,a,0).rg,texelFetch(tNoise,ivec2(b.x,a.y),0).rg,f.x),mix(texelFetch(tNoise,ivec2(a.x,b.y),0).rg,texelFetch(tNoise,b,0).rg,f.x),f.y); }
      vec2 st; float wetK,glazeK,inside,breath,ringFade,edgeY;
      vec2 way; // 이 자리의 자국이 휜 정도와 깊이. 천천히 변하므로 한 번만 읽는다
      float rings(vec2 q){ // 손가락이 지나간 나선 자국. q: (둘레 0~1, 벽을 따라 잰 길이 cm)
        float t=(q.y+way.x)/1.05-q.x; float w=.5+.5*sin(t*2.*PI); return (w*w*(3.-2.*w))*way.y; }
      // 흙 속의 쇳가루가 배어 나온 작은 점. 드물게, 둥글게
      float speck(vec2 q){ vec2 c=floor(q); vec4 k=textureLod(tNoise,(c+.5)*vec2(.0390625,.1171875),0.); vec3 k3=fract(k.rgb*vec3(91.7,173.3,57.1)); if(k3.x>.10) return 0.; float d=length(q-c-.3-.4*k3.yz); return smoothstep(.06+.07*k3.z,.02,d); }
      float relief(vec2 q){
        float h=rings(q)*.026*mix(1.,.36,glazeK);
        h+=(exact(vec2(q.x*2.,q.y*.022)).r-.5)*mix(.16,.10,glazeK);
        if(glazeK<.99){ float line=fine(vec2(q.x*1.,q.y*.15)).b+.5*fine(vec2(q.x*2.,q.y*.37+.3)).b; h+=(line-.75)*.007*(1.-glazeK)*ringFade;
        float grit=fine(vec2(q.x*8.,q.y*.21)).b; h+=(grit-.5)*(.0015*(1.-.8*wetK)+.05*breath)*(1.-.93*glazeK)*ringFade; }
        h+=(exact(vec2(q.x*3.,q.y*.07+.7)).g-.5)*.010*glazeK; // 유약 표면의 아주 옅은 일렁임
        return h; }
      float ggx(float nh,float a){ a*=a; float d=nh*nh*(a*a-1.)+1.; return a*a/(PI*d*d+1e-5); }
      void main(){
        vec3 V=normalize(cameraPosition-vP), n0=normalize(vN); if(!gl_FrontFacing&&dot(n0,V)<0.&&vB.w<.5) n0=-n0;
        float s=vA.x,h=vA.y,u=vTh/(2.*PI); breath=vA.w; inside=vB.w; float ao=vB.x,pool=vB.y; st=vec2(u,s);
        vec4 big=fine(vec2(u*2.,s*.017+.1)), mid=fine(vec2(u*4.,s*.06+.3)); if(inside>.5){ float k=smoothstep(1.,5.,length(vP.xz)); big=mix(vec4(.5),big,k); mid=mix(vec4(.5),mid,k); }
        float f=vB.z+(big.r-.5)*.34*vB.z*(1.-vB.z)*4.;
        wetK=1.-smoothstep(.02,.38,f); float bake=smoothstep(.42,.9,f);
        // 유약이 멈춘 자리: 굽 위에서 고르지 않게 끝난다
        edgeY=${(FOOT + 0.25).toFixed(2)}+(big.r-.5)*1.7+(mid.g-.5)*.5; float below=inside>.5?1.:smoothstep(-.03,.05,vP.y-edgeY); glazeK=bake*below;
        float px=length(vec2(dFdx(s),dFdy(s))); ringFade=smoothstep(.09,.02,px);
        // 표면의 결로 법선을 기울인다
        vec3 T=normalize(vec3(-vP.z,0.,vP.x)+1e-5), B=cross(T,n0); float r=max(length(vP.xz),.6), e=max(mix(.035,.06,glazeK),px*.9), eu=e/(2.*PI*r);
        way=vec2((exact(vec2(u,s*.045)).r-.5)*2.6,smoothstep(.30,.72,exact(vec2(u*2.,s*.021+.4)).g)); float ring0=rings(st), h0=relief(st), du=(relief(st+vec2(eu,0.))-h0)/e, dv=(relief(st+vec2(0.,e))-h0)/e; float lipK=smoothstep(.985,1.,h)*(1.-inside);
        float calm=(1.-.75*smoothstep(.97,1.,h))*smoothstep(-.05,.35,dot(n0,V))*mix(1.,smoothstep(.4,4.,r),inside); vec3 n=normalize(n0-(T*du+(dot(B,vec3(0.,1.,0.))>0.==(inside<.5)?B:-B)*dv)*calm);
        float bead=0.; if(inside<.5){ float d=(vP.y-edgeY); bead=exp(-pow((d-.12)/.13,2.))*bake; n=normalize(n+vec3(0.,1.,0.)*(smoothstep(-.03,.03,d)*smoothstep(.13,.02,d)*-.9+0.)*bake); }

        // 빛
        bool hollow=inside>.5||vA.y>.999; float nv=saturate1(dot(n,V)); vec3 nS=normalize(mix(n,n0,.55*glazeK));
        vec4 I=irradiance(nS); vec3 wc=normalize(vec3(-60.,38.,-12.)-vP);
        float win=inside>.5?potClear(vP+n0*.05,wc,.62,.35,true,9):.25+.75*ao; // 바깥벽은 볼록해서 스스로를 거의 가리지 않는다
        float nl=dot(n,SUN), sun=0.; if(max(nl,dot(n0,SUN))>-.15){ sun=sunbeam(vP); if(sun>.002) sun*=potClear(vP+n0*.04,SUN,.03,.12,inside>.5,16); }
        float direct=saturate1(nl); direct=mix(direct,saturate1((dot(nS,SUN)+.13)/1.13),glazeK*.8)*sun; // 유약 속에서 빛이 조금 번진다

        // 흙
        vec3 clay=vec3(.3); if(glazeK<.995){ float slipT=saturate1(big.g*.6+mid.r*.5+ring0*.18-.08); vec3 wetC=mix(vec3(.150,.124,.105),vec3(.250,.210,.180),slipT), dryC=mix(vec3(.47,.405,.34),vec3(.58,.51,.43),slipT);
        clay=mix(dryC,wetC,wetK); clay*=.9+.2*fine(vec2(u*9.,s*.25)).b;
        // 구운 맨흙: 유약 가장자리가 불에 그을려 붉다
        vec3 bare=mix(vec3(.36,.225,.135),vec3(.47,.33,.215),mid.r); bare=mix(bare,vec3(.40,.155,.055),.75*exp(-pow((edgeY-vP.y)/.16,2.))); bare*=.85+.3*fine(vec2(u*14.,s*.5)).b;
        clay=mix(clay,bare,bake); }
        vec3 glaze=vec3(.3); if(glazeK>.005){
        // 유약 두께: 테두리와 튀어나온 곳은 얇고, 오목한 곳과 아래쪽은 고인다
        float groove=1.-ring0; float d=1.02+.75*max(pool,0.)*1.2+.45*min(pool,0.)*(1.-lipK)+(groove-.55)*.30+(big.r-.5)*.55+.42*smoothstep(.45,.02,h)*(1.-inside)+bead*1.5;
        d*=mix(1.,.16,smoothstep(.972,1.,h)); d=mix(d,1.25+.9*smoothstep(.35,.0,h),inside*(1.-smoothstep(.93,1.,h))); d=max(.05,d);
        float slant=1.+.35*(1.-nv); vec3 body=mix(vec3(.66,.64,.585),vec3(.60,.52,.42),smoothstep(.45,.1,d));
        glaze=body*base*exp(-absorb*d*slant);
        // 산소가 덜 빠진 자리는 살짝 누렇다
        glaze=mix(glaze,glaze*vec3(1.18,1.04,.84),.30*warm*smoothstep(.50,.72,big.g+.25*mid.r-.1));
        // 빙렬: 유약 속의 가는 금. 멀어지면 사라진다
        vec2 cq=vec2(u*3.,s*.082); if(inside>.5)cq=vec2(cos(vTh),sin(vTh))*max(0.,uLen-s)*.078; // 안쪽은 바닥 한가운데에서 펼친 자리로
        float ck=textureLod(tNoise,cq+(mid.rg-.5)*.012,0.).a; float cw=max(.015,px*.95); float crack=smoothstep(cw,cw*.15,ck)*min(1.,.022/cw)*smoothstep(.10,.03,px)*smoothstep(.5,1.1,d)*smoothstep(.34,.60,mid.r*.6+big.g*.4);
        glaze*=1.-.42*crack*(.5+.8*big.r); float iron=(speck(vec2(u*40.,s*.8))+.7*speck(vec2(u*96.+.5,s*1.9+7.)))*mix(1.,smoothstep(2.,4.,r),inside); glaze*=1.-.62*saturate1(iron)*vec3(.5,.8,1.); }
        vec3 albedo=mix(clay,glaze,glazeK);
        // 그림: 유약 밑의 안료. 붓이 머금은 만큼 짙고 옅으며, 광택은 유약의 것이 그대로 덮는다
        vec4 ink=texture(tPaint,vec2(u,s/uLen)); if(ink.a>.003){ vec3 k=pow(ink.rgb/ink.a,vec3(2.2)); k*=.86+.30*mid.r; albedo=mix(albedo,k,ink.a*smoothstep(.55,1.,f)*mix(.90,.99,smoothstep(.3,.6,mid.g))); }

        // 안쪽과 틈에서 여러 번 튕긴 빛은 바탕색을 진하게 만든다
        vec3 many=vec3(ao)/(1.-albedo*(1.-ao)*.92); vec3 E=I.rgb*many+SKY*I.a*win*mix(1.,.82,inside)+SUNLIGHT*direct;
        if(inside>.5) E+=albedo*(1.-ao)*(SKY*.55+SUNLIGHT*.10);
        vec3 col=albedo*E*(1.-.05*glazeK);

        // 겉에서 비치는 빛
        vec3 Rr=reflect(-V,n); if(dot(Rr,n0)<0.) Rr=normalize(Rr-n0*dot(Rr,n0)*1.1);
        float film=wetK*(.30+.70*smoothstep(.40,.62,big.r*.5+mid.g*.5)); float rough=mix(mix(.78,mix(.42,.20,film),wetK),.045+.05*mid.b*mid.r,glazeK); rough=mix(rough,.6,bake*(1.-below));
        float F0=mix(mix(.03,.034,wetK),.046,glazeK), F=F0+(1.-F0)*pow(1.-nv,5.)*(1.-rough*.9); float lod=rough*6.6+wetK*1.3+log2(1.+px*1.5);
        vec3 env=mirror(vP,Rr,lod); float clear=potClear(vP+n0*.05,Rr,.05+rough*.9,.25,inside>.5,inside>.5?9:6);
        if(Rr.y<0.){ float t=-vP.y/Rr.y; vec2 q=vP.xz+Rr.xz*t; float near=smoothstep(uRmax*1.9,uRmax*.7,length(q)); env*=1.-.55*near; } // 그릇이 물레에 드리운 그늘도 비친다
        env=mix(albedo*(SKY*.9*ao+.05),env,clear); float so=saturate1(pow(nv+ao,exp2(-12.*rough-1.))-1.+ao); so=mix(so,1.,.35*glazeK*(1.-inside));
        col=col*(1.-F*.9)+env*F*so*mix(1.,.6,step(.5,rough));
        vec3 H=normalize(V+SUN); float a=max(rough,.075), fh=F0+(1.-F0)*pow(1.-saturate1(dot(V,H)),5.); col+=SUNLIGHT*sun*saturate1(nl*4.)*fh*min(ggx(saturate1(dot(n,H)),a),60.)*.25*PI*.32;
        outColor=vec4(min(col,vec3(14.)),1.);
      }`,
  });
  const mesh = new THREE.Mesh(g, material);
  mesh.frustumCulled = false;

  // shape: 지금 옆모습, trim: 굽을 깎은 정도, fired(h, 안쪽인지): 구워진 정도
  function update(shape, trim, fired) {
    const c = section(shape, trim),
      w = walls(c),
      ao = openness(c, w);
    for (let i = 0; i < POINTS; i++) {
      rows.set([c.r[i], c.y[i], c.nr[i], c.ny[i]], i * 4);
      rows.set([c.s[i], c.h[i], c.w[i], c.b[i]], (POINTS + i) * 4);
      rows.set([ao[i], c.pool[i], fired(c.h[i], i > INNER), 0], (POINTS * 2 + i) * 4);
    }
    for (let i = 0; i < 128; i++) {
      wall[i * 2] = THREE.DataUtils.toHalfFloat(w.out[i]);
      wall[i * 2 + 1] = THREE.DataUtils.toHalfFloat(w.inn[i]);
    }
    tRows.needsUpdate = tWalls.needsUpdate = true;
    U.uLen.value = c.s[POINTS - 1];
    U.uTop.value = c.top;
    U.uRmax.value = c.rmax;
    U.lean.value.set(...shape.lean);
    mesh.outline = w;
    mesh.contour = c;
    mesh.lean = shape.lean;
  }
  return { mesh, update };
}
