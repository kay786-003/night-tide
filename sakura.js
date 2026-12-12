import * as T from './vendor/three.module.js';

const TAU=2*Math.PI, {sin,cos,exp,sqrt}=Math;
const v=(x,y,z)=>new T.Vector3(x,y,z);

// A small set of hand-shaped sprays, drawn only when this route is visited.
// The petals have a heart-shaped notch, clustered stamens and a darker calyx.
// Branches, trunks, walls, gate and lanterns are solid, in the mirror layer.
function blossoms(random,mobile){
  const size=mobile?192:320, canvas=document.createElement('canvas');
  canvas.width=4*size;canvas.height=2*size;
  const pen=canvas.getContext('2d');
  pen.scale(size,size);
  const dot=(x,y,r,w,c)=>{
    pen.beginPath();pen.ellipse(x,y,r,w,0,0,TAU);pen.fillStyle=c;pen.fill();
  };
  for(let j=0;j<8;j++){
    pen.save();pen.translate(j%4+.5,Math.floor(j/4)+.51);
    const buds=[];
    for(let k=0;k<12;k++){
      const a=k*2.3999+j*.4,b=.17+.20*random(),x=cos(a)*b,y=sin(a)*b*.87;
      for(let m=0;m<23;m++){
        const d=.126*sqrt(random()),u=x+d*sin(m*2.4),w=y+d*cos(m*2.4);
        if(u*u+w*w>.173)continue;
        buds.push({x:u,y:w+sin(x*12+j)*.042,r:.019+.039*random(),a:random()*TAU});
      }
    }
    buds.sort((a,b)=>b.y-a.y);
    for(const b of buds)dot(b.x,b.y,b.r*1.08,b.r*.94,random()<.35?'#955675':'#ac5b7c');
    for(const b of buds){
      pen.save();pen.translate(b.x,b.y);pen.rotate(b.a);
      const f=Math.min(1,Math.max(0,.56-b.y*.84+.6*(random()-.5)));
      const light=f>.78?'#ffe6ed':f>.55?'#f9bed4':f>.37?'#e68eaf':f>.20?'#bf709e':'#975980';
      pen.scale(b.r,b.r*(.56+.4*random()));
      for(let n=0;n<5;n++){
        pen.rotate(TAU/5);
        pen.beginPath();pen.moveTo(0,.12);
        pen.bezierCurveTo(-.5,.28,-.73,1.24,-.12,1.05);
        pen.lineTo(.009,.88);pen.lineTo(.119,1.058);
        pen.bezierCurveTo(.66,1.18,.55,.3,0,.12);
        pen.fillStyle=n===0&&f>.7?'#fff5f5':light;pen.fill();
      }
      dot(0,0,.24,.24,'#b83669');
      if(f>.5)dot(.06,-.05,.091,.091,'#ffd18d');
      pen.restore();
    }
    // Outlying buds interrupt the silhouette of the main spray.
    for(let k=0;k<74;k++){
      const a=k*2.399+j,r=.34+.11*sin(k*24.2+j);
      dot(r*cos(a),r*.86*sin(a),.012+.006*cos(k),.012,k%2?'#ffcada':'#f894bc');
    }
    pen.restore();
  }
  const texture=new T.CanvasTexture(canvas);
  texture.colorSpace=T.SRGBColorSpace;
  return texture;
}

export function buildSakura(group,mobile=false){
  let seed=7116701;
  const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  const rng=(a,b)=>a+(b-a)*rand();
  const atlas=blossoms(rand,mobile);
  const wind={value:1},clock={value:0};
  const width=288,phase=TAU/width;
  const bank=x=>-71+6.6*sin(x*phase*2+.14)+2.9*sin(x*phase*3-.7);
  const dark=0x111423,stem=0x3c2334,red=0xb6372b,gold=0xe6a354;
  const mat=new T.MeshBasicMaterial({vertexColors:true,side:T.DoubleSide});
  // Position each flowering spray at a twig tip. Their orientation follows
  // the camera through both the surface reflection and the real view.
  const leaf=new T.ShaderMaterial({
    uniforms:{atlas:{value:atlas},wind,clock},side:T.DoubleSide,
    vertexShader:`
      uniform float wind,clock;
      attribute vec4 patchData;
      attribute vec3 tint;
      varying vec2 st;
      varying vec3 tone;
      varying float distanceToEye;
      void main(){
        vec4 view=modelViewMatrix*vec4(position,1.);
        float a=patchData.z;
        float k=.71*clock+position.x*.29+position.z*.16;
        float bend=.041*wind*(sin(k)+.47*sin(2.43*k+.5));
        a+=bend;
        vec2 p=mat2(cos(a),sin(a),-sin(a),cos(a))*((uv-.5)*patchData.xy);
        view.xy+=p+vec2(bend*patchData.x*.38,.018*sin(k*.84));
        distanceToEye=length(view.xyz);
        tone=tint;
        st=(vec2(mod(patchData.w,4.),floor(patchData.w*.25))+.022+.956*uv)/vec2(4.,2.);
        gl_Position=projectionMatrix*view;
      }`,
    fragmentShader:`
      uniform sampler2D atlas;
      varying vec2 st;
      varying vec3 tone;
      varying float distanceToEye;
      void main(){
        vec4 flower=texture2D(atlas,st);
        if(flower.a<.34)discard;
        float mist=1.-exp(-.000021*distanceToEye*distanceToEye);
        vec3 c=flower.rgb*tone/max(.39,flower.a)+vec3(.006,.004,.015);
        gl_FragColor=vec4(mix(c,vec3(.021,.042,.084),mist),1.);
        #include <colorspace_fragment>
      }`
  });
  const haze=new T.ShaderMaterial({
    transparent:true,blending:T.AdditiveBlending,depthWrite:false,side:T.DoubleSide,
    vertexShader:`
      attribute float size;
      varying vec2 st;
      varying float depth;
      void main(){
        vec4 center=modelViewMatrix*vec4(position,1.);
        depth=length(center.xyz);
        st=uv-.5;
        center.xy+=st*size;
        gl_Position=projectionMatrix*center;
      }`,
    fragmentShader:`
      varying vec2 st;varying float depth;
      void main(){
        float r=dot(st,st);
        float glow=(.35*exp(-106.*r)+.14*exp(-26.*r))*(1.-smoothstep(.14,.25,r));
        gl_FragColor=vec4(1.,.39,.16,glow*exp(-.000028*depth*depth));
      }`
  });

  // Each short stretch is culled separately. Neighbouring tiles share their
  // end cross sections exactly, and repeat the same geometry without cloning buffers.
  const tile=new T.Group();
  let pos,col,indices,petals,halos;
  const dye=new T.Color(),up=v(0,1,0),axisX=v(1,0,0);
  function point(a,c,light=1){
    pos.push(a.x,a.y,a.z);dye.set(c);
    col.push(dye.r*light,dye.g*light,dye.b*light);
  }
  function quad(a,b,c,d,ink,light=1,upper=light){
    const i=pos.length/3;
    point(a,ink,light);point(b,ink,light);point(c,ink,upper);point(d,ink,upper);
    indices.push(i,i+1,i+2,i,i+2,i+3);
  }
  function beam(a,b,r,s,ink,sides=6,light=1){
    const f=b.clone().sub(a).normalize();
    const u=f.clone().cross(Math.abs(f.y)>.91 ? axisX : up).normalize(),w=f.clone().cross(u);
    const start=pos.length/3;
    for(let i=0;i<sides;i++){
      const angle=i*TAU/sides,n=u.clone().multiplyScalar(cos(angle)).addScaledVector(w,sin(angle));
      const lit=light*(.7+.16*n.x+.20*n.z+.32*n.y);
      point(a.clone().addScaledVector(n,r),ink,lit);
      point(b.clone().addScaledVector(n,s),ink,lit*1.12);
      const j=start+i*2,k=start+(i+1)%sides*2;
      indices.push(j,j+1,k+1,j,k+1,k);
    }
  }
  function box(x,y,z,w,h,d,ink,brightness=1){
    const start=pos.length/3;
    for(const yy of [-1,1])for(const zz of [-1,1])for(const xx of [-1,1]){
      point(v(x+xx*w/2,y+yy*h/2,z+zz*d/2),ink,brightness*(.77+yy*.25+zz*.11+xx*.055));
    }
    for(const j of [0,1,5,0,5,4,2,3,7,2,7,6,0,4,6,0,6,2,1,3,7,1,7,5,4,5,7,4,7,6,0,1,3,0,3,2])indices.push(start+j);
  }
  function addPatch(p,w,h,theta,shade,warm){
    const sat=rng(.81,1.14)*shade;
    petals.push(p.x,p.y,p.z,w,h,theta,Math.floor(rand()*8),sat*(1+.43*warm),sat*(.91-.04*warm),sat*(1.36-.68*warm));
  }
  function tree(x,y,z,H,far){
    const root=v(x,y,z),lean=rng(-.24,.24)*H;
    const foot=root.clone().add(v(lean*.18,.16*H,.02*H));
    const fork=root.clone().add(v(lean*.69,(.31+.052*cos(x*.74))*H,rng(-.07,.07)*H));
    const bark=far?0x291f36:stem;
    const r=.042*H;
    beam(root,foot,r*1.23,r*.84,bark,7);
    beam(foot,fork,r*.88,r*.64,bark,7);
    if(!far)for(let j=0;j<4;j++){
      const a=j*1.57;
      beam(foot,root.clone().add(v(r*2.8*cos(a),.036,r*2*sin(a))),.55*r,.1*r,bark,5);
    }
    const count=far?5:7;
    for(let j=0;j<count;j++){
      const a=j*2.4+.41*x;
      const reach=H*(.19+.33*sqrt(j/count));
      const top=(1.03-.42*j/count+rng(-.141,.088))*H;
      const end=root.clone().add(v(lean+cos(a)*reach,top,sin(a)*reach*.84));
      const elbow=fork.clone().lerp(end,.43).add(v(rng(-.12,.12)*H,(-.075+.07*cos(a*2.7))*H,rng(-.078,.078)*H));
      const middle=elbow.clone().lerp(end,.62).add(v(-.07*H*sin(a),.005*H,.065*H*cos(a)));
      beam(fork,elbow,r*.52,r*.37,bark,5);
      beam(elbow,middle,r*.38,r*.223,bark,5);
      beam(middle,end,r*.216,r*.047,bark,4);
      const twigs=far?2:mobile?3:4;
      for(let m=0;m<twigs;m++){
        const b=a+m*2.14;
        const tip=m===0?end:middle.clone().add(v(H*.204*cos(b),H*rng(.018,.228),H*.174*sin(b)));
        if(m)beam(middle,tip,r*.166,r*.028,bark,4);
        const scale=H*rng(.27,.41)*(far?1.36:1);
        const clusters=far?2:mobile?3:4;
        for(let k=0;k<clusters;k++){
          const q=tip.clone().add(v(scale*rng(-.32,.32),scale*rng(-.17,.27),scale*rng(-.3,.3)));
          const h=(q.y-y)/H;
          const under=Math.max(0,1.2-h);
          const brightness=far ? .094+.115*h : (.234+.40*h+.14*cos(x*.79))*(k ? .96 : .68);
          const glow=far?0:Math.min(1,under*1.3+.09);
          addPatch(q,scale*rng(.78,1.31),scale*rng(.48,.84),rng(-.63,.63),brightness,glow);
        }
        if(!far && m===2){
          const tip2=tip.clone().add(v(.17*H*cos(a),-.10*H,.12*H*sin(a)));
          beam(tip,tip2,.068*r,.018*r,bark,4);
          for(let u=0;u<3;u++){
            const q=tip2.clone().add(v(.47*u,-.29*u,.11*u));
            addPatch(q,.149*H,.105*H,.34,.34,.82);
          }
        }
      }
    }
  }
  function lantern(x,y,z,s=1){
    const pole=(a,b,r,q,c,k=1)=>beam(v(x,y+a*s,z),v(x,y+b*s,z),r*s,q*s,c,9,k);
    pole(-.455,-.368,.186,.19,dark);
    pole(-.368,-.235,.19,.307,0xff6430,1.52);
    pole(-.235,.22,.307,.307,0xffb959,1.95);
    pole(.22,.375,.307,.186,0xff7d3e,1.62);
    pole(.375,.466,.19,.194,dark);
    if(!mobile)for(let k=-1;k<2;k++)pole(.162*k-.009,.162*k+.009,.309,.309,0xe66e42,1.4);
    halos.push(x,y,z,5.21*s);
  }
  function path(a,b){
    // Segmented stone embankment, wet foot, dark cap and the river walk.
    for(let x=a;x<b;x+=2){
      const z=bank(x),w=bank(x+2);
      quad(v(x,-.08,z+.48),v(x+2,-.08,w+.48),v(x+2,2.29,w),v(x,2.29,z),0x51404d,.13,.92);
      quad(v(x,2.28,z),v(x+2,2.28,w),v(x+2,2.28,-160),v(x,2.28,-160),0x493345,.8,.21);
      for(let j=0;j<4;j++){
        const l=.47-j*.116,y=.04+j*.533;
        const c=rand()>.51?0x4e4054:0x66515c;
        const lum=rng(.31,.61)*(.54+.26*j);
        const split=j%2?.54:0;
        const p=v(x,y,z+l),q=v(x+2,y,w+l),r=v(x,y+.497,z+l-.101),s=v(x+2,y+.497,w+l-.101);
        if(split){
          quad(p,p.clone().lerp(q,.51),r.clone().lerp(s,.47),r,c,lum*.64,lum);
          quad(p.clone().lerp(q,.53),q,s,r.clone().lerp(s,.49),c,lum*.54,lum*.77);
        }else quad(p,q,s,r,c,lum*.64,lum);
      }
      beam(v(x,2.21,z),v(x+2,2.21,w),.18,.18,0x957468,5,.74);
      beam(v(x,2.88,z-.23),v(x+2,2.88,w-.23),.067,.067,0x8d4c40,4);
      if(x%4===0)box(x,2.58,z-.24,.19,.93,.19,0x754039);
    }
    for(let x=a;x<b;x+=12){
      const z=bank(x)-.75,w=bank(x+12)-.75;
      box(x,4.51,z,.116,4.5,.116,dark);
      box(x,6.65,z,.2,.14,.2,gold);
      let prev=v(x,6.52,z);
      for(let j=1;j<=10;j++){
        const u=j/10,y=6.52-4.6*u*(1-u),q=v(x+u*12,y,z+(w-z)*u);
        beam(prev,q,.029,.029,dark,3);
        if(j%2) {
          beam(q,v(q.x,y-.27,q.z),.016,.016,dark,3);
          lantern(q.x,y-.64,q.z,rng(.86,1.09));
        }
        prev=q;
      }
    }
  }
  function gate(x,z){
    // Vermilion pillars lean inwards. Curved dark coping, a framed tablet,
    // sacred rope and paper streamers identify the silhouette in reflection.
    const start=pos.length;
    for(const side of [-1,1]){
      const a=5.18*side;
      beam(v(a,-.27,0),v(a*.90,12.22,0),.64,.52,red,14,1.33);
      beam(v(a,-.31,0),v(a*.988,1.67,0),.77,.72,dark,12);
      for(const y of [1.72,1.86,10.87,11.59]){
        const xx=a*(1-y/122);
        beam(v(xx,y,0),v(xx,y+.12,0),y<3?.71:.63,y<3?.71:.63,y===1.86?gold:dark,12);
      }
      box(6.44*side,9.35,0,.21,.68,.89,dark);
      box(5.02*side,11.21,0,1.62,.27,1.49,0x762323);
      for(const depth of [-1,1]){
        beam(v(a,-.12,depth*2.11),v(a*.995,4.51,depth*2.11),.33,.30,red,9);
        box(a,3.72,0,.44,.46,5.41,red);
        box(a,4.52,depth*2.11,.68,.19,.64,dark);
      }
      lantern(6.05*side,8.09,0,1.7);
    }
    box(0,9.32,0,12.96,.68,.82,red,1.42);
    box(0,9.68,0,12.97,.083,.86,0xf58645);
    box(0,10.47,0,.85,2.05,.72,red);
    box(0,10.48,.44,1.53,2.15,.29,0xcb7740);
    box(0,10.49,.625,1.26,1.91,.11,0x262130);
    for(let j=0;j<3;j++)box(0,10.49+(j-1)*.48,.698,.32,.24,.07,gold);
    const curve=x=>11.78+.91*Math.pow(Math.abs(x)/8.25,3);
    let old;
    for(let j=0;j<=28;j++){
      const a=j/28,b=-8.25+a*16.5;
      if(j){
        const prev=b-16.5/28;
        for(const [h,h2,d,c] of [[-.47,.2,.68,0xb43127],[.2,.41,.72,0xdc4a2a],[.41,.82,.92,dark],[.82,.89,.93,0x66585d]]){
          const l=curve(prev),r=curve(b);
          for(const s of [-1,1])quad(v(prev,l+h,s*d),v(b,r+h,s*d),v(b,r+h2,s*d),v(prev,l+h2,s*d),c,.56,1.38);
          quad(v(prev,l+h2,-d),v(b,r+h2,-d),v(b,r+h2,d),v(prev,l+h2,d),c,1.14);
          if(j===1||j===28){
            const x=j===1?prev:b,y=curve(x);
            quad(v(x,y+h,-d),v(x,y+h,d),v(x,y+h2,d),v(x,y+h2,-d),c,.8,1.08);
          }
        }
      }
      const q=v((a-.5)*9.4,8.75-4.3*a*(1-a),.45);
      if(old)beam(old,q,.078,.078,0xcb9c6b,5);
      if(j%4===2){
        for(let k=0;k<3;k++){
          const x=q.x+(k%2)*.115,y=q.y-k*.19;
          quad(v(x,y,.45),v(x+.19,y,.45),v(x+.30,y-.22,.45),v(x+.08,y-.22,.45),0xf9d5bc);
        }
      }
      old=q;
    }
    const c=cos(.39),s=sin(.39);
    for(let i=start;i<pos.length;i+=3){
      const u=pos[i],w=pos[i+2];
      pos[i]=x+c*u+s*w;pos[i+2]=z-s*u+c*w;
    }
    for(let i=halos.length-8;i<halos.length;i+=4){
      const u=halos[i]; halos[i]=x+c*u;halos[i+2]=z-s*u;
    }
  }
  function sprays(data,flowers){
    const geo=new T.BufferGeometry(),xyz=[],uv=[],idx=[],params=[],tints=[];
    for(let i=0;i<data.length;i+=flowers?10:4){
      const j=xyz.length/3;
      for(let k=0;k<4;k++){
        xyz.push(data[i],data[i+1],data[i+2]);uv.push(k%2,k>>1);
        if(flowers) {
          params.push(data[i+3],data[i+4],data[i+5],data[i+6]);
          tints.push(data[i+7],data[i+8],data[i+9]);
        }else params.push(data[i+3]);
      }
      idx.push(j,j+1,j+2,j+1,j+3,j+2);
    }
    geo.setAttribute('position',new T.Float32BufferAttribute(xyz,3));
    geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
    geo.setAttribute(flowers?'patchData':'size',new T.Float32BufferAttribute(params,flowers?4:1));
    if(flowers)geo.setAttribute('tint',new T.Float32BufferAttribute(tints,3));
    geo.setIndex(idx);geo.computeBoundingSphere();geo.boundingSphere.radius+=9;
    tile.add(new T.Mesh(geo,flowers?leaf:haze));
  }
  for(let a=-144;a<144;a+=48){
    pos=[];col=[];indices=[];petals=[];halos=[];
    path(a,a+48);
    const n=mobile?4:5;
    for(let i=0;i<n;i++){
      const x=a+(i+.52)*48/n+rng(-2.08,2.08);
      const depth=bank(x);
      tree(x,2.17,depth-rng(2.5,7.4),rng(9.2,14.5),false);
      if(i<4)tree(a+12*i+4,2.2,depth-rng(17,28),rng(13,21),true);
      if(i<3)tree(a+16*i+9,2.2,-132+rng(-8,8),rng(17,28),true);
    }
    // Low wooded slopes sit below the canopy. Vary the edge of the
    // undergrowth along the river to leave glimpses through the trunks.
    for(let i=0;i<24;i++){
      const x=a+i*2, h=x=>7.8+2.2*sin(x*phase*8)+.94*cos(x*phase*17);
      quad(v(x,1.9,-111),v(x+2,1.9,-111),v(x+2,h(x+2),-111),v(x,h(x),-111),0x382644,.36,1.05);
      for(let j=0;j<3;j++){
        const seed=x*.23+j*2.6;
        const qx=x+1.18*cos(3.88*seed),qy=2.94+1.12*sin(1.42*seed)+.36*j;
        const size=2.86+1.46*cos(3.6*seed);
        petals.push(qx,qy,bank(x)-2.68-j*1.76,size,size*.68,sin(seed)*.37,(i+j)%8,
          .024+.014*sin(x),.062+.019*cos(x),.088+.031*cos(seed));
      }
    }
    if(a===-48)gate(-43.5,-45);
    const geo=new T.BufferGeometry();
    geo.setAttribute('position',new T.Float32BufferAttribute(pos,3));
    geo.setAttribute('color',new T.Float32BufferAttribute(col,3));
    geo.setIndex(indices);
    tile.add(new T.Mesh(geo,mat));
    sprays(petals,true);sprays(halos,false);
  }
  const track=new T.Group();
  group.add(track);
  for(let j=-2;j<=2;j++){
    const stretch=j===0?tile:tile.clone();
    stretch.position.x=j*width;track.add(stretch);
  }
  return function update(time,dist,speed,strength=1){
    clock.value=time;
    wind.value=Math.min(2,Math.max(0,strength));
    track.position.x=width*Math.round(dist/width)-dist;
  };
}
