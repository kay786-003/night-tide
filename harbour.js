import * as T from './vendor/three.module.js';

// A seafront in five districts. The windows are evaluated in building space,
// so even the mirror and the long-distance views use the same lit rooms.
export function buildHarbour(group,mobile=false) {
  let seed=16389;
  function rand(){seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;}
  const chunks=[], cycle=1760;
  const shader=new T.ShaderMaterial({
    side:T.DoubleSide,
    vertexShader:`
      attribute vec3 tint;
      attribute vec4 facade;
      varying vec4 room;
      varying vec3 dye,loc;
      varying float masonry;
      void main(){
        vec3 p=(modelMatrix*vec4(position,1.)).xyz;
        dye=tint; room=facade;loc=p;masonry=position.x;
        // Hide the seam well outside the harbour, behind the horizon haze.
        p.y=mix(p.y,-2.,smoothstep(570.,710.,abs(p.x)));
        gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
      }`,
    fragmentShader:`
      varying vec4 room;
      varying vec3 dye,loc;
      varying float masonry;
      float hash(vec2 p){
        vec3 q=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973));
        q+=dot(q,q.yzx+33.33);
        return fract((q.x+q.y)*q.z);
      }
      void main(){
        vec3 c=dye;
        vec2 w=room.xy;
        vec2 aa=clamp(fwidth(w)*.53,.012,1.);
        float d=length(cameraPosition-loc);
        if(room.z>.0){
          // Quantise the seed after interpolation so the hash cannot shimmer.
          float id=floor(room.z+.5);
          vec2 cell=floor(w)+id;
          vec2 r=fract(w);
          float floorTone=hash(vec2(cell.y,id));
          float suite=hash(vec2(floor(cell.x*.28),cell.y));
          float k=hash(cell);
          vec2 edge=vec2(room.w>.5?.438:.305,.216+room.w*.092);
          vec2 win=1.-smoothstep(edge-aa,edge+aa,abs(r-.5));
          float coverage=win.x*win.y;
          float open=step(.60,k*.46+suite*.28+floorTone*.26+room.w*.097);
          float glass=pow(.5+.5*sin(w.x*1.86+id+w.y*.211),3.);
          c*=.85+.16*floorTone+.11*glass;
          c+=vec3(.013,.039,.065)*coverage*(.23+glass);
          vec3 lamp=mix(vec3(.99,.52,.21),vec3(1.,.871,.623),floorTone);
          lamp=mix(lamp,vec3(.52,.81,.99),smoothstep(.39,.63,room.w*.58+suite*.34));
          float frame=smoothstep(.028-aa.x,.028+aa.x,abs(r.x-.5));
          float blind=.44+.56*smoothstep(.33,.65,r.y+k*.26);
          float direct=coverage*blind*(.53+.47*frame);
          c+=lamp*(direct+.047)*(.32+.53*suite)*open;
          c+=vec3(.018,.032,.043)*smoothstep(.60,.73,r.y)*(1.-smoothstep(.76,.92,r.y));
        }else{
          // Rain streaks and reflected water along quay walls and piers.
          float wash=.5+.5*sin(masonry*7.24+sin(masonry*19.)+loc.y*.13);
          c*=.882+.113*wash;
          c*=mix(.60,1.,smoothstep(.1,1.33,loc.y));
        }
        float m=smoothstep(45.,550.,d);
        float l=max(c.r,max(c.g,c.b));
        c=mix(c,vec3(.148,.264,.372),m*(.70-.38*smoothstep(.23,.45,l)));
        c=mix(c,vec3(.121,.219,.314),smoothstep(460.,727.,abs(loc.x)));
        gl_FragColor=vec4(pow(max(c,vec3(0.)),vec3(2.2)),1.);
        #include <colorspace_fragment>
      }`
  });
  // Soft points have angular falloff and stay attached to their fixtures.
  const elapsed={value:0};
  const lightMat=new T.ShaderMaterial({
    uniforms:{elapsed},
    transparent:true,depthWrite:false,blending:T.AdditiveBlending,
    vertexShader:`attribute vec3 tint; attribute float size; uniform float elapsed;
      varying vec3 light;
      void main(){
        vec3 pos=position;
        float dim=1.;
        if(size<0.){
          float dir=tint.b>.5?1.:-1.;
          pos.x=mod(pos.x+elapsed*dir*5.7+167.,334.)-167.;
          dim=1.-smoothstep(135.,164.,abs(pos.x));
        }
        if(size==4.5)dim=.62+.35*sin(elapsed*.31+atan(pos.y-23.,pos.x-41.)*3.);
        vec4 w=modelMatrix*vec4(pos,1.);
        vec4 p=viewMatrix*w;
        gl_Position=projectionMatrix*p;
        gl_PointSize=clamp(abs(size)*800./max(1.,-p.z),2.,87.);
        light=tint*dim*(1.-smoothstep(425.,652.,abs(w.x)))*(1.-smoothstep(200.,850.,-p.z));
      }`,
    fragmentShader:`varying vec3 light;
      void main(){
        float d=length(gl_PointCoord-.5)*2.;
        float k=max(0.,1.-d);
        float power=k*k*k*(.13+.76*exp(-69.*d*d));
        gl_FragColor=vec4(light*light,power);
        #include <colorspace_fragment>
      }`
  });
  const rgb=(c,k=1)=>[(c>>16)*k/255,((c>>8)&255)*k/255,(c&255)*k/255];
  const ink=0x091427,steel=0x233951,lit=0xf8c386,teal=0x89caca,red=0xdd5041;
  const tau=Math.PI*2;
  function district(origin,kind=0,z0=0) {
    const g=new T.Group();group.add(g);
    const pos=[],rgbv=[],rooms=[],idx=[],lp=[],lc=[],ls=[];
    function light(x,y,z,c=lit,s=4){
      lp.push(x,y,z);lc.push(...rgb(c));ls.push(s);
    }
    function quad(a,b,c,d,tone,top=tone,u=0,v=0,code=0,style=0){
      const j=pos.length/3;
      pos.push(...a,...b,...c,...d);
      rgbv.push(...tone,...tone,...top,...top);
      rooms.push(0,0,code,style,u,0,code,style,u,v,code,style,0,v,code,style);
      idx.push(j,j+1,j+2,j,j+2,j+3);
    }
    // y is the foot, only the three elevations visible from the sea are needed.
    function box(x,y,z,w,h,l,col,shade=1,style=-1){
      const a=x-w/2,b=x+w/2,c=z+l/2,d=z-l/2,e=y+h;
      const windowed=style>=0,scale=windowed?.61+rand()*.26:0;
      const code=windowed?1+Math.floor(rand()*75):0;
      const rows=Math.max(1,Math.round(h/2.36));
      quad([a,y,c],[b,y,c],[b,e,c],[a,e,c],rgb(col,shade),rgb(col),Math.max(1,Math.round(w*scale)),rows,code,style);
      for(const s of [-1,1]){
        const t=x+s*w/2;
        const k=s===1?.73:.55;
        quad([t,y,d],[t,y,c],[t,e,c],[t,e,d],rgb(col,k*shade),rgb(col,k),Math.max(1,Math.round(l*scale)),rows,code,style);
      }
      quad([a,e,d],[b,e,d],[b,e,c],[a,e,c],rgb(col,1.21));
      if(y>1&&!windowed)quad([a,y,d],[b,y,d],[b,y,c],[a,y,c],rgb(col,.36));
    }
    function rod(x,y,X,Y,z,width,c,shade=1){
      const f=width*.5/(Math.hypot(X-x,Y-y)||1),a=(Y-y)*f,b=(x-X)*f;
      quad([x-a,y-b,z],[x+a,y+b,z],[X+a,Y+b,z],[X-a,Y-b,z],rgb(c,shade),rgb(c));
    }
    function tower(x,y,z,w,h,l,col,style){
      box(x,y,z,w,h,l,col,.48,style);
      const roof=y+h;
      if(h>18){
        box(x,roof,z,w*.78,1.65,l*.81,0x132237);
        box(x+.08*w,roof+1.65,z,w*.52,1.5,l*.6,0x1e3048);
        box(x,roof-.5,z,w+.17,.5,l+.25,0x0c192a);
        if(style>.48){
          for(const s of [-1,1])
            box(x+s*w*.45,y,z+l/2,.35,h,.38,0x3d5c70,.26);
          box(x,roof-.61,z+l/2,w,.16,.24,style>.7?teal:lit);
          if(style>.79)for(let q=0;q<6;q++)
            rod(x+w*(q/5-.5),y,x+w*(q/5-.5),roof,z+l*.5+.179,.43,0x355679,.43);
        }
        if(h>35){
          const dx=x+w*.19;
          rod(dx,roof+3,dx,roof+6.4,z,.24,steel);
          light(dx,roof+6.4,z,red,5.4);
        }
      }
    }
    function skyline(){
      for(let j=mobile?1:0;j<3;j++){
        const z=[-377,-302,-233][j];
        let a=-176;
        while(a<164){
          const w=Math.min(174-a,9+rand()*14), x=a+w*.5;
          const profile=.5+.5*Math.cos((x+origin)*.025-.12);
          const h=6+(1.5-j*.43)*(6+25*rand())*(.62+profile*.7);
          tower(x,0,z+rand()*26,w,h,10+rand()*19,[0x243956,0x1a2d4c,0x203450,0x233f52,0x17283b][Math.floor(rand()*5)],rand());
          a+=w+1+rand()*2.7;
        }
      }
      // Stepped shoreline hotels, rooftop beacons and vertical edge lighting.
      const tx=origin===-352?-14:origin===0?-123:origin===352?-76:103;
      const height=origin===0?37:origin===-352?56:48;
      for(let j=0;j<3;j++){
        const y=[0,height,height+9][j],w=24-j*6,h=j===0?height:j===1?9:6;
        const z=-253;
        box(tx,y,z,w,h,w,0x274761,.6,.94);
        box(tx,y+h-.45,z,w+.17,.45,w+.17,0x547487);
        for(const s of [-1,1]){
          rod(tx+s*w*.47,y,tx+s*w*.47,y+h,z+w*.5+.28,.23,0xaccfe3,.57);
          light(tx+s*w*.46,y+h,z+w*.5,lit,4);
        }
      }
      rod(tx,height+15,tx,height+24,-253,.36,steel);
      light(tx,height+24,-253,red,8);
      // Sea wall, piers, and warm storefronts below the office blocks.
      box(0,-1,-205,352,2.4,41,0x16273b,.32);
      for(let a=-172;a<176;a+=22){
        const h=3.6+rand()*7;
        tower(a,1.4,-200+rand()*5,18+rand()*3,h,12,rand()>.5?0x253848:0x253149,rand()*.71);
        box(a,1.4,-187,17,.36,1.5,0x69503b);
        for(let i=0;i<2;i++){
          const x=a+i*11;
          box(x,-.5,-184,.86,2,.91,0x344152);
          rod(x,1.4,x,3.42,-184,.113,steel);
          light(x,3.49,-184,rand()>.88?teal:lit,3+rand()*2);
        }
      }
    }
    function landmark(x,z) {
      // Tapered observation tower with illuminated trusses and two galleries.
      const xs=[10,5.1,3.6,1.5,1.1],ys=[0,19,34,52,67];
      for(let i=0;i<4;i++){
        const a=xs[i],b=xs[i+1],y=ys[i],Y=ys[i+1],col=i%2?0xffc688:0xdf6640;
        for(const s of [-1,1]){
          rod(x+a*s,y,x+b*s,Y,z,.78,col,.59);
          rod(x+a*s*.72,y,x+b*s*.72,Y,z-.3,.46,0x832c2f);
          for(let j=0;j<4;j++){
            const w=a+(b-a)*j/4,W=w+(b-a)/4,t=y+(Y-y)*j/4;
            rod(x+w*s,t,x-W*s,t+(Y-y)/4,z-.4,.19,col,.46);
          }
        }
      }
      for(const [y,w] of [[32,15],[52,8],[66,5]]){
        box(x,y,z,w,2.8,w*.68,0x88342c,.36,.38);
        box(x,y+2.81,z,w+.18,.44,w*.7,0xffbe7c);
        for(const s of [-1,1])light(x+s*w*.38,y+3.3,z+w*.36,lit,7);
      }
      for(let i=0;i<6;i++)rod(x,69+i*3,x,72+i*3,z,1.29-.17*i,i%2?0xf2b684:0xc44743);
      light(x,87,z,red,8);
    }
    function bridge(){
      const z=-128,y=10.3;
      // Vermilion suspension bridge. Two cable planes, parabolic main span,
      // lattice girders and low approaches to the breakwaters.
      for(const s of [-1,1]){
        box(146*s,-.8,z,60,3.2,21,ink);
        for(let j=0;j<5;j++)box((125+j*10)*s,2.4,z-6,9,3+rand()*5,7,steel,.55,.14);
        for(const u of [46,81,117]){
          box(s*u,-1,z,3.1,10.1,7.5,steel,.46);
          box(s*u,-1,z,5.1,3.2,9.5,0x273548);
        }
        const x=s*46;
        for(const q of [-1,1]){
          const d=z+q*3.85;
          box(x,1.9,d,1.76,34.1,1.63,0xb74034,.36);
          box(x-.38,3,d+.834,.21,31,.06,0xf99557,.24);
          box(x,35,d,2.27,1.18,1.88,0xdf5b36);
          light(x,36.34,d,red,6);
          if(q===1)for(let j=0;j<3;j++)box(x,17+j*7,z,1.67,1.26,6.17,0xa83931,.56);
          for(const side of [-1,1]){
            rod(x+side*.8,3,x+side*.8,35,d+.84,.106,0xfa965b,.25);
            for(let t=0;t<9;t++)
              box(x+side*.48,4+t*3.51,d+.85,.62,.112,.12,0x792529);
          }
          box(x,13,d+.84,.24,20,.14,0x6f272b);
        }
        box(x,2.22,z,3.73,1.3,10.1,0x80332e);
        // Ramp down to the warehouses on the two approach islands.
        box(192*s,-1,z,32,3.4,21,ink);
        const edge=(x,y)=>[x*s,y,z+3.72];
        quad(edge(176,8.84),edge(206,1.16),edge(206,2.37),edge(176,10.27),rgb(0x4a232e),rgb(0xa13630));
        rod(s*176,10.27,s*206,2.37,z+3.76,.16,lit);
        for(let j=0;j<3;j++){
          box((138+j*17)*s,2.4,z,1.89,6.61,7,steel,.5);
          box((181+j*8)*s,2.4,z,1.89,5.5-2.01*j,7,steel,.5);
        }
      }
      box(0,8.85,z,351.98,1.45,7.39,0x822f30,.48);
      box(0,10.22,z,351.98,.18,7.48,0xf7aa69);
      for(const q of [-1,1]){
        const d=z+q*3.79;
        for(let span=-1;span<=1;span++){
          let last;
          for(let i=0;i<=30;i++){
            const u=i/30, x=span?span*(46+86*u):92*u-46;
            const h=span?10.8+24.7*(1-u)*(1-u):13.5+22*(u*2-1)**2;
            if(i){
              rod(...last,x,h,d,.295,0xe45d40);
              rod(x,y,x,h,d,.113,0xbc5141,.45);
            }
            if(i%3===0)light(x,h,d+.21,lit,2.47);
            last=[x,h];
          }
        }
      }
      box(0,8.96,z+3.74,351.98,.116,.14,0x50303b);
      for(let x=-175;x<175;x+=7){
        rod(x,10.37,x,11.89,z+3.54,.09,steel);
        light(x,11.89,z+3.54,lit,2.5);
        for(let j=0;j<2;j++){
          rod(x+j*3.5,9,x+j*3.5+1.75,10.18,z+3.77,.123,0xcd6244);
          rod(x+j*3.5+1.75,10.18,x+j*3.5+3.5,9,z+3.77,.123,0xcd6244);
        }
      }
      for(let i=0;i<27;i++){
        light(i*12.4+3.6*Math.cos(i*2.2),10.83,z+1.4,0xffdeb6,-3.4);
        light(i*12.4+4.6*Math.sin(i*1.5),10.83,z-1.4,0xf47345,-2.7);
      }
    }
    function crane(x,z){
      for(const s of [-1,1]){
        rod(x+s*5,1,x+s*2.3,16,z,1.2,0xab4c41,.39);
        rod(x+s*4,5,x-s*2.6,14,z+.05,.32,0x722f35);
      }
      box(x,15,z,9,2.6,4,0x9b4a41);
      box(x+2.47,17.6,z,3.25,2.4,3.5,0x813b31,.46,.33);
      rod(x-3,17,x,25,z,.6,0xb65139);
      rod(x,25,x+2,17,z,.5,0x913c37);
      rod(x-8,16,x+20,23,z,1.19,0xba573a);
      rod(x-8,17,x,25,z,.16,0x733740);
      rod(x,25,x+20,23,z,.16,0x733740);
      rod(x+18,22,x+18,12,z,.13,ink);
      light(x,25,z,red,4);light(x+20,23,z,lit,4);
    }
    function wheel(x,z){
      for(const s of [-1,1])rod(x+s*9,1,x,23,z,1.1,steel);
      for(let j=0;j<48;j++){
        const a=tau*j/48,b=tau*(j+1)/48;
        const X=x+19*Math.cos(a),Y=23+19*Math.sin(a);
        const fill=[0x83e0d9,0x889fe7,0xf59f86,0xf7ce8d][Math.floor(j/12)];
        rod(X,Y,x+19*Math.cos(b),23+19*Math.sin(b),z,.49,fill);
        rod(X,Y,x,23,z-.1,.116,0x486782,.6);
        rod(x+16*Math.cos(a),23+16*Math.sin(a),x+16*Math.cos(b),23+16*Math.sin(b),z,.16,0x587296);
        box(X,Y-1,z,1.07,1,1,0x273b4b,.26);
        box(X,Y-.66,z+.51,.82,.43,.04,fill,.45);
        light(X,Y,z+.7,fill,4.5);
      }
      light(x,23,z+.7,lit,9);
    }
    function ferry(){
      const z=0;
      box(0,-.52,z,14,1.45,4.61,0x152940);
      box(0,.89,z,14,.24,4.7,0xc0704f);
      box(0,.76,z,14,.087,4.69,0xccadb0);
      for(const s of [-1,1]){
        const X=s<0?-7.68:10;
        for(const q of [-1,1]){
          const u=2.31*q;
          quad([7*s,-.5,u],[7.54*s,-.5,0],[X,1.15,0],[7*s,1.15,u],rgb(ink),rgb(0x284465));
          quad([7*s,.93,u],[X-s*.3,.93,0],[X,1.15,0],[7*s,1.15,u],rgb(0x8a503c),rgb(0xd39c72));
        }
        quad([7*s,1.15,-2.31],[7*s,1.15,2.31],[X,1.15,0],[X,1.15,0],rgb(0xb26541));
      }
      box(-1,1.14,z,10.8,1.85,3.8,0x526273,.5,.11);
      box(-1,2.99,z,11.3,.17,4.13,0x7391a6);
      box(1.7,3.16,z,4.68,1.53,3.4,0x4a5a6a,.6,.7);
      box(1.7,4.69,z,5.2,.21,3.8,0x7894a8);
      for(let i=-5;i<=6;i++){
        rod(i,1.11,i,1.81,2.24,.06,0x7592a7);
        if(i<5)rod(i,1.14,i,2.91,1.97,.083,steel);
      }
      rod(-6.6,1.81,6.19,1.81,2.26,.079,0x8fa4b4);
      for(let j=0;j<4;j++){
        const x=j*3.18-5.24;
        for(let i=0;i<12;i++){
          const a=tau*i/12,b=tau*(i+1)/12;
          rod(x+.29*Math.cos(a),1+.29*Math.sin(a),x+.29*Math.cos(b),1+.29*Math.sin(b),2.4,.15,ink);
        }
      }
      box(-3.72,3.16,z,1.61,1.64,1.4,0xa94a3d);
      box(-3.72,4.48,z,1.7,.38,1.49,ink);
      box(-3.72,4.37,z,1.7,.11,1.49,0xaf9b7e);
      rod(-.4,4.89,-.4,7.3,z,.135,0x7693b1);
      rod(-1.19,6.5,.39,6.5,z,.095,0x6490a1);
      rod(.95,4.89,.95,6.3,z,.096,0x758698);
      rod(-.4,7,-6.54,3.11,z,.053,0x3b586b);
      rod(-.4,7,3.83,4.91,z,.053,0x3b586b);
      for(let i=-4;i<=4;i++)light(i*1.19-1,2.86,2.03,lit,1.2);
      light(-.4,7.3,z,lit,2.1);light(4.12,4.72,1.94,0x74e0bd,2.5);
      for(let i=1;i<8;i++)light(-.4-i*.74,7-i*.47,.1,lit,.92);
    }
    if(kind===1)ferry();
    else if(kind===2)bridge();
    else{
      skyline();
      if(origin===-352||origin===352)landmark(origin===352?-112:108,-207);
      if(origin===0||origin===704)wheel(41,-178);
      if(origin!==0){
        box(0,-1,-164,113,2.6,57,ink);
        for(let i=0;i<3;i++)crane(i*32-39,-149);
        for(let j=0;j<19;j++)for(let k=0;k<1+Math.floor(rand()*3);k++)
          box(-52+j*5.7,1.61+k*2.13,-142,5.55,2.09,3.2,[0x293953,0x58363c,0x1b404b][Math.floor(rand()*3)],.56);
      }
    }
    const geo=new T.BufferGeometry();
    geo.setAttribute('position',new T.Float32BufferAttribute(pos,3));
    geo.setAttribute('tint',new T.Float32BufferAttribute(rgbv,3));
    geo.setAttribute('facade',new T.Float32BufferAttribute(rooms,4));
    geo.setIndex(idx);
    g.add(new T.Mesh(geo,shader));
    const points=new T.BufferGeometry();
    points.setAttribute('position',new T.Float32BufferAttribute(lp,3));
    points.setAttribute('tint',new T.Float32BufferAttribute(lc,3));
    points.setAttribute('size',new T.Float32BufferAttribute(ls,1));
    g.add(new T.Points(points,lightMat));
    g.position.z=z0;chunks.push({g,origin,kind});
  }
  for(let i=-2;i<=2;i++)district(i*352);
  district(-85,2);district(707,2);
  for(let j=0;j<8;j++)district(8+j*220,1,-63-13*(j%4));
  function update(time,dist,speed,wind){
    elapsed.value=time;
    for(const {g,origin,kind} of chunks){
      const x=origin-dist+(kind===1?.57*time:0);
      g.position.x=x-cycle*Math.floor(x/cycle+.5);
      g.visible=Math.abs(g.position.x)<(kind===1?724:887);
      if(kind===1){
        g.position.y=.063*Math.sin(.91*time+origin);
        g.rotation.z=.008*Math.cos(.72*time+origin);
      }
    }
  }
  update(0,0,1,1);
  return update;
}
