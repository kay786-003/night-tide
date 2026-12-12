import * as T from './vendor/three.module.js';

// Work in the resolved, display-referred frame. Keeping the main 3D pass
// multisampled matters for the fine catenary and for 24-bit glass depth.
const vertex=`varying vec2 v;void main(){v=uv;gl_Position=vec4(position.xy,0.,1.);}`;
const pass=`varying vec2 v;
  uniform sampler2D src;
  uniform vec2 pixel;`;
const spread=pass+`
  uniform float extract;
  void main(){
    vec2 d=pixel;
    vec3 a=texture2D(src,v+d).rgb;
    vec3 b=texture2D(src,v-d).rgb;
    vec3 c=texture2D(src,v+vec2(d.x,-d.y)).rgb;
    vec3 e=texture2D(src,v+vec2(-d.x,d.y)).rgb;
    vec3 colour=.25*(a+b+c+e);
    if(extract>.5){
      vec3 p=max(max(a,b),max(c,e));
      float m=max(p.r,max(p.g,p.b));
      // Cool blue sky is much less emissive than orange lamp filaments.
      float brightness=dot(p,vec3(.39,.48,.13));
      float gate=smoothstep(.265,.98,brightness*.7+m*.30);
      colour=mix(colour,p,.14)*gate;
    }
    gl_FragColor=vec4(colour,1.);
  }`;
const scatter=pass+`
  uniform sampler2D wider;
  uniform float blend;
  void main(){
    vec2 d=pixel;
    vec3 c=texture2D(src,v).rgb*.28;
    c+=.1*(texture2D(src,v+d).rgb+texture2D(src,v-d).rgb+
           texture2D(src,v+vec2(d.x,-d.y)).rgb+texture2D(src,v+vec2(-d.x,d.y)).rgb);
    c+=.08*(texture2D(src,v+vec2(1.7*d.x,0.)).rgb+texture2D(src,v-vec2(1.7*d.x,0.)).rgb+
           texture2D(src,v+vec2(0.,1.7*d.y)).rgb+texture2D(src,v-vec2(0.,1.7*d.y)).rgb);
    gl_FragColor=vec4(mix(c,texture2D(wider,v).rgb,blend),1.);
  }`;
const finish=pass+`
  uniform sampler2D halo,wide;
  uniform float now,inside,night;
  void main(){
    vec3 base=texture2D(src,v).rgb;
    vec3 h=texture2D(halo,v).rgb,w=texture2D(wide,v).rgb;
    vec3 c=base;
    float l=dot(c,vec3(.275,.58,.145));
    // Separate the cooler skylight from warm, high-luminance practicals.
    vec3 ink=vec3(.008,.010,.022);
    float m=smoothstep(.02,.26,l)*(1.-smoothstep(.4,.8,l));
    c=mix(vec3(l),c,1.03);
    c=max(vec3(0.),c-vec3(.025,.033,.025))*vec3(1.053,1.105,1.094)+ink;
    c+=m*vec3(-.002,.012,.028);
    float orange=smoothstep(.055,.42,base.r-base.b);
    c+=orange*vec3(.048,.018,-.021);
    // Diffuse only light from luminous surfaces back into the image.
    vec3 diff=h*vec3(.43,.365,.34)+w*vec3(.18,.15,.159);
    c+=diff*mix(1.,.80,inside)*(1.-.76*min(c,vec3(1.)));
    // A gentle shoulder keeps the paper shade and window mullions distinct.
    vec3 shoulder=max(c-vec3(.785),vec3(0.));
    c=c-shoulder+.234*(1.-exp(-shoulder*4.33));
    vec2 q=v*2.-1.;
    float edge=smoothstep(.18,1.98,dot(q,q));
    c*=1.-.13*edge;
    vec2 p=gl_FragCoord.xy;
    float grain=fract(52.982*fract(.06711056*p.x+.00583715*p.y+.123*floor(now*11.)));
    float grain2=fract(52.982*fract(dot(p,vec2(.018731,.11489))));
    c+=(grain+grain2-1.)*.0095*smoothstep(.01,.16,l);
    c*=1.-.18*night;
    gl_FragColor=vec4(clamp(c,0.,1.),1.);
  }`;

// The window, desk and curtain are physical geometry, on a second camera
// layer. Diffuse the distant shore BEFORE rendering them, so warm bokeh
// cannot bleed over nearby edges. Refracted droplets see this same view.
const beyond=pass+`
  uniform float radius;
  uniform sampler2D soft;
  uniform mat4 unproject,eye;
  uniform float wet;
  void main(){
    vec3 c=texture2D(src,v).rgb;
    if(radius>.1){
      vec3 sum=vec3(0.);
      float w=0.;
      vec2 d=vec2(1.,0.);
      for(int i=0;i<20;i++){
        vec2 off=d*sqrt((.5+float(i))*.05)*radius*pixel;
        vec3 k=texture2D(soft,v+off).rgb;
        float p=1.+10.*pow(max(k.r,max(k.g,k.b)),4.);
        sum+=p*k*k;w+=p;
        d=mat2(-.73737,.67549,-.67549,-.73737)*d;
      }
      c=mix(c,sqrt(sum/w),smoothstep(.04,1.95,radius));
    }
    vec3 ray=mat3(eye)*(unproject*vec4(v*2.-1.,.1,1.)).xyz;
    vec3 origin=eye[3].xyz;
    vec2 glass=origin.xy+ray.xy*((-1.49-origin.z)/ray.z)-vec2(4.1,8.33);
    vec2 ghost=origin.xy+ray.xy*((-1.704-origin.z)/ray.z)-vec2(4.491,8.667);
    float windowMist=smoothstep(.24,.47,abs(glass.y-.016))+.6*smoothstep(.57,.9,abs(glass.x));
    // Soft reflection from the shaded lamp and a second, weaker pane.
    float s=dot(ghost*vec2(1.,1.7),ghost*vec2(1.,1.7));
    float warm=.22*exp(-s*274.)+.067*exp(-s*26.)+.043*exp(-s*4.);
    float skylight=exp(-abs(glass.y+.367)*24.);
    float frame=exp(-abs(glass.y-.282)*75.);
    c=c*vec3(.972,.988,.995)+vec3(.10,.165,.203)*(.15*windowMist*wet+.07*skylight)+
       vec3(1.,.65,.34)*(warm+.023*frame);
    gl_FragColor=vec4(c,1.);
  }`;
export function createOptics(renderer,options,mobile=false){
  const camera=new T.OrthographicCamera(-1,1,1,-1,0,2), scene=new T.Scene();
  const quad=new T.Mesh(new T.PlaneGeometry(2,2),null);
  quad.frustumCulled=false;scene.add(quad);
  const stage=frag=>new T.ShaderMaterial({depthWrite:false,depthTest:false,vertexShader:vertex,fragmentShader:frag,
    uniforms:{src:{value:null},pixel:{value:new T.Vector2()},extract:{value:0},wide:{value:null},halo:{value:null},
      wider:{value:null},blend:{value:0},now:{value:0},inside:{value:0},night:{value:0},radius:{value:0},soft:{value:null}}});
  const reduce=stage(spread),filter=stage(scatter),color=stage(finish),dof=stage(beyond);
  const target=()=>new T.WebGLRenderTarget(2,2,{depthBuffer:false,stencilBuffer:false});
  const down=[target(),target(),target(),target(),target()],up=down.map(target);
  let full=null;
  function resize(width,height){
    if(full&&full.image.width===width&&full.image.height===height)return;
    full?.dispose();full=new T.FramebufferTexture(width,height);
    full.magFilter=full.minFilter=T.LinearFilter;
    const divisor=2;
    for(let i=0;i<down.length;i++){
      const w=Math.max(1,Math.round(width/(divisor<<i))),h=Math.max(1,Math.round(height/(divisor<<i)));
      down[i].setSize(w,h);up[i].setSize(w,h);
    }
  }
  function draw(shader,tex,out,factor=1){
    const u=shader.uniforms;
    u.src.value=tex;
    u.pixel.value.set(factor/tex.image.width,factor/tex.image.height);
    quad.material=shader;
    renderer.setRenderTarget(out);
    renderer.render(scene,camera);
  }
  dof.uniforms.eye={value:null};dof.uniforms.unproject={value:null};dof.uniforms.wet={value:0};
  function focus(radius,eye,wet){
    options.clearPane=null;
    if(radius<.1||options.eco||mobile)return;
    options.clearPane=full;
    renderer.copyFramebufferToTexture(full);
    reduce.uniforms.extract.value=0;
    draw(reduce,full,down[0],.58);
    if(radius>4.)draw(reduce,down[0].texture,down[1],.58);
    dof.uniforms.soft.value=down[radius>4.?1:0].texture;
    dof.uniforms.eye.value=eye.matrixWorld;dof.uniforms.unproject.value=eye.projectionMatrixInverse;
    dof.uniforms.wet.value=wet;
    dof.uniforms.radius.value=radius;
    draw(dof,full,null);
  }
  function finishFrame(t,inside,night){
    if(options.eco)return;
    renderer.copyFramebufferToTexture(full);
    const count=mobile?3:5;
    for(let i=0;i<count;i++){
      reduce.uniforms.extract.value=i===0?1:0;
      draw(reduce,i?down[i-1].texture:full,down[i],i===0?.54:.82);
    }
    for(let i=count-1;i>=0;i--){
      filter.uniforms.wider.value=(i<count-1?up[i+1]:down[i]).texture;
      filter.uniforms.blend.value=i===count-1?0:i===0?.83:.73;
      draw(filter,down[i].texture,up[i],1.23);
    }
    const u=color.uniforms;
    u.halo.value=up[0].texture;u.wide.value=up[count-1].texture;
    u.now.value=t;u.night.value=night;u.inside.value=inside?1:0;
    draw(color,full,null);
  }
  return {resize,focus,finishFrame};
}