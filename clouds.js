import * as T from './vendor/three.module.js';

export function useMobileBudget(){
  return matchMedia('(pointer: coarse)').matches ||
    (navigator.maxTouchPoints>0 && Math.min(innerWidth,innerHeight)<900);
}

// Tileable 3D density. Five scales of cubic-interpolated value noise are
// precombined so a ray can take many optical samples for one texture fetch each.
function turbulence(size){
  const volume=new Float32Array(size**3);
  let seed=97135;
  for(let octave=0;octave<5;octave++){
    const n=4<<octave, stride=size/n, amplitude=.87*Math.pow(.57,octave);
    const field=new Float32Array(n*n*n);
    for(let i=0;i<field.length;i++){
      seed=(Math.imul(seed,1664525)+1013904223)>>>0;
      field[i]=((seed/4294967296)-.5)*amplitude;
    }
    const w=new Float32Array(stride);
    for(let i=0;i<stride;i++){const u=i/stride;w[i]=u*u*(3-2*u);}
    let k=0;
    for(let z=0;z<size;z++){
      const z0=(z/stride|0)*n*n,z1=(z0+n*n)%field.length,t=w[z%stride];
      for(let y=0;y<size;y++){
        const y0=(y/stride|0)*n,y1=(y0+n)%(n*n),s=w[y%stride];
        for(let x=0;x<n;x++){
          const next=(x+1)%n;
          const a=(field[z0+y0+x]*(1-s)+field[z0+y1+x]*s)*(1-t)+(field[z1+y0+x]*(1-s)+field[z1+y1+x]*s)*t;
          const b=(field[z0+y0+next]*(1-s)+field[z0+y1+next]*s)*(1-t)+(field[z1+y0+next]*(1-s)+field[z1+y1+next]*s)*t;
          for(let i=0;i<stride;i++)volume[k++]+=a+(b-a)*w[i];
        }
      }
    }
  }
  const data=new Uint8Array(volume.length);
  for(let i=0;i<data.length;i++)data[i]=Math.max(0,Math.min(255,127.5+volume[i]*225));
  const map=new T.Data3DTexture(data,size,size,size);
  map.format=T.RedFormat;
  map.magFilter=map.minFilter=T.LinearFilter;
  map.wrapS=map.wrapT=map.wrapR=T.RepeatWrapping;
  map.needsUpdate=true;
  return map;
}

const raymarch=/* glsl */`
  precision highp sampler3D;
  uniform sampler3D field;
  uniform vec3 moon;
  uniform vec2 cloudSpan;
  uniform float time, rain;
  varying vec2 st;
  float fb(vec3 x){return texture(field,x).r;}
  float density(vec3 p,vec3 wind,float detail){
    // A low cloud deck, with a thin, turbulent base and billowing upper edge.
    float h=(p.y-.56)*.63;
    float bound=smoothstep(.0,.18,h)*(1.-smoothstep(.31,1.,h));
    vec3 pos=p*vec3(.081,.074,.081)+wind;
    float n=fb(pos);
    float shape=n+.32*(fb(pos*2.78-wind*.42)-.5)+.166*bound;
    float window=smoothstep(0.,.85,1.-abs(p.x+4.)*.20);
    shape-=window*.146*(1.-rain*.67);
    if(detail>.0 && shape>.55)
      shape+=(fb(pos*6.84+wind*.37)-.5)*.153+(fb(pos*17.+wind*.85)-.5)*.075;
    float cloud=smoothstep(.780-rain*.125,.884-rain*.09,shape);
    return cloud*bound;
  }
  void main(){
    float az=cloudSpan.x+(st.x-.5)*cloudSpan.y,alt=st.y*.70;
    vec3 ray=vec3(sin(az)*cos(alt),sin(alt),-cos(az)*cos(alt));
    vec3 wind=vec3(.249+.00092*time,.339+sin(time*.007)*.012,.811+time*.00031);
    vec3 light=normalize(moon+vec3(0.,.20,0.));
    // Use the same radial samples for neighbouring rays; stretching the
    // interval to each cloud intersection would cause horizontal streaks.
    const float begin=3.75,ds=(22.-begin)/float(CLOUD_STEPS);
    // Altitude-dependent, forward integration of in-scattering and absorption.
    float tr=1., fieldLight=0., altitude=0.;
    float layer=fb(ray*2.53+wind);
    float blend=.43*(layer-.5);
    float curl=fb(ray*5.66-wind);
    float phase=mix(.35,.61,curl);
    for(int i=0;i<CLOUD_STEPS;i++){
      if(tr<.014)break;
      float t=begin+ds*(float(i)+phase);
      vec3 p=ray*t;
      p.y+=blend*.33;
      p.xz+=(layer-.5)*.38;
      if(p.y>2.15)break;
      if(p.y<.56)continue;
      float den=density(p,wind,1.)*smoothstep(3.75,9.8,t)*(1.-smoothstep(15.,22.,t));
      if(den<.001)continue;
      float soft=.42*density(p+light*.20,wind,0.)+.78*density(p+light*.62,wind,0.)+
                  .92*density(p+light*1.28,wind,0.);
      float weight=tr*(1.-exp(-den*ds*3.66));
      fieldLight+=weight*exp(-soft*2.1);
      altitude+=weight*clamp((p.y-.6)*.74,.0,1.);
      tr-=weight;
    }
    gl_FragColor=vec4(1.-tr,fieldLight,altitude,1.);
  }
`;

// Both the water reflection and the full-res sky sample the same angular
// field. The refresh rate follows the slow wind, independent of the camera.
export function createClouds(renderer, uniforms){
  const mobile=useMobileBudget();
  const scene=new T.Scene(), ortho=new T.OrthographicCamera(-1,1,1,-1,0,2);
  const target=new T.WebGLRenderTarget(1,1,{depthBuffer:false,stencilBuffer:false});
  const span=new T.Vector2(0,2.1);
  uniforms.cloudSpan={value:span};
  uniforms.cloudMap={value:target.texture};
  const mat=new T.ShaderMaterial({
    defines:{CLOUD_STEPS:mobile?44:68},
    uniforms:{time:uniforms.lowPhase,moon:uniforms.moon,rain:uniforms.rain,
      // On a phone the volume samples every other texel of the same field,
      // cutting both staging memory and 3D texture size by a factor of eight.
      field:{value:turbulence(mobile?64:128)},cloudSpan:uniforms.cloudSpan},
    vertexShader:`varying vec2 st; void main(){ st=uv;gl_Position=vec4(position.xy,0.,1.); }`,
    fragmentShader:raymarch,depthTest:false,depthWrite:false
  });
  const quad=new T.Mesh(new T.PlaneGeometry(2,2),mat);
  quad.frustumCulled=false;scene.add(quad);
  let last=-100,wet=-1,width=800;
  const dir=new T.Vector3();
  return {
    resize(w,h){
      const budget=mobile ? Math.min(896,Math.max(416,w*.65)) : Math.min(2160,Math.max(800,w*.67));
      width=Math.round(budget/32)*32;
      last=-100;
    },
    refresh(camera,time,rain){
      camera.getWorldDirection(dir);
      // Snap longitude to the texel grid. Moving the camera never shifts
      // the noise samples or introduces a seam at a cache update.
      const az=Math.atan2(dir.x,-dir.z);
      const range=Math.max(mobile?1.2:2.1,2*Math.atan(camera.aspect*Math.tan(camera.fov*Math.PI/360))+.36);
      if(Math.abs(az-span.x)<.12 && span.y===range && Math.abs(time-last)<(mobile?.18:.08) && Math.abs(rain-wet)<.025)return;
      // Narrower phone fields need fewer longitudes; preserve angular detail
      // in altitude so portrait clouds stay round and softly shaded.
      const height=mobile ? Math.round(Math.min(384,width*.7/range)) : Math.round(width/3);
      target.setSize(width,height);
      if(Math.abs(az-span.x)>=.12||span.y!==range)span.x=Math.round(az*target.width/range)*range/target.width;
      span.y=range; last=time; wet=rain;
      renderer.setRenderTarget(target);
      renderer.render(scene,ortho);
      renderer.setRenderTarget(null);
    }
  };
}