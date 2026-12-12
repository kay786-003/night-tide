import * as THREE from './vendor/three.module.js';

// Each island uses metres with +Z towards the water. Masonry, foliage,
// lanterns and the illuminated interiors are batched separately.
const tau = 2 * Math.PI;
const { cos, sin } = Math;
const ink = 0x081220;
const tile = 0x182e45;
const silver = 0x577b94;

// Draw sixteen individual tree crowns once. Layering these cutouts at
// different depths and azimuths resolves thousands of needles in silhouette
// while keeping the whole grove to one extra draw per island.
function foliageAtlas(){
  const page=document.createElement('canvas');
  page.width=page.height=2048;
  const ctx=page.getContext('2d');
  let seed=7419;
  const rng=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  const twig=(x,y,u,v,r)=>{
    ctx.lineWidth=r;ctx.strokeStyle='#0c1823';
    ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(u,v);ctx.stroke();
  };
  function tuft(x,y,w,h,shade){
    // Broken tips, dark undersides and a line of cool reflected sky.
    for(let i=0;i<40;i++){
      const t=tau*rng(),r=Math.sqrt(rng()),a=cos(t)*r,b=sin(t)*r;
      const f=shade*(.54+.57*rng())*(1+.24*a-.29*b);
      const R=~~(14*f),G=~~(34*f),B=~~(42*f);
      ctx.fillStyle='rgb('+R+','+G+','+B+')';
      const px=x+a*w,py=y+b*h,s=w*(.13+.22*rng());
      ctx.beginPath();
      for(let j=0;j<14;j++){
        const k=tau*j/14;
        const l=s*(j%2?.54:.92+.43*rng());
        ctx.lineTo(px+l*cos(k),py+l*sin(k)*.81);
      }
      ctx.fill();
    }
  }
  for(let k=0;k<16;k++){
    ctx.save();ctx.translate((k%4)*512,Math.floor(k/4)*512);
    ctx.beginPath();ctx.rect(5,5,502,502);ctx.clip();
    const lean=(rng()-.5)*79;
    const stem=y=>256+lean*(1-y/512)+7*sin(y*.017);
    for(let j=500;j>65;j-=25)twig(stem(j),j,stem(j-26),j-26,4+j*.03);
    if(k<4){
      // Sugi. Each bough has smaller hanging sprays either side of the stem.
      for(let j=0;j<42;j++){
        const y=419-j*9.1, side=j%2?1:-1;
        const length=(y*.42+6)*(.71+.42*rng());
        const dy=length*(.39*rng()+.05);
        const x=stem(y);
        twig(x,y,x+length*side,y+dy,3.5);
        for(let i=0;i<5;i++){
          const a=.22*i;
          tuft(x+side*length*a,y+dy*a-5*sin(a*3),length*(.33-a*.146)+4,
            length*.19+5,(.61+.56*a+.27*rng())*(side>0?1.06:.83));
        }
      }
      tuft(stem(60),56,13,31,1.36);
    }else{
      const pine=k>=8&&k<12;
      for(let i=0;i<24;i++){
        const y=380-i*11.8+rng()*24;
        const a=sin(i*2.4);
        const x=stem(y)+a*(pine?162:165*sin((y-30)*.0077))*(.54+.55*rng());
        const v=pine?Math.round(y/75)*75+rng()*16:y;
        const elbow=(x+stem(y))*.5;
        twig(stem(y+80),y+80,elbow,v+28,7);
        twig(elbow,v+28,x,v,4);
        const s=(.65+.73*rng())*(pine?62:54);
        tuft(x,v,s,s*(pine?.43:.84),.61+.61*rng()+(x/512)*.32);
      }
    }
    ctx.restore();
  }
  const map=new THREE.CanvasTexture(page);
  map.colorSpace=THREE.SRGBColorSpace;
  return map;
}

function windowAtlas(){
  const page=document.createElement('canvas');page.width=page.height=1024;
  const c=page.getContext('2d');
  const rect=(x,y,w,h,paint)=>{c.fillStyle=paint;c.fillRect(x,y,w,h);};
  for(let k=0;k<16;k++){
    c.save();c.translate(k%4*256,Math.floor(k/4)*256);
    c.beginPath();c.rect(0,0,256,256);c.clip();
    const x=52+(k*73)%162;
    const glow=c.createRadialGradient(x,99,8,x,99,196);
    glow.addColorStop(0,'#ffdf9e'); glow.addColorStop(.48,k%2?'#e8904f':'#f7ad66');
    glow.addColorStop(1,'#65342e');
    rect(0,0,256,256,glow);
    if(k>11){
      rect(0,0,256,256,'#12283b');rect(14,18,94,232,'#1c3753');
      for(let j=0;j<21;j++)rect(0,j*12,256,4,'#142033');
    }else{
      rect(0,177,256,79,'#47263277');
      const edge=k%2?0:173;
      rect(edge,131,84,125,'#573235');
      for(let j=0;j<7;j++)rect(edge+4+j*11,108-(j*k)%27,9,44,j%2?'#51303a':'#844436');
      rect(27,196,229,14,'#452736');
      rect(x,0,3,68,'#613637');
      c.fillStyle='#fff2bb';c.beginPath();c.ellipse(x,83,25,32,0,0,tau);c.fill();
      for(let j=0;j<4;j++)rect(x-22,65+j*11,45,2,'#a4563c77');
      for(let j=0;j<9;j++){
        const u=58+15*sin(j*19);
        c.fillStyle='#312232bb';c.beginPath();c.ellipse(u,154+11*cos(j*8),9,23,j,0,tau);c.fill();
      }
      rect(48,159,19,38,'#442434');rect(40,170,36,26,'#663a34');
      if(k%3===0){
        rect(0,0,256,256,'#f8b66870');
        for(let i=0;i<7;i++)rect(0,i*39,256,4,'#543234');
        for(let i=1;i<6;i++)rect(i*42,0,4,256,'#543234');
      }else{
        for(let j=0;j<19+(k%4)*9;j++){
          const t=.35+.3*sin(j*.66);
          rect(j*2,0,2,256,'rgba(75,28,33,'+t+')');
        }
      }
      rect(0,0,256,34,'#40223766');
      rect(0,0,256,12,'#34182577');
      if(k%4===2)rect(0,0,256,256,'#2b182370');
    }
    rect(0,0,9,256,'#221821');rect(248,0,8,256,'#271821');
    rect(0,64,256,8,'#291821');rect(124,0,7,256,'#3a2323');
    rect(0,239,256,17,'#281c26');
    c.restore();
  }
  const map=new THREE.CanvasTexture(page);
  map.colorSpace=THREE.SRGBColorSpace;
  return map;
}

function makeIsland(kind, seed, stone, glow, foliage, windows) {
  const leaves=[],maps=[],shades=[],panes=[],paneUV=[],paneColor=[];
  const random = () => ((seed = Math.imul(1664525, seed) + 1013904223 >>> 0) / 4294967296);
  const between = (a, b) => a + (b - a) * random();
  const pick = list => list[Math.floor(list.length * random())];
  const paints = new Map();
  const color = key => {
    if (!paints.has(key)) paints.set(key, new THREE.Color(key));
    return paints.get(key);
  };
  const vertices = [], colors = [], lights = [], lightColor = [], offsets = [];
  const identity = (x, y, z) => [x, y, z];
  let point = identity;

  function at(x, y, z, angle, draw) {
    const prev = point, c = cos(angle), s = sin(angle);
    point = (u, v, w) => prev(x + u*c + w*s, y + v, z + w*c - u*s);
    draw();
    point = prev;
  }

  function tri(a, b, c, key, gain = 1) {
    const p = color(key);
    vertices.push(...a, ...b, ...c);
    for (let j = 0; j < 3; j++) colors.push(p.r*gain, p.g*gain, p.b*gain);
  }

  function quad(a, b, c, d, key, gain = 1) {
    tri(a,b,c,key,gain);
    tri(a,c,d,key,gain);
  }

  function light(x, y, z, radius, intensity, bias = 0.2, key = 0xffbd71) {
    const p = point(x,y,z), paint = color(key);
    for (const [u,v] of [[-1,-1],[1,-1],[1,1],[-1,-1],[1,1],[-1,1]]) {
      lights.push(...p);
      lightColor.push(paint.r, paint.g, paint.b, intensity);
      offsets.push(u,v,radius,bias);
    }
  }

  // The small details all share the same light direction. No dynamic lights,
  // shadow maps or per-house draw calls are needed, including in reflections.
  function box(x, y, z, w, h, d, key, lid = key) {
    const p = (i,j,k) => point(x + i*w/2, y + j*h, z + k*d/2);
    const a=p(-1,0,-1), b=p(1,0,-1), c=p(1,0,1), e=p(-1,0,1);
    const A=p(-1,1,-1), B=p(1,1,-1), C=p(1,1,1), E=p(-1,1,1);
    quad(a,b,B,A,key,0.7);
    quad(b,c,C,B,key,1.15);
    quad(c,e,E,C,key);
    quad(e,a,A,E,key,0.57);
    quad(A,B,C,E,lid,1.3);
    quad(a,b,c,e,key,0.38);
  }

  function drum(x, y, z, base, height, top, key, lid = key, n = 12) {
    const hub = point(x,y+height,z);
    const edge = (i, r, dy) => point(x+r*sin(tau*i/n), y+dy, z+r*cos(tau*i/n));
    for (let i=0; i<n; i++) {
      const a = edge(i,base,0), b = edge(i+1,base,0);
      const c = edge(i+1,top,height), d = edge(i,top,height);
      const k = 0.75 + 0.43*sin(tau*(i+0.5)/n + 0.28);
      quad(a,b,c,d,key,k);
      if (top) tri(c,d,hub,lid,1.14);
    }
  }

  function ringFence(y, r, key, n) {
    for (let i=0; i<n; i++) {
      at(r*sin(tau*i/n), y, r*cos(tau*i/n), tau*i/n, () =>
        box(0,0,0,0.074,0.91,0.074,key));
      const a = tau*(i+0.5)/n, d = r*cos(Math.PI/n);
      at(d*sin(a),y,d*cos(a),a, () => {
        for (const h of [0.37,0.85]) box(0,h,0,2*r*sin(Math.PI/n),0.058,0.063,key);
      });
    }
  }

  // Exposed rock has a shadow side and a broken moonlit upper ridge.
  function rock(x, y, z, w, h, d, base = 0x122339, top = 0x213649, n = 7) {
    const a = [], b = [], off = between(0, tau);
    const centre = point(x + w*between(-0.32,0.32),y+h,z+d*between(-0.3,0.3));
    const tilt = between(-0.4,0.4);
    for (let i = 0; i<n; i++) {
      const t = tau*i/n + off, r = between(0.8,1.15);
      const u = w*r*cos(t), v = d*r*sin(t), k = between(0.42,0.9);
      a.push(point(x+u,y,z+v));
      b.push(point(x+u*k+tilt*w,y+h*between(0.54,0.91),z+v*k));
    }
    for (let i=0; i<n; i++) {
      const j=(i+1)%n, k = 0.73 + 0.42*cos(tau*i/n + off);
      quad(a[i], a[j], b[j], b[i], base, k*between(0.75,1.2));
      tri(b[i], b[j], centre, top, k*between(0.68,1.19));
    }
  }

  function cape(x, z, w, d, y, h) {
    const n = Math.round(38 + w*1.4);
    const radius = t => 1 + 0.05*sin(4*t+0.6) + 0.063*cos(3*t) + 0.05*sin(9*t+1.1);
    const rim = (t, r, v) => point(x+w*radius(t)*cos(t)*r, v, z+d*radius(t)*sin(t)*r);
    const bottom = [], mid = [], lip = [], turf = [];
    for (let i=0; i<n; i++) {
      const t=tau*i/n;
      bottom.push(rim(t,1.04,y-1.2));
      mid.push(rim(t,between(0.92,1.06),y+h*between(0.31,0.66)));
      lip.push(rim(t,0.88,y+h-0.42));
      turf.push(rim(t,0.84,y+h));
    }
    for (let i=0; i<n; i++) {
      const j=(i+1)%n;
      const t=tau*i/n, k=0.72+0.23*cos(t);
      quad(bottom[i],bottom[j],mid[j],mid[i],0x0e2031,k);
      tri(mid[i],mid[j],lip[i],0x21374b,k*between(0.75,1.08));
      tri(mid[j],lip[i],lip[j],0x1a2c3f,k*between(0.65,1.1));
      quad(lip[i],lip[j],turf[j],turf[i],0x1e4145,k);
      tri(turf[i],turf[j],point(x,y+h,z),0x142e37);
      const [rx,,rz] = rim(t,1.015,0);
      const r = between(0.8,2.9);
      rock(rx,y-0.42,rz,r,between(0.95,2.75),r*0.72);
      for(let j=0;j<4;j++){
        const u=t+random()*tau/n;
        const [sx,,sz]=rim(u,between(.91,1.08),0);
        const s=between(.23,1.41);
        rock(sx,y-.24,sz,s,between(.57,h*.89),s*.98,0x162638,0x23374b,7);
        const [px,,pz]=rim(u,between(.78,.92),0);
        if(random()<.72){
          const ht=between(1.5,3.32),wd=between(2.1,5.2),shade=between(.71,1.34);
          crown(px,y+h-1.24,pz,ht,wd,12+j,u-1.29,shade);
          crown(px,y+h-1.21,pz,ht*.95,wd,12+j,u+.34,shade);
        }
      }
      if (y !== 0) continue;
      // Broken arcs of foam sit low enough for crests to pass over them.
      const u=t+tau*between(0.34,1.07)/n, v=between(1.06,1.17);
      const width=between(0.007,0.029);
      quad(rim(t,v,0.037),rim(t,v+width,0.037),rim(u,v,0.037),rim(u,v-width*0.5,0.037),
        0x698da1,between(0.38,1.05));
      if (random()<0.55) {
        const [sx,,sz]=rim(t,between(1.13,1.35),0);
        rock(sx,-0.41,sz,r*0.65,between(0.57,1.74),r*0.5);
      }
    }
  }

  function crown(x,y,z,h,w,id,angle,shade=1) {
    const u=(id%4)*.25,v=.75-.25*Math.floor(id/4);
    const a=cos(angle)*w*.5,b=sin(angle)*w*.5;
    const p=[point(x-a,y,z+b),point(x+a,y,z-b),point(x+a,y+h,z-b),point(x-a,y+h,z+b)];
    for(const i of [0,1,2,0,2,3]){
      leaves.push(...p[i]);
      maps.push(u+(i===1||i===2?.249:.001),v+(i>=2?.249:.001));
      const f=shade*(i>=2?1.11:.46);
      shades.push(f*.92,f,f*1.04);
    }
  }
  function grove(x,y,z,rx,rz,n,h) {
    for(let i=0;i<n;i++){
      const a=between(0,tau),r=Math.sqrt(random());
      const u=x+rx*r*cos(a),v=z+rz*r*sin(a);
      const height=between(.55,1.28)*h*(1-r*.34);
      const fir=random()<.46;
      const id=(fir?0:4)+Math.floor(random()*4);
      const width=height*(fir?between(.39,.69):between(.79,1.13));
      const yaw=between(-.77,.77),shade=between(.46,1.19);
      drum(u,y-.65,v,height*.024,height*.66,.035,0x101925,ink,5);
      crown(u,y-.28,v,height,width,id,yaw,shade);
      crown(u,y-.16,v,height*.94,width*.91,id,yaw+1.57,shade*.88);
      crown(u,y-.45,v,between(1.6,3.7),between(2.6,5.1),12+i%4,a,shade);
    }
  }

  // Deep eaves, gently raised corners and a ceramic ridge cap.
  function roof(w, d, h) {
    const x=w/2+0.73, z=d/2+0.83, r=Math.max(0.52,x-z*0.73);
    for (const side of [-1,1]) {
      const edge = (u,dy) => point(u*x,Math.pow(Math.abs(u),4)*0.24+dy,z*side);
      const ridge = u => point(u*r,h,0);
      const splits=Math.round(w*3);
      for (let i=0;i<splits;i++) {
        const u=2*i/splits-1, v=u+2/splits;
        quad(edge(u,.038),edge(u+.014,.038),ridge(u+.014),ridge(u),0x30485c);
        quad(edge(u,0),edge(v,0),ridge(v),ridge(u),tile,(side===1?1.06:0.65)*between(.84,1.36));
        quad(edge(u,-0.042),edge(v,-0.042),edge(v,-0.16),edge(u,-0.16),ink);
        quad(edge(u,0.01),edge(v,0.01),edge(v,-0.042),edge(u,-0.042),silver);
      }
      tri(ridge(side),point(side*x,0.24,z),point(side*x,0.24,-z),tile,side>0?1.48:0.65);
    }
    box(0,h-0.06,0,r*2+0.47,0.22,0.24,0x0b1726,silver);
  }

  function house(x,y,z,angle,w,d,floors) {
    const style=Math.floor(Math.abs(x)*3)%4;
    const walls=[0x473635,0x40373c,0x635443,0x353444][style];
    at(x,y,z,angle,()=>{
      box(0,-1.5,0,w+.54,1.9,d+.55,0x162334,0x384154);
      for(let f=0;f<floors;f++){
        const base=.4+f*2.94,width=w-.68*f,depth=d-.47*f;
        box(0,base,0,width,2.91,depth,walls);
        box(0,base,0,width+.08,.54,depth+.08,0x191e28);
        box(0,base+2.34,0,width+.09,.51,depth+.09,0x241c25);
        for(let k=0;k<4;k++){
          const a=tau*k/4,sz=k%2?depth:width,dz=(k%2?width:depth)*.5;
          at(sin(a)*dz,base,cos(a)*dz,a,()=>{
            const n=Math.max(2,Math.round(sz/1.83)),bay=(sz-.25)/n;
            for(let j=0;j<n;j++){
              const px=(j+.5-n*.5)*bay;
              const entry=!f&&!k&&j===style%n;
              const lit=entry||random()<(k===0?.82:.42);
              const id=lit?Math.floor(random()*12):12+Math.floor(random()*4);
              const bottom=entry?.06:f?.32:.68;
              const cap=2.29;
              const x0=px-.427*bay,x1=px+.427*bay;
              const v=[point(x0,bottom,.068),point(x1,bottom,.068),point(x1,cap,.068),point(x0,cap,.068)];
              const brightness=lit?between(.52,1.26):.91;
              for(const i of [0,1,2,0,2,3]){
                panes.push(...v[i]);
                paneUV.push(id%4*.25+(i===1||i===2?.248:.002),.75-.25*Math.floor(id/4)+(i>=2?.248:.002));
                paneColor.push(brightness,brightness*.98,brightness*.94);
              }
              box(x0-.06,.02,.07,.14,2.68,.19,0x1b1a25);
              box(px,bottom-.09,.16,bay,.09,.28,0x241b21,0x8d5d40);
              if(lit)light(px,cap-.58,.19,2.46,.22,.12);
              if(entry){
                // A short indigo noren over the recessed front door.
                for(let u=0;u<4;u++)
                  box(px+(u-1.5)*bay*.22,1.66+.05*sin(u*4),.25,.21*bay,.62,.046,0x223950);
                box(px,.02,.43,bay,.11,.71,0x303344,0x8d7050);
                box(px,2.39,.39,bay+.41,.11,.88,ink,0x405b73);
                lantern(px-bay*.45,.13,.48,1.17);
              }else if(k===0&&random()<.58){
                for(let u=0;u<5;u++)
                  box(x0+.067*u,bottom,.169,.039,1.63,.062,0x302028);
              }
            }
            box(0,2.37,.08,sz+.24,.15,.28,0x221a24,0x544a45);
            for(let j=0;j<sz/.42;j++)box(j*.42-sz/2,2.63,.21,.082,.118,.62,0x191a25);
          });
        }
        const last=f===floors-1;
        at(0,base+2.82,0,0,()=>roof(width,depth,last?Math.min(3,d*(.28+.042*style)):.89));
      }
      if(floors>1){
        box(0,3.23,d/2+.3,w+.31,.19,1.4,0x191724,0x5b5156);
        for(const h of [3.58,4.19])box(0,h,d/2+.94,w+.22,.086,.092,0x211d25,0x6f5545);
        for(let i=0;i<w/.29;i++)box(i*.29-w/2,3.29,d/2+.94,.061,.91,.081,0x231e26);
      }
      if(style!==2){
        const hi=floors*2.94+d*.35;
        box(-w*.28,hi-1,0,.52,2.05,.54,0x283444);
        box(-w*.28,hi+1.05,0,.64,.12,.62,0x4e5866);
        box(.26*w,hi-.7,-.3,.064,2.45,.064,0x465870);
        box(.26*w,hi+1.46,-.3,1.48,.052,.06,0x465870);
      }
    });
  }

  function lantern(x, y, z, h) {
    box(x,y,z,0.14,h,0.15,ink);
    drum(x,y+h,z,.179,.56,.206,0xffbd72,0x835337,10);
    for(let i=0;i<3;i++)drum(x,y+h+.26*i,z,.226,.037,.226,0x463133,ink,10);
    drum(x,y+h+0.6,z,0.44,0.3,0.1,ink,silver,6);
    light(x,y+h+0.3,z,3.46,0.51,0.39);
  }

  function jetty(x, y, z, angle, length) {
    at(x,y,z,angle, () => {
      const n = Math.ceil(length/3.2);
      box(0,1.14,length/2,2.65,0.34,length,0x1c2030,0x394258);
      for (let k=0; k<=n; k++) {
        const vz=length*k/n;
        for (const dx of [-1.16,1.16]) {
          box(dx,-1,vz,0.28,3.12,0.28,0x111927,0x597282);
          if (k<n) box(dx,1.93,vz+length/n/2,0.1,0.12,length/n,0x172939,0x39536b);
        }
      }
      for (let i=0;i<11;i++)
        box(0,1.31+0.18*i,0.76-0.42*i,2.56,0.19,0.421,0x142432,0x384559);
      for (const side of [-1,1]) {
        const p=(i,h)=>point(1.16*side,1.4+0.18*i+h,0.76-0.42*i);
        quad(p(0,0), p(10,0), p(10,-0.34), p(0,-0.34), 0x152030);
        quad(p(0,0.74), p(10,0.74), p(10,0.85), p(0,0.85), 0x172031);
        for (const j of [1,5,10])
          box(1.16*side,1.22+0.18*j,0.76-0.42*j,0.11,1.09,0.12,ink);
      }
      lantern(-1.15,2.1,length,1.55);
      lantern(1.15,2.1,length*0.46,1.55);
    });
  }

  // A windswept pine with irregular, spreading boughs above the sea wall.
  function shorePine(x, y, z, h, dir) {
    drum(x,y-.25,z,.034*h,h*.68,.029,0x14202b,ink,6);
    crown(x,y-.1,z,h,dir*h*1.14,8+Math.floor(random()*4),.04,1.19);
    crown(x,y,z,h*.86,dir*h,8+Math.floor(random()*4),1.1,.83);
    crown(x,y-.34,z,h*.34,h*.66,12+Math.floor(random()*4),-.26,1.21);
  }

  function tower() {
    const white = 0x8bacbf, trim=0x253947, red=0x80383c;
    drum(0,0,0,3.65,0.72,3.52,trim,silver,20);
    drum(0,0.71,0,3.09,15.65,1.94,white,white,64);
    for(let j=0;j<29;j++){
      const y=1.18+j*.48,r=3.09-(y-.71)*.0735;
      drum(0,y,0,r+.014,.017,r+.014,0x6b8497,white,48);
    }
    for(let j=0;j<8;j++){
      const a=tau*j/8;
      at(2.29*sin(a),15.31,2.29*cos(a),a,()=>box(0,0,0,.14,1.04,.43,trim));
    }
    drum(0,0.72,0,3.23,0.52,3.18,0x5f7c8a,silver,28);
    drum(0,12.47,0,2.26,1.42,2.16,red,red,28);
    for (const h of [4.1,7.84,11.64,14.54]) {
      const radius=3.09-(h-0.71)*0.0735;
      drum(0,h,0,radius+0.058,0.09,radius+0.058,0x728997,white,28);
      for (let j=0; j<3;j++) {
        const a=tau*j/3+0.16;
        at(radius*sin(a),h-1.28,radius*cos(a),a, () => {
          box(0,0,0,0.51,0.96,0.29,trim);
          box(0,0.1,0.15,0.31,0.74,0.03,h===7.84?0xd8944f:ink);
          box(0,-0.05,0,0.72,0.11,0.42,white);
        });
      }
    }
    box(0,0.62,3.05,1.37,2.45,0.37,0x253447);
    box(0,1.56,3.25,0.71,0.87,0.08,0xe8ad66);
    box(0,3.08,3.3,2.22,0.16,1.36,trim,silver);
    for (let i=0;i<4;i++) box(0,0.17*i,4.43-i*0.34,1.86,0.185,0.38,trim,silver);
    drum(0,15.47,0,2.08,0.87,3.01,white,white,24);
    drum(0,16.32,0,3.14,0.27,3.14,trim,silver,24);
    ringFence(16.59,3.05,ink,20);
    drum(0,16.58,0,1.83,0.85,1.83,red,trim,20);
    drum(0,17.41,0,1.67,2.26,1.67,0xffe7ae,0xfbc484,16);
    drum(0,18.69,0,1.7,0.055,1.7,trim,trim,16);
    for(let i=0; i<10; i++) {
      const a=tau*i/10;
      box(1.69*sin(a),17.34,1.69*cos(a),0.09,2.47,0.09,ink);
    }
    drum(0,19.65,0,2.15,0.2,2.17,trim,red,20);
    drum(0,19.84,0,2.18,0.92,1.21,red,red,20);
    drum(0,20.75,0,1.22,0.51,0.28,red,trim,20);
    drum(0,21.23,0,0.23,1.95,0.054,trim,silver,8);
    for(let i=0;i<8;i++)drum(0,17.52+i*.254,0,1.71,.042,1.71,0xd99b56,0xffd193,20);
    light(0,18.51,0,5.5,0.93,2.12,0xffe3a2);
    light(0,18.51,0,16.5,0.45,2.45,0xffad61);
  }

  if (kind === 'beacon') {
    cape(0,0,31,15,0,3.28);
    cape(0,-1,10.74,8.74,3.28,4.18);
    at(0,7.46,0,-0.23,tower);
    grove(-11,3.28,-4,6,4.2,21,10.7);
    grove(-19,3.28,-3,5.4,3.74,21,7.9);
    grove(13,3.28,-4,6.4,4.3,23,10.65);
    grove(23,3.28,-1,4.62,3.78,19,6.1);
    grove(-5,3.28,3,3.38,3,7,5.26);
    house(-16,3.28,4.3,0.14,8.5,5.4,1);
    house(11.7,3.28,5.3,-0.15,7.3,5,1);
    house(19.42,3.28,4.26,0.44,5.75,4.6,1);
    jetty(13.7,0,13.46,-0.3,10.8);
    lantern(-4.7,7.46,3.85,1.52);
    lantern(-12,3.28,7.8,1.75);
    lantern(16,3.28,8.2,1.85);
    at(1.33,3.28,11.94,-0.32, () => {
      for (let j=0;j<22;j++)
        box(0,0,-j*0.321,1.86,(j+1)*0.191,0.322,0x233548,0x3b5360);
      for (const x of [-0.87,0.87]) {
        const p=(u,v)=>point(x,u*0.191+v,-u*0.321);
        quad(p(0,1.04),p(21,1.04),p(21,1.15),p(0,1.15),0x192738);
        for (let k=0;k<=21;k+=3) box(x,k*0.191,-k*0.321,0.082,1.15,0.082,ink);
      }
      lantern(-1.08,0,0,1.62);
      lantern(1.09,4.18,-6.9,1.57);
    });
    shorePine(-22.36,3.28,1.37,5.76,-1);
    shorePine(-8.08,3.28,7.2,4.96,-1);
    shorePine(6.83,7.46,0.56,4.22,1);
  } else if (kind === 'inn') {
    cape(0,0,39,18.5,0,3.28);
    cape(-5,-4,23,10.7,3.28,4.91);
    grove(-7,8.19,-8.1,16.89,2.87,87,12.67);
    grove(-25,3.28,-2,7.58,5.8,33,9.7);
    grove(19,3.28,-2,9.46,7.2,48,12);
    house(-7,8.19,1.3,0,13.8,6.3,2);
    house(7.5,3.28,7.82,-0.13,12.8,6.21,2);
    house(-15.6,3.28,7.91,0.03,9.4,5.65,1);
    house(21.67,3.28,6.36,-0.49,7.21,5.15,1);
    grove(-6,3.28,8.3,3.2,2,8,6.1);
    jetty(-1.9,0,19.47,0.26,13.46);
    for (let i=0;i<5;i++) lantern(i*6-15,3.28,12.3,1.68);
    shorePine(-23.1,3.28,5,6.8,-1);
    shorePine(28.3,3.28,2.1,5.2,1);
    shorePine(-8.1,3.28,10.2,5.2,1);
  } else {
    cape(0,0,13.52,9.25,0,2.71);
    grove(-3,2.71,-1.84,6.7,4.94,19,8.71);
    grove(7,2.71,-1.04,2.9,2.12,9,6.11);
    house(2.76,2.71,2.69,-0.33,5.31,4.13,1);
    lantern(-1.55,2.71,5.2,1.75);
    shorePine(-5.25,2.71,3.31,4.86,-1);
  }

  const group = new THREE.Group();
  group.name = 'Coast / ' + kind;
  const mesh = new THREE.BufferGeometry();
  mesh.setAttribute('position', new THREE.Float32BufferAttribute(vertices,3));
  mesh.setAttribute('color', new THREE.Float32BufferAttribute(colors,3));
  group.add(new THREE.Mesh(mesh,stone));
  for(const [pos,uv,tints,mat] of [[leaves,maps,shades,foliage],[panes,paneUV,paneColor,windows]]){
    const cards=new THREE.BufferGeometry();
    cards.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
    cards.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
    cards.setAttribute('color',new THREE.Float32BufferAttribute(tints,3));
    group.add(new THREE.Mesh(cards,mat));
  }
  const lamps = new THREE.BufferGeometry();
  lamps.setAttribute('position', new THREE.Float32BufferAttribute(lights,3));
  lamps.setAttribute('tint', new THREE.Float32BufferAttribute(lightColor,4));
  lamps.setAttribute('corner', new THREE.Float32BufferAttribute(offsets,4));
  lamps.computeBoundingSphere();
  lamps.boundingSphere.radius += 18;
  group.add(new THREE.Mesh(lamps, glow));
  return group;
}

export function createCoast(scene) {
  const stone = new THREE.MeshBasicMaterial({
    vertexColors:true, side:THREE.DoubleSide, toneMapped:false
  });
  // Dissolve into the fog before a far island leaves the repeating strip.
  // Screen-space dithering keeps depth testing intact at the waterline.
  stone.onBeforeCompile = shader => {
    shader.vertexShader = 'varying float haze;\n' + shader.vertexShader.replace(
      '#include <begin_vertex>',
      '#include <begin_vertex>\n haze=smoothstep(310.,440.,distance(cameraPosition,modelMatrix[3].xyz));'
    );
    shader.fragmentShader = 'varying float haze;\n' + shader.fragmentShader.replace(
      '#include <fog_fragment>',
      '#include <fog_fragment>\n if (haze > 0. && fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.00584)))) < haze) discard;'
    );
  };
  const glow = new THREE.ShaderMaterial({
    transparent:true, depthWrite:false, blending:THREE.AdditiveBlending, toneMapped:false,
    vertexShader: `
      attribute vec4 tint;
      attribute vec4 corner;
      varying vec2 uvLight;
      varying vec4 colour;
      void main(){
        vec4 p = modelViewMatrix * vec4(position,1.);
        float d=length(p.xyz);
        colour=vec4(tint.rgb,tint.a * exp(-d*d*.000018) * (1.-smoothstep(300.,405.,d)));
        uvLight=corner.xy;
        p.xy+=corner.xy*corner.z*length(modelMatrix[0].xyz);
        p.z+=corner.w*length(modelMatrix[0].xyz);
        gl_Position=projectionMatrix*p;
      }`,
    fragmentShader: `
      varying vec2 uvLight;
      varying vec4 colour;
      void main(){
        float a=max(0.,1.-length(uvLight));
        gl_FragColor=vec4(colour.rgb,colour.a*a*a*a);
        #include <colorspace_fragment>
      }`
  });
  const foliage=new THREE.MeshBasicMaterial({
    vertexColors:true,side:THREE.DoubleSide,map:foliageAtlas(),alphaTest:.39,alphaToCoverage:true
  });
  const windows=new THREE.MeshBasicMaterial({vertexColors:true,side:THREE.DoubleSide,map:windowAtlas()});
  foliage.onBeforeCompile=windows.onBeforeCompile=stone.onBeforeCompile;
  // Weathered slate, wet slate fragments and granular paint. Local coordinates
  // keep this shader locked to each surface as the train passes.
  const fade=stone.onBeforeCompile;
  stone.onBeforeCompile=shader=>{
    fade(shader);
    shader.vertexShader='varying vec3 local;\n'+shader.vertexShader.replace(
      '#include <begin_vertex>','#include <begin_vertex>\n local=position;');
    shader.fragmentShader=`
      varying vec3 local;
      float grit(vec2 p){
        vec3 s=fract(vec3(p.xyx)*vec3(.1031,.1173,.0973));
        s+=dot(s,s.yzx+33.33);return fract((s.x+s.y)*s.z);
      }
      float stoneNoise(vec2 p){
        vec2 i=floor(p),w=smoothstep(0.,1.,fract(p));
        return mix(mix(grit(i),grit(i+vec2(1,0)),w.x),mix(grit(i+vec2(0,1)),grit(i+1.),w.x),w.y);
      }`+shader.fragmentShader.replace('#include <color_fragment>',`
        #include <color_fragment>
        vec2 q=local.xy+vec2(.46,.78)*local.z;
        float r=stoneNoise(q*1.4)+.68*stoneNoise(q*6.2)+.33*stoneNoise(q*18.);
        float shore=1.-smoothstep(2.5,4.,local.y);
        diffuseColor.rgb*=1.+(.18+.53*shore)*(r-1.);
        diffuseColor.rgb*=.57+.43*smoothstep(.04,.74,local.y);
      `);
  };
  const beacon=makeIsland('beacon',871,stone,glow,foliage,windows);
  const inn=makeIsland('inn',842,stone,glow,foliage,windows);
  const cottage=makeIsland('cottage',201,stone,glow,foliage,windows);
  const strip = [
    [beacon, -103, -78, 0.51, 1],
    [cottage, 315, -144, -0.71, 0.87],
    [inn, 735, -113, 0.28, 1],
    [cottage.clone(), -530, -102, 0.26, 1.14],
    [inn.clone(), 129, 171, Math.PI-0.34, 0.87],
    [cottage.clone(), -301, 184, Math.PI+0.54, 1],
    [beacon.clone(), -665, 185, Math.PI+0.37, 0.93],
    [cottage.clone(), 565, 193, Math.PI-0.75, 1.24]
  ];
  for (const [obj, ,z,rot,scale] of strip) {
    obj.position.z=z;
    obj.rotation.y=rot;
    obj.scale.setScalar(scale);
    scene.add(obj);
  }
  // Two quieter, overlapping headlands. The strip repeats by exactly one
  // noise period and drifts in parallax behind the islands.
  const banks=[];
  for(let k=0;k<2;k++){
    const verts=[],tints=[];
    const rgb=hex=>new THREE.Color(hex).toArray();
    const sea=rgb(k?0x14283c:0x1b344b),crest=rgb(k?0x0e2032:0x203c56);
    const hash=i=>{const v=sin(i*45.617)*1955.33;return v-Math.floor(v);};
    function skyline(x){
      const t=x*tau/1024;
      const ridge=sin(3*t+.62+k*3)+.68*sin(7*t+2.16)+.38*sin(13*t+.31)+.18*sin(26*t+1.42)+.07*sin(87*t+1.);
      return (ridge+.17)*(k?4.3:6.8)+.25*hash(Math.round(x));
    }
    for(let i=0;i<1024;i++){
      const h=skyline(i),v=skyline(i+1);
      if(h<0&&v<0)continue;
      for(const u of [0,1,2,0,2,3]){
        const x=i+(u===1||u===2?1:0);
        verts.push(x,u<2?-.42:(x===i?h:v),0);
        tints.push(...(u<2?sea:crest));
      }
      if(h>1.4&&hash(i+184)> .74 && sin(.089*i)>-.24){
        const y=.42+hash(i+12)*Math.min(h*.64,3.2);
        const c=rgb(hash(i+8)>.65?0xbaa281:0x766657);
        for(const [dx,dy] of [[0,0],[.39,0],[.39,.22],[0,0],[.39,.22],[0,.22]]){
          verts.push(i+dx,y+dy,.19);tints.push(...c);
        }
      }
    }
    const geo=new THREE.BufferGeometry();
    geo.setAttribute('position',new THREE.Float32BufferAttribute(verts,3));
    geo.setAttribute('color',new THREE.Float32BufferAttribute(tints,3));
    const land=new THREE.MeshBasicMaterial({vertexColors:true,fog:false,side:THREE.DoubleSide});
    const bank=new THREE.Group();
    for(let j=-2;j<=1;j++){
      const mesh=new THREE.Mesh(geo,land);
      mesh.position.set(1024*j,0,k?-346:-457);
      bank.add(mesh);
    }
    banks.push(bank);scene.add(bank);
  }
  function update(time,distance) {
    for(let i=0;i<2;i++)banks[i].position.x=-((distance*(i?.71:.48))%1024);
    for (const [obj, origin] of strip) {
      const x = origin-distance;
      obj.position.x = x - 1560*Math.floor(x/1560 + 0.5);
      obj.visible = Math.abs(obj.position.x) < 620;
    }
  }
  update(0,0);
  return {update};
}
