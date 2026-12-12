import {createOptics} from './optics.js?v=4';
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
uniform float route;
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
  c+=max(stars-vec3(.004,.032,.085),vec3(.0))*mask*(route==5.?.12:route==3.?.48:.91);
  float dist=length(d-moon);
  float m=dist/.0187;
  vec2 cells=vec2(az,alt)*154.;
  vec4 rnd=texture2D(noiseMap,(floor(cells)+.5)/512.,-6.);
  float r=length(fract(cells)-.2-.6*rnd.rg);
  float star=(1.-smoothstep(0.,.062+rnd.w*.076,r))*step(.941,rnd.b)*smoothstep(.058,.21,y);
  c+=vec3(.62,.77,.94)*star*(route==5.?.12:1.)*(.72+.13*sin(rnd.a*63.+time*.51));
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
// Atmospheric colour at local time. The aurora hangs above the low cloud
  // deck. Integrate through folded ribbons with a luminous lower boundary.
  if(route==4.){
    c=c*vec3(.62,.77,.75)+vec3(.012,.041,.055);
    vec3 light=vec3(0.);
    for(int j=0;j<2;j++){
      float b=float(j);
      float longitude=az+time*.0056+b*3.9;
      float k=longitude*4.3+.55*sin(longitude*6.44+time*.029);
      float base=.098+.054*sin(k*1.41)+.013*cos(k*2.12)+.025*cos(.32*k)+b*.084;
      float u=longitude+.026*cos(6.4*k)-.017*sin(k*3.12);
      for(int i=0;i<9;i++){
        float a=float(i)/8.;
        float z=u+.164*a-.38*y;
        float fold=.033*sin(z*19.1+b+time*.043)+.026*cos(z*12.5-time*.032);
        float height=y-base-fold-a*.015;
        float bands=texture2D(noiseMap,vec2(z*.078+a*.01,time*.00055+b*.20)).r;
        float ray=texture2D(noiseMap,vec2((z+.09*height)*.86,b*.58+.18+time*.00021)).b;
        float dens=smoothstep(-.028,.006,height)*exp(-abs(height)*13.)*(.24+.76*bands)*(.32+1.04*ray);
        light+=mix(vec3(.054,.62,.42),vec3(.54,.126,.61),smoothstep(.017,.147,height))*dens*(1.-b*.41)*.126;
      }
    }
    c+=light*.93;
  }else if(route==5.||route==2.){
    bool sunset=route==5.;
    float f=sunset?.82:.37;
    float gl=exp(-abs(az+.41)*1.48);
    c+=f*vec3(.16,.051,.068)*exp(-y*2.9);
    c=mix(c,mix(vec3(.606,.274,.42),vec3(.97,.59,.337),gl),f*exp(-y*6.3));
    c+=vec3(.28,.099,.036)*exp(-dist*6.1)*f;
    if(sunset)c=mix(c,vec3(1.14,.944,.654),1.-smoothstep(.020,.021,dist));
  }else if(route==3.){
    c=c*vec3(.94,.73,.85)+vec3(.33,.145,.162)*exp(-y*10.);
  }else if(route==1.){
    c=mix(c,c.gbr*vec3(.7,.66,1.3),.19)+vec3(.12,.134,.155)*exp(-y*3.);
  }else if(route==6.){
    c=c*vec3(.61,.81,.68)+vec3(.022,.088,.065)*exp(-y*6.);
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
  float density=route==4.?.16:route==6.?.75:route==5.?.79:route==3.?.62:1.;
  opacity*=density;
  vec3 ambient=vec3(.036,.066,.118)+vec3(.10,.16,.23)*exp(-y*10.)+vec3(.032,.05,.07)*aura;
  vec3 scatter=vec3(.091,.163,.240)+vec3(.40,.54,.67)*exp(-dist*4.66);
  vec3 volume=ambient*cloud.r + cloud.g*scatter + vec3(.051,.108,.176)*cloud.b;
  // Coloured edges and cloud self-shadow. Keep stars visible in the gaps.
  float edgeLight=pow(4.*cloud.r*(1.-cloud.r),1.6);
  volume=volume*vec3(1.08,1.,.99)+edgeLight*(vec3(.098,.124,.165)*exp(-dist*6.));
  if(route==4.)volume*=vec3(.59,1.2,.88);
  if(route==2.||route==5.){
    vec3 dusk=vec3(.47,.144,.097)*(.4+cloud.g+exp(-y*8.))+.52*exp(-dist*4.)*vec3(1.,.6,.24);
    volume+=dusk*(route==5.?.79:.36)*(cloud.r*.41+edgeLight*.42+cloud.g*.86);
  }
  if(route==3.)volume+=cloud.r*vec3(.111,.043,.058)*exp(-y*3.5);
  if(route==1.)volume+=vec3(.082,.079,.084)*cloud.r;
  c=c*(1.-opacity)+density*volume;
  c=mix(c,vec3(.098,.137,.193)+.08*veil+vec3(.088,.155,.20)*exp(-y*8.),rain*.51);
  vec3 shore=route==5.?vec3(.97,.508,.248):route==2.?vec3(.7,.41,.45):route==4.?vec3(.079,.32,.337):vec3(.275,.40,.493);
  c=mix(c,shore,.46*exp(-y*24.));
  // Three bands of distant islands recede into the sea mist.
  for(int i=0;i<3;i++){
    float f=float(i);
    float x=(az*4.+11.*f+travel*(.00047+.00029*f))*(1.+f*.62);
    float h=(ridge(x)-.32-f*.062)*(.14-.017*f);
    bool winter=(route==4.||route==1.);
    if(winter)h=h*(1.63-.22*f)+.026-.009*f;
    if(route==5.)h*=.55;
    float a=1.-smoothstep(h-.0006,h+.0006,alt);
    vec3 hill=mix(vec3(.169,.292,.425),vec3(.051,.116,.196),f*.43);
    hill+=vec3(.05,.073,.09)*exp(-y*67.)*(1.-.23*f);
    if(winter){
      float dx=x*2.4+3.*y;
      vec3 ice=texture2D(noiseMap,vec2(dx*.022,.27+y*.142)).rgb;
      float grain=texture2D(noiseMap,vec2((dx-y*4.)*.107,y*.66)).b;
      float ledge=smoothstep(.028,.096,y+.029*(ice.r-.52)+.014*grain+.016*sin(x*7.)-f*.011);
      float face=smoothstep(.16,.86,.57*ice.g+.23*grain+.4*ice.b-.11*sin(dx*21.7));
      hill+=vec3(.242,.297,.369)*ledge*(.15+.77*face);
      hill*=route==4.?vec3(.46,.69,.75):vec3(1.,1.,1.);
    }
    if(route==5.)hill=hill*vec3(1.42,.723,.746)+vec3(.19,.084,.06)*(1.-f*.31);
    if(route==2.)hill+=vec3(.117,.046,.068);
    if(route==3.)hill*=vec3(1.79,.95,1.);
    if(route==6.)hill*=vec3(.55,.87,.63);
    c=mix(c,hill,a*.93);
    float w=fract(x*41.);
    float town=hash(floor(x*41.)+f*72.);
    float sy=(town*.006+.001)*(.55+.47*sin(x*3.));
    float pt=length(vec2((w-.5)*.003,y-sy));
    if(route!=4.&&route!=6.)c+=vec3(.68,.45,.205)*exp(-pt*3450.)*step(.78,town)*smoothstep(.004,.011,h)*a;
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
uniform float route;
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
  // Gravity waves travelling in two crossing directions. Small capillary
  // detail widens the specular paths, dying out towards the horizon.
  vec2 slope=.044*cos(dot(p,vec2(.71,1.1))-t*2.04+a.x)*vec2(.41,.83)
            +.029*cos(dot(p,vec2(-1.53,2.54))-t*2.71+b.x)*vec2(-.58,.97);
  wave+=slope;
  if(route==4.||route==2.)wave*=.63;
  if(route==6.)wave*=.48;
  float grazing=max(0.,-rd.y);
  float nearFade=smoothstep(.006,.115,grazing);
  vec2 off=wave*vec2(.044,.151)*(.31+.69*nearFade)*(1.+rain*.6)*roughness;
  vec2 uv=proj.xy/proj.w*.5+.5;
  uv+=off;
  vec3 ref=texture2D(reflection,clamp(uv,vec2(.001),vec2(.999))).rgb;
  vec2 spread=vec2(.0007,.0048)*(.48+grazing)*(1.+rain*.37);
  ref=.64*ref+.18*(texture2D(reflection,uv-spread).rgb+texture2D(reflection,uv+spread).rgb);
  float k=clamp(.34+.58*exp(-grazing*5.5)+wave.y*.52,.12,1.);
  vec3 base=vec3(.0015,.009,.021)*(.65+.53*wave.x);
  vec3 col=base+ref*k*vec3(.91,.97,1.04);
  // Moonlight on the facets and a deliberately broken path of silver.
  float delta=length(ahead-normalize(moon.xz));
  float shine=exp(-delta*12.)*exp(-abs(grazing-moon.y)*3.);
  float glints=smoothstep(.155,.35,wave.x+.12*c.y+.21*e.x);
  float facets=smoothstep(.12,.44,dot(wave,vec2(.86,-.91)));
  vec3 silver=route==5.?vec3(1.,.47,.128):route==4.?vec3(.128,.62,.553):vec3(.173,.372,.55);
  vec2 reflected=vec2(ahead.x*moon.z-ahead.y*moon.x,grazing-moon.y);
  float shard=length((reflected+vec2(wave.x*.49,wave.y*1.04))*vec2(1.,.43));
  float spark=(1.-smoothstep(.002,.013+dist*.000053,shard))*(1.-smoothstep(90.,335.,dist));
  col+=silver*(shine*(.051+glints*.99+facets*.27)+spark*.55)*(1.-rain*.76);
  float shadow=length(vec2(max(abs(mod(p.x+7.,14.)-7.)-1.03,0.),max(abs(p.y)-2.372,0.)));
  float foam=exp(-shadow*2.9)*smoothstep(.008,.26,c.x+.46*e.y+.55*f.y);
  col=col*(1.-.65*exp(-shadow*3.1))+foam*vec3(.07,.108,.13);
  if(route==5.)col+=vec3(.043,.014,.012)*exp(-grazing*2.);
  if(route==6.)col*=vec3(.62,.88,.73);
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

export function createSea(scene,camera,renderer,options={},mobile=false) {
  const optics=createOptics(renderer,options,mobile);
  const noiseMap=makeNoise();
  const painting=new T.TextureLoader().load('./midnight.png');
  painting.wrapS=T.MirroredRepeatWrapping;
  const luna=new T.TextureLoader().load('./lroc_color_2k.jpg');
  const mirror=camera.clone(), vp=new T.Matrix4();
  const target=new T.WebGLRenderTarget(1024,576,{depthBuffer:true});
  const uniforms={
    route:{value:0},lowPhase:{value:0},veilPhase:{value:0},roughness:{value:1},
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
  function draw(_trainTime,travel,rain,night,dt=1/30,inside=false,route=0) {
    uniforms.route.value=route;
    sky.advance(dt,options.wind);
    const time=sky.elapsed;
    uniforms.time.value=time;
    uniforms.lowPhase.value=sky.low+[0,28,71,123,0,12,90][route];
    uniforms.veilPhase.value=sky.high;
    uniforms.roughness.value=sky.roughness;
    uniforms.travel.value=travel;
    uniforms.rain.value=rain;
    uniforms.night.value=night;
    const az=-.351+.13*Math.sin(.007*time),elev=(route===5?.069:route===4?.174:route===1?.165:.117)+.039*Math.sin(.0123*time);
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
    if(inside){
      // The landscape sits behind the cabin pane and is reflected only by
      // the wet glass. Separate these layers before applying lens diffusion.
      camera.layers.set(0);
      renderer.render(scene,camera);
      const radius=options.focusBlur??(1.08+rain*1.83);
      optics.focus(radius*renderer.domElement.height/1080,camera,rain);
      renderer.autoClear=false;
      renderer.clearDepth();
      camera.layers.set(1);camera.layers.enable(2);
      renderer.render(scene,camera);
      renderer.autoClear=true;
      camera.layers.set(0);camera.layers.enable(1);
    }else renderer.render(scene,camera);
    optics.finishFrame(time,inside,night);
  }
  return {
    draw,noiseMap,
    resize(w,h) {optics.resize(w,h);cloudField.resize(w,h);target.setSize(Math.round(w*.5),Math.round(h*.5));}
  };
}