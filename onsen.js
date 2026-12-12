import * as T from './vendor/three.module.js';

const tau=2*Math.PI;
const {cos,sin}=Math;

// A spruce is split across two interleaved crowns. Snow sits on the upper
// edges of each scaly branch, with a second, colder colour in its shadow.
function snowySpruce(rnd,mobile){
  const page=document.createElement('canvas');
  const s=mobile?256:512;
  page.width=s*4;page.height=s*2;
  const c=page.getContext('2d');
  c.scale(s/512,s/512); c.lineCap='round';
  function line(x,y,u,v,w,color){
    c.beginPath();c.strokeStyle=color;c.lineWidth=w;
    c.moveTo(x,y);c.lineTo(u,v);c.stroke();
  }
  for(let k=0;k<8;k++){
    c.save();c.translate(k%4*512,Math.floor(k/4)*512);
    c.beginPath();c.rect(3,3,506,506);c.clip();
    const lean=(rnd()-.5)*72;
    const stem=y=>256+lean*(1-y/512)+5*sin(y*.021);
    for(let y=504;y>18;y-=12)line(stem(y),y,stem(y-13),y-13,2+y*.031,'#101e31');
    for(let i=0;i<64;i++){
      const y=415-i*6.2, side=i%2?1:-1;
      const len=(y*.42+9)*(.47+.69*rnd()),x=stem(y);
      const dy=(.08+.34*rnd())*len;
      const thick=.42+.66*rnd();
      line(x,y,x+side*len,y+dy,1+len*.048,'#112638');
      for(let pass=0;pass<2;pass++){
        for(let j=0;j<26;j++){
          const t=rnd(),width=.18*len*(1.32-.82*t)+5;
          const u=x+side*len*t,v=y+dy*t+7*sin(t*4);
          const a=(.46+rnd()*.71)*width;
          if(!pass){
            line(u,v,u+a*side,v+a*.76,2+a*.42,rnd()<.61?'#152e43':'#102337');
            line(u,v,u+a*side,v-a*.36,2+a*.42,'#233e56');
          }else if(rnd()<thick){
            const C=rnd()<.62?'#557895':'#89a5c0';
            line(u,v-a*.11,u+a*side,v-a*(.36+rnd()*.17),1+a*.26,C);
            line(u,v-a*.24,u+a*side,v-a*.59,1+a*.12,'#afcad7');
          }
        }
      }
    }
    c.restore();
  }
  const map=new T.CanvasTexture(page);map.colorSpace=T.SRGBColorSpace;return map;
}

const steamVertex=`
  attribute float salt;
  varying vec2 st;
  varying float phase,fade;
  void main(){
    st=uv;phase=salt;
    vec4 p=modelViewMatrix*vec4(position,1.);
    fade=exp(-dot(p.xyz,p.xyz)*.000024)*(1.-smoothstep(290.,430.,distance(cameraPosition,modelMatrix[3].xyz)));
    gl_Position=projectionMatrix*p;
  }`;
const steamFragment=`
  varying vec2 st;
  varying float phase,fade;
  uniform float drift,breeze;
  float hash(vec2 p){
    vec3 a=fract(p.xyx*vec3(.237,.157,.319));
    a+=dot(a,a.yzx+33.33);return fract((a.x+a.y)*a.z);
  }
  float noise(vec2 p){
    vec2 i=floor(p),q=smoothstep(0.,1.,fract(p));
    return mix(mix(hash(i),hash(i+vec2(1.,0.)),q.x),
      mix(hash(i+vec2(0.,1.)),hash(i+1.),q.x),q.y);
  }
  void main(){
    vec2 p=st*vec2(3.,4.)+phase;
    p.y-=drift*(.34+.15*fract(phase));
    p.x+=.87*st.y*breeze;
    float billow=noise(p*.94);
    float n=.58*billow+.29*noise(2.1*p+billow)+.13*noise(5.*p-1.3*billow);
    float x=st.x-.57+.12*st.y*breeze+(billow-.5)*.19;
    float shape=1.-smoothstep(.02,.17+.27*st.y,abs(x));
    float a=shape*smoothstep(.28,.77,n)*smoothstep(0.,.087,st.y)*(1.-smoothstep(.16,.99,st.y));
    vec3 c=mix(vec3(.98,.73,.54),vec3(.59,.74,.87),smoothstep(.0,.42,st.y));
    gl_FragColor=vec4(pow(c,vec3(2.2)),.49*a*fade);
    #include <colorspace_fragment>
  }`;

// Four different mountain spurs are moved through the rail frame. Everything
// on a spur is baked in metres: one batch for stone/timber, one for trees,
// one soft light pass, and the drifting vapour in front of the outdoor baths.
export function buildOnsen(group,mobile=false){
  let seed=918253;
  const rnd=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  const range=(a,b)=>a+(b-a)*rnd();
  const pick=a=>a[Math.floor(rnd()*a.length)];
  const stone=new T.MeshBasicMaterial({side:T.DoubleSide,vertexColors:true});
  const trees=new T.MeshBasicMaterial({side:T.DoubleSide,map:snowySpruce(rnd,mobile),vertexColors:true,
    alphaTest:.42,alphaToCoverage:true});
  // Dissolve each spur beyond the blue haze before recycling it.
  for(const material of [stone,trees])material.onBeforeCompile=shader=>{
    shader.vertexShader='varying float haze;\n'+shader.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\n haze=smoothstep(290.,430.,distance(cameraPosition,modelMatrix[3].xyz));');
    shader.fragmentShader='varying float haze;\n'+shader.fragmentShader.replace('#include <fog_fragment>',
      '#include <fog_fragment>\n if(haze>0. && fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.00584))))<haze)discard;');
  };
  const heat=new T.ShaderMaterial({
    uniforms:{drift:{value:0},breeze:{value:1}},transparent:true,depthWrite:false,
    side:T.DoubleSide,forceSinglePass:true,vertexShader:steamVertex,fragmentShader:steamFragment
  });
  const halo=new T.ShaderMaterial({
    transparent:true,blending:T.AdditiveBlending,depthWrite:false,
    vertexShader:steamVertex,
    fragmentShader:`
      varying vec2 st;varying float phase,fade;
      void main(){
        float a=max(0.,1.-2.*length(st-.5));a=a*a*a;
        gl_FragColor=vec4(1.,.39,.098,phase*fade*a);
        #include <colorspace_fragment>
      }`
  });
  const snow=0x97b7d2,side=0x496887,wood=0x331f27,timber=0x1b1a27,slate=0x1d364d;
  const palette=new Map();
  function rgb(key){
    if(!palette.has(key))palette.set(key,new T.Color(key));
    return palette.get(key);
  }
  function village(kind){
    const block=new T.Group();group.add(block);
    block.name='Snow terraces '+kind;
    const v=[],col=[],cards=[],uv=[],shade=[];
    const glow=[],mist=[];
    function tri(a,b,c,key,k=1){
      const p=rgb(key);
      v.push(...a,...b,...c);
      for(let j=0;j<3;j++)col.push(p.r*k,p.g*k,p.b*k);
    }
    function quad(a,b,c,d,key,k=1){tri(a,b,c,key,k);tri(c,d,a,key,k);}
    function box(x,y,z,w,h,d,key,top=key){
      const u=x-w/2,r=x+w/2,a=z-d/2,b=z+d/2,l=y+h;
      quad([u,y,b],[r,y,b],[r,l,b],[u,l,b],key);
      quad([u,y,a],[r,y,a],[r,l,a],[u,l,a],key,.57);
      quad([u,y,b],[u,l,b],[u,l,a],[u,y,a],key,.47);
      quad([r,y,b],[r,l,b],[r,l,a],[r,y,a],key,.74);
      quad([u,l,b],[r,l,b],[r,l,a],[u,l,a],top,1.03);
    }
    function tree(x,y,z,h,tone=1){
      const id=Math.floor(rnd()*8),width=h*range(.4,.66),ang=range(-.44,.46);
      for(const a of [ang,ang+1.57]){
        const u=cos(a)*width*.5,w=sin(a)*width*.5;
        for(const [m,n] of [[0,0],[1,0],[1,1],[0,0],[1,1],[0,1]]){
          cards.push(x+(2*m-1)*u,y+n*h,z+(2*m-1)*w);
          uv.push((id%4+.003+.994*m)/4,(1-Math.floor(id/4)+.002+.996*n)/2);
          const f=tone*(n===0?.38:.98);
          shade.push(f*.83,f*.94,f);
        }
      }
    }
    function roof(x,y,z,w,d,h){
      const r=w*.5+.94,s=d*.5+1.11,ridge=Math.max(.48,r-s*.72);
      for(const sign of [-1,1]){
        const p=(u,t,bias)=>[x+(r+(ridge-r)*t)*u,
          y+(.42*u**4+.08*cos(u*16))*(1-t)+h*t*t*.34+h*t*.66+bias,
          z+sign*s*(1-t)];
        for(let j=0;j<28;j++){
          const l=j/14-1,a=l+1/14;
          for(let i=0;i<3;i++){
            const t=i/3,b=t+1/3;
            quad(p(l,t,.16),p(a,t,.16),p(a,b,.16),p(l,b,.16),snow,sign>0?range(.84,1):.46);
          }
          quad(p(l,0,.16),p(a,0,.16),p(a,0,-.08),p(l,0,-.08),side);
          quad(p(l,0,-.08),p(a,0,-.08),p(a,0,-.28),p(l,0,-.28),timber);
          if(rnd()<.37){
            const b=p(l,0,0);
            tri(b,p(l+.013,0,0),[b[0],b[1]-range(.2,.59),b[2]],snow,.67);
          }
        }
        tri([x+sign*r,y+.5,z+s],[x+sign*r,y+.5,z-s],[x+sign*ridge,y+h+.16,z],side);
      }
      box(x,y+h-.02,z,2*ridge+.46,.27,.44,slate,snow);
    }
    function lodge(x,y,z,w,levels,depth=7){
      box(x,-1,z,w+.27,y+1,depth+.7,slate,side);
      const n=Math.floor(w/1.82),step=(w-.54)/n;
      for(let level=0;level<levels;level++){
        const v=y+level*3.15,f=z+depth*.5;
        box(x,v,z,w,3.16,depth,wood);
        box(x,v+2.69,z,w+.28,.23,depth+.36,timber,side);
        for(let b=0;b<n;b++){
          const u=x+(b-(n-1)/2)*step;
          const lit=rnd()<.78;
          const color=lit?pick([0xffb963,0xde7643,0xffce8c,0xd08b5d,0x94473b]):0x1a3144;
          const left=u-.46*step,right=u+.46*step;
          for(let j=0;j<5;j++){
            const p=v+.45+j*.396;
            quad([left,p,f+.035],[right,p,f+.035],[right,p+.397,f+.035],[left,p+.397,f+.035],
              color,[.32,.66,.89,1,.42][j]);
          }
          for(let k=-1;k<2;k++)box(u+k*step*.31,v+.41,f+.093,.048,2.11,.06,wood);
          box(u,v+1.94,f+.105,step,.062,.06,wood);
          box(u-step*.5,v,f+.12,.137,2.72,.23,timber);
          if(lit){
            if(rnd()<.43)box(u,v+1.78,f+.128,.34,.41,.057,0xffedaf);
            glow.push([u,v+1.54,f+.24,3.92,3.46,.34]);
          }
        }
        for(let i=0;i<3;i++)for(const a of [-1,1]){
          box(x+a*w*.5,v+.78,z+(i-1)*1.76,.13,1.54,1.17,rnd()<.63?0xe89150:slate);
          box(x+a*w*.5,v+1.65,z+(i-1)*1.76,.19,.09,1.21,wood);
        }
        box(x,v+.036,z,w+1.02,.18,depth+1.61,wood,side);
        for(const q of [.71,1.04])box(x,v+q,f+.78,w+.62,.081,.092,timber,snow);
        for(let j=0;j<w/.36;j++)box(x-w*.5+j*.36,v+.13,f+.77,.079,.94,.081,wood);
        const high=level===levels-1;
        roof(x,v+3.02,z,w,depth,high?depth*.38:.85);
        if(high&&(w>18||w===8||x===-23)){
          const a=v+3.22,b=f+1.56,r=w>18?4.85:2.44,h=r*.67;
          tri([x-r,a,b],[x+r,a,b],[x,a+h,b],wood);
          for(let j=-6;j<=6;j++){
            const t=j/7;
            box(x+r*t,a,b+.035,.078,h*(1-Math.abs(t)),.11,0x976146);
          }
          box(x,a,b+.05,2*r,.17,.16,timber);
          for(const sign of [-1,1]){
            const p=(u,d,j)=>[x+sign*r*u,a+h*(1-u)+j,b+.18-d];
            quad(p(0,0,.26),p(1.08,0,.26),p(1.08,depth*.71,.26),p(0,depth*.71,.26),snow,sign<0?.7:1);
            quad(p(0,0,.26),p(1.08,0,.26),p(1.08,0,.04),p(0,0,.04),side);
            quad(p(0,0,.04),p(1.08,0,.04),p(1.08,0,-.18),p(0,0,-.18),0x78403a);
          }
          box(x,a+h+.12,b-.22,.31,.26,1.1,slate,snow);
        }
      }
    }
    function cliff(x,z,w,d,h){
      const rings=[[],[],[],[],[]],n=88;
      for(let i=0;i<n;i++){
        const a=tau*i/n,r=1+.036*sin(a*7)+.057*cos(a*3)+.017*sin(a*16);
        const u=cos(a)*r*w,f=sin(a)*r*d;
        for(const [j,scale,alt] of [[0,1.13,-1],[1,1.054,.34*h],[2,.98,h-1.44],[3,.97,h-.46],[4,.91,h]]){
          const t=scale+(j!==4?range(-.032,.032):0);
          rings[j].push([x+u*t,alt+(j!==4?range(-.3,.3):0),z+f*t]);
        }
      }
      for(let i=0;i<n;i++){
        const j=(i+1)%n;
        for(let k=0;k<4;k++){
          const a=rings[k],b=rings[k+1];
          quad(a[i],a[j],b[j],b[i],[0x0d2032,0x1a3247,side,snow][k],range(.51,1.02));
        }
        tri(rings[4][i],rings[4][j],[x,h,z],0x7897b2,1+.07*sin(i*.37));
      }
    }
    function lantern(x,y,z,height){
      box(x,y,z,.125,height,.13,timber);
      box(x,y+height,z,.44,.65,.45,0xff9946);
      box(x,y+height+.62,z,.61,.16,.61,wood,snow);
      glow.push([x,y+height+.3,z+.4,5,5,.79]);
    }
    const big=kind===0,small=kind===2;
    cliff(0,0,65,33,3.24);
    cliff(-4,-10,58,25,7.12);
    cliff(-9,-18,43,19,12.25);
    cliff(-8,-29,38,14,17.32);
    const forest=(x,z,y,a,b,total,h)=>{
      for(let i=0;i<total*(mobile?.66:1);i++){
        const t=range(-1,1);
        tree(x+a*t,y-1,z+range(-b,b),h*range(.54,1.19)*(1-.21*Math.abs(t)),range(.51,1.04));
      }
    };
    forest(-7,-29,17.32,30,6,116,small?16:20);
    forest(-41,-9,7.12,11,6,50,15);
    forest(36,-6,7.12,10,6,61,20);
    forest(-46,7,3.24,12,6,37,10);
    forest(49,6,3.24,10,6,46,12);
    if(!small){
      lodge(-8,12.25,-10,big?21:14,big?4:3,8);
      lodge(-23,7.12,3,14,2);
      lodge(10,7.12,1,16,3);
      lodge(23,3.24,14,9,1,6);
      lodge(-7,3.24,15,10,1,6);
      // A gabled central porch projecting beyond the upper gallery.
      lodge(-6,7.12,6,8,2,4.7);
      for(let i=0;i<10;i++){
        const u=-32+i*6.5;
        lantern(u,3.21,20.7-.006*u*u,1.51);
      }
      for(const [u,w] of [[14,19],[-19,16],[6,21]]){
        box(u,3.18,w,8,.14,5,slate,0x34717a);
        for(let i=0;i<11;i++){
          const a=tau*i/11;
          box(u+4.21*cos(a),3.17,w+2.54*sin(a),1.82,range(.31,.69),1.06,slate,snow);
        }
        for(let j=0;j<5;j++)mist.push([u+range(-3,3),3.24,w+range(-1.4,2),range(5,9),range(6,12),rnd()*92]);
      }
    }else{
      forest(-3,-8,12.25,29,5,100,18);
      forest(-1,7,7.12,30,4,89,13);
      lodge(-16,3.24,18,11,2);
      lodge(4,3.24,16,16,2);
      mist.push([-8,3,22,15,13,54]);
    }
    forest(-30,17,3.24,6,3,28,7);
    forest(34,14,3.24,7,4,32,9);
    forest(-14,7,7.12,2,3,12,7);
    forest(20,6,7.12,2,2,11,9);
    forest(-24,21,3.24,4,2,14,5);
    forest(24,21,3.24,3,1,10,4);
    function boulder(x,z,h,r){
      const base=[],rim=[],cap=[];
      for(let i=0;i<7;i++){
        const a=i*tau/7,t=range(.78,1.23),u=cos(a)*r*t,f=sin(a)*r*t*.72;
        base.push([x+u,-.6,z+f]);
        rim.push([x+u*.82,h*.59,z+f*.83]);
        cap.push([x+u*.6,h*range(.74,.93),z+f*.59]);
      }
      for(let i=0;i<7;i++){
        const j=(i+1)%7;
        quad(base[i],base[j],rim[j],rim[i],slate,range(.5,1));
        quad(rim[i],rim[j],cap[j],cap[i],side,range(.51,.79));
        tri(cap[i],cap[j],[x,h,z],snow,range(.74,.96));
      }
    }
    for(let i=0;i<(mobile?21:39);i++){
      const a=rnd()*tau,r=1+.036*sin(a*7)+.057*cos(a*3)+.017*sin(a*16);
      const x=65*cos(a)*r,z=33*sin(a)*r;
      const h=range(1.13,4.07);
      for(let j=0;j<5;j++){
        boulder(1.087*x+range(-5,5),1.09*z+range(-3,3),h*range(.35,1),h*range(.64,1.54));
      }
      if(Math.abs(x)>16&&rnd()<.59)forest(x*.83,z*.83,3.24,4,2,10,range(3,8));
    }
    // Lacquered footbridge leading to the bath, with snow on both rails.
    const deck=t=>3.14+1.96*(1-t*t);
    for(let i=0;i<48;i++){
      const a=i/24-1,b=a+1/24;
      const p=(t,y,z)=>[t*14,deck(t)+y,26.7+z];
      for(let side of [-1,1]){
        quad(p(a,0,side),p(b,0,side),p(b,-.41,side),p(a,-.41,side),0x823736);
        quad(p(a,.83,side),p(b,.83,side),p(b,1,side),p(a,1,side),0xb7442c);
        box(14*a,deck(a),26.7+side,.11,1,.11,0x8a2e24);
      }
      quad(p(a,0,1),p(b,0,1),p(b,0,-1),p(a,0,-1),snow);
      if(i%12===0){
        lantern(14*a,deck(a),27.62,1.14);
        box(14*a,-1,26.7,.51,deck(a)+.7,1.92,wood);
      }
    }

    const put=(positions,mat,colors,tex,salt)=>{
      const geo=new T.BufferGeometry();
      geo.setAttribute('position',new T.Float32BufferAttribute(positions,3));
      if(colors)geo.setAttribute('color',new T.Float32BufferAttribute(colors,3));
      if(tex)geo.setAttribute('uv',new T.Float32BufferAttribute(tex,2));
      if(salt)geo.setAttribute('salt',new T.Float32BufferAttribute(salt,1));
      block.add(new T.Mesh(geo,mat));
    };
    put(v,stone,col);put(cards,trees,shade,uv);
    for(const [items,material] of [[glow,halo],[mist,heat]]){
      const p=[],uv=[],s=[];
      for(const [x,y,z,w,h,phase] of items){
        for(const [u,t] of [[0,0],[1,0],[1,1],[0,0],[1,1],[0,1]]){
          p.push(x+w*(u-.5),y+h*(material===heat?t:t-.5),z);
          uv.push(u,t);s.push(phase);
        }
      }
      put(p,material,null,uv,s);
    }
    return block;
  }
  const hero=village(0),town=village(1),woods=village(2);
  const chain=[[hero,-72,-113,.43],[town,224,-154,-.29],[woods,510,-139,.1],[woods.clone(),-401,-157,.22]];
  group.add(chain[3][0]);
  for(const [obj,,z,ang] of chain){obj.position.z=z;obj.rotation.y=ang;}
  function update(time,dist,speed,wind=1){
    heat.uniforms.drift.value=time;
    heat.uniforms.breeze.value=wind;
    for(const [obj,start] of chain){
      const x=start-dist;
      obj.position.x=x-Math.floor((x+620)/1240)*1240;
      obj.visible=Math.abs(obj.position.x)<510;
    }
  }
  update(0,0,1);
  return update;
}
