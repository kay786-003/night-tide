import {createLandscapes} from './landscapes.js';
import {tour,routes} from './routes.js';
import {createRotation} from './rotation.js?v=4';
import * as T from './vendor/three.module.js';
import {createSea} from './sea.js?v=4';
import {createRail,buildStation} from './train.js?v=5';
import {createCabin} from './cabin.js?v=3';
import {useMobileBudget} from './clouds.js';

export const views=['月下長橋','臨海車窗','追風夜行','潮間仰望','遠島星河','雨浜月台'];
// Programmed tracking shots all share the same rail coordinate system.
export function journey(canvas,options,notify,onError) {
  const mobile=useMobileBudget();
  const renderer=new T.WebGLRenderer({
    canvas,antialias:true,alpha:false,powerPreference:mobile?'low-power':'high-performance'
  });
  const gl=renderer.getContext();
  if(!gl || gl.isContextLost())throw new Error('WebGL 2 unavailable');
  // Three normally only logs link failures. A partly rendered or entirely
  // black scene should hand control back to the site's poster instead.
  renderer.debug.onShaderError=(context,program,vs,fs)=>{
    throw new Error(context.getProgramInfoLog(program) || context.getShaderInfoLog(fs) ||
      context.getShaderInfoLog(vs) || 'WebGL shader compilation failed');
  };
  renderer.setClearColor(0x000000);
  renderer.info.autoReset=false;
  const scene=new T.Scene(), railGroup=new T.Group();
  scene.add(railGroup);
  scene.fog=new T.FogExp2('#284361',.005);
  const camera=new T.PerspectiveCamera(37,1.778,10,1600);
  const sea=createSea(scene,camera,renderer,options,mobile);
  const train=createRail(railGroup), land=createLandscapes(scene,mobile);
  let cabin=mobile ? null : createCabin(scene);
  let station=null,updateStation=null;
  const rain=makeRain(scene,renderer,options);
  camera.layers.enable(1);
  let stopped=false, last=performance.now(), next=0, dist=0, time=0, age=0;
  let index=options.view, changeTo=-1, changing=0, intensity=options.rain/100, speed=options.speed;
  let desiredX=0,desiredY=0,panX=0,panY=0,drag=null;
  let w=0,h=0,previousRatio=0,quality=1,slow=0,previousEco=options.eco;
  let frame=0,lost=false,failed=false,recoveryTimer;
  const curtain=document.getElementById('cut');
  const rotation=createRotation(options,views.length);
  const tourPlan=tour(options.currentRoute??options.route??0);
  let route=tourPlan.current;
  function chooseRoute(id){
    if(!Number.isInteger(id)||!routes[id])return;
    tourPlan.choose(id);route=id;
    rotation.restart(index);
    automatic=false;
  }
  const countdown=document.getElementById('untilNext');
  let automatic=false,displayed=-1;
  const look=new T.Vector3(),up=new T.Vector3(0,1,0);
  function resize(){
    const width=Math.max(1,innerWidth),height=Math.max(1,innerHeight);
    if(options.eco!==previousEco){
      quality=1;slow=0;previousEco=options.eco;
    }
    // Keep the Windows 4K path on desktop. Bound Retina backing stores by
    // total pixels on phones and tablets, in both orientations.
    const dpr=devicePixelRatio || 1;
    const budget=mobile
      ? Math.min(dpr,options.eco?1.65:2.4,Math.sqrt((options.eco?960000:1900000)/(width*height)))
      : Math.min(dpr,3840/width,2160/height)*(options.eco?2/3:1);
    const ratio=budget*quality;
    if(width===w && height===h && ratio===previousRatio)return;
    w=width;h=height;previousRatio=ratio;
    renderer.setDrawingBufferSize(w,h,ratio);
    if(!gl.drawingBufferWidth || !gl.drawingBufferHeight)throw new Error('WebGL drawing buffer unavailable');
    camera.aspect=w/h;
    sea.resize(Math.max(2,canvas.width),Math.max(2,canvas.height));
  }
  function shot(t){
    const s=Math.sin(t*.043), a=Math.sin(t*.021), c=Math.cos(t*.036);
    // A slow dolly beside a stationary train. A narrower screen needs a
    // longer sightline, so the sign and cab both fit above their reflections.
    if(index===5){
      const vertical=1-T.MathUtils.smoothstep(camera.aspect,.58,1.4);
      const x=28.23+.85*s+vertical*(1.62-.52*s);
      const y=7.073+.21*a+.1*c+vertical*.41;
      const z=4.67-.11*c+vertical*(-.59+.315*c);
      camera.position.set(x,y,z);
      look.set(20.08+.13*s,7.04+.186*a+.12*c+.47*vertical,3.18-.09*c+vertical*(.03+.26*c));
      camera.lookAt(look);
      camera.rotateY(panX*.235);
      camera.rotateX(panY*.13);
      camera.fov=Math.max(49,Math.min(103,T.MathUtils.radToDeg(
        2*Math.atan(.425/Math.max(.28,camera.aspect))))+2.2*vertical);
      camera.near=.37;
      camera.updateProjectionMatrix();
      return;
    }
    let pos,aim,fov;
    switch(index){
      case 1:
        pos=[4.1+.056*s,8.33+.024*a+.004*Math.sin(t*1.9),-.18];
        aim=[pos[0]+.18*a,8.18+.035*c,-4]; fov=47;
        break;
      case 2:
        pos=[34+s*8,11.6+c*2.4,12+a*4];
        aim=[5+s*2,8.95+.53*a,0];fov=39;
        break;
      case 3:
        pos=[-37+7*c,2.4+.78*a,32+4*s];
        aim=[-26+5*s,6.8+.88*c,0]; fov=43;
        break;
      case 4:
        pos=[-1+36*a,25+6*s,103+13*c];
        aim=[-13+6*s,14+4*s,0]; fov=34;
        break;
      default:
        pos=[34+11*s,20.8+3.1*a,51+5*c+5*s];
        aim=[-6-3*a,12.8+2.5*a+.9*s,0];fov=39;
    }
    fov+=Math.max(0,1.6-camera.aspect)*18;
    // Recompose for tall displays rather than cropping the desktop frame.
    // Anchor the leading cab, reserve the upper part for the moon and keep
    // the horizon clear of the transport bar. The window seat shifts sideways
    // so the cup, one curtain and the view outside retain their proportions.
    const portrait=T.MathUtils.smoothstep(1.32-camera.aspect,0,.68);
    if(portrait>0){
      let from,to,vertical;
      const aperture=angle=>T.MathUtils.radToDeg(2*Math.atan(Math.tan(angle/2)/camera.aspect));
      switch(index){
        case 1:
          from=[4.929+.026*s,8.33+.024*a+.004*Math.sin(t*1.9),-.18];
          to=[3.572+.13*a,8.17+.035*c,-4];vertical=51;
          break;
        case 2:
          from=[37+4*s,13+1.8*c,11+2*a];to=[9+1.3*s,9.3+.68*a,0];
          vertical=Math.max(48,Math.min(69,aperture(.51)));
          break;
        case 3:
          from=[-22+5*c,2.6+.68*a,34+4*s];to=[-27+5*s,7.2+.48*c,0];
          vertical=Math.max(49,Math.min(72,aperture(.57)));
          break;
        case 4:
          from=[6+16*a,31+6*s,107+9*c];to=[-16.5+2*s,14+3*s,0];
          vertical=Math.max(46,Math.min(87,aperture(.756)));
          break;
        default:
          from=[37+5*s,23+2.9*a,56+3*c+2*s];to=[.5-1.6*a,15+1.8*a+.72*s,0];
          vertical=Math.max(50,Math.min(85,aperture(.684)));
      }
      for(let i=0;i<3;i++){
        pos[i]+=(from[i]-pos[i])*portrait;
        aim[i]+=(to[i]-aim[i])*portrait;
      }
      fov+=(vertical-fov)*portrait;
    }
    camera.position.set(...pos);
    look.set(...aim);
    camera.lookAt(look);
    // Preserve some room ahead of the cab throughout the full orbit, even
    // on narrow or split-screen tablets. Pan gestures override this framing.
    if(camera.aspect<1.66 && (index===0||index===2||index===4)){
      const blend=1-T.MathUtils.smoothstep(camera.aspect,1.4,1.66);
      const yaw=Math.atan2(aim[0]-pos[0],pos[2]);
      const right=Math.atan2(18.2-pos[0],pos[2]+(pos[0]>=18.2?1.55:-1.55));
      const half=Math.atan(camera.aspect*Math.tan(fov*Math.PI/360));
      let shift=Math.max(0,right-yaw-.816*half);
      if(index===4){
        // This distant shot is the only one that must keep all four cars.
        const left=Math.atan2(-54.2-pos[0],pos[2]-1.55);
        shift=(right+left)*.5-yaw;
        const fitted=T.MathUtils.radToDeg(2*Math.atan(Math.tan((right-left)*.56)/camera.aspect));
        fov+=Math.max(0,fitted-fov)*blend;
      }
      camera.rotateOnWorldAxis(up,-shift*blend);
    }
    camera.rotateY(panX*(index===1?.09:.39));
    camera.rotateX(panY*(index===1?.06:.18));
    camera.fov=fov;
    // On the long lenses, millimetre-spaced glass, paint and trim at 100 m
    // used to collapse to the same 24-bit depth. Reserve close-up precision
    // only where needed. The mirror receives this exact projection as well.
    camera.near=index===1 ? .20 : index===0||index===4 ? 10 : 2;
    camera.updateProjectionMatrix();
  }
  function switchTo(i,instant=false,fromTour=false) {
    i=(i+views.length)%views.length;
    automatic=fromTour;
    if(!automatic)rotation.restart(i);
    age=0;
    if(instant||i===index) {
      index=i;changing=0;changeTo=-1;curtain.style.opacity=0;
      notify(i);
    } else {changing=.001; changeTo=i;}
  }
  function render(dt=1/30){
    const wind=options.wind??1;
    resize();
    shot(time);
    railGroup.visible=index!==1;
    if(index===1 && !cabin)cabin=createCabin(scene);
    if(cabin)cabin.visible=index===1;
    if(cabin?.visible)cabin.userData.update?.(time,speed,.46*intensity+.54*wind);
    if(cabin?.visible && !cabin.userData.separateFocus){
      cabin.traverse(o=>o.layers.set(2));
      cabin.userData.separateFocus=true;
    }
    if(options.film)route=options.route??0;
    // Lock the whole world to one stopping mark. Boat wakes, cloud motion,
    // snow and rain have their own clocks and continue during the stop.
    const parked=index===5, distance=parked?-7.6:dist, velocity=parked?0:speed;
    if(parked&&!station){
      station=new T.Group();
      station.position.x=-distance;
      scene.add(station);
      updateStation=buildStation(station,scene,camera,renderer,mobile);
    }
    if(station)station.visible=parked;
    land.update(route,time,distance,velocity,wind,index,intensity,camera,dt);
    const wet=(route===1||route===4)?0:route===5?intensity*.28:intensity;
    train.update(time,distance,wet,velocity,route);
    renderer.info.reset();
    if(parked)updateStation(time,wind,wet,route,options.eco);
    rain.update(dt,velocity,wet,wind,index===1);
    sea.draw(time,distance,wet,options.deep?1:0,dt,index===1,route);
  }
  function tick(now){
    if(now<next-1)return;
    const elapsed=Math.min(1,Math.max(0,(now-last)*.001));
    const dt=Math.min(.5,Math.max(0,(now-last)*.001));
    last=now;
    const period=1000/(options.eco?15:30);
    next=Math.max(next+period,now+.5*period);
    // A sustained GPU bottleneck reduces pixels, not journey speed. Do not
    // react to one-off stalls during shader setup, window resizes or cuts.
    if(!changing && !drag && age>2 && quality>.65){
      slow=Math.max(0,slow+(dt*1000>period*1.45 ? dt : -dt*.8));
      if(slow>2.5){
        quality*=.8;slow=0;
      }
    }
    age+=dt;
    intensity+=(options.rain/100-intensity)*(1-Math.exp(-dt*1.32));
    if(!options.rain && intensity<.003)intensity=0;
    speed+=(options.speed-speed)*(1-Math.exp(-dt*.87));
    time+=dt*(.36+.64*speed);
    if(index!==5)dist+=dt*speed*4.2;
    if(!drag){desiredX*=Math.exp(-dt*.43);desiredY*=Math.exp(-dt*.43);}
    panX+=(desiredX-panX)*(1-Math.exp(-dt*7));
    panY+=(desiredY-panY)*(1-Math.exp(-dt*7));
    // Count visible, real seconds between fades, independent of train speed.
    // If automation is disabled before the cut, ease back to this same shot.
    if(automatic&&changeTo!==-1&&!options.auto){
      changeTo=-1;
      changing=3.1-changing;
    }
    const upcoming=rotation.advance(elapsed,changeTo===-1?index:changeTo,!!drag,!!changing);
    if(upcoming!==null)switchTo(upcoming,false,true);
    if(countdown&&options.auto&&displayed!==rotation.seconds){
      displayed=rotation.seconds;
      countdown.textContent=displayed+' 秒後切換';
    }
    if(changing){
      changing+=dt;
      if(changing>=1.55 && changeTo!==-1){
        index=changeTo; changeTo=-1;
        if(automatic)route=tourPlan.advance(options);
        desiredX=desiredY=panX=panY=0;
        notify(index,route);
      }
      curtain.style.opacity=String(.5-.5*Math.cos(2*Math.PI*Math.min(1,changing/3.1)));
      if(changing>3.1){changing=0;curtain.style.opacity=0;}
    }
    render(dt);
  }
  canvas.addEventListener('pointerdown',e=>{
    if(stopped||failed||e.button!==0||!e.isPrimary)return;
    drag={x:e.clientX,y:e.clientY,sx:panX,sy:panY,id:e.pointerId};
    canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener('pointermove',e=>{
    if(!drag||drag.id!==e.pointerId)return;
    desiredX=Math.max(-1,Math.min(1,drag.sx+2.7*(e.clientX-drag.x)/w));
    desiredY=Math.max(-1,Math.min(1,drag.sy+2.7*(e.clientY-drag.y)/h));
  });
  for(const event of ['lostpointercapture','pointerup','pointercancel']){
    canvas.addEventListener(event,e=>{if(drag?.id===e.pointerId)drag=null;});
  }
  function fail(error){
    if(failed)return;
    failed=true;
    cancelAnimationFrame(frame);
    clearTimeout(recoveryTimer);
    document.removeEventListener('visibilitychange',sync);
    curtain.style.opacity=0;
    renderer.dispose();
    if(onError)onError(error);
    else throw error;
  }
  function step(now){
    if(failed||stopped||lost||document.hidden)return;
    try{tick(now);}
    catch(error){fail(error);return;}
    if(!failed&&!stopped&&!lost&&!document.hidden)frame=requestAnimationFrame(step);
  }
  function sync(){
    cancelAnimationFrame(frame);
    clearTimeout(recoveryTimer);
    drag=null;
    if(failed||stopped||document.hidden)return;
    if(lost){
      recoveryTimer=setTimeout(()=>fail(new Error('WebGL context lost')),6000);
      return;
    }
    last=performance.now();next=last;slow=0;
    frame=requestAnimationFrame(step);
  }
  canvas.addEventListener('webglcontextlost',e=>{
    e.preventDefault();lost=true;sync();
  });
  canvas.addEventListener('webglcontextrestored',()=>{
    previousRatio=0;lost=false;sync();
  });
  document.addEventListener('visibilitychange',sync);
  sync();
  return {
    chooseRoute,
    switchTo,
    get view(){return index;},
    suspend(value){
      if(stopped===value)return;
      stopped=value;
      sync();
    }
  };
}
// Rain outside the carriage moves in screen-height units. Vertical fall is
// independent of the throttle. Integrate the wind instead of multiplying the
// clock by a new speed, which would teleport every streak at a speed change.
function makeRain(scene,renderer,options){
  let seed=82973;
  const random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  function batch(count){
    const g=new T.InstancedBufferGeometry();
    g.setIndex([0,1,2,0,2,3]);
    g.setAttribute('position',new T.Float32BufferAttribute([-1,-1,0,1,-1,0,1,1,0,-1,1,0],3));
    g.setAttribute('drop',new T.InstancedBufferAttribute(new Float32Array(count*4),4));
    g.instanceCount=0;
    return g;
  }
  const tracks=batch(4800);
  for(let i=0;i<4800;i++)tracks.attributes.drop.setXYZW(i,
    random(),random(),.48+.04*Math.floor(random()*22),random());
  const uniforms={
    phase:{value:new T.Vector2()},screen:{value:new T.Vector2()},
    amount:{value:0},slope:{value:0},inside:{value:0}
  };
  const streaks=new T.Mesh(tracks,new T.ShaderMaterial({
    transparent:true,depthTest:true,depthWrite:false,uniforms,
    vertexShader:`
      attribute vec4 drop;
      uniform vec2 phase,screen;
      uniform float amount,slope,inside;
      varying vec2 p;
      varying float power;
      void main(){
        vec2 scale=vec2(screen.x/screen.y,1.);
        vec2 xy=(fract(drop.xy-phase*drop.z)-.5)*(scale+.18);
        float wide=max(.72/screen.y,.00046*drop.z);
        float halfLength=(.009+.014*drop.w)*drop.z;
        vec2 along=vec2(slope,1.);
        xy+=position.x*wide*normalize(vec2(1.,-slope))+position.y*halfLength*along;
        // Cabin trim, curtains and reading lamp remain in front of the rain.
        float depth=-projectionMatrix[2][2]+projectionMatrix[3][2]/1.85;
        gl_Position=vec4(2.*xy/scale,max(depth,-.99),1.);
        p=position.xy;
        float fade=smoothstep(-.25,1.,amount-.5*drop.w+.31);
        power=(.065+.095*drop.w)*drop.z*(.35+.65*fade)*sqrt(amount)
              *smoothstep(0.,.07,amount)*(1.-.54*inside);
      }`,
    fragmentShader:`
      varying vec2 p;
      varying float power;
      void main(){
        float a=(1.-abs(p.x))*(1.-p.y*p.y)*(.82-.18*p.y);
        gl_FragColor=vec4(.57,.73,.90,a*power);
      }`
  }));
  streaks.frustumCulled=false;
  streaks.layers.set(1);
  streaks.renderOrder=-20;
  scene.add(streaks);

  let glass=null;
  function wetPane(){
    // Millimetres in the window plane. A shared height field lets nearby
    // beads form a continuous meniscus, including the tail left after a slip.
    const sheet=new T.WebGLRenderTarget(...(renderer.domElement.width>=2400?[4096,2048]:[2048,1024]),{
      format:T.RedFormat,depthBuffer:false,stencilBuffer:false
    });
    const stamps=new T.Scene(),ortho=new T.OrthographicCamera(-1,1,1,-1,0,2);
    const count=15500,g=batch(count);
    const centers=g.attributes.drop;
    centers.setUsage(T.DynamicDrawUsage);
    const shapes=new T.InstancedBufferAttribute(new Float32Array(count*2),2);
    shapes.setUsage(T.DynamicDrawUsage);
    g.setAttribute('shape',shapes);
    const brush=new T.Mesh(g,new T.ShaderMaterial({
      transparent:true,depthTest:false,depthWrite:false,blending:T.AdditiveBlending,
      vertexShader:`
        attribute vec4 drop;
        attribute vec2 shape;
        varying vec2 p;
        varying float height;
        void main(){
          p=position.xy;
          vec2 offset=p*drop.zw;
          offset.x+=offset.y*shape.x;
          gl_Position=vec4((drop.xy+offset)/vec2(920.,460.),0.,1.);
          height=shape.y;
        }`,
      fragmentShader:`
        varying vec2 p;
        varying float height;
        void main(){
          vec2 q=vec2(p.x*(1.+.37*max(p.y,0.)+.052*sin(5.*p.y))+.046*p.y*p.y,p.y*(1.+.042*sin(5.*p.x)));
          float h=max(0.,1.-dot(q,q));
          gl_FragColor=vec4(h*(1.23-.23*h)*height,0.,0.,1.);
        }`
    }));
    brush.frustumCulled=false;
    stamps.add(brush);
    const backdrop={value:null},clearPane={value:null},aperture={value:1};
    const pane=new T.Mesh(new T.PlaneGeometry(1.84,.92),new T.ShaderMaterial({
      uniforms:{sheet:{value:sheet.texture},backdrop,clearPane,aperture,screen:uniforms.screen,amount:uniforms.amount},
      transparent:true,depthTest:true,depthWrite:false,
      vertexShader:`
        varying vec2 st;
        void main(){
          st=uv;
          gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
        }`,
      fragmentShader:`
        varying vec2 st;
        uniform sampler2D sheet,backdrop,clearPane; uniform float aperture;
        uniform vec2 screen;
        uniform float amount;
        void main(){
          
          float h=texture2D(sheet,st).r;
          float clarity=smoothstep(.45,6.8,aperture);
          if(h<.004)discard;
          vec2 dx=vec2(1./2048.,0.),dy=vec2(0.,1./1024.);
          vec2 grad=vec2(texture2D(sheet,st-dx).r-texture2D(sheet,st+dx).r,
                         texture2D(sheet,st-dy).r-texture2D(sheet,st+dy).r);
          vec2 uv=gl_FragCoord.xy/screen;
          // Normal from the joined film height, in the local basis of the pane.
          vec3 n=normalize(vec3(grad,.17));
          vec2 aspect=vec2(screen.y/screen.x,1.);
          vec3 lightPath=refract(vec3(0.,0.,-1.),n,.7502);
          vec2 offset=lightPath.xy*aspect/(.86-lightPath.z)*(.28+.116*h);
          vec2 bent=clamp(uv+offset,.003,.997);
          vec3 behind=texture2D(backdrop,uv).rgb;
          vec3 soft=texture2D(backdrop,bent).rgb;
          // Adjacent rays approximate the finite aperture of the camera.
          vec3 sharp=.5*texture2D(clearPane,bent).rgb;
          sharp+=.25*(texture2D(clearPane,clamp(bent-offset*.039,.003,.997)).rgb+
                      texture2D(clearPane,clamp(bent+offset*.039,.003,.997)).rgb);
          float steep=1.-n.z;
          float edge=smoothstep(.13,.56,steep);
          
          vec3 transmission=mix(soft,sharp,.34+.18*clarity);
          vec3 col=mix(behind,transmission,.44+.36*edge);
          // Only the steep rim catches a reflection from the sky or cabin.
          vec3 env=texture2D(backdrop,clamp(uv+n.xy*aspect*vec2(.09,-.19)+vec2(0.,.04),.002,.998)).rgb;
          float fresnel=.0204+.978*pow(steep,5.);
          col=mix(col,env,fresnel);
          float hot=clamp(dot(env,vec3(.44,.91,.21)),.0,1.);
          float crown=pow(max(0.,dot(n,normalize(vec3(-.31,.68,.69)))),87.);
          float crescent=pow(max(0.,dot(n,normalize(vec3(.171,-.864,.48)))),28.);
          float fillet=smoothstep(.49,.78,steep)*(1.-smoothstep(.79,.96,steep));
          vec3 lamp=normalize(vec3((.712-st.x)*1.33,.962-st.y,.41));
          float filament=pow(max(0.,dot(n,lamp)),97.);
          float glint=1.03*crown+.54*crescent+.119*fillet;
          vec3 source=mix(vec3(.81,.90,1.),env, .36);
          col*=1.-.31*edge*smoothstep(-.08,.82,n.y);
          col+=source*glint*(.59+.93*hot);
          col+=vec3(1.,.78,.57)*filament*(.14+.48*hot);
          col+=sharp*sharp*(.07+.22*fillet);
          float alpha=smoothstep(.005,.102,h)*(.43+.57*sqrt(amount))*smoothstep(0.,.07,amount);
          gl_FragColor=vec4(col,alpha*(.43+.57*clarity));
        }`
    }));
    pane.position.set(4.1,8.35,-1.49);
    pane.renderOrder=-10;
    pane.layers.set(1);
    pane.onBeforeRender=()=>{
      const {x:w,y:h}=uniforms.screen.value;
      aperture.value=options.focusBlur??(3.7+2.6*uniforms.amount.value);const image=backdrop.value?.image;
      if(!image||w!==image.width||h!==image.height){
        backdrop.value?.dispose();
        const copy=new T.FramebufferTexture(w,h);
        copy.minFilter=copy.magFilter=T.LinearFilter;
        backdrop.value=copy;
      }
      renderer.copyFramebufferToTexture(backdrop.value);clearPane.value=options.clearPane??backdrop.value;
    };
    scene.add(pane);
    let beads=[],tails=[],births=0,clock=0;
    const grid=new Int16Array(128*68);
    function addDrop(initial){
      const r=random()<.031?3.58+random()*2.22:.61+2.39*random()**2;
      const life=5+random()*8;
      beads.push({
        x:(random()-.5)*1810,y:(random()-.5)*870,r,life,
        age:initial?random()*life:0,vel:0,noise:random()*42,
        release:.21+random()*1.65,link:-1
      });
    }
    // Adhesion holds small beads. Larger ones slip under gravity, briefly
    // pin again on the glass, then leave a thinning, gently meandering track.
    function flow(dt,amount,wind){
      clock+=dt;
      births+=dt*(52+250*amount);
      while(births>=1){births--;if(beads.length<3000)addDrop(false);}
      grid.fill(-1);
      for(let i=0;i<beads.length;i++){
        const b=beads[i];
        b.age+=dt;
        if(b.r>3.3&&b.age>b.release){
          const slip=.5+.5*Math.sin(clock*3.12+b.noise+Math.sin(.037*b.y));
          const terminal=Math.min(175,56+57*(b.r-3.3))*(.18+.82*slip);
          b.vel+=(terminal-b.vel)*(1-Math.exp(-dt*6));
        }else b.vel*=Math.exp(-dt*4);
        const step=b.vel*dt;
        if(step>.015){
          const lean=.12*wind+.117*Math.sin(.062*b.y+b.noise)+.055*Math.sin(.17*b.y);
          if(tails.length<8300)tails.push({
            x:b.x-step*lean*.5,y:b.y-step*.5,lean,
            w:b.r*(.32+.08*Math.sin(.22*b.y)),h:step*.74+1.14,
            born:clock,life:1.44+1.94*random()
          });
          b.x-=step*lean;
          b.y-=step;
          b.r-=step*.00134;
        }
        if(b.y<-462||Math.abs(b.x)>930||b.age>=b.life){b.r=0;continue;}
        // 16 mm buckets bound the neighbour search. Conserve volume on
        // contact and let a newly enlarged drop break free of the surface.
        const key=Math.floor((b.y+544)/16)*128+Math.floor((b.x+1024)/16);
        for(let row=key-128;row<=key+128;row+=128){
          for(let col=row-1;col<=row+1;col++){
            for(let j=grid[col];j>=0;j=beads[j].link){
              const a=beads[j];
              if(!a.r)continue;
              const dx=a.x-b.x,dy=a.y-b.y;
              if(dx*dx+dy*dy>.84*(a.r+b.r)**2)continue;
              const mass=a.r**3+b.r**3,share=a.r**3/mass;
              b.x+=dx*share;b.y+=dy*share;
              b.vel+=(a.vel-b.vel)*share;
              b.r=Math.min(6.4,Math.cbrt(mass));
              b.life=b.age+Math.max(a.life-a.age,b.life-b.age,2);
              if(a.age>b.age){b.life+=a.age-b.age;b.age=a.age;}
              a.r=0;
            }
          }
        }
        b.link=grid[key];grid[key]=i;
      }
      beads=beads.filter(b=>b.r>0);
      tails=tails.filter(t=>clock-t.born<t.life);
    }
    function stamp(x,y,w,h,tilt,height){
      const i=g.instanceCount++;
      centers.setXYZW(i,x,y,w,h);
      shapes.setXY(i,tilt,height);
    }

    const spray=Array.from({length:3800},()=>[(random()-.5)*1826,(random()-.5)*910,.29+.59*random(),random()*26]);
    let fresh=true;
    function update(dt,amount,wind){
      pane.visible=true;
      if(fresh){
        for(let i=0;i<390+1850*amount;i++)addDrop(true);
        for(let i=0;i<36;i++)flow(1/30,amount,wind);
        fresh=false;
      }
      const steps=Math.max(1,Math.ceil(dt*30));
      for(let i=0;i<steps;i++)flow(dt/steps,amount,wind);
      g.instanceCount=0;

      for(const [x,y,r,phase] of spray){
        const weight=.54+.46*Math.sin(clock*.48+phase);
        stamp(x,y,r,r*1.1,.02,.126*weight*amount);
      }
      for(const b of beads){
        const fade=Math.min(1,b.age*6,(b.life-b.age)*1.62);
        const r=b.r*(.61+.39*fade);
        stamp(b.x,b.y,r,r*(1+.0026*b.vel),.08*wind*b.vel/120,Math.min(.64,b.r*.15)*fade);
      }
      for(const t of tails){
        const f=1-(clock-t.born)/t.life;
        stamp(t.x,t.y,t.w*(.51+.49*f),t.h,t.lean,.116*f*f);
      }
      centers.needsUpdate=true;shapes.needsUpdate=true;
      const previous=renderer.getRenderTarget();
      renderer.setRenderTarget(sheet);
      renderer.render(stamps,ortho);
      renderer.setRenderTarget(previous);
    }
    function hide(dry){
      pane.visible=false;
      // Release the full-resolution copy when leaving the window seat.
      if(backdrop.value){backdrop.value.dispose();backdrop.value=null;}
      if(dry && !fresh){beads=[];tails=[];fresh=true;}
    }
    return {hide,update};
  }
  function update(dt,speed,amount,wind,inside){
    streaks.visible=amount>.003;
    if(glass && (!inside||!streaks.visible))glass.hide(!streaks.visible);
    if(!streaks.visible)return;
    const size=renderer.getDrawingBufferSize(uniforms.screen.value);
    const aspect=size.x/size.y;
    const slope=.068+.52*speed*(.42+.58*wind);
    const phase=uniforms.phase.value;
    // Speeds are multiples of 1/25 so the phase can wrap without a cut.
    phase.x=(phase.x+dt*slope/(aspect+.18))%25;
    phase.y=(phase.y+dt/1.18)%25;
    uniforms.slope.value=slope;
    uniforms.amount.value=amount;
    uniforms.inside.value=inside?1:0;
    tracks.instanceCount=Math.min(4800,Math.ceil(1260*(aspect+.16)));
    if(inside){
      if(!glass)glass=wetPane();
      glass.update(dt,amount,speed*wind);
    }
  }
  return {update};
}
