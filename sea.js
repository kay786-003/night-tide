import {createClouds} from './clouds.js';
import * as T from './vendor/three.module.js';

// A repeatable, filtered noise field. Mipmaps keep distant ripples stable in motion.
function makeNoise(){
  let s=42196;
  const size=512, data=new Uint8Array(size*size*4);
  for(let i=0;i<data.length;i++){
    s=(Math.imul(1664525,s)+1013904223)>>>0;
    data[i]=s>>>24;
  }
  const tx=new T.DataTexture(data,size,size);
  tx.wrapS=tx.wrapT=T.RepeatWrapping;
  tx.generateMipmaps=true;
  tx.magFilter=T.LinearFilter; tx.minFilter=T.LinearMipmapLinearFilter;
  tx.needsUpdate=true;return tx;
}


const skyFS = /* glsl */ `
varying vec3 ray;
uniform sampler2D painting, noiseMap, luna, cloudMap;
uniform vec2 cloudSpan;
uniform float time, travel, rain, night, veilPhase;
uniform vec3 moon;
float hash(float p){return fract(sin(mod(p,241.0)*23.131)*4376.54);}
float noise1(float x){float h=fract(x);return mix(hash(floor(x)),hash(floor(x)+1.),h*h*(3.-2.*h));}
float ridge(float x) {
  return noise1(x)*.54+noise1(x*2.04)*.22+noise1(x*5.23)*.125+
    noise1(x*11.3)*.068+noise1(x*30.9)*.027+noise1(x*77.6)*.017;
}
void main(){
  vec3 d=normalize(ray);
  float alt=asin(d.y), az=atan(d.x,-d.z);
  float ex=az+.58;
  float y=max(0.,alt);
  // Clear atmosphere and a band of distant starlight. No clouds are baked
  // in this layer; only the high centre of the star panorama is sampled.
  vec2 uv=vec2(.48+ex*.535+sin(time*.0018)*.04,.654+1.14*y);
  vec3 stars=texture2D(painting,clamp(uv,vec2(.21,.69),vec2(.829,.987))).rgb;
  float mask=(1.-smoothstep( .20,.312,abs(uv.x-.514)))*smoothstep(.074,.15,y)*(1.-smoothstep(.245,.29,y));
  vec3 c=vec3(.009,.027,.065)+vec3(.019,.105,.219)*exp(-y*4.)+vec3(.20,.278,.318)*exp(-y*10.);
  c+=max(stars-vec3(.004,.032,.085),vec3(.0))*mask*1.09;
  float dist=length(d-moon);
  float m=dist/.0187;
  vec2 cells=vec2(az,alt)*154.;
  vec4 rnd=texture2D(noiseMap,(floor(cells)+.5)/512.,-6.);
  float r=length(fract(cells)-.2-.6*rnd.rg);
  float star=(1.-smoothstep(0.,.062+rnd.w*.076,r))*step(.941,rnd.b)*smoothstep(.058,.21,y);
  c+=vec3(.62,.77,.94)*star*(.72+.13*sin(rnd.a*63.+time*.51));
  // Ray/sphere intersection, near-side LROC albedo and oblique sunlight.
  // The disc and the surrounding atmosphere share the same angular centre.
  float ring=exp(-abs(m-1.)*1.3);
  float aura=exp(-dist*9.2);
  c+=vec3(.143,.251,.332)*aura +vec3(.18,.205,.19)*exp(-dist*31.) +vec3(.125,.114,.098)*ring;
  float edge=max(.004,fwidth(m)*.74);
  if(m < 1.+edge) {
    vec3 right=normalize(cross(moon,vec3(0.,1.,0.)));
    vec3 up=cross(right,moon);
    vec2 q=vec2(dot(d,right),dot(d,up))/.0187;
    q=mat2(.9659,-.2588,.2588,.9659)*q;
    float z=sqrt(max(.0,1.-dot(q,q)));
    vec3 normal=normalize(vec3(q,z));
    vec2 mapUv=vec2(.50+atan(normal.x,max(.0001,z))*.15915494,
                    .50+asin(clamp(normal.y,-1.,1.))*.31830989);
    vec3 albedo=textureLod(luna,mapUv,1.74).rgb;
    float sun=dot(normal,normalize(vec3(-.406,.218,.887)));
    float phase=smoothstep(-.015,.025,sun)*pow(max(0.,sun),.195);
    vec3 daylight=(vec3(.212,.212,.217)+albedo*vec3(.934,.943,.965))*phase;
    vec3 disk=daylight+vec3(.075,.079,.082);
    disk=mix(c*.92,disk,smoothstep(-.08,.11,sun));
    c=mix(c,disk,1.-smoothstep(1.-edge,1.+edge,m));
  }
  // A thin high veil, moving independently above the deeper cloud bank.
  vec2 v=vec2(az*.018+veilPhase*.000026,(y+.27)*.102-veilPhase*.000013);
  vec2 detail=texture2D(noiseMap,v*.91).rg;
  v+=detail*vec2(.00054,.00189);
  float veil=(texture2D(noiseMap,v).b*.5+texture2D(noiseMap,v*2.8).r*.28+
              texture2D(noiseMap,v*7.1).g*.15+texture2D(noiseMap,v*19.7).b*.07);
  float cirrus=smoothstep(.49,.83,veil)*(.19+.43*rain)*(1.-smoothstep(.32,.58,y));
  c=mix(c,vec3(.158,.26,.36)+aura*vec3(.35,.39,.44),cirrus);
  // Read the optical integration once for both direct and reflected rays.
  vec2 skyUv=vec2((az-cloudSpan.x)/cloudSpan.y+.5,y/.70);
  vec3 cloud=texture2D(cloudMap,skyUv).rgb*(1.-smoothstep(.51,.695,y));
  float opacity=cloud.r;
  vec3 ambient=vec3(.036,.066,.118)+vec3(.10,.16,.23)*exp(-y*10.)+vec3(.032,.05,.07)*aura;
  vec3 scatter=vec3(.091,.163,.240)+vec3(.40,.54,.67)*exp(-dist*4.66);
  vec3 volume=ambient*opacity + cloud.g*scatter + vec3(.051,.108,.176)*cloud.b;
  c=c*(1.-opacity)+volume;
  c=mix(c,vec3(.098,.137,.193)+.08*veil+vec3(.088,.155,.20)*exp(-y*8.),rain*.51);
  c=mix(c,vec3(.275,.40,.493),.38*exp(-y*24.));
  // Three bands of distant islands recede into the sea mist.
  for(int i=0;i<3;i++){
    float f=float(i);
    float x=(az*4.+11.*f+travel*(.00047+.00029*f))*(1.+f*.62);
    float h=(ridge(x)-.32-f*.062)*(.14-.017*f);
    float a=1.-smoothstep(h-.0006,h+.0006,alt);
    vec3 hill=mix(vec3(.169,.292,.425),vec3(.051,.116,.196),f*.43);
    hill+=vec3(.05,.073,.09)*exp(-y*67.)*(1.-.23*f);
    c=mix(c,hill,a*.93);
    float w=fract(x*41.);
    float town=hash(floor(x*41.)+f*72.);
    float sy=(town*.006+.001)*(.55+.47*sin(x*3.));
    float pt=length(vec2((w-.5)*.003,y-sy));
    c+=vec3(.68,.45,.205)*exp(-pt*3450.)*step(.78,town)*smoothstep(.004,.011,h)*a;
  }
  c=mix(c,vec3(.11,.205,.306),1.-smoothstep(-.0005,.001,y));
  c=mix(c,c*vec3(.55,.53,.73),night);
  gl_FragColor=vec4(pow(max(c,vec3(.0)),vec3(2.2)),1.);
  #include <colorspace_fragment>
}`;

const seaFS=/* glsl */`
uniform sampler2D reflection,noiseMap;
uniform float roughness;
uniform float time, travel, rain, night;
uniform vec3 moon;
varying vec4 proj;
varying vec3 world;
vec2 n(vec2 q){return texture2D(noiseMap,q*(1./512.)).rg-.5;}
void main(){
  vec3 rd=normalize(world-cameraPosition);
  float dist=length(cameraPosition-world);
  vec2 ahead=normalize(-cameraPosition.xz+world.xz);
  vec2 p=world.xz+vec2(travel,0.);
  float t=time;
  // Anisotropic swells with opposing wind chop, then fine directional ripples.
  vec2 a=n(p*.34+vec2(.18,.14)*t);
  vec2 b=n((p+vec2(.43,-.26)*t)*vec2(.92,1.84)+a*1.28);
  vec2 c=n((p+vec2(.18,.19)*t)*vec2(2.14,5.12)+b*1.62);
  vec2 e=n((p+vec2(.03,-.215)*t)*vec2(5.,13.)+a*4.+c*1.15);
  vec2 f=n((p+vec2(-.14,.08)*t)*vec2(10.,31.)+e*1.76);
  vec2 wave=a*.14+b*.23+c*.32+e*.22+f*.15;
  float grazing=max(0.,-rd.y);
  float nearFade=smoothstep(.006,.115,grazing);
  vec2 off=wave*vec2(.044,.151)*(.31+.69*nearFade)*(1.+rain*.6)*roughness;
  vec2 uv=proj.xy/proj.w*.5+.5;
  uv+=off;
  vec3 ref=texture2D(reflection,clamp(uv,vec2(.001),vec2(.999))).rgb;
  float k=clamp(.34+.58*exp(-grazing*5.5)+wave.y*.52,.12,1.);
  vec3 base=vec3(.0015,.009,.021)*(.65+.53*wave.x);
  vec3 col=base+ref*k*vec3(.91,.97,1.04);
  // Moonlight on the facets and a deliberately broken path of silver.
  float delta=length(ahead-normalize(moon.xz));
  float shine=exp(-delta*12.)*exp(-abs(grazing-moon.y)*3.);
  float glints=smoothstep(.155,.35,wave.x+.12*c.y+.21*e.x);
  float facets=smoothstep(.12,.44,dot(wave,vec2(.86,-.91)));
  col+=vec3(.115,.35,.52)*shine*(.084+glints*.86+facets*.30)*(1.-rain*.76);
  col+=vec3(.003,.027,.039)*facets*nearFade;
  // A soft occlusion band beneath the railway.
  float under=exp(-abs(world.z)*.33);
  col*=1.-under*.65;
  float mist=smoothstep(180.,920.,dist);
  col=mix(col,vec3(.008,.031,.067),mist*.8);
  col*=1.-night*.52;
  gl_FragColor=vec4(col,1.);
  #include <colorspace_fragment>
}`;

// Accumulate displacement rather than multiplying absolute time by the
// latest wind. Both layers drift continuously, even as weather fronts pass.
export function skyClock(){
  let lowWind,highWind;
  return {
    elapsed:0,low:0,high:0,roughness:1,
    advance(dt,strength=.72){
      const wind=Math.min(1,Math.max(0,strength));
      if(lowWind===undefined)lowWind=highWind=wind;
      lowWind+=(wind-lowWind)*(1-Math.exp(-dt/3.2));
      highWind+=(wind-highWind)*(1-Math.exp(-dt/16));
      this.low+=dt*(.20+1.67*lowWind*lowWind);
      this.high+=dt*(.32+.7*highWind);
      this.roughness=.76+.32*lowWind;
      this.elapsed+=dt;
    }
  };
}

export function createSea(scene,camera,renderer,options={}) {
  const noiseMap=makeNoise();
  const painting=new T.TextureLoader().load('./midnight.png');
  painting.wrapS=T.MirroredRepeatWrapping;
  const luna=new T.TextureLoader().load('./lroc_color_2k.jpg');
  const mirror=camera.clone(), vp=new T.Matrix4();
  const target=new T.WebGLRenderTarget(1024,576,{depthBuffer:true});
  const uniforms={
    lowPhase:{value:0},veilPhase:{value:0},roughness:{value:1},
    time:{value:0},travel:{value:0},rain:{value:0},night:{value:0},
    luna:{value:luna},moon:{value:new T.Vector3()},noiseMap:{value:noiseMap},painting:{value:painting},
    reflection:{value:target.texture},vp:{value:vp}
  };
  const cloudField=createClouds(renderer,uniforms);
  const dome=new T.Mesh(new T.SphereGeometry(1180,48,32),new T.ShaderMaterial({
    uniforms, side:T.BackSide,depthWrite:false,
    vertexShader:`varying vec3 ray; void main(){ray=position;gl_Position=projectionMatrix*viewMatrix*vec4(cameraPosition+position,1.);}`,
    fragmentShader:skyFS
  }));
  dome.renderOrder=-500;dome.frustumCulled=false;scene.add(dome);
  const water=new T.Mesh(new T.PlaneGeometry(2320,2320),new T.ShaderMaterial({
    uniforms,
    vertexShader:`uniform mat4 vp; varying vec4 proj; varying vec3 world;
    void main(){world=(modelMatrix*vec4(position,1.)).xyz;proj=vp*vec4(world,1.);
      gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);}`,fragmentShader:seaFS
  }));
  water.rotation.x=-Math.PI/2; scene.add(water);
  const aim=new T.Vector3();
  const sky=skyClock();
  function draw(_trainTime,travel,rain,night,dt=1/30) {
    sky.advance(dt,options.wind);
    const time=sky.elapsed;
    uniforms.time.value=time;
    uniforms.lowPhase.value=sky.low;
    uniforms.veilPhase.value=sky.high;
    uniforms.roughness.value=sky.roughness;
    uniforms.travel.value=travel;
    uniforms.rain.value=rain;
    uniforms.night.value=night;
    const az=-.351+.13*Math.sin(.007*time),elev=.117+.039*Math.sin(.0123*time);
    uniforms.moon.value.set(Math.sin(az),Math.tan(elev),-Math.cos(az)).normalize();
    cloudField.refresh(camera,time,rain);
    mirror.position.copy(camera.position); mirror.position.y*=-1;
    camera.getWorldDirection(aim);aim.y*=-1;mirror.lookAt(aim.add(mirror.position));
    mirror.projectionMatrix.copy(camera.projectionMatrix);mirror.updateMatrixWorld();
    vp.multiplyMatrices(mirror.projectionMatrix,mirror.matrixWorldInverse);
    water.visible=false;
    renderer.setRenderTarget(target);
    renderer.render(scene,mirror);
    renderer.setRenderTarget(null);
    water.visible=true;
    renderer.render(scene,camera);
  }
  return {
    draw,noiseMap,
    resize(w,h) {cloudField.resize(w,h);target.setSize(Math.round(w*.5),Math.round(h*.5));}
  };
}