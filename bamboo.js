import * as T from './vendor/three.module.js';

const tau=Math.PI*2;
const {sin,cos}=Math;

// Individual culms, fan-shaped sprays and the ferns at the foot of the grove.
// All sixteen silhouettes share one mipmapped sheet.
function leaves(rnd,mobile){
  const page=document.createElement('canvas'),s=mobile?256:512;
  page.width=page.height=s*4;
  const c=page.getContext('2d');
  c.scale(s/512,s/512);
  const range=(a,b)=>a+(b-a)*rnd();
  function twig(x,y,u,v,w,col){
    c.beginPath();c.moveTo(x,y);c.lineTo(u,v);c.strokeStyle=col;c.lineWidth=w;c.stroke();
  }
  function fan(x,y,w,sign){
    const n=5+rnd()*6;
    for(let j=0;j<n;j++){
      const a=(j/n-.26)*1.91+range(-.18,.18),l=w*range(.58,1.22),m=l*range(.048,.125);
      c.save();c.translate(x,y);c.scale(sign,1);c.rotate(a);
      c.fillStyle=['#173f3b','#286251','#3f7759','#649468','#174143','#2e644b'][Math.floor(rnd()*6)];
      c.beginPath();c.moveTo(0,0);c.quadraticCurveTo(.64*l,-m*1.57,l,m*2.3);
      c.quadraticCurveTo(.52*l,m*1.54,0,0);c.fill();
      twig(0,0,.56*l,m*.38,m*.12,'#7fa377');
      c.restore();
    }
  }
  for(let k=0;k<16;k++){
    c.save();c.translate(512*(k%4),512*Math.floor(k/4));
    c.beginPath();c.rect(4,4,504,504);c.clip();
    if(k<10){
      const lean=range(-91,91),bend=range(-28,28),w=range(10.5,19);
      const stem=t=>256+t*lean+bend*sin(t*3);
      const n=17+Math.floor(rnd()*9);
      for(let i=0;i<n;i++){
        const t=i/n,b=(i+1)/n,u=stem(t),v=stem(b),y=507-465*t,f=507-465*b;
        const d=w*(1.06-.54*t);
        twig(u,y+1,v,f-1,d,'#225845');
        twig(u+d*.25,y,v+d*.25,f,d*.34,'#9baf72');
        twig(u-.24*d,y,v-.24*d,f,d*.25,'#0f302f');
        twig(u-.59*d,y,u+.59*d,y-.49,1.97,'#112d2b');
        twig(u-.59*d,y-1.24,u+.59*d,y-1.73,2.18,'#99ad75');
        if(t<.41||rnd()<.27)continue;
        const dir=(i+k)%2?1:-1,len=range(43,133)*(1.2-.55*t);
        const arm=a=>[u+dir*len*a,y-len*(a-.65*a*a)];
        let last=arm(0);
        for(let j=1;j<=5;j++){
          const p=arm(j*.2);
          twig(...last,...p,2.2-j*.26,'#356153');last=p;
          if(j<2||rnd()<.22)continue;
          const tip=[p[0]+dir*range(12,36),p[1]+range(-21,10)];
          twig(...p,...tip,1.2,'#467555');fan(...tip,range(18,43),dir);
        }
      }
      fan(stem(1),48,41,1);fan(stem(1),48,40,-1);
    }else{
      for(let i=0;i<(k<14?135:56);i++){
        const t=range(-1,1),d=t<0?-1:1;
        const x=256+t*201,y=range(67,407)+158*t*t;
        twig(256,514,x,y,range(1,5),'#215045');
        fan(x,y,range(29,103),d);
      }
    }
    c.restore();
  }
  const map=new T.CanvasTexture(page);map.colorSpace=T.SRGBColorSpace;
  return map;
}

export function buildBamboo(group,mobile=false){
  let seed=89331;
  const rnd=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  const range=(a,b)=>a+(b-a)*rnd();
  const time={value:0},wind={value:1};
  const stone=new T.MeshBasicMaterial({vertexColors:true,side:T.DoubleSide});
  const foliage=new T.MeshBasicMaterial({vertexColors:true,side:T.DoubleSide,map:leaves(rnd,mobile),alphaTest:.31,alphaToCoverage:true});
  for(const mat of [stone,foliage])mat.onBeforeCompile=shader=>{
    shader.uniforms.tick=time;shader.uniforms.breeze=wind;
    shader.vertexShader='varying float mist; uniform float tick,breeze;\n'+shader.vertexShader.replace(
      '#include <begin_vertex>',`#include <begin_vertex>
      ${mat===foliage?'transformed.x+=sin(1.18*tick+.151*position.x+.048*position.y)*breeze*.00072*position.y*position.y;':''}
      mist=smoothstep(239.,324.,distance(cameraPosition,(modelMatrix*vec4(position,1.)).xyz));`);
    shader.fragmentShader='varying float mist;\n'+shader.fragmentShader.replace('#include <fog_fragment>',
      '#include <fog_fragment>\n if(mist>0. && fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.00584))))<mist)discard;');
  };
  const halo=new T.ShaderMaterial({
    transparent:true,depthWrite:false,blending:T.AdditiveBlending,
    vertexShader:`
      varying vec2 st; varying float opacity;
      void main(){
        st=uv;
        vec4 p=modelViewMatrix*vec4(position,1.);
        gl_Position=projectionMatrix*p;
        opacity=exp(-.000065*dot(p.xyz,p.xyz));
      }`,
    fragmentShader:`
      varying vec2 st; varying float opacity;
      void main(){
        float r=length(st-.5)*2.;
        float glow=exp(-r*r*54.)*.51+pow(max(0.,1.-r),3.)*.38;
        gl_FragColor=vec4(1.,.37,.063,glow*opacity);
        #include <colorspace_fragment>
      }`
  });
  const len=384;
  const front=x=>-44+6*sin(x*tau*3/len)+2.7*sin(x*tau*8/len)+1.3*cos(x*tau*13/len);
  const ridge=x=>.5+.5*cos(x*tau*5/len+1.98)*.73+.135*sin(x*tau*11/len);
  const elevation=(x,s)=>1.19+.19*sin(x*tau*6/len)+s*(.07+.23*ridge(x))+.4*sin(s*.48)-Math.max(0,s-24)*1.4;
  const lamps=[];
  for(let i=-10;i<10;i++){
    const x=i*19.2+range(-4,4);
    lamps.push([x,front(x)-.35,range(.75,1.26)]);
  }
  const palette=new Map();
  function rgb(hex){
    if(!palette.has(hex))palette.set(hex,new T.Color(hex));
    return palette.get(hex);
  }
  function tile(start){
    const island=new T.Group();
    const p=[],c=[],cards=[],shades=[],uv=[],glows=[],tex=[];
    const highlights=lamps.flatMap(([x,z])=>[x-len,x,x+len].filter(x=>x>=start-11&&x<start+107).map(x=>[x,z]));
    function light(x,y,z){
      let a=0;
      for(const [u,v] of highlights){
        const q=(x-u)**2+(z-v)**2+(y-2.8)**2;
        if(q<83)a+=1/(1+.26*q)**2;
      }
      return a;
    }
    let bounce=1;
    const vertex=(a,hex,k)=>{
      const f=rgb(hex),b=light(...a)*bounce;
      p.push(...a);c.push(f.r*k+b*.34,f.g*k+b*.119,f.b*k+b*.025);
    };
    function tri(a,b,d,key,k=1){
      vertex(a,key,k);vertex(b,key,k);vertex(d,key,k);
    }
    const quad=(a,b,c,d,key,k=1)=>{tri(a,b,c,key,k);tri(a,c,d,key,k);};
    function plant(x,y,z,h,w,id,tone,angle){
      const dx=cos(angle)*w,dz=sin(angle)*w,b=light(x,y+h*.48,z);
      for(const [u,v] of [[0,0],[1,0],[1,1],[0,0],[1,1],[0,1]]){
        cards.push(x+dx*(u-.5),y+v*h,z+dz*(u-.5));
        const f=(v?1.2:.35)*tone;
        shades.push(.8*f+b*7,f+b*1.6,1.17*f);
        uv.push((id%4+.006+.988*u)*.25,(3-Math.floor(id/4)+.006+.988*v)*.25);
      }
    }
    function rock(x,y,z,r){
      const a=range(.5,1.24)*r,b=range(.57,1.31)*r;
      const rim=[],base=[];
      for(let i=0;i<7;i++){
        const t=tau*i/7,dx=r*cos(t)*range(.82,1.2),dz=a*sin(t)*range(.8,1.24);
        rim.push([x+dx*.62,y+b*range(.62,.84),z+dz*.72]);base.push([x+dx,y-.71,z+dz]);
      }
      for(let i=0;i<7;i++){
        const j=(i+1)%7;
        quad(base[i],base[j],rim[j],rim[i],0x193139,range(.3,.89));
        tri(rim[i],rim[j],[x,y+b,z],rnd()<.42?0x315845:0x365155,range(.41,.86));
      }
    }
    // Kasuga lanterns. Layer the plinth, shaft, firebox and upswept cap.
    for(const [x,z,size] of lamps){
      if(x<start||x>=start+96)continue;
      const y=elevation(x,0)-.31;
      const ring=(h,r,H,R,color,n=8,curl=0)=>{
        const pt=(i,h,r)=>[x+r*size*cos(i*tau/n),y+size*(h+(i%2?0:curl)),z+r*size*sin(i*tau/n)];
        for(let i=0;i<n;i++)quad(pt(i,h,r),pt(i+1,h,r),pt(i+1,H,R),pt(i,H,R),color,.74+.26*sin(tau*(i+.5)/n));
      };
      ring(-.61,.76,.21,.69,0x253a3c);
      ring(.21,.69,.31,.38,0x465750);
      ring(.31,.38,.46,.28,0x27373d);
      ring(.46,.28,1.28,.222,0x526263);
      ring(1.28,.25,1.48,.58,0x1a2d32);
      ring(1.48,.58,1.59,.58,0x41504b);
      ring(1.59,.58,1.62,.31,0x7d6242);
      ring(1.62,.394,2.28,.394,0xffc56c,6);
      ring(1.79,.397,2.15,.397,0xffeca3,6);
      for(let j=0;j<6;j++){
        const a=j*tau/6;
        const m=(t,v)=>[x+size*.415*cos(a+t),y+size*v,z+size*.415*sin(a+t)];
        quad(m(-.15,1.62),m(.15,1.62),m(.15,2.3),m(-.15,2.3),0x38291d);
      }
      bounce=.08;
      ring(2.28,.42,2.39,.88,0x271e1b,12);
      ring(2.39,.88,2.49,.87,0x112923,12,.09);
      ring(2.49,.87,2.69,.34,0x344846,12,.09);
      ring(2.69,.34,2.88,.14,0x3b5652,12,.09);
      ring(2.88,.14,3.01,.18,0x324848);
      ring(3.01,.18,3.33,.025,0x314a4c);
      bounce=1;
      for(const [a,b] of [[0,0],[1,0],[1,1],[0,0],[1,1],[0,1]]){
        glows.push(x+(a-.5)*9*size,y+(1.95+(b-.5)*8)*size,z+.6*size);
        tex.push(a,b);
      }
    }
    let prev;
    const steps=[-3,-1,-.4,0,1,2,4,6,9,13,19,24,26,34];
    for(let j=0;j<=96;j++){
      const x=start+j;
      const strip=steps.map(s=>[x,s<0?s*1.13+.89:elevation(x,s)+range(-.081,.081)*sin(j*Math.PI/96),front(x)-s]);
      if(j)for(let k=1;k<strip.length;k++)
        quad(prev[k-1],strip[k-1],strip[k],prev[k],k<3?0x132a2e:k<6?0x345342:0x163534,range(.39,.76));
      prev=strip;
    }
    for(let i=0;i<(mobile?97:171);i++){
      const x=start+96*rnd(),s=range(-3.5,2);
      rock(x,s<0?-.28:.56,front(x)-s,range(.37,1.67));
    }
    for(let i=0;i<(mobile?280:490);i++){
      const x=start+96*rnd(),s=range(.06,11),z=front(x)-s;
      const h=range(.48,2.81)*(1+s*.085);
      plant(x,elevation(x,s)-.38,z,h,h*range(.87,1.85),10+Math.floor(rnd()*6),range(.38,1.03),range(-1.28,.74));
    }
    // Clusters at irregular intervals leave pockets of moonlight over the water.
    for(let i=0;i<22;i++){
      const mid=start+rnd()*96,s=range(3.34,21);
      const high=4+ridge(mid)*15+range(-1,3),count=(mobile?7:13)*(.61+ridge(mid));
      for(let j=0;j<count;j++){
        const x=mid+range(-6,6),u=s+range(-2.8,3),z=front(x)-u;
        const h=high*range(.42,1.13),y=elevation(x,u)-.75;
        const tone=range(.51,1.32)*(1.12-u*.024);
        plant(x,y,z,h,h*range(.39,.59),Math.floor(rnd()*10),tone,range(-1.12,.55));
      }
    }
    for(let i=0;i<(mobile?78:138);i++){
      const x=start+96*rnd(),s=range(13,23),z=front(x)-s;
      plant(x,elevation(x,s)-1.1,z,range(2,5),range(4,8),10+Math.floor(rnd()*4),range(.14,.48),range(-1.16,.64));
    }
    // Slender grasses soften the transition from the water to the stone path.
    const bankSeed=seed;
    for(let j=0;j<(mobile?121:236);j++){
      const x=start+rnd()*96,s=range(-.78,.16),z=front(x)-s;
      const h=range(.22,.91),y=.78+.96*s;
      plant(x,y,z,h,h*1.44,14+(j%2),range(.38,.89),range(-1.13,.87));
    }
    seed=bankSeed;
    const add=(positions,colors,coords,mat)=>{
      const g=new T.BufferGeometry();
      g.setAttribute('position',new T.Float32BufferAttribute(positions,3));
      if(colors)g.setAttribute('color',new T.Float32BufferAttribute(colors,3));
      if(coords)g.setAttribute('uv',new T.Float32BufferAttribute(coords,2));
      island.add(new T.Mesh(g,mat));
    };
    add(p,c,null,stone);add(cards,shades,uv,foliage);add(glows,null,tex,halo);
    return island;
  }
  const banks=[];
  for(let i=-2;i<2;i++){
    const land=tile(i*96);
    for(let j=-1;j<=1;j++){
      const bank=j?land.clone():land;
      group.add(bank);banks.push([bank,j*len,i*96+48]);
    }
  }
  return (t,d,speed,w=1,dt)=>{
    time.value=t;wind.value=w;
    const travel=d-len*Math.round(d/len);
    for(const [b,start,x] of banks){
      b.position.x=start-travel;
      b.visible=Math.abs(b.position.x+x)<395;
    }
  };
}
