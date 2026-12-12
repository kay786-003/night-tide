import * as T from './vendor/three.module.js';

const tau = Math.PI*2, {cos,sin,exp,pow} = Math;
const bell = x => exp(-x*x);

// A seated passenger's view. Coordinates are in metres. Most light is cast
// by the blue window and a dim reading lamp above the right-hand seat.
export function createCabin(scene) {
  const g=new T.Group();scene.add(g);
  g.position.set(4.1,8.33,-1.46);
  const vertices=[],colors=[],index=[],color=new T.Color();
  const pos=new T.Vector3(), place=new T.Matrix4();
  // Bake the small surfaces and their gradients into a single static mesh.
  function surface(geo,x,y,z,shade,rx=0,ry=0,rz=0) {
    const base=vertices.length/3;
    const a=geo.attributes.position, normal=geo.attributes.normal;
    const rot=new T.Matrix4().makeRotationFromEuler(new T.Euler(rx,ry,rz));
    for(let i=0;i<a.count;i++){
      pos.fromBufferAttribute(a,i);
      const c=typeof shade==='function' ? shade(pos.x,pos.y,pos.z,normal,i) : shade;
      if (Array.isArray(c)) color.setRGB(c[0]/255,c[1]/255,c[2]/255,T.SRGBColorSpace);
      else color.set(c);
      colors.push(color.r,color.g,color.b);
      pos.applyMatrix4(rot);pos.x+=x;pos.y+=y;pos.z+=z;
      pos.applyMatrix4(place);
      vertices.push(pos.x,pos.y,pos.z);
    }
    if(geo.index) for(let i of geo.index.array) index.push(base+i);
    else for(let i=0;i<a.count;i++) index.push(base+i);
    geo.dispose();
  }
  const box=(x,y,z,w,h,d,c,rx=0,ry=0,rz=0,n=1)=>
    surface(new T.BoxGeometry(w,h,d,n),x,y,z,c,rx,ry,rz);
  const disk=(x,y,z,r,c,rx=0) => surface(new T.CircleGeometry(r,64),x,y,z,c,rx);
  const tube=(x,y,z,r,h,c,r2=r)=>surface(new T.CylinderGeometry(r,r2,h,80),x,y,z,c);
  const brass=(x,y,z,normal,i)=>{
    const f=normal.getY(i)*.35+normal.getX(i)*.16;
    return [148+f*134,104+f*122,61+f*100];
  };

  // Rebated walnut frame with pale brass beading and a dark rubber seal.
  for(let side of [-1,1]){
    box(side*1.62,0,0,1.4,2,.13,0x19141d);
    box(side*.92,0,.05,.062,1.2,.064,0x483039);
    box(side*.895,0,.088,.007,1.3,.004,brass);
    box(side*.889,0,.056,.008,1.32,.029,0x121b25);
  }
  for(let [y,k] of [[-.433,-1],[.473,1]]){
    box(0,y+k*.33,0,3,.66,.16,0x231720);
    box(0,y,.051,2.04,.04,.087,(x,h)=>{
      const f=bell((x-.11)/.55)*(.68-h*11*k);
      const spill=bell((x-.391)/(k>0?.15:.29))*(k>0?.74-h*14:.58+h*9);
      return [42+39*f+101*spill,27+24*f+55*spill,30+17*f+20*spill];
    },0,0,0,26);
    box(0,y-k*.022,.046,2,.006,.071,(x,h)=>{
      const f=bell((x+.2)/.31)*.33+bell((x-.41)/.45)*.26+bell((x-.391)/(k>0?.09:.19))*.56;
      return [87+156*f,63+131*f,47+76*f];
    },0,0,0,50);
    box(0,y-k*.03,.025,2,.01,.07,0x111a24);
    box(0,y-k*.036,.037,2,.003,.05,0x314653);
    box(0,y+k*.061,.087,2.32,.05,.018,0x37242b);
    box(0,y+k*.038,.106,2,.003,.003,0xbf8150);
  }

  // Articulated brass sconce with fluted opal glass. The shade, lip and
  // diffuser are separate surfaces so the lamp also reads from below.
  const lampX=.391,lampZ=.174;
  function readingLight(){
    const metal=(x,y,z,n,i)=>{
      const a=Math.atan2(n.getX(i),n.getZ(i));
      const rim=bell((a+.93)/.14)+.47*bell((a-.34)/.26);
      const f=.18+.49*Math.max(0,-n.getY(i))+.22*bell((a-.48)/.89)+.64*rim;
      return [55+180*f,34+145*f,25+94*f];
    };
    disk(lampX,.476,.099,.034,0x492722);
    disk(lampX,.476,.100,.030,0xad7443);
    disk(lampX,.476,.101,.026,0x402423);
    const crook=new T.CatmullRomCurve3([
      new T.Vector3(lampX,.476,.101),new T.Vector3(lampX,.476,.15),
      new T.Vector3(lampX,.469,lampZ-.006),new T.Vector3(lampX,.455,lampZ),
      new T.Vector3(lampX,.415,lampZ)]);
    surface(new T.TubeGeometry(crook,22,.0067,16),0,0,0,metal);
    const ring=(y,r,h,shade=metal,r2=r)=>tube(lampX,y,lampZ,r,h,shade,r2);
    ring(.424,.012,.006);ring(.414,.014,.014,metal,.019);
    ring(.405,.026,.005);ring(.401,.035,.005);
    const shell=new T.CylinderGeometry(.034,.064,.071,200,14,true);
    surface(shell,lampX,.364,lampZ,(x,y,z)=>{
      const a=Math.atan2(x,z),w=cos(a*32)*.5+.5;
      const k=bell((y+.008)/.034)*(.63+.19*bell((a+.4)/.91)+.18*w);
      const cut=1-.18*bell((y-.035)/.004)-.075*bell((y+.035)/.004);
      return [(165+k*93)*cut,(88+k*125)*cut,(44+k*97)*cut];
    });
    ring(.331,.063,.003,0x956032,.065);
    ring(.327,.0655,.005,metal,.066);
    ring(.3245,.065,.0015,0xc4864d);
    ring(.3235,.059,.0016,0xedc685);
    ring(.322,.051,.002,0xf6cf97,.049);
    // Soft forward scatter through the glass and haze around the bulb.
    const glow=new T.Mesh(new T.PlaneGeometry(.55,.55),new T.ShaderMaterial({
      transparent:true,blending:T.AdditiveBlending,depthWrite:false,
      vertexShader:`varying vec2 p;void main(){
        p=uv-.5;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
      fragmentShader:`varying vec2 p;void main(){
        float r=dot(p,p);
        float intensity=.185*exp(-62.*r)+.091*exp(-17.*r);
        gl_FragColor=vec4(1.,.52,.22,intensity*(1.-smoothstep(.12,.24,r)));
      }`
    }));
    glow.position.set(lampX,.338,lampZ+.075);g.add(glow);
  }
  readingLight();

  box(0,-.465,.202,2.15,.054,.322,0x261822);
  box(0,-.442,.356,2.14,.006,.008,brass);
  box(0,-.447,.362,2.14,.004,.005,0x63483b);
  const cx=.414,cz=.191;
  function wood(x,v) {
    const z=.206-v;
    const light=bell((x-lampX)/.304)*bell((z-lampZ)/.286);
    const gloss=bell((x-.37)/.099)*bell((z-.177)/.21);
    const cast=bell(((x-.397)/.072)**2)*bell(((z-.219)/.084)**2);
    const moon=bell((x+.19)/.46)*bell((z-.082)/.13);
    const grain=sin(z*815+1.1*sin(x*12+z*81)+cos(x*2.8-z*25)*2.7)*4+
        cos(z*381+sin(x*8.9)*1.78+cos(x*4.26+z*32))*4+sin(z*130+x*2)*3;
    const cupShadow=bell((x-cx+.024)/.12)*bell((z-cz-.009)/.088);
    const bookShadow=bell(((x+.402)/.16)**3)*bell(((z-.20)/.10)**3);
    const f=(1-.52*cast)*(1-.77*cupShadow)*(1-.75*bookShadow)*(.56+.44*bell(x/.68))*(1-.46*bell((z-.087)/.044));
    return [12+(51+grain+113*light+40*gloss+6*moon)*f,9+(29+grain*.61+68*light+31*gloss+29*moon)*f,
      15+(22+grain*.42+24*light+17*gloss+59*moon)*f];
  }
  surface(new T.PlaneGeometry(2.14,.309,132,126),0,-.4375,.206,wood,-Math.PI/2);

  // Fixed leather straps. Each of the four cords has a pivot under its stud.
  const curtains=[], pendants=[];
  for(const s of [-1,1]) {
    curtains.push(drape(g,s));
    const tie=(y,h,w,c)=>box(.93*s,y,.195,w,h,.026,c,0,0,0,18);
    tie(-.217,.045,.395,x=>{
      const f=bell((x*s+.134)/.067);
      return [49+76*f,31+36*f,29+13*f];
    });
    for(const y of [-.202,-.232])box(.93*s,y,.21,.395,.0021,.004,brass);
    const px=.759*s;
    disk(px,-.217,.212,.0162,0x5b3e32);
    disk(px,-.217,.213,.0134,0xc88848);
    disk(px,-.217,.214,.0106,0x372530);
    disk(px,-.217,.215,.0056,0xddaa65);
    for(let k=0;k<2;k++){
      const start=vertices.length;
      const ex=px-s*(.02-k*.027);
      const pts=[new T.Vector3(px,-.225,.214),new T.Vector3(px-s*(.017-k*.023),-.266,.22),
        new T.Vector3(ex,-.301-k*.019,.221)];
      const line=new T.CatmullRomCurve3(pts);
      surface(new T.TubeGeometry(line,12,.0018,6),0,0,0,brass);
      tube(ex,-.312-k*.019,.221,.004,.023,brass,.009);
      tube(ex,-.303-k*.019,.221,.005,.005,0xe1b874);
      pendants.push({start,end:vertices.length,px,length:.089+k*.019,angle:0,omega:0});
    }
  }

  function books(){
    for(let i=0;i<2;i++){
      // Hand-bound cloth, sewn sections, gilt panels and a loose silk ribbon.
      place.makeRotationY(i?.176:-.109).setPosition(-.428+i*.035,-.420+i*.035,.193);
      const cover=i?0x143b47:0x502632;
      const spine=i?0x163041:0x46202a;
      const line=i?0xc99955:0xad7948;
      box(0,0,0,.244,.025,.144,0x8a755e);
      for(let j=-3;j<=3;j++)box(0,j*.0033,0,.2445,.0007,.1446,0x544237);
      for(const s of [-1,1]){
        box(0,s*.0146,0,.251,.0047,.156,(x,y,z,n,k)=>{
          if(n.getY(k)<.85) return spine;
          const f=.46+.46*bell((x-.062)/.161)+.16*bell((x+.102)/.061);
          return i?[22+13*f,36+58*f,42+65*f]:[42+62*f,21+21*f,30+21*f];
        },0,0,0,24);
      }
      const spinegeo=new T.PlaneGeometry(.25,.0338,36,14);
      const p=spinegeo.attributes.position;
      for(let j=0;j<p.count;j++)p.setZ(j,.078+.0046*Math.sqrt(Math.max(0,1-(p.getY(j)/.017)**2)));
      surface(spinegeo,0,0,0,(x,y)=>{
        const f=bell((x-.058)/.138)*(.3+.82*bell((y-.008)/.006));
        return i?[16+15*f,26+32*f,39+27*f]:[47+47*f,22+18*f,30+12*f];
      });
      for(const side of [-1,1]) {
        for(const off of [.099,.105,.061]){
          box(off*side,0,.0823,.0015,.03,.0015,line);
        }
        box(.081*side,0,.083,.006,.006,.001,line,0,0,.785);
        for (const dy of [-1,1]){
          box(.081*side,.0085*dy,.0826,.033,.0009,.001,line);
          box(0,.0113*dy,.0821,.113,.001,.001,line);
        }
        for(let j=0;j<3;j++)box((.019+j*.014)*side,0,.083,.005-j*.001,.005-j*.001,.001,line,0,0,.785);
      }
      disk(0,0,.0837,.0079,line);
      disk(.003,.0019,.0841,.0067,spine);
      if(i){
        for (let j=0;j<2;j++){
          const w=.223+.011*j, d=.128+.011*j;
          for(const s of [-1,1]){
            box(s*w/2,.01735,0,.001,.0003,d,line);
            box(0,.01735,s*d/2,w,.0003,.001,line);
          }
        }
        disk(0,.01748,0,.0423,line,-Math.PI/2);
        disk(0,.01765,0,.0408,cover,-Math.PI/2);
        disk(-.002,.01792,0,.0256,line,-Math.PI/2);
        disk(.006,.0182,-.006,.0221,cover,-Math.PI/2);
        for (let k=0;k<20;k++){
          const a=k*tau/20;
          box(.051*sin(a),.01762,.051*cos(a),.0015,.0004,k%5===0?.017:.006,line,0,a);
        }
        for(const s of [-1,1])for(let j=0;j<3;j++) {
          box(s*(.068+j*.013),.01743,0,.005,.0004,.005,line,0,.785);
          for(let h of [-1,1])box(s*.088,.01743,h*.042,.025,.0004,.0016,line);
        }
        const ribbon=new T.PlaneGeometry(.109,.017,30,1);
        const ribbonPoints=ribbon.attributes.position;
        for(let k=0;k<ribbonPoints.count;k++){
          const u=ribbonPoints.getX(k)/.109+.5;
          ribbonPoints.setXYZ(k,.114+.089*u,-.048*(1-cos(Math.PI*u))*.5,
            ribbonPoints.getY(k)+.015*sin(u*1.6));
        }
        surface(ribbon,0,0,0,x=>[143+38*cos((x-.12)*69),53+9*cos(x*62),38]);
      }
    }
    place.identity();
  }
  books();
  function tea(){
    place.makeRotationY(-.36).setPosition(cx,0,cz);
    // Wheel-thrown cup. Radius and elevation in cross-section.
    function turn(points,paint) {
      surface(new T.LatheGeometry(points.map(([r,y])=>new T.Vector2(r,y)),88),0,0,0,paint);
    }
    function honey(x,y,z){
      const f=.36+.56*bell((x+.027)/.027)+.26*bell((x-.045)/.014);
      return [110+144*f,69+124*f,35+88*f];
    }
    turn([[0,-.437],[.084,-.437],[.09,-.434],[.092,-.429],[.09,-.426],[.079,-.427],
      [.067,-.429],[0,-.429]],(x,y,z)=>{
        let f=bell((y+.426)/.005)*(.68+.28*sin(26*x+11*z))*(1-.63*bell(x/.045));
        return [34+81*f,21+41*f,25+21*f];
      });
    turn([[.0918,-.429],[.0899,-.4258],[.088,-.426]],honey);
    tube(0,-.4255,0,.047,.008,0x12212b);
    const glaze=(x,y,z)=>{
      const r=Math.atan2(x,z);
      const light=bell((r+.91)/.604);
      const reflection=.67*bell((r+.989)/.175)+.33*bell((r+.689)/.072);
      const edge=bell((r-1.37)/.32);
      const f=bell((y+.319)/.096);
      const g=bell((y+.339)/.041);
      const spec=bell((r-.16)/.42)*bell((y+.307)/.016)+.63*bell((r-1.26)/.09)*g;
      return [8+34*f+19*f*light+52*g*reflection+86*edge*f+122*spec,
        18+47*f+44*f*light+80*g*reflection+46*edge*f+78*spec,
        26+50*f+65*f*light+103*g*reflection+15*edge*f+31*spec];
    };
    turn([[.044,-.424],[.047,-.42],[.049,-.416],[.051,-.404],[.055,-.385],[.058,-.368],
      [.06,-.345],[.061,-.332],[.0617,-.32],[.062,-.313],[.062,-.307]],glaze);
    turn([[.062,-.307],[.0616,-.305],[.0605,-.304],[.058,-.304],[.056,-.305],[.055,-.307]],
      (x,y,z)=>{
        let f=bell((x+.026)/.038)+.46*bell((x-.046)/.014);
        return [162+85*f,133+84*f,92+71*f];
      });
    turn([[.055,-.307],[.054,-.313],[.054,-.323]],(x,y,z)=>{
      const f=bell((y+.306)/.009);
      return [65+75*f,39+55*f,29+39*f];
    });
    turn([[.0621,-.312],[.06194,-.316]],honey);
    turn([[.06198,-.318],[.06194,-.3195]],honey);
    turn([[.0503,-.411],[.0509,-.408]],honey);
    // The meniscus and a reflected streak of sky.
    turn([[0,-.313],[.018,-.313],[.035,-.313],[.05,-.313],[.053,-.3126],[.055,-.3118]],
      (x,y,z)=>{
        const reflected=bell((x+.019)/.019)*bell((z+.033)/.009);
        const edge=bell((z+.053)/.021);
        return [31+32*reflected+38*edge,18+58*reflected+24*edge,21+75*reflected+18*edge];
      });
    for(let j=0;j<3;j++)box(-.016+j*.006,-.31272,-.034+j*.004,.019-.004*j,.0004,.0018,0xb5b3a1,0,.065);
    const handle=new T.CatmullRomCurve3([
      new T.Vector3(.056,-.327,0),new T.Vector3(.085,-.329,0),new T.Vector3(.098,-.349,0),
      new T.Vector3(.089,-.376,0),new T.Vector3(.052,-.394,0)
    ]);
    surface(new T.TubeGeometry(handle,40,.0086,16),0,0,0,(x,y,z,n,i)=>{
      const f=Math.max(0,n.getY(i)*.61+n.getZ(i)*.24+n.getX(i)*.24+.21);
      const shine=bell((f-1)/.101);
      return [16+102*f+79*shine,33+77*f+53*shine,44+56*f+15*shine];
    });
    // The same crescent and star as on the train's nose. Only the gold
    // sliver is modelled, leaving the underlying glaze visible.
    const moon=new T.Shape();
    moon.absarc(0,0,.014,1.677,6.171,false);
    moon.absarc(.006,.006,.0127,-.637,2.208,true);
    surface(new T.ShapeGeometry(moon),0,-.362,.0595,honey,-.116);
    const star=new T.Shape();
    for(let i=0;i<=8;i++){
      const a=i*Math.PI/4,r=i%2===0?.006:.0022;
      if(i===0)star.moveTo(0,r);else star.lineTo(r*.77*sin(a),r*cos(a));
    }
    surface(new T.ShapeGeometry(star),.006,-.357,.0601,0xf4cf8b,-.116);
    place.identity();
  }
  tea();

  const staticGeo=new T.BufferGeometry();
  staticGeo.setAttribute('position',new T.Float32BufferAttribute(vertices,3));
  staticGeo.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  staticGeo.setIndex(index);
  const cabin=new T.Mesh(staticGeo,new T.MeshBasicMaterial({vertexColors:true,side:T.DoubleSide,fog:false}));
  g.add(cabin);

  // Thin tendrils drift upward and dissolve, without any sprites spawning.
  const t={value:0};
  const steam=new T.Mesh(new T.PlaneGeometry(.17,.213),new T.ShaderMaterial({
    transparent:true,depthWrite:false,uniforms:{t},
    vertexShader:`varying vec2 p;
      void main(){
        p=uv;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader:`varying vec2 p;uniform float t;
      float swirl(float x,float y,float k){
        float curve=.09*sin(10.*y-1.12*t+k)+.048*sin(15.*y-.91*t+k*2.3);
        float w=.015+.13*y;
        float d=(x+curve*(.5+.82*y))/w;
        return exp(-d*d)*(.67+.26*sin(17.*y-t*1.42+k));
      }
      void main(){
        float y=p.y,x=p.x-.5;
        float a=swirl(x-.084,y,1.2)+swirl(x+.062,y,4.6)*.85+swirl(x,y,2.87)*.58;
        a*=smoothstep(.0,.11,y)*(1.-smoothstep(.15,.95,y));
        gl_FragColor=vec4(mix(vec3(.96,.71,.49),vec3(.7,.79,.92),smoothstep(.1,.83,y)),.197*a);
      }`
  }));
  steam.position.set(cx,-.206,cz);steam.rotation.y=-.36;g.add(steam);
  const points=staticGeo.attributes.position;
  points.setUsage(T.DynamicDrawUsage);
  let clock=NaN;
  g.userData.update=(time,speed=1,rain=0)=>{
    t.value=time;
    // No backlog on returning from a different camera. Warm the drapes
    // from their hanging shape with the breeze at the new journey time.
    if(!Number.isFinite(clock) || time-clock>.25 || time<clock-1e-6){
      clock=time-16*DT;
      for(const c of curtains)c.reset();
      for(const p of pendants)p.omega=p.angle=0;
    }
    if(time-clock<DT-1e-9)return;
    while(time-clock>=DT-1e-9){
      clock+=DT;
      const sway=(.29+.62*speed)*(.93*sin(1.49*clock)+.61*sin(.63*clock+.2)+.14*sin(5.1*clock));
      const breeze=.68+.28*speed+.32*rain;
      for(const c of curtains)c.step(clock,sway,breeze);
      for(const p of pendants){
        const a=sway+.36*breeze*sin(clock*2.31+3*p.px)+.08*speed*sin(clock*7.5);
        p.omega+=DT*((a*cos(p.angle)-9.81*sin(p.angle))/p.length-3.1*p.omega);
        p.angle+=DT*p.omega;
      }
    }
    for(const c of curtains)c.draw();
    for(const p of pendants){
      const c=cos(p.angle),s=sin(p.angle);
      for(let j=p.start;j<p.end;j+=3){
        const x=vertices[j]-p.px,y=vertices[j+1]+.225;
        points.array[j]=p.px+x*c-y*s;
        points.array[j+1]=-.225+x*s+y*c;
      }
    }
    points.clearUpdateRanges();
    points.addUpdateRange(pendants[0].start,pendants[3].end-pendants[0].start);
    points.needsUpdate=true;
  };
  g.visible=false;return g;
}

// A fixed-step Verlet cloth over a pleated reference cut. Neighbour,
// diagonal and second-neighbour distance constraints resist stretching,
// shearing and bending. Each curtain has its own pinned top and waist.
const DT=1/60, NX=25, NY=27, TIE=5, STRIDE=NX+1;
function drape(group,side) {
  const count=STRIDE*(NY+1), rest=new Float32Array(count*3);
  const weight=new Float32Array(count), gustPhase=new Float32Array(count);
  const horizontal=new Float32Array(count),links=[];
  function pattern(out,i,u,v) {
    const y=-.405+v*(.188*NY/TIE);
    const pinch=bell((y+.217)/.288);
    const pleat=cos(31.42*u+.48*sin(12.3*u+1.66*v)+.41*v-.65+.09*side);
    const depth=pleat*(1-.59*pinch);
    out[i]=side*(.61+u*.56+.154*pinch-.076*v-.05*pinch*u);
    out[i+1]=y+.006*depth*(1-pinch);
    out[i+2]=.158+.039*depth;
  }
  function connect(a,b,stiffness) {
    const inv=weight[a]+weight[b];
    if(inv===0)return;
    a*=3;b*=3;
    const d=Math.hypot(rest[a]-rest[b],rest[a+1]-rest[b+1],rest[a+2]-rest[b+2]);
    links.push(a,b,d,stiffness*weight[a/3]/inv,stiffness*weight[b/3]/inv);
  }
  for(let row=0;row<=NY;row++)for(let col=0;col<=NX;col++) {
    const k=row*STRIDE+col,u=col/NX,v=row/NY;
    pattern(rest,3*k,u,v);
    weight[k]=Math.min(1,(NY-row)*.31,(Math.abs(row-TIE)*.226)**1.4);
    horizontal[k]=(1-.72*u)*weight[k];
    gustPhase[k]=side*.93+u*3.4+v*2.4;
    if(row)connect(k,k-STRIDE,.94);
    if(col)connect(k,k-1,.84);
    if(row&&col)connect(k,k-STRIDE-1,.43);
    if(row&&col<NX)connect(k,k-STRIDE+1,.43);
    if(row>=2)connect(k,k-STRIDE*2,.32);
    if(col>=2)connect(k,k-2,.21);
  }
  const constraints=new Float32Array(links);
  const p=rest.slice(),prev=rest.slice();
  function reset(){p.set(rest);prev.set(rest);}
  function step(time,sway,wind){
    const air=1.56*sin(.956*time+side*.94)+.57*sin(1.95*time-2.46*side);
    for(let k=0;k<count;k++){
      const w=weight[k];
      if(!w)continue;
      const i=k*3,x=p[i],y=p[i+1],z=p[i+2],phase=gustPhase[k];
      const gust=air+.89*sin(2.13*time-phase)+.35*sin(3.64*time+1.42*phase);
      const load=wind*horizontal[k];
      const ax=.81*sway*w+side*.79*gust*load-49*(x-rest[i]);
      const az=load*(.68*gust+.84*sin(1.17*time+phase))-55*(z-rest[i+2]);
      const ay=-9.81*w-470*(y-rest[i+1]);
      p[i]=x+.948*(x-prev[i])+DT*DT*ax;
      p[i+1]=y+.94*(y-prev[i+1])+DT*DT*ay;
      p[i+2]=z+.946*(z-prev[i+2])+DT*DT*az;
      prev[i]=x;prev[i+1]=y;prev[i+2]=z;
    }
    const l=constraints;
    for(let pass=0;pass<3;pass++) {
      for(let q=0;q<l.length;q+=5){
        const a=l[q],b=l[q+1],dx=p[b]-p[a],dy=p[b+1]-p[a+1],dz=p[b+2]-p[a+2];
        const f=1-l[q+2]/Math.sqrt(dx*dx+dy*dy+dz*dz+1e-14);
        const u=f*l[q+3],v=f*l[q+4];
        p[a]+=dx*u;p[a+1]+=dy*u;p[a+2]+=dz*u;
        p[b]-=dx*v;p[b+1]-=dy*v;p[b+2]-=dz*v;
      }
      // Window, sill, belt and pendant clearance. Limit elastic excursion
      // so sudden changes of speed cannot pull the seam through the strap.
      for(let k=0;k<count;k++) {
        const i=k*3,r=rest[i+1],w=weight[k];
        if(!w)continue;
        // A woven pleat retains a preferred bend. Relax the change in
        // curvature from the cut pattern, including along the free hem.
        for(let n=i;n<i+3;n++){
          const offset=p[n]-rest[n];
          let curvature=0;
          if(k>=STRIDE)curvature+=p[n-STRIDE*3]-rest[n-STRIDE*3]-offset;
          curvature+=p[n+STRIDE*3]-rest[n+STRIDE*3]-offset;
          if(k%STRIDE)curvature+=.56*(p[n-3]-rest[n-3]-offset);
          if(k%STRIDE<NX)curvature+=.56*(p[n+3]-rest[n+3]-offset);
          p[n]+=.034*curvature;
        }
        const swing=.055*w;
        p[i]=Math.max(rest[i]-swing,Math.min(rest[i]+swing,p[i]));
        p[i+1]=Math.max(-.426,r-.019*w,Math.min(r+.024*w,p[i+1]));
        const front=r<-.27?.200:r<-.148?.178:.245;
        p[i+2]=Math.max(.111,rest[i+2]-.052*w,Math.min(front,rest[i+2]+.054*w,p[i+2]));
      }
    }
  }

  // Interpolate displacement over a finer weave so there is no faceting
  // on the tight rolls of velvet, even when a fold catches a highlight.
  const cols=NX*4,rows=NY*2, geo=new T.PlaneGeometry(1,1,cols,rows);
  const pos=geo.attributes.position,base=new Float32Array(pos.array.length);
  const map=new Float32Array(pos.count*2);
  for(let j=0;j<pos.count;j++){
    const u=(j%(cols+1))/cols,row=rows-Math.floor(j/(cols+1)),v=row/rows;
    pattern(base,j*3,u,v);
    const x=Math.min(NX-1,Math.floor(u*NX));
    map.set([3*(x+STRIDE*row),u*NX-x],j*2);
  }
  pos.setUsage(T.DynamicDrawUsage);geo.attributes.normal.setUsage(T.DynamicDrawUsage);
  const delta=new Float32Array(p.length),tmp=new Float32Array(p.length);
  const d=STRIDE*3, refined=new Float32Array((rows+1)*d);
  function draw(){
    // Smooth the silhouette between simulation knots without moving
    // either pinned row. Preserve the original fine pleats underneath.
    for(let i=0;i<p.length;i++)tmp[i]=p[i]-rest[i];
    for(let i=0;i<p.length;i++){
      if(i<d || i>=p.length-d || Math.floor(i/d)===TIE)delta[i]=tmp[i];
      else if(i<2*d || i>=p.length-2*d)delta[i]=.25*(tmp[i-d]+2*tmp[i]+tmp[i+d]);
      else delta[i]=(tmp[i-2*d]+4*tmp[i-d]+6*tmp[i]+4*tmp[i+d]+tmp[i+2*d])/16;
    }
    // Catmull–Rom midpoint on each hanging strand, including the edging.
    for(let y=0;y<=NY;y++)for(let j=0;j<d;j++){
      const i=y*d+j,n=i+y*d;
      refined[n]=delta[i];
      if(y===NY)continue;
      const a=y===0?delta[i]:delta[i-d],b=y===NY-1?delta[i+d]:delta[i+2*d];
      refined[n+d]=(9*(delta[i]+delta[i+d])-a-b)/16;
    }
    for(let j=0;j<pos.count;j++){
      const k=map[j*2],f=map[j*2+1];
      for(let ax=0;ax<3;ax++) {
        const n=j*3+ax;
        pos.array[n]=base[n]+refined[k+ax]*(1-f)+refined[k+3+ax]*f;
      }
    }
    pos.needsUpdate=true;
    geo.computeVertexNormals();
  }
  draw();
  const fabric=new T.ShaderMaterial({
    side:T.DoubleSide,uniforms:{facing:{value:side}},
    vertexShader:`
      varying vec2 tex;
      varying vec3 N;
      uniform float facing;
      void main(){
        tex=uv;
        N=normal*vec3(1.,facing,facing);
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader:`
      uniform float facing;
      varying vec2 tex;
      varying vec3 N;
      void main(){
        vec3 n=normalize(N);
        float u=tex.x,v=tex.y;
        float cool=max(0.,dot(n,normalize(vec3(.83,.29,.50))));
        float warm=max(0.,dot(n,normalize(vec3(-.36,.17,.87))));
        float shade=1.-.36*exp(-pow(abs(v-.147)*19.,2.));
        vec3 c=vec3(.038,.054,.105)+vec3(.092,.24,.29)*cool*cool*(1.-.76*u);
        c+=vec3(.145,.092,.071)*warm*warm*warm*exp(-pow(abs(v-.69)*1.78,2.));
        float spill=smoothstep(.15,.95,v)*exp(-3.*u)*max(0.,facing);
        c+=vec3(.35,.165,.06)*spill*(.23+warm*warm*warm);
        float piping=1.-smoothstep(.006,.009,u)+1.-smoothstep(.0009,.003,abs(u-.023));
        float shine=.32+.55*warm+.14*cool+.54*spill;
        c=mix(c,vec3(.66,.455,.291)*shine,piping);
        gl_FragColor=vec4(pow(c*shade,vec3(2.2)),1.);
        #include <colorspace_fragment>
      }`
  });
  const mesh=new T.Mesh(geo,fabric);
  mesh.name=side<0?'Left curtain':'Right curtain';
  geo.computeBoundingSphere();geo.boundingSphere.radius+=.12;
  group.add(mesh);
  return {step,reset,draw};
}