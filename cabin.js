import * as T from './vendor/three.module.js';

const tau = Math.PI*2, {cos,sin,exp,pow} = Math;
const bell = x => exp(-x*x);

// Pigment, paper fibres and glaze are evaluated in object space. Keep the
// high-frequency work anchored to the surface as the camera moves past it.
const pigment = `
  float hash21(vec2 p){
    vec3 q=fract(vec3(p.xyx)*vec3(.1031,.11369,.13787));
    q+=dot(q,q.yzx+19.19);
    return fract((q.x+q.y)*q.z);
  }
  float grain(vec2 p){
    vec2 q=floor(p),d=fract(p); d=d*d*(3.-2.*d);
    return mix(mix(hash21(q),hash21(q+vec2(1,0)),d.x),
               mix(hash21(q+vec2(0,1)),hash21(q+1.),d.x),d.y);
  }
  float soft(float d){return exp(-d*d);}
  float band(float x,float r){
    float aa=max(.000001,.68*fwidth(x));
    return 1.-smoothstep(r-aa,r+aa,abs(x));
  }
  float tooth(vec2 p){
    return (grain(p)-.5)*(1.-smoothstep(.5,2.,max(fwidth(p.x),fwidth(p.y))));
  }
`;

// A seated passenger's view. Coordinates are in metres. Most light is cast
// by the blue window and a dim reading lamp above the right-hand seat.
export function createCabin(scene) {
  const g=new T.Group();scene.add(g);
  g.position.set(4.1,8.33,-1.46);
  const vertices=[],colors=[],index=[],color=new T.Color();
  const pos=new T.Vector3(), place=new T.Matrix4();
  const t={value:0};
  function painted(geometry,fragment,x=0,y=0,z=0,angle=0){
    const mat=new T.ShaderMaterial({
      side:T.DoubleSide,uniforms:{t},
      vertexShader:`
        varying vec3 p,n,eye;
        void main(){
          p=position; n=normal;
          eye=-(modelViewMatrix[3].xyz*mat3(modelViewMatrix));
          gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
        }`,
      fragmentShader:`
        varying vec3 p,n,eye; uniform float t;
        ${pigment}
        void main(){
          vec3 c=vec3(0.);
          ${fragment}
          gl_FragColor=vec4(pow(clamp(c,0.,1.),vec3(2.2)),1.);
          #include <colorspace_fragment>
        }`
    });
    const mesh=new T.Mesh(geometry,mat);
    mesh.position.set(x,y,z);mesh.rotation.y=angle;g.add(mesh);
    return mesh;
  }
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
    box(0,y-k*.024,.082,2,.0016,.002,(x,h)=>{
      const f=.35+.41*bell((x-.367)/.125)+.29*bell((x+.26)/.19);
      return [90+162*f,56+147*f,31+83*f];
    },0,0,0,34);
    box(0,y-k*.017,.095,2,.0023,.001,0x2a1822);
    box(0,y-k*.014,.095,2,.0012,.001,0x875339);
    for(const x of [-.602,-.03,.602]){
      disk(x,y,.0947,.0043,0x291c1b);
      disk(x,y,.0952,.0036,0x956138);
      box(x,y,.0956,.006,.001,.0004,0x452727,0,0,x*3+.56);
    }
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
    for(const s of [-1,1]){
      disk(lampX+.020*s,.476,.102,.0032,0xbf8c4f);
      box(lampX+.020*s,.476,.1023,.0048,.0008,.0002,0x653e29,0,0,.4*s);
    }
    const crook=new T.CatmullRomCurve3([
      new T.Vector3(lampX,.476,.101),new T.Vector3(lampX,.476,.15),
      new T.Vector3(lampX,.469,lampZ-.006),new T.Vector3(lampX,.455,lampZ),
      new T.Vector3(lampX,.415,lampZ)]);
    surface(new T.TubeGeometry(crook,22,.0067,16),0,0,0,metal);
    const ring=(y,r,h,shade=metal,r2=r)=>tube(lampX,y,lampZ,r,h,shade,r2);
    ring(.424,.012,.006);ring(.414,.014,.014,metal,.019);
    ring(.405,.026,.005);ring(.401,.035,.005);
    const shell=new T.CylinderGeometry(.034,.064,.071,192,14,true);
    const wall=shell.attributes.position;
    for(let i=0;i<wall.count;i++){
      const x=wall.getX(i),z=wall.getZ(i),y=wall.getY(i);
      const f=1+.043*cos(43*y)+.016*cos(Math.atan2(x,z)*24);
      wall.setXYZ(i,x*f,y,z*f);
    }
    painted(shell,`
      float a=atan(p.x,p.z),wave=cos(a*24.),v=p.y/.071+.5;
      float depth=.61+.18*wave+.15*cos(a+.7);
      float core=soft((v-.34)/.51);
      float amber=soft((v-.3)/.4)*soft((a+.38)/.86);
      float fleck=tooth(vec2(a*87.,v*102.));
      c=vec3(.623,.308,.144)+vec3(.45,.55,.34)*depth*core;
      c+=vec3(.155,.131,.089)*amber+.054*fleck;
      c+=vec3(.09,.048,.025)*smoothstep(.61,.97,cos(a*24.+.8));
      c*=.77+.23*smoothstep(0.,.09,min(v,1.-v));
      float filigree=band(v-.153-.038*cos(12.*a),.009);
      c*=1.-.38*filigree-.34*band(v-.07,.011);
    `,lampX,.364,lampZ);
    ring(.331,.063,.003,0x956032,.065);
    ring(.327,.0655,.005,metal,.066);
    ring(.3245,.065,.0015,0xc4864d);
    ring(.3235,.059,.0016,0xedc685);
    ring(.322,.051,.002,0xf6cf97,.049);
    ring(.321,.057,.0017,metal,.055);
    painted(new T.CircleGeometry(.052,76),`
      float f=length(p.xy)/.052;
      c=mix(vec3(1.,.927,.69),vec3(.98,.648,.307),f*f);
      c*=1.-.16*band(f-.882,.018);
      c+=.019*tooth(p.xy*1625.);
    `,lampX,.3199,lampZ).rotation.x=Math.PI/2;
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
  // The book, cup and ticket each make two shadows: a fine contact edge and
  // a broad penumbra. Reflection from the window skims the walnut varnish.
  const ticketX=.155,ticketZ=.254,ticketYaw=.165;
  painted(new T.PlaneGeometry(2.14,.309),`
    vec2 q=vec2(p.x,.206-p.y);
    float x=q.x,z=q.y;
    float warp=.005*grain(q*vec2(8.,34.))+.002*grain(q*vec2(15.,51.))+.003*sin(5.*x+53.*z);
    float v=z+warp;
    float pores=tooth(vec2(x*77.,v*1280.));
    float ribbon=grain(vec2(x*4.,v*218.))-.5;
    float rings=tooth(vec2(x*16.,v*635.));
    float burl=grain(q*vec2(7.,69.))-.5;
    float fibers=tooth(vec2(x*165.+v*17.,v*573.));
    float wood=1.+.115*ribbon+.09*rings+.095*pores+.16*burl+.087*fibers+.018*sin(1300.*v+5.*x);
    wood+=.047*tooth(q*vec2(470.,730.));
    float spot=soft((x-.369)/.307)*soft((z-.177)/.245);
    float reflection=soft((x-.352)/.096)*soft((z-.193)/.17);
    float window=soft((x+.10)/.435)*soft((z-.132)/.119);
    float glaze=(.55+.34*ribbon+.21*pores)*soft((z-.16)/.26);
    c=vec3(.196,.099,.084)*(.63+.37*soft(x/.65));
    c+=vec3(.437,.251,.099)*spot;
    c*=wood;
    c+=glaze*(vec3(.202,.169,.108)*reflection+vec3(.096,.237,.422)*window);
    c+=vec3(.088,.05,.021)*soft((x-.377)/.17)*soft((z-.094)/.009);
    c+=vec3(.31,.19,.077)*smoothstep(.29,.55,pores+.24*rings)*reflection;
    vec2 k=q-vec2(.414,.191);
    float rim=length(k);
    vec2 penumbra=(k-vec2(.018,.019))/vec2(.101,.106);
    float shade=1.-.51*(1.-smoothstep(.68,1.36,length(penumbra)));
    shade*=1.-.62*(1.-smoothstep(.075,.099,rim));
    shade*=1.-.44*soft((rim-.084)/.006);
    vec2 a=q-vec2(-.423,.195);
    a=mat2(.994,-.109,.109,.994)*a;
    shade*=1.-.76*(1.-smoothstep(-.005,.032,max(abs(a.x)-.126,abs(a.y)-.078)));
    vec2 h=mat2(.9864,.16425,-.16425,.9864)*(q-vec2(.154,.255));
    float paper=max(abs(h.x)-.080,abs(h.y)-.041);
    shade*=1.-.44*(1.-smoothstep(-.002,.003+.006*smoothstep(.027,.079,h.x),paper));
    shade*=.68+.32*smoothstep(.05,.108,z);
    c*=shade;
    c+=vec3(.037,.027,.044);
    c+=vec3(.12,.07,.034)*soft((z-.352)/.00085)*(.25+spot);
  `,0,-.4375,.206).rotation.x=-Math.PI/2;

  // A gently curled, punched ticket. The original stamp artwork is drawn
  // once, then mipmapped so its fine print is quiet in the wide shots.
  function ticket(){
    const paper=document.createElement('canvas');paper.width=1024;paper.height=512;
    const pen=paper.getContext('2d');
    const ink='#4b332a',red='#a13f23',cream='#efd9ab';
    pen.fillStyle=cream;pen.fillRect(0,0,1024,512);
    let seed=329;
    const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
    for(let i=0;i<31000;i++){
      pen.fillStyle=i%2?'#5f301319':'#fff5ce3d';
      pen.fillRect(rand()*1024,rand()*512,1+rand()*4,1+rand()*2);
    }
    function txt(s,x,y,size,fill=ink,font='serif'){
      pen.fillStyle=fill;pen.font='bold '+size+'px '+font;pen.fillText(s,x,y);
    }
    function line(x,y,x2,y2,w=3,fill=ink){
      pen.strokeStyle=fill;pen.lineWidth=w;pen.beginPath();pen.moveTo(x,y);pen.lineTo(x2,y2);pen.stroke();
    }
    pen.strokeStyle=ink;pen.lineWidth=5;pen.strokeRect(21,21,982,470);
    pen.lineWidth=2;pen.strokeRect(29,29,966,454);
    pen.fillStyle='#355253';pen.fillRect(31,31,962,79);
    txt('夜 潮 鉄 道',59,87,48,cream);
    txt('N I G H T    T I D E     E X P R E S S',372,83,24,cream);
    txt('汐 見',88,255,104);txt('月 浦',477,255,104);
    txt('SHIOMI',138,301,30);txt('TSUKIURA',509,301,30);
    line(327,213,422,213,8);line(422,213,396,192,7);line(422,213,396,234,7);
    line(61,337,737,337);txt('23:18',77,435,75);txt('03 号車',294,426,47);txt('08 A',592,429,58);
    pen.setLineDash([10,9]);line(785,31,785,483,4);pen.setLineDash([]);
    txt('乗車券',817,88,43,cream);
    txt('08A',823,259,75);txt('N°  0716',812,449,39,red);
    pen.save();pen.translate(679,344);pen.rotate(-.24);
    pen.globalAlpha=.72;
    for(const r of [92,81]){pen.beginPath();pen.arc(0,0,r,0,tau);pen.lineWidth=r===92?6:2;pen.strokeStyle=red;pen.stroke();}
    line(-78,25,78,25,3,red);line(-78,-25,78,-25,3,red);
    txt('07. 16',-54,14,39,red);txt('検 札',-34,62,28,red);txt('夜 潮',-34,-37,28,red);
    pen.restore();
    const shade=pen.createLinearGradient(0,0,986,134);
    shade.addColorStop(0,'#3445639f');shade.addColorStop(.5,'#41251b5c');
    shade.addColorStop(.82,'#4425163a');shade.addColorStop(.95,'#562a1220');shade.addColorStop(1,'#653b2539');
    pen.fillStyle=shade;pen.fillRect(0,0,1024,512);
    pen.globalCompositeOperation='destination-out';
    for(const y of [0,512]){pen.beginPath();pen.arc(785,y,22,0,tau);pen.fill();}
    pen.beginPath();pen.arc(1024,332,35,0,tau);pen.fill();
    for(let j=0;j<30;j++){pen.beginPath();pen.arc(0,17*j,5,0,tau);pen.fill();}
    const texture=new T.CanvasTexture(paper);
    texture.colorSpace=T.SRGBColorSpace;texture.anisotropy=4;
    const geo=new T.PlaneGeometry(.16,.082,40,12);
    const attr=geo.attributes.position;
    for(let i=0;i<attr.count;i++){
      const u=attr.getX(i)/.16+.5,v=attr.getY(i)/.082+.5;
      const rise=.007*pow(Math.max(0,(u-.73)/.27),2.4)*(.41+.59*v)+.002*(1-u)*v*v;
      attr.setZ(i,rise+.0004*sin(u*7)*sin(v*3));
    }
    const stub=new T.Mesh(geo,new T.MeshBasicMaterial({map:texture,alphaTest:.48,side:T.DoubleSide,fog:false}));
    stub.rotation.order='YXZ';stub.rotation.set(-Math.PI/2,ticketYaw,0);
    stub.position.set(ticketX,-.4367,ticketZ);g.add(stub);
  }
  ticket();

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
    for(const y of [-.207,-.227])for(let j=0;j<29;j++){
      box((.742+j*.0085)*s,y,.2095,.0038,.00072,.0006,0xb78252);
    }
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
      for(let j=0;j<4;j++)tube(ex,-.309-j*.003-k*.019,.221,.0068+j*.00074,.0009,0xc78a52);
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
  const linen=painted(new T.PlaneGeometry(.251,.156),`
    vec2 q=p.xy;
    float l=soft((q.x-.059)/.171);
    float yarn=tooth(q*vec2(871.,137.))+tooth(q*vec2(122.,950.));
    c=mix(vec3(.044,.098,.142),vec3(.078,.281,.324),l);
    c+=vec3(.021,.058,.066)*yarn;
    c+=vec3(.082,.052,.013)*soft((q.x-.119)/.036);
    c*=.65+.35*smoothstep(.0,.006,min(.1255-abs(q.x),.078-abs(q.y)));
  `,-.393,-.3679,.193,.176);
  linen.rotation.order='YXZ';linen.rotation.x=-Math.PI/2;
  function tea(){
    place.makeRotationY(-.36).setPosition(cx,0,cz);
    // Wheel-thrown cup. Radius and elevation in cross-section.
    function turn(points,paint) {
      surface(new T.LatheGeometry(points.map(([r,y])=>new T.Vector2(r,y)),88),0,0,0,paint);
    }
    function honey(x,y,z){
      const f=.24+.58*bell((x+.027)/.027)+.37*bell((x-.045)/.014)+.28*bell((x+.023)/.004)+.11*sin(x*134+z*71);
      return [110+144*f,69+124*f,35+88*f];
    }
    const dish=[[0,-.437],[.084,-.437],[.09,-.434],[.092,-.429],[.09,-.426],[.079,-.427],
      [.067,-.429],[0,-.429]];
    painted(new T.LatheGeometry(dish.map(([r,y])=>new T.Vector2(r,y)),124),`
      float radius=length(p.xz), a=atan(p.x,p.z);
      float glint=soft((a+1.65)/.46)*soft((radius-.076)/.009);
      float light=.37+.25*sin(a+.34)+.17*sin(a*2.+.8);
      float shadows=smoothstep(.045,.071,radius);
      c=mix(vec3(.114,.067,.071),vec3(.38,.198,.14),shadows*(.66+light*.6));
      c+=vec3(.28,.127,.042)*glint+.033*tooth(p.xz*841.);
      c+=vec3(.18,.057,.013)*soft((radius-.085)/.0025);
      c+=vec3(.068,.101,.157)*soft((a+1.5)/.63)*shadows;
      c*=1.-.29*soft((radius-.052)/.010);
      c*=.56+.44*smoothstep(-.435,-.427,p.y);
    `,cx,0,cz,-.36);
    turn([[.09244,-.429],[.09045,-.4257],[.088,-.4256]],honey);
    turn([[.075,-.4275],[.074,-.42755]],honey);
    turn([[.070,-.42794],[.0696,-.42792]],honey);
    turn([[.048,-.429],[.0485,-.424],[.046,-.421]],(x,y,z)=>[15+7*sin(34*x),23+7*sin(34*x),29+9*sin(34*x)]);
    turn([[.0486,-.4245],[.0486,-.4237]],honey);
    // Fired indigo stoneware. Broad gradients establish the cobalt body,
    // then smaller runs of mineral colour break up its glossy edge.
    const stone=`
      vec3 N=normalize(n),V=normalize(eye-p);
      float a=atan(p.x,p.z),h=(p.y+.423)/.116;
      vec2 uv=vec2(a*.49,h);
      float pool=grain(uv*vec2(16.,4.));
      float speck=tooth(uv*vec2(120.,92.));
      float toothy=tooth(uv*vec2(245.,155.));
      float mottle=grain(uv*vec2(37.,27.))-.5;
      float throwing=sin(155.*h+sin(4.*a)*.6+pool);
      float streak=grain(vec2(a*39.,h*1.75));
      float drip=smoothstep(.87,.973,h+.075*pool+.049*streak);
      float rim=pow(1.-max(0.,dot(N,V)),3.);
      float softlight=.38+.62*smoothstep(-.10,.93,h);
      float sky=soft((a+.99+.012*throwing)/.43);
      float stripe=soft((a+.925+.016*throwing+.034*mottle)/.064);
      float lip=soft((a-.90)/.24);
      float glare=soft((a-.91+.026*mottle)/.046)*soft((h-.70)/.34);
      float poolLight=soft((a-.10)/.38)*soft((h-.93)/.165);
      c=mix(vec3(.033,.062,.099),vec3(.082,.244,.304),softlight);
      c+=vec3(.033,.073,.055)*(pool-.48)+vec3(.006,.013,.016)*throwing;
      c+=vec3(.061,.124,.133)*(mottle*.25+speck*.32+toothy*.33);
      c+=vec3(.071,.141,.13)*drip*(.38+streak);
      c+=vec3(.139,.303,.43)*sky*softlight*(.83+.42*mottle);
      c+=vec3(.282,.341,.401)*stripe*soft((h-.64)/.32)*(.58+speck*.33);
      c+=vec3(.24,.126,.057)*lip*softlight;
      c+=vec3(.42,.28,.094)*glare+vec3(.28,.142,.051)*poolLight;
      c+=vec3(.067,.095,.11)*rim;
      c+=vec3(.104,.096,.051)*smoothstep(.39,.51,speck+.18*toothy);
      c*=.56+.44*smoothstep(-.02,.22,h);
      c+=vec3(.123,.047,.016)*soft((h-.067)/.046);
      c*=1.-.53*soft((a-1.48)/.45)*soft((h-.8)/.31);
    `;
    const profile=[[.044,-.424],[.047,-.42],[.049,-.416],[.051,-.404],[.055,-.385],[.058,-.368],
      [.06,-.345],[.061,-.332],[.0617,-.32],[.062,-.313],[.062,-.307]];
    const body=new T.LatheGeometry(profile.map(([r,y])=>new T.Vector2(r,y)),144);
    painted(body,stone,cx,0,cz,-.36);
    turn([[.062,-.307],[.0616,-.305],[.0605,-.304],[.058,-.304],[.056,-.305],[.055,-.307]],
      (x,y,z)=>{
        let f=bell((x+.026)/.038)+.46*bell((x-.046)/.014);
        const shine=bell((y+.3043)/.00052)*(.46+.54*bell((x+.021)/.028));
        return [143+85*f+82*shine,98+86*f+84*shine,59+71*f+86*shine];
      });
    turn([[.055,-.307],[.054,-.313],[.054,-.323]],(x,y,z)=>{
      const f=bell((y+.306)/.009);
      return [65+75*f,39+55*f,29+39*f];
    });
    turn([[.0621,-.312],[.06194,-.316]],honey);
    turn([[.06198,-.318],[.06194,-.3195]],honey);
    turn([[.0503,-.411],[.0509,-.408]],honey);
    // Reflected window on amber tea. The contour at the wall curves up
    // into a meniscus. Lateral vibration distorts both reflected sources.
    const liquid=new T.LatheGeometry([[0,-.313],[.037,-.313],[.049,-.313],[.052,-.3128],
      [.053,-.3125],[.054,-.312],[.055,-.3116]].map(([r,y])=>new T.Vector2(r,y)),104);
    painted(liquid,`
      vec2 q=p.xz/.054;
      float r=length(q),a=atan(q.y,q.x);
      float ripple=sin(19.*r-t*4.1+.45*sin(3.*a))*smoothstep(.0,.32,r)
        +.69*sin(14.*q.x+7.*q.y-2.45*t)+.26*sin(q.y*54.-t*3.9);
      float wave=q.y+.032*ripple;
      float window=soft((wave+.532)/.22)*soft((q.x+.17)/.75);
      float amber=soft((wave+.401)/.43)*soft((q.x-.45)/.46);
      float line=soft((wave+.47-.062*q.x)/.031)*soft((q.x+.18)/.31);
      float edge=soft((r-.92)/.045);
      c=vec3(.108,.047,.053)+vec3(.077,.034,.013)*(1.-r);
      c+=vec3(.37,.156,.021)*amber+vec3(.18,.207,.248)*window;
      c+=vec3(.58,.52,.417)*line;
      c+=vec3(.62,.34,.099)*edge*(.48+.34*sin(a*3.1+ripple*.22));
      c+=vec3(.069,.044,.017)*ripple*window;
      c+=vec3(.83,.59,.28)*soft((wave+.341)/.056)*soft((q.x-.614)/.142);
      c*=1.-.61*smoothstep(.95,1.,r);
    `,cx,0,cz,-.36);
    for(let k=0;k<16;k++){
      const a=-1.83+.07*k+.07*sin(k*8),r=.047+.0024*cos(k*2.4);
      const x=r*sin(a),z=r*cos(a),s=.00046+.00083*pow(.5+.5*cos(k*5.21),2);
      surface(new T.SphereGeometry(s,10,6),x,-.313,z,(u,y,v)=>{
        const glint=bell((u/s+.4)/.33)*bell((v/s-.31)/.44);
        return [69+175*glint,34+155*glint,20+97*glint];
      });
    }
    const handle=new T.CatmullRomCurve3([
      new T.Vector3(.056,-.327,0),new T.Vector3(.085,-.329,0),new T.Vector3(.098,-.349,0),
      new T.Vector3(.089,-.376,0),new T.Vector3(.052,-.394,0)
    ]);
    painted(new T.TubeGeometry(handle,46,.0086,24),`
      vec3 N=normalize(n);
      float albedo=.5+.5*dot(N,normalize(vec3(.43,1.,.44)));
      float gleam=soft((dot(N,normalize(vec3(.21,1.,.4)))-.99)/.075);
      float cold=soft((dot(N,normalize(vec3(-.18,.63,-.8)))-.94)/.14);
      float speck=tooth(vec2((p.x+p.z*.4)*1340.,p.y*840.));
      c=mix(vec3(.016,.034,.067),vec3(.126,.295,.336),albedo);
      c+=vec3(.33,.147,.047)*pow(albedo,4.)+vec3(.47,.34,.17)*gleam+vec3(.17,.34,.51)*cold;
      c+=.044*speck;
      c*=.57+.43*smoothstep(.052,.077,p.x);
    `,cx,0,cz,-.36);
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

  // Three rising sheets with different depths and velocities. They twist in
  // the airflow, broaden and evaporate instead of repeating a sprite cycle.
  const mist=new T.BufferGeometry(), mistP=[],mistUV=[],mistI=[];
  for(let j=0;j<3;j++){
    const a=mistP.length/3;
    for(let i=0;i<=54;i++){
      for(const s of [-1,1]){
        mistP.push(s,i/54,j-1);
        mistUV.push(s,i/54);
      }
      const v=a+2*i;
      if(i<54)mistI.push(v,v+1,v+2,v+1,v+3,v+2);
    }
  }
  mist.setAttribute('position',new T.Float32BufferAttribute(mistP,3));
  mist.setAttribute('uv',new T.Float32BufferAttribute(mistUV,2));
  mist.setIndex(mistI);
  const steam=new T.Mesh(mist,new T.ShaderMaterial({
    transparent:true,depthWrite:false,uniforms:{t},side:T.DoubleSide,forceSinglePass:true,
    vertexShader:`
      varying vec3 p; uniform float t;
      void main(){
        float y=position.y,k=position.z;
        p=position;
        float curve=7.5*y-1.35*t+1.55*k;
        float curl=16.*y-2.91*t+3.1*k;
        float width=.012+.052*y;
        vec3 q=vec3(.016*k+(.002+.023*y)*sin(curve)+.007*y*cos(curl)+position.x*width,
          .237*y,
          .014*k+.013*y*sin(curl*.72)+position.x*width*.23*cos(curve));
        gl_Position=projectionMatrix*modelViewMatrix*vec4(q,1.);
      }`,
    fragmentShader:`
      varying vec3 p;uniform float t;
      ${pigment}
      void main(){
        float y=p.y,k=p.z;
        float flow=5.1*y-.85*t;
        float eddy=grain(vec2(p.x*.92+k*7.,flow));
        float filament=grain(vec2(p.x*3.4+eddy*3.+k,flow*2.4));
        float x=p.x+.48*(eddy-.5)+.28*(filament-.5);
        float density=.69*soft(x/.42)+.48*soft((x-.24)/.157);
        density*=.37+.92*eddy+.26*filament;
        float fade=smoothstep(.0,.092,y)*(1.-smoothstep(.11,.96,y))*(1.-smoothstep(.71,.98,abs(p.x)));
        vec3 c=mix(vec3(.99,.77,.59),vec3(.66,.81,1.),smoothstep(.13,.79,y));
        gl_FragColor=vec4(pow(c,vec3(2.2)),.163*fade*density);
        #include <colorspace_fragment>
      }`
  }));
  steam.position.set(cx,-.312,cz);steam.rotation.y=-.36;g.add(steam);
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
      ${pigment}
      void main(){
        vec3 n=normalize(N);
        float u=tex.x,v=tex.y;
        float cool=max(0.,dot(n,normalize(vec3(.83,.29,.50))));
        float warm=max(0.,dot(n,normalize(vec3(-.36,.17,.87))));
        float shade=1.-.36*exp(-pow(abs(v-.147)*19.,2.));
        float roll=soft((n.x-.45)/.23)*soft((v-.64)/.62);
        vec3 c=vec3(.059,.071,.139)+vec3(.103,.243,.338)*cool*cool*(1.-.76*u);
        c+=vec3(.12,.074,.068)*warm*warm*warm*exp(-pow(abs(v-.69)*1.78,2.));
        c+=vec3(.033,.042,.071)*roll;
        float warp=tooth(tex*vec2(420.,62.)),weft=tooth(tex*vec2(127.,582.));
        c*=1.+.19*warp+.123*weft+.083*tooth(tex*vec2(76.,35.));
        float spill=smoothstep(.15,.95,v)*exp(-3.*u)*max(0.,facing);
        c+=vec3(.35,.165,.06)*spill*(.23+warm*warm*warm);
        float hem=band(u-.004,.0037)+band(u-.031,.00145)+band(v-.019,.0015);
        float piping=clamp(hem+.71*band(u-.024,.0011),0.,1.);
        float shine=.32+.55*warm+.14*cool+.54*spill;
        c=mix(c,vec3(.71,.495,.284)*shine,piping);
        vec2 d=vec2((u-.0155)/.006,(fract(v*24.)-.5)*4.1);
        float stitch=1.-smoothstep(.48,1.,abs(d.x)+abs(d.y));
        c+=vec3(.23,.154,.078)*shine*stitch;
        c+=vec3(.041,.048,.058)*band(u-.045,.0023);
        c*=.76+.24*smoothstep(.0,.15,v);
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
