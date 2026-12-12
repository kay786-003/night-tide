import * as T from './vendor/three.module.js';

// Repeating terrain sections, in metres. Each bank is rendered as a single
// mesh. Make the banks meet and keep the repeat out beyond the sea haze.
function painter(seed){
  const rnd=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296);
  const verts=[],tints=[],paint=new T.Color(),v=new T.Vector3();
  const tri=(a,b,c,x,y=x,z=x)=>{
    verts.push(...a,...b,...c);
    for(const k of [x,y,z]){paint.setHex(k);tints.push(paint.r,paint.g,paint.b);}
  };
  const rect=(a,b,c,d,f,g=f)=>{tri(a,b,c,f,f,g);tri(a,c,d,f,g,g);};
  const rod=(a,b,r1,r2,col,lit=col,sides=5)=>{
    const n=new T.Vector3().fromArray(b).sub(v.fromArray(a)).normalize();
    const e=new T.Vector3().crossVectors(n,Math.abs(n.z)<.84?new T.Vector3(0,0,1):new T.Vector3(0,1,0)).normalize();
    const t=new T.Vector3().crossVectors(n,e);
    const pt=(p,r,i)=>v.fromArray(p).addScaledVector(e,r*Math.cos(i*Math.PI*2/sides)).addScaledVector(t,r*Math.sin(i*Math.PI*2/sides)).toArray();
    for(let j=0;j<sides;j++){
      const light=(j+.5)/sides<.44?lit:col;
      rect(pt(a,r1,j),pt(a,r1,j+1),pt(b,r2,j+1),pt(b,r2,j),light);
    }
  };
  function mesh(material){
    const geo=new T.BufferGeometry();
    geo.setAttribute('position',new T.Float32BufferAttribute(verts,3));
    geo.setAttribute('color',new T.Float32BufferAttribute(tints,3));
    return new T.Mesh(geo,material||new T.MeshBasicMaterial({side:T.DoubleSide,vertexColors:true}));
  }
  return {rnd,tri,rect,mesh,rod};
}
const tau=6.283185307;
function repeat(parent,mesh,len){
  const strip=new T.Group();
  for(const i of [-1,0,1]){
    const item=mesh.clone();item.position.x=i*len;strip.add(item);
  }
  parent.add(strip);
  return x=>{strip.position.x=len*.5-((x+len*.5)%len+len)%len;};
}
function shore(group,style,mobile){
  const art=painter(41841),{rect,tri,rnd,rod}=art;
  const cold=style===4;
  const len=400;
  const z0=cold?-102:-76;
  const front=x=>z0+8*Math.cos(x*tau*4/len)+4*Math.cos(x*tau*9/len)+1.2*Math.sin(x*tau*23/len);
  const hill=x=>1.65+Math.pow(Math.sin((x+71)*tau*1.5/len),2)*(cold?3.31:2.8)+.96*Math.cos(x*tau*8/len)+.73*Math.cos(x*tau*14/len);
  const colour=cold?0x496379:0x3a2839;
  const bottom=cold?0x152d41:0x241f32;
  let low,high,back,bg;
  for(let i=0;i<=len;i++){
    const x=-len*.5+i,z=front(x),h=hill(x);
    const a=[x,-1,z+2],b=[x,h*.35+rnd()*.55,z],c=[x,h+rnd()*.68,z-5];
    const u=[x,-.4,z-20];
    if(i){
      rect(back,c,u,bg,cold?0x49697e:0x302233,bottom);
      rect(low,a,b,high,bottom,cold?0x314f66:colour);
      rect(high,b,c,back,cold?0x829ba9:colour,colour);
      const r=.21+rnd()**2*1.66;
      tri([x-r,-.41,z+1.84],[x,r*.63,z+1.58],[x+r,-.42,z+1.88],bottom,cold?0x3d606e:colour,bottom);
    }
    low=a;high=b;back=c;bg=u;
  }
  // Dark, irregular Scots pine margins are backlit by the snow.
  if(cold||style===5){
    for(let i=0;i<(mobile?460:900);i++){
      const x=(rnd()-.5)*len,z=front(x)-4-rnd()*11;
      const height=(2.1+rnd()**1.32*10.7)*(cold?1:.55)*(.77+.41*Math.cos(x*tau*5/len));
      const foot=hill(x)*.56;
      const shade=cold?0x081b29:0x1d1828,lit=cold?0x365466:0x523140;
      for(let k=0;k<6;k++){
        const y=foot+height*(.09+k*.13),w=height*(1-k*.13)*(.11+.074*rnd());
        const tip=[x+(rnd()-.5)*w*.24,y+height*(.22+rnd()*.12),z];
        tri([x-w,y,z],tip,[x+w,y-.02,z],shade,lit,shade);
        for(let d=0;d<3;d++){
          const side=d%2?1:-1;
          tri([x,y+.035,z+.02],[x+side*w*.48,y+height*.085,z+.04],[x+w*(1+rnd()*.25)*side,y-.062*height*rnd(),z+.06],shade,lit,shade);
        }
      }
    }
  }
  return repeat(group,art.mesh(),len);
}
export function buildAurora(group,mobile){
  const land=shore(group,4,mobile);
  const ice=painter(31237),{rnd,tri,rect}=ice;
  for(let j=0;j<38;j++){
    let x=(rnd()-.5)*310,z=-21-rnd()*51,r=.64+2.92*rnd(),a=rnd();
    const point=(n,h)=>[x+Math.cos(n*.7854+a)*r,h,z+Math.sin(n*.7854+a)*r*.52];
    for(let i=0;i<8;i++){
      rect(point(i,-.1),point(i+1,-.1),point(i+1,.15),point(i,.15),0x143545,0x456979);
      tri(point(i,.15),point(i+1,.15),[x,.16+r*.04,z],0x658391,0x728c9e,0x8ca9ad);
    }
  }
  const floes=repeat(group,ice.mesh(),310);
  return (t,d)=>{land(d);floes(d+.14*t);};
}
export function buildSunset(group,mobile){
  const coast=shore(group,5,mobile);
  const model=painter(9),rotor=painter(10);
  const back=0x483349,rim=0xda8551;
  model.rod([0,-.14,0],[0,23,0],.72,.31,back,rim,12);
  model.rod([0,23,-1.7],[0,23,.79],.58,.46,back,rim,12);
  rotor.rod([0,0,0],[0,0,.68],.565,.23,back,rim,11);
  for(let j=0;j<3;j++){
    const cos=Math.cos(j*tau/3),sin=Math.sin(j*tau/3);
    const p=(x,y,z=0)=>[x*cos-y*sin,x*sin+y*cos,z];
    const edge=[[.33,.107],[1,.187],[2.78,.59],[4.1,.467],[8.5,.21],[10.44,.049],[10.64,.004]];
    for(let i=1;i<edge.length;i++){
      const [x,a]=edge[i-1],[y,b]=edge[i];
      rotor.rect(p(x,a),p(y,b),p(y,-b*.57),p(x,-a*.57),rim,back);
      rotor.rect(p(x,-a*.57),p(y,-b*.57),p(y,-b*.95),p(x,-a*.95),back);
    }
  }
  const post=model.mesh(),fan=rotor.mesh(),farm=[];
  for(let i=0;i<17;i++){
    const root=new T.Group(),spin=fan.clone();
    root.rotation.y=.13+Math.sin(i)*.36;
    root.scale.setScalar(.78+.34*(i%3===0?1:.16));
    root.position.z=-89-46*(i%3)-Math.cos(i*3.9)*10;
    spin.position.set(0,23,1);spin.rotation.z=i*5.67;
    root.add(post.clone(),spin);group.add(root);farm.push({root,spin,base:-63+(i-8)*37.5});
  }
  let angle=0;
  return (t,d,v,w,dt)=>{coast(d);angle+=dt*(.19+.35*w);
    farm.forEach(({root,spin,base},i)=>{const x=base-d;root.position.x=x-637.5*Math.round(x/637.5);spin.rotation.z=i*5.67-angle*(1+i*.019);});
  };
}