import * as T from './vendor/three.module.js';
import {createCoast} from './coast.js?v=3';
import {buildOnsen} from './onsen.js';
import {buildSakura} from './sakura.js';
import {buildHarbour} from './harbour.js';
import {buildBamboo} from './bamboo.js';
import {buildAurora,buildSunset} from './seasons.js';

// A moving volume of flakes, petals or fireflies. Perspective is computed
// in world space, so they recede behind the viaduct and through the glass.
function motes(scene,mobile){
  const geo=new T.BufferGeometry(),points=[];
  let seed=23732;
  const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  for(let i=0;i<(mobile?2600:6200);i++)points.push(rand(),rand(),rand());
  geo.setAttribute('position',new T.Float32BufferAttribute(points,3));
  const vars={mode:{value:0},phase:{value:0},travel:{value:0},sway:{value:0},strength:{value:1},scale:{value:1},cabin:{value:0}};
  const mat=new T.ShaderMaterial({uniforms:vars,transparent:true,depthWrite:false,depthTest:true,
    vertexShader:`
      uniform float mode,phase,travel,sway,strength,scale,cabin;
      varying float alpha,id,turn;
      void main(){
        id=fract(dot(position,vec3(31.7,18.32,69.463)));
        float t=phase, s=sin(t*.94+id*62.);
        bool fire=mode==6.,petal=mode==2.;
        float z=position.z;
        float range=fire?32.:58.;
        float x=fract(position.x-travel/range-(fire?0.:sway*(.008+id*.022)));
        float y=fire?position.y:fract(position.y-t*(.035+.045*id)*(petal?.48:1.));
        vec3 p=vec3((x-.5)*range,(y-.5)*29.,(z-.5)*44.);
        if(fire){
          p.y=1.2+10.*position.y*position.y+s*.49;
          p.z=-7.-position.z*26.;
          p.x=p.x*3.+1.3*s;
        }else{
          p+=cameraPosition;
          p.x+=s*(petal?1.5:.45);
          p.y+=.22*cos(t*.61+id*31.);
        }
        vec4 mv=modelViewMatrix*vec4(p,1.);
        float d=-mv.z;
        float size=(fire?.382:petal?.086:.048)*(.41+id);
        gl_Position=projectionMatrix*mv;
        gl_PointSize=clamp(scale*size/max(d,1.),1.25,64.);
        if(!fire)gl_Position.z=clamp(gl_Position.z,-gl_Position.w*.989,gl_Position.w*2.);
        float fall=smoothstep(.0,.095,y)*(1.-smoothstep(.90,1.,y));
        float fade=smoothstep(.0,.12,x)*(1.-smoothstep(.85,1.,x));
        alpha=fall*fade*smoothstep(1.81,4.3,d)*(.35+.42*id)*strength;
        if(cabin>.5)alpha*=smoothstep(1.5,3.,-p.z);
        if(fire)alpha*=.95+.48*sin(t*(1.+id)+id*29.);
        turn=t*(petal?2.6:1.3)+id*54.;
      }`,
    fragmentShader:`
      uniform float mode;
      varying float alpha,id,turn;
      void main(){
        vec2 p=gl_PointCoord*2.-1.;
        float r=length(p);
        vec3 c=vec3(.84,.913,1.);
        float mask=1.-smoothstep(.14,1.,r);
        if(mode==6.){
          mask=exp(-r*4.)*.85+exp(-r*r*78.);
          c=mix(vec3(.74,1.,.223),vec3(1.,.83,.245),id);
        }
        if(mode==2.){
          vec2 q=mat2(cos(turn),sin(turn),-sin(turn),cos(turn))*p;
          q.y/=max(.18,abs(sin(turn*.43))*.72);
          q.x+=.18*q.y*q.y;
          mask=1.-smoothstep(.57,.99,length(q));
          c=mix(vec3(.92,.31,.47),vec3(1.,.87,.864),.5+.47*cos(turn));
        }
        gl_FragColor=vec4(c,alpha*mask);
      }`});
  const obj=new T.Points(geo,mat);
  obj.frustumCulled=false;obj.renderOrder=-30;
  scene.add(obj);
  let drift=0;
  return (id,time,d,w,index,amount,camera,dt)=>{
    obj.visible=id===1||id===2||id===6;
    if(!obj.visible)return;
    drift+=dt*(.22+w*.74);
    vars.phase.value=time;vars.mode.value=id;vars.sway.value=drift;
    vars.scale.value=innerHeight*.5/Math.tan(camera.fov*Math.PI/360);
    vars.strength.value=id===1?.89+amount*.68:id===2?1.25:1.68;
    vars.travel.value=d;
    vars.cabin.value=index===1?1:0;
    const count=geo.attributes.position.count;
    geo.setDrawRange(0,Math.floor(count*(id===6?.11:id===2?.29:.42+.58*amount)));
  };
}
export function createLandscapes(scene,mobile){
  const build=[g=>createCoast(g).update,buildOnsen,buildSakura,buildHarbour,buildAurora,buildSunset,buildBamboo];
  const sets=new Map(),particles=motes(scene,mobile);
  const fog=[0x273f5a,0x3a4964,0x533859,0x392e50,0x163944,0x70414d,0x143338];
  let active=-1;
  function switchTo(id){
    if(active!==-1)sets.get(active).wrap.visible=false;
    let piece=sets.get(id);
    if(!piece){
      const wrap=new T.Group();
      const tick=build[id](wrap,mobile);
      piece={wrap,tick};scene.add(wrap);
    }
    sets.delete(id);sets.set(id,piece);
    piece.wrap.visible=true;
    // Mobile only retains the current and last two landscapes.
    if(mobile&&sets.size>3){
      const oldest=sets.keys().next().value,previous=sets.get(oldest).wrap;
      const resources=new Set();
      previous.traverse(o=>{
        if(o.geometry)resources.add(o.geometry);
        if(o.material)for(const m of [o.material].flat()){
          resources.add(m);if(m.map)resources.add(m.map);
          for(const u of Object.values(m.uniforms||{}))if(u.value?.isTexture)resources.add(u.value);
        }
      });
      previous.removeFromParent();for(const r of resources)r.dispose();sets.delete(oldest);
    }
    scene.fog.color.setHex(fog[id]);
    scene.fog.density=id===3?.0028:id===6?.008:.0049;
    active=id;
  }
  return {update(id,t,d,v,w,index,amount,cam,dt){
    if(id!==active)switchTo(id);
    sets.get(active).tick(t,d,v,w,dt);
    particles(id,t,d,w,index,amount,cam,dt);
  }};
}