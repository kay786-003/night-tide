import * as THREE from './vendor/three.module.js';

// Metres. The railhead is at 6 m. Track moves beneath the train so world
// coordinates remain small even after hours of running.
const SPAN = 42, CONTACT = 11.38;
const add = (a, b, k = 1) => [a[0] + k*b[0], a[1] + k*b[1], a[2] + k*b[2]];
const cross = (a, b) => [a[1]*b[2]-a[2]*b[1], a[2]*b[0]-a[0]*b[2], a[0]*b[1]-a[1]*b[0]];
const norm = a => a.map(n => n / Math.hypot(...a));
const colors = new Map();
function rgb(hex) {
    if (Array.isArray(hex)) return hex;
    if (!colors.has(hex)) colors.set(hex, new THREE.Color(hex).toArray());
    return colors.get(hex);
}

// Baking all the opaque shapes into indexed, vertex-coloured batches keeps
// the train, deck and repeated spans to three draw calls, plus a light pass.
class Batch {
    constructor(uv = false) {
        this.pos = []; this.color = []; this.faces = []; this.uv = uv ? [] : null;
        this.offset = 0; this.sx = 1; this.sz = 1;
    }
    vertex([x,y,z], color, u, v) {
        const i = this.pos.length / 3;
        this.pos.push(this.offset + this.sx*x, y, z*this.sz);
        this.color.push(...rgb(color));
        if (this.uv) this.uv.push(u,v);
        return i;
    }
    quad(a,b,c,d, low,high=low) {
        const i = this.vertex(a,low,0,0);
        this.vertex(b,low,1,0); this.vertex(c,high,1,1); this.vertex(d,high,0,1);
        this.faces.push(i,i+1,i+2,i,i+2,i+3);
    }
    rect(x,y,z,w,h,c,t=c,front=false) {
        const p = (r,s) => front ? [x,y+s*h,z+r*w] : [x+r*w,y+s*h,z];
        this.quad(p(-.5,-.5), p(.5,-.5), p(.5,.5), p(-.5,.5), c,t);
    }
    // XY or ZY oval / rounded rectangle.
    plate(x,y,z,w,h,r,c,t=c,front=false,n=3) {
        let first = this.pos.length / 3;
        for (let k=0;k<4;k++) {
            let a = (k===0 || k===3 ? 1 : -1)*(w*.5-r);
            let b = (k<2 ? 1 : -1)*(h*.5-r);
            for (let j=0;j<=n;j++) {
                const theta = (k+j/n)*Math.PI*.5;
                const s = a+r*Math.cos(theta), v = b+r*Math.sin(theta);
                const tone = c===t ? c : rgb(c).map((low,i) => low + (rgb(t)[i]-low)*(v/h + .5));
                const i = this.vertex(front ? [x,y+v,z+s] : [x+s,y+v,z], tone);
                if (i>first+1) this.faces.push(first, i-1, i);
            }
        }
    }
    box(x,y,z,w,h,d,c,top=c,end=c) {
        const a=x-w*.5,b=x+w*.5,l=z-d*.5,r=z+d*.5,u=y+h*.5,v=y-h*.5;
        this.quad([a,v,l],[b,v,l],[b,u,l],[a,u,l],c);
        this.quad([a,v,r],[b,v,r],[b,u,r],[a,u,r],c);
        this.quad([a,v,l],[a,v,r],[a,u,r],[a,u,l],end);
        this.quad([b,v,l],[b,v,r],[b,u,r],[b,u,l],end);
        this.quad([a,u,l],[b,u,l],[b,u,r],[a,u,r],top);
        this.quad([a,v,l],[b,v,l],[b,v,r],[a,v,r],c);
    }
    rod(a,b,w,c,top=c) {
        const v = norm(add(b,a,-1));
        const right = norm(cross(v, Math.abs(v[1])>.99 ? [1,0,0] : [0,1,0]));
        const up = cross(right,v);
        const p = i => add(add(a,right, i===0 || i===3 ? -w*.5 : w*.5),up,i<2 ? -w*.5 : w*.5);
        const delta = add(b,a,-1);
        for (let j=0;j<4;j++) {
            const u=p(j),v=p((j+1)%4);
            this.quad(u,add(u,delta),add(v,delta),v,j===2 ? top : c);
        }
    }
    // Turned lip of a wheel, lamp housing or rooftop vent.
    ring(x,y,z,r1,r2,depth,shade,glint,axis='z',n=20) {
        const point=(a,r,h)=>{
            const u=r*Math.cos(a),v=r*Math.sin(a);
            return axis==='z'?[x+u,y+v,z+h]:axis==='x'?[x+h,y+v,z+u]:[x+u,y+h,z+v];
        };
        const tint=a=>rgb(shade).map((c,i)=>c+(rgb(glint)[i]-c)*(.5+.5*Math.sin(a))**2);
        for(let i=0;i<n;i++){
            const a=i*Math.PI*2/n,b=(i+1)*Math.PI*2/n;
            this.quad(point(a,r1,0),point(a,r2,depth),point(b,r2,depth),point(b,r1,0),tint(a),tint(b));
        }
    }
    pipe(points,w,c,t) {
        for(let j=1;j<points.length;j++)this.rod(points[j-1],points[j],w,c,t);
    }
    geometry() {
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos,3));
        g.setAttribute('color', new THREE.Float32BufferAttribute(this.color,3));
        if (this.uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv,2));
        g.setIndex(this.faces);
        g.computeBoundingSphere();
        return g;
    }
}

// Soft, dark-edged falloff for the bloom quads. Alpha is evaluated in
// texture space so the same bloom works on the water's reflection pass.
function lightMap() {
    const n = 128, data = new Uint8Array(4*n*n);
    for (let i=0;i<n*n;i++) {
        let u = (i%n+.5)*2/n-1, v = (Math.floor(i/n)+.5)*2/n-1;
        const r = Math.hypot(u,v);
        data.set([255,255,255,Math.round(255*Math.max(0,1-r)**2.5)],4*i);
    }
    const t = new THREE.DataTexture(data,n,n);
    t.magFilter = THREE.LinearFilter;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.generateMipmaps = true; t.needsUpdate = true;
    return t;
}

// A single opaque pass for every pane. Each window is a shallow portal:
// the distant wall, the reading lamp, the seats and the shade move by
// different amounts as the camera passes. No coplanar glass layers.
class Glass extends Batch {
    constructor() {
        super(true);
        this.style=[];
        this.direction=[];
    }
    pane(b,x,y,z,w,h,exposure,temp,shade,seed,kind=0) {
        this.sx=b.sx;this.sz=b.sz;this.offset=b.offset;
        this.rect(x,y,z,w,h,0,0,kind>=2);
        for(let k=0;k<4;k++) {
            this.style.push(exposure,temp,shade,seed);
            this.direction.push(b.sx,b.sz,kind);
        }
    }
    mesh(weather) {
        const geom=this.geometry();
        geom.setAttribute('style',new THREE.Float32BufferAttribute(this.style,4));
        geom.setAttribute('orientation',new THREE.Float32BufferAttribute(this.direction,3));
        const material=new THREE.ShaderMaterial({
            uniforms:{...THREE.UniformsUtils.clone(THREE.UniformsLib.fog),...weather},
            side:THREE.DoubleSide, fog:true,
            vertexShader:`
                #include <fog_pars_vertex>
                attribute vec4 style;
                attribute vec3 orientation;
                varying vec2 pane;
                varying vec3 point,dir;
                varying vec4 room;
                void main(){
                    pane=uv;
                    point=(modelMatrix*vec4(position,1.)).xyz;
                    dir=orientation;
                    room=style;
                    vec4 mvPosition=viewMatrix*vec4(point,1.);
                    gl_Position=projectionMatrix*mvPosition;
                    #include <fog_vertex>
                }
            `,
            fragmentShader:glassShader
        });
        const mesh=new THREE.Mesh(geom,material);
        mesh.name='Compartment interiors';
        return mesh;
    }
}

// The reverse side of the harbour, as seen in the train. Bake the distant
// shore once, in a full circle, with a second image below its horizon for
// the water. A mip chain integrates the small lights in the wide shots.
function reflectedShore(){
    const sheet=document.createElement('canvas');
    sheet.width=3072;sheet.height=768;
    const ctx=sheet.getContext('2d',{alpha:false});
    let seed=1731;
    const rnd=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
    const pick=a=>a[Math.floor(rnd()*a.length)];
    const cols=['#ffba6c','#ffd899','#ff9960','#fff3bf','#c7e8ff','#8ed8ff','#ffe3a2'];
    const sky=ctx.createLinearGradient(0,0,0,768);
    for(const [at,col] of [[0,'#09122a'],[.44,'#284069'],[.71,'#52466a'],[.76,'#163956'],[1,'#08182c']])
        sky.addColorStop(at,col);
    ctx.fillStyle=sky;ctx.fillRect(0,0,3072,768);
    for(let layer=0;layer<2;layer++){
        for(let x=0;x<3072;){
            const w=69+Math.floor(190*rnd()),h=Math.floor((.31+.68*rnd())*(layer?232:529));
            const roof=559-h;
            const step=10+Math.floor(8*rnd()),floor=14+Math.floor(9*rnd());
            const glass=rnd(),key=pick(cols);
            ctx.globalAlpha=1;
            ctx.fillStyle=layer?'#0b192d':'#14213d';
            ctx.fillRect(x,roof,w,h+12);
            ctx.fillRect(x+w*.14,roof-8,w*.54,9);
            ctx.fillRect(x+w*.24,roof-31,2,31);
            ctx.fillStyle='#ca563d';ctx.fillRect(x+w*.24,roof-34,3,4);
            ctx.fillStyle=pick(['#274467','#295278','#653a4d','#33455c']);
            ctx.fillRect(x,roof,5,h);
            ctx.fillRect(x,roof,w,3);
            if(glass>.62){
                ctx.fillStyle='#5198c6';ctx.fillRect(x+w-6,roof,3,h*.84);
            }
            for(let y=roof+7;y<551;y+=floor){
                const open=.19+.51*rnd(),lamp=rnd()<.76?key:pick(cols);
                ctx.fillStyle='#243358';ctx.globalAlpha=.69;ctx.fillRect(x+4,y,w-8,2);
                for(let u=x+6;u<x+w-step;u+=step){
                    const lit=rnd()<open;
                    ctx.fillStyle=lit?lamp:'#274364';
                    ctx.globalAlpha=(.35+.65*rnd())*(layer?1:.83);
                    ctx.fillRect(u,y,step*(.48+.27*glass),floor*(.32+.23*rnd()));
                }
            }
            x+=w+Math.floor(5+24*rnd());
        }
    }
    for(let x=1;x<3072;x+=8+rnd()*23){
        const warm=pick(cols),width=3+6*rnd(),y=551-23*rnd();
        ctx.globalAlpha=1;ctx.fillStyle=warm;
        ctx.fillRect(x,y,width,5);
        ctx.globalAlpha=.2;ctx.fillRect(x-4,y-2,width+8,10);
        const drop=ctx.createLinearGradient(0,570,0,768);
        drop.addColorStop(0,warm);drop.addColorStop(1,'#10253f');
        ctx.fillStyle=drop;
        for(let f=570;f<768;f+=3){
            ctx.globalAlpha=.15+.38*rnd();
            ctx.fillRect(x+10*rnd()-5,f,width*(.4+rnd()*1.15),2.1);
        }
    }
    // Keep the numerical values perceptual. Both materials convert the
    // result to the colour space used by their own lighting model.
    const map=new THREE.CanvasTexture(sheet);
    map.wrapS=THREE.RepeatWrapping;
    map.minFilter=THREE.LinearMipmapLinearFilter;
    map.magFilter=THREE.LinearFilter;
    return map;
}

// Project reflected view rays onto a cylinder of radius 41 m. The horizon
// bends over the headlight surround, the cab corners and rolled rain gutter.
// The road of reflected light on the water is rougher than the windows.
const wetHarbour=`
    uniform sampler2D jetty;
    vec3 cityLight(vec3 p, vec3 eye, vec3 normal, float rough){
        vec3 ray=reflect(-eye,normal);
        float az=atan(ray.x,ray.z);
        float elevation=ray.y/max(.42,length(ray.xz));
        vec2 shore=vec2((travel+p.x)/256.+az*.15915494,
                         (.258+(p.y+40.74*elevation)/64.));
        vec2 flow=vec2(p.x+.81*p.z-(p.y-8.)*(.068+.097*speed),p.y+.137*time);
        vec2 streak=texture2D(film,flow*vec2(.086,.0041)).ga-.5;
        vec2 bend=texture2D(film,vec2(flow.x*.0036,p.y*.0059)).rg-.5;
        shore+=rough*vec2(.0068,.023)*bend+wet*vec2(.0014,.0031)*streak;
        float high=1.-smoothstep(.74,1.,shore.y);
        float low=smoothstep(-.17,.13,shore.y);
        vec2 uv=clamp(shore,vec2(-1.e4,.012),vec2(1.e4,.985));
        // Explicit gradients avoid an abrupt loss of detail as the cylinder
        // crosses its seam behind the train. Rain stretches each reflection.
        vec2 footprint=fwidth(uv);
        footprint.x=min(footprint.x,abs(1.-footprint.x));
        float lod=log2(max(1.,max(footprint.x*3072.,footprint.y*768.)));
        float base=max(lod,1.26+rough*1.51+wet*.27);
        vec3 detail=textureLod(jetty,uv,base).rgb;
        vec3 blurred=textureLod(jetty,uv,max(4.58,lod)).rgb;
        float spread=.009+.016*rough+.005*wet;
        vec3 column=textureLod(jetty,uv+vec2(.0007,spread),base+.71).rgb;
        column+=textureLod(jetty,uv-vec2(.0007,spread),base+.71).rgb;
        vec3 l=detail*.71+column*.145;
        vec3 lamps=max(l-.135,vec3(0.));
        vec3 shine=lamps*(1.28+wet*.39)+max(vec3(0.),blurred-.082)*.81;
        vec3 blue=vec3(.024,.079,.156)+blurred*.19;
        vec3 water=blue*vec3(.51,.62,.81)+column*vec3(.079,.071,.082);
        return mix(water,mix(blue+shine,blue,1.-high),low);
    }
`;

const glassShader=`
    #include <fog_pars_fragment>
    varying vec2 pane;
    varying vec3 point,dir;
    varying vec4 room;
    uniform float time,wet,speed,travel,route;
    uniform sampler2D film;
    ${wetHarbour}
    float blur;
    float stroke(float x,float w){
        return 1.-smoothstep(w-blur,w+blur,abs(x));
    }
    float pool(vec2 p,vec2 size){
        vec2 d=p*size;
        return exp(-dot(d,d));
    }
    float panel(vec2 d,vec2 halfSize,float radius) {
        vec2 p=abs(d)-halfSize+radius;
        float f=length(max(p,vec2(0.)))+min(max(p.x,p.y),0.)-radius;
        return 1.-smoothstep(-blur,blur,f);
    }
    // A miniature of the coast in an oak frame, on the compartment wall.
    // It sits well behind the lamps and moves independently in close-ups.
    vec3 printOnWall(vec3 c,vec2 q,vec3 tint,float id){
        float edge=panel(q,vec2(.159,.136),.006);
        float inset=panel(q,vec2(.147,.121),.002);
        float image=panel(q,vec2(.132,.102),.002);
        vec3 sky=mix(vec3(.89,.583,.305),vec3(.165,.253,.328),smoothstep(-.064,.105,q.y));
        float crest=.011*sin(q.x*59.+id)+.026*cos(q.x*27.);
        sky=mix(sky,vec3(.22,.237,.256),1.-smoothstep(-blur,blur,q.y-crest));
        sky=mix(sky,vec3(.147,.209,.228),1.-smoothstep(-blur,blur,q.y+.046+crest));
        sky+=vec3(.55,.371,.203)*pool(q-vec2(.052,.055),vec2(60.,45.));
        vec3 art=mix(tint*.27,tint*.82,inset);
        c*=1.-.36*panel(q+vec2(.009,.017),vec2(.161,.136),.008);
        return mix(c,mix(art,sky+.105*tint,image),edge*.9);
    }
    // Exposure, lamp temperature, blind height and layout are chosen per room.
    vec3 sleeper(vec2 ray,vec2 through) {
        vec2 wall=through-ray*vec2(.145,.202);
        vec2 lamp=through-ray*vec2(.066,.091);
        vec2 seat=through-ray*vec2(.031,.048);
        // Quantize after perspective interpolation to keep the layout
        // stable at grazing angles, including on the reflection camera.
        float id=floor(room.w+.5);
        float side=mod(id,2.);
        bool pendant=mod(id+1.,3.)>.4;
        bool lounge=mod(id,5.)<.5;
        float anchor=mix(.267,.698,side)+.049*sin(2.33*id);
        vec3 tungsten=mix(vec3(1.,.538,.218),vec3(1.,.811,.535),room.y);
        vec3 gold=mix(tungsten,vec3(1.,.952,.77),.54);
        vec3 umber=vec3(.18,.095,.109);
        vec3 c=umber*.48+tungsten*(.424+.316*smoothstep(.05,.84,wall.y));
        float alcove=pool(wall-vec2(anchor,.61),vec2(2.58,2.36));
        c+=tungsten*alcove*.222;
        // Wood partitions, a softly lit overhead rack, and recessed light.
        c*=.84+.16*smoothstep(.0,.2,min(wall.x,1.-wall.x));
        c*=1.-.46*stroke(wall.x-.91,.019)-.24*stroke(wall.x-.08,.008);
        c*=1.-.37*stroke(wall.y-.822,.014);
        c+=gold*.077*stroke(wall.y-.80,.008);
        float farSide=mix(.684,.318,side);
        vec2 art=wall-vec2(farSide,.536);
        if(mod(id,4.)<2.5)c=printOnWall(c,art,tungsten,id);
        else {
            // Linen privacy panels and a polished wall rail.
            c*=1.-.26*stroke(art.x-.122,.009)-.15*stroke(art.x+.122,.009);
            c+=gold*.106*stroke(art.x-.135,.004);
            c*=1.-.23*stroke(art.y+.105,.012);
        }
        c*=1.-.36*stroke(wall.y-.244,.025);
        c+=tungsten*.118*stroke(wall.y-.275,.007);
        float bounce=pool(wall-vec2(anchor,.178),vec2(4.,5.));
        c+=tungsten*.129*bounce;
        // Maps and bound volumes in the rack, above the far side.
        if(mod(id,3.)>1.5){
            vec2 bag=wall-vec2(.32,.73);
            c=mix(c,umber*1.13,panel(bag,vec2(.163,.071),.016));
            c+=tungsten*.267*stroke(abs(bag.x)-.097,.008)*stroke(bag.y,.069);
            c=mix(c,umber*.77,panel(bag+vec2(-.339,.019),vec2(.146,.048),.015));
            c=mix(c,umber*.81,stroke(bag.y+.088,.013)*stroke(bag.x-.145,.373));
        }
        float linear=pool(wall-vec2(.48,.838),vec2(2.6,6.35));
        c+=gold*linear*(pendant?.119:.344);
        c=mix(c,gold,panel(wall-vec2(.48,.86),vec2(.265,.019),.013)*(pendant?.38:1.));
        // Brass-stemmed linen shade. Light reaches the wall both above
        // and below the fitting, with a small hot core along the open rim.
        float glow=0.;
        if(pendant) {
            vec2 p=lamp-vec2(anchor,.62+sin(id*2.19)*.062);
            glow=pool(p,vec2(4.65,4.27));
            c+=tungsten*(.194*glow+.135*pool(p+vec2(0.,.176),vec2(6.,4.)));
            c=mix(c,umber,.78*stroke(p.x,.006)*smoothstep(.022,.092,p.y));
            float shade=panel(p,vec2(.089-.27*p.y,.079),.009);
            float pleats=.037*cos(192.*p.x/(1.-2.6*p.y+2.6*max(0.,p.y-.089)))*clamp(1.-blur*34.,0.,1.);
            vec3 linen=mix(tungsten,gold,.91-.23*sin(p.y*17.));
            c=mix(c,linen*(1.-.18*abs(p.x)*8.+pleats),shade);
            c+=gold*.18*stroke(p.y+.076,.009)*stroke(p.x,.105);
            c=mix(c,umber,.6*stroke(p.y-.079,.005)*stroke(p.x,.073));
            c+=gold*.3*panel(p-vec2(0.,-.086),vec2(.027,.013),.009);
        }
        // Foreground: upholstered seats, piping and linen headrest covers.
        float seatHeight=(lounge?.24:.327)+.073*cos(id*2.63);
        vec2 q=vec2(abs(seat.x-.5)-.347,seat.y-seatHeight+.249);
        q.x+=.034*q.y;
        float back=panel(q,vec2(lounge?.181:.151,.25),.055);
        vec3 velvet=mix(vec3(.093,.055,.105),vec3(.342,.174,.128),smoothstep(.025,.291,seat.y));
        velvet+=tungsten*.146*pool(q-vec2(-.11,.225),vec2(12.,12.));
        velvet=mix(velvet,tungsten*.69,panel(q-vec2(0.,.207),vec2(.094,.059),.016)*.79);
        velvet+=tungsten*.29*stroke(q.y-.243,.006);
        c=mix(c,velvet,back);
        if(lounge||mod(id,3.)>.5){
            vec2 table=seat-vec2(.5,.174);
            c=mix(c,umber,stroke(table.y,.019)*stroke(table.x,.244));
            c+=tungsten*.32*stroke(table.y-.021,.007)*stroke(table.x,.24);
            c=mix(c,umber,.65*stroke(table.x,.017)*step(table.y,0.));
            if(lounge) {
                vec2 vase=table-vec2(.058,.02);
                // Tiny sprig on the dining table.
                c=mix(c,umber,panel(vase-vec2(0.,.059),vec2(.029-.052*vase.y,.056),.011));
                for(int j=0;j<3;j++){
                    float f=float(j)-1.;
                    float u=vase.x-f*.42*(vase.y-.096);
                    c=mix(c,umber,.83*stroke(u,.0036)*stroke(vase.y-.161,.082));
                    c=mix(c,tungsten*.66,panel(vec2(u,vase.y-.253+.032*f*f),vec2(.021,.028),.016));
                }
            }else{
                c=mix(c,umber,panel(table-vec2(.072,.066),vec2(.046,.046),.012));
                c+=gold*.44*stroke(table.y-.111,.004)*stroke(table.x-.072,.049);
                c=mix(c,umber,.88*stroke(length((table-vec2(.123,.073))*vec2(1.,.92))-.023,.006));
            }
        }
        // Pleated drapes, half-drawn blackout shades and rail.
        float edge=min(through.x,1.-through.x);
        float width=.052+.037*cos(id*.86)+.068*pow(abs(through.y-.292)*1.4,2.);
        float roll=.5+.5*cos(edge*141.+through.y*1.89);
        vec3 fold=mix(umber*.68,tungsten*.49,roll);
        c=mix(c,fold,1.-smoothstep(width-blur,width+blur,edge));
        if(room.z>.02){
            float h=through.y+room.z-1.;
            float sheen=pool(vec2(through.x-.48,h),vec2(2.1,3.5));
            vec3 cloth=tungsten*(.31+.32*sheen+.053*glow)+umber*.62;
            c=mix(c,cloth,smoothstep(-blur,blur,h));
            c=mix(c,umber*.84,stroke(h,.011));
            c+=gold*.21*stroke(h+.013,.005);
            c=mix(c,umber,panel(vec2(through.x-.469,h+.026),vec2(.022,.021),.007));
        }
        // Local bounce and occlusion in the deep window reveal.
        c*=.66+.34*smoothstep(.002,.108,edge);
        c*=.43+.57*smoothstep(.01,.136,min(pane.y,1.-pane.y));
        c+=tungsten*.085*glow;
        c=clamp(c*vec3(1.1,1.017,.947),0.,1.)*(room.x*.82+.18);
        return c+vec3(.024,.048,.071)*(1.-room.x);
    }
    vec3 vestibule(vec2 ray,vec2 through) {
        vec2 p=through-ray*vec2(.117,.158);
        vec3 c=vec3(.13,.074,.056);
        c+=mix(vec3(.82,.397,.202),vec3(.869,.685,.474),room.y)*
            (.26+pool(p-vec2(.554,.667),vec2(1.985,2.4))*.81);
        c+=vec3(.23,.16,.085)*panel(p-vec2(.49,.805),vec2(.258,.032),.023);
        c*=1.-.6*stroke(p.x-.194,.026)-.26*stroke(p.y-.348,.022);
        c*=.57+.43*smoothstep(.02,.167,min(pane.y,1.-pane.y));
        return c*room.x*vec3(1.126,1.,.86)+vec3(.024,.04,.053);
    }
    // Refract the interior before drawing the window frame. The centre
    // transmits the room directly. The steep outer slope compresses and
    // inverts the detail just behind it, with two small opposing highlights.
    vec2 glassLens(float ratio,vec2 sight,out vec3 rim){
        rim=vec3(0.);
        vec2 cells=pane*vec2(ratio,1.)*18.6;
        float px=max(.006,max(fwidth(cells.x),fwidth(cells.y)));
        if(wet<=.002||px>=.34)return pane;
        vec2 id=floor(cells)+vec2(17.*floor(room.w+.5),37.*floor(dir.z+.5));
        vec4 seed=textureLod(film,(id+.5)/256.,0.);
        float r=.042+.147*seed.z*seed.z;
        vec2 p=(fract(cells)-.5+(seed.xy-.5)*.46)/r;
        p.x-=p.y*(.062*speed+.11*(seed.z-.5));
        p.y*=.77+.21*seed.y;
        p.x*=clamp(1.+.095*p.y,.78,1.25);
        float h=length(p),aa=px/r;
        float cover=1.-smoothstep(1.-.51*aa,1.+.51*aa,h);
        float resolved=1.-smoothstep(.48,1.64,aa);
        float strength=wet*resolved*cover*smoothstep(.24,.62,seed.w);
        vec2 axis=normalize(vec2(-.42+.49*sight.x,-.96+.39*sight.y));
        float incidence=dot(p,axis);
        float line=exp(-pow(abs(h-.77)/(.147+.38*aa),2.));
        float arc=line*smoothstep(.31,.84,incidence);
        vec2 delta=p+.57*axis;
        float glint=exp(-dot(delta,delta)/(.028+.16*aa*aa));
        rim=strength*vec3(line*smoothstep(.28,.88,-incidence),arc,glint);
        float bend=strength*(.53+.85*smoothstep(.13,.93,h));
        return clamp(pane-p*vec2(1./ratio,1.)*bend*(.011+.059*r),0.,1.);
    }
    void main() {
        float ratio=dir.z<.5?1.43:(dir.z>2.5?.579:.597);
        vec2 corners=abs(pane-.5)*vec2(ratio,1.)-vec2(ratio*.5-.066,.434);
        if(length(max(corners,vec2(0.)))>.066)discard;
        bool front=dir.z>1.5;
        vec3 eye=cameraPosition-point;
        vec3 view=front?vec3(eye.z*dir.y,eye.y,eye.x):vec3(eye.x*dir.x,eye.y,eye.z);
        vec2 ray=clamp(view.xy/max(.01,abs(view.z)),vec2(-2.3),vec2(2.3));
        blur=max(.0019,.64*max(fwidth(pane.x),fwidth(pane.y)));
        vec3 rim;
        vec2 through=glassLens(ratio,normalize(view).xy,rim);
        vec3 c=dir.z<.5?sleeper(ray,through):vestibule(ray,through);
        // Cool reflections move across each pane as the viewing angle
        // changes. Grazing rays see a stronger reflection of the sky.
        vec3 v=normalize(view);
        float fresnel=pow(1.-abs(v.z),3.);
        float x=point.x*.48+time*.033;
        float y=pane.y-v.y*.29;
        float sky=smoothstep(.24,.83,y+.09*sin(x));
        float cloud=.5+.5*sin(x*2.33+y*6.32+sin(x*1.6-y*7.));
        vec2 landscape=texture2D(film,vec2(.009*x,.015*y)).rg;
        float ridge=.376+.056*cos(x*2.73)+.138*(landscape.r-.5);
        float shore=smoothstep(ridge-.023,ridge+.037,y);
        vec3 blue=mix(vec3(.045,.084,.149),vec3(.177,.318,.424),sky);
        blue+=vec3(.076,.134,.197)*cloud*sky+vec3(.07,.123,.18)*shore;
        blue+=vec3(.06,.093,.11)*smoothstep(.35,.78,landscape.g)*sky;
        float sheen=pool(vec2(pane.x-.42-.34*y+.24*v.x,0.),vec2(11.,1.));
        blue+=vec3(.091,.139,.163)*sheen;
        c=mix(c,blue,.058+.278*fresnel+.497*(1.-room.x));
        float moving=sin(2.95*x+5.4*pane.y+v.x*7.);
        c+=vec3(.062,.089,.124)*sky*smoothstep(.75,1.,moving);
        c*=1.-.164*pool(vec2(pane.x-.47-.42*pane.y+.29*v.x,0.),vec2(24.,1.));
        if(dir.z>2.5) {
            // The far console and its hood inside the two cab windscreens.
            vec2 dash=through-ray*vec2(.138,.105);
            c*=1.-.69*panel(dash-vec2(.5,.074),vec2(.633,.145),.04);
            c+=vec3(.36,.43,.36)*stroke(dash.y-.211,.008)*stroke(dash.x-.46,.23);
            c+=vec3(1.,.614,.24)*pool(dash-vec2(.398,.171),vec2(32.,79.));
        }
        c+=vec3(.006,.024,.052)*sky;
        if(route==3.){
            vec3 n=front?vec3(dir.x,0.,0.):vec3(0.,0.,dir.y);
            // Slight pillow in the glazing, strongest along the seal.
            vec2 curve=(pane-.5)*vec2(.017,.023);
            n.y=curve.y;
            n+=front?vec3(0.,0.,curve.x*dir.y):vec3(curve.x*dir.x,0.,0.);
            vec3 city=cityLight(point,normalize(eye),normalize(n),.03);
            float darkness=1.-room.x;
            float gain=(.245+.22*darkness+.26*fresnel)*(.78+.29*wet);
            c*=1.-gain*.4;
            c+=city*gain*(1.-.46*c);
        }
        if(dir.z<.5){
            c=mix(c,vec3(.074,.068,.088)+c*.267,stroke(pane.x-.5,.009));
            c+=vec3(.14,.096,.068)*stroke(pane.x-.49,.003);
        }
        if(wet>.002){
            // Glass retains tiny beads and a few descending rivulets. The
            // trim, outside of the pane, has a different runoff direction.
            float u=front?point.z:point.x;
            float tilt=front?.024:.049+.072*speed;
            vec2 q=vec2(u-tilt*pane.y,pane.y+time*.073);
            float track=texture2D(film,q*vec2(.206,.018)).r;
            vec2 bead=texture2D(film,vec2(u,point.y)*.156+vec2(0.,time*.0008)).gb;
            float drops=smoothstep(.768,.981,bead.x)+.62*smoothstep(.808,.996,track);
            c*=1.+wet*drops*(bead.y-.52)*.13-rim.x*.21;
            vec3 transmitted=mix(vec3(.87,.93,1.),vec3(1.,.83,.61),room.x);
            c+=(1.-.53*c)*(.245*rim.y*transmitted+.205*rim.z*vec3(.9,.95,1.));
        }
        float bevel=.066-(length(max(corners,vec2(0.)))+min(max(corners.x,corners.y),0.));
        c*=.56+.44*smoothstep(.0,.039,bevel);
        c+=vec3(.16,.216,.28)*stroke(bevel-.016,.004)*(.24+.76*pane.x);
        gl_FragColor=vec4(pow(clamp(c,0.,1.),vec3(2.2)),1.);
        #include <colorspace_fragment>
        #include <fog_fragment>
    }
`;

function windowBay(b,g,x,index) {
    const blind=[0,.115,.32,0,.72,0,.076,0,.49,0,.163,.875,.105][index%13];
    const level=[.94,.79,.61,1.,.09,.82,.96,.70,.15,.81,.96,.59,.97,.86,.77,.91,.1,
        .81,.98,.64,.88,.87,.71,.08,.95,.84,.57,.96][index%28];
    const warmth=[.86,.22,.45,.61,.18,.85,.43,.27,.57,.65,.24][index%11];
    const y=8.52;
    b.plate(x,y,1.471,1.716,1.235,.12,0x577383,0x0b1b2c);
    b.plate(x,y,1.476,1.67,1.18,.11,0x091426,0x061019);
    b.rect(x,9.114,1.492,1.519,.023,0x071322,0x466476);
    b.rect(x,9.088,1.497,1.497,.017,0x030b16);
    for(const d of [-1,1]) {
        b.rect(x+d*.803,8.531,1.495,.012,.911,0x273c4d,0x4d6575);
        b.rect(x+d*.789,8.531,1.498,.011,.934,0x061020);
        b.rect(x+d*.63,7.926,1.494,.142,.023,0x10152a,0x3b5566);
    }
    b.glass.pane(b,x,y,1.49,1.554,1.079,level,warmth,blind,index);
    const gain=level*(1-blind*.46);
    const amber=(v)=>rgb(0xffba77).map(a=>a*v*gain*gain);
    b.rect(x,7.958,1.502,1.524,.031,0x20222a,amber(.45));
    if(gain>.15){
        // A faint bloom around the reading lights. Spill illuminates the
        // deep metal reveal, lower body and the service walk in separate pools.
        const focus=index%2===0?-.27:.26;
        g.rect(x+focus,8.617,1.51,3.05,2.69,amber(.052));
        g.rect(x,8.12,1.512,3.66,2.48,amber(.026));
        g.rect(x,7.928,1.517,2.88,1.07,amber(.029));
        g.rect(x,7.402,1.522,3.1,1.53,amber(.013));
        g.quad([x-1.9,5.81,.98],[x+1.9,5.81,.98],[x+1.9,5.81,3.033],[x-1.9,5.81,3.033],amber(.032));
    }
}
function doorway(b,g,x,number,driver=false) {
    b.rect(x,8.192,1.472,1.14,2.288,0x050f1b);
    b.rect(x,8.203,1.48,1.054,2.198,0x112a40,0x21506a);
    b.rect(x,7.35,1.482,.96,.34,0x153044);
    for (const [y,h] of [[7.742,.075],[7.624,.023],[9.251,.027]]) {
        b.rect(x,y,1.488,1.054,h,0xad7850);
    }
    b.plate(x,8.495,1.495,.78,1.206,.077,0x071727);
    b.glass.pane(b,x,8.495,1.504,.664,1.084,driver?.049:.812,.71,0,number,1);
    b.rect(x,8.834,1.51,.677,.043,0x30343c);
    b.rect(x-.202,8.506,1.513,.04,1.035,0x444044);
    if (!driver) {
        g.rect(x,8.596,1.52,1.971,2.82,0x301a0d);
        b.rect(x+.086,8.145,1.515,.024,.397,0x835530,0xf0b57a);
    }
    b.box(x+.39,7.917,1.515,.052,.294,.049,0x819399,0xbed9cf);
    for(const side of [-1,1]){
        b.rect(x+side*.492,8.188,1.508,.014,2.12,0x365266,0x537385);
        for(const y of [7.46,8.97])b.rect(x-side*.508,y,1.516,.031,.086,0x687e84);
        b.rect(x,7.33+side*.145,1.499,.84,.019,0x0e2333,0x567386);
    }
    b.rect(x-.09,7.314,1.491,.477,.113,0x112031,0x1d3745);
    for(let i=0;i<3;i++)b.rect(x-.09,7.277+.035*i,1.495,.417,.013,0x30475b);
    b.box(x,7.0,1.456,1.13,.067,.276,0x122035,0x718596);
    b.box(x,6.803,1.484,1.113,.047,.185,0x1c3645,0x657580);
    // Luggage class plate and boarding light.
    const side = x < 9 ? 1 : -1;
    b.rect(x+side*.694,8.946,1.477,.17,.215,0xca925d);
    b.rect(x+side*.694,8.946,1.48,.122,.158,0x17394d);
    for (let j=0;j<number;j++) b.rect(x+side*.694+.026*(j-(number-1)*.5),8.946,1.489,.015,.105,0xe2aa72);
    b.rect(x,9.363,1.482,.284,.038,0xe29957);
}

function truck(b,center) {
    b.box(center,6.64,0,3.4,.387,2.09,0x070f1c,0x19293a);
    for(const s of [-1,1]) {
        b.sz=s;
        for (const x of [center-1.07,center+1.07]) {
            b.ring(x,6.434,.748,.427,.427,.149,0x111a28,0x334056,'z',16);
            b.ring(x,6.434,.901,.424,.392,.031,0x172c40,0x425567,'z',16);
            b.plate(x,6.434,.893,.857,.857,.428,0x3a4b5c,0x192934,false,5);
            b.plate(x,6.434,.907,.796,.796,.398,0x090f1f,0x0b1625,false,5);
            b.plate(x,6.434,1.038,.402,.402,.201,0x1a2637,0x415065,false,3);
            b.box(x,6.435,1.142,.303,.288,.209,0x182337,0x303e52);
            b.plate(x,6.427,1.26,.182,.182,.091,0x2a3f53,0x42546a,false,2);
            b.plate(x,6.427,1.275,.119,.119,.059,0x111827,0x203242,false,2);
            b.plate(x,6.427,1.283,.064,.064,.032,0x29374a,0x75828f,false,1);
            const sign=x>center?1:-1;
            b.rod([x-sign*.184,6.661,1.253],[x+sign*.247,6.292,1.253],.048,0x152033,0x43556a);
            b.rod([x-sign*.182,6.658,1.267],[x+sign*.037,6.47,1.267],.068,0x293748,0x556675);
        }
        b.box(center,6.582,1.115,3.064,.149,.162,0x152435,0x334458);
        b.box(center,6.418,1.136,1.648,.232,.163,0x0e1b2a,0x2b3645);
        for(const dx of [-.548,.548]) {
            for(let j=0;j<4;j++) b.rect(center+dx,6.409+j*.067,1.238,.313,.043,0x223349,0x30485b);
        }
        b.pipe([[-.63,.397],[-.49,.251],[-.36,.209],[.31,.209],[.47,.253],[.54,.433]].map(([dx,h])=>
            [center+dx,6+h,1.216]),.032,0x0a141d,0x314862);
        b.rect(center,6.441,1.26,.593,.041,0x33475a,0x405266);
    }
}

function rooftop(b,x,withPan,fans=false) {
    const y=10.031;
    if (withPan) {
        b.box(x,y+.088,0,2.60,.157,1.61,0x253a50,0x46617b);
        for(const z of [-.537,.537]) {
            for(const a of [-1,1]) b.box(x+a*.84,y+.222,z,.124,.22,.129,0x526376,0x8a98a3);
            const p = [x-.87,y+.282,z], q = [x+.674,y+.791,z], r = [x-.57,CONTACT-.092,z*.44];
            b.rod(p,q,.079,0x0b1927,0x54677a);
            b.rod(q,r,.053,0x112433,0x657789);
            b.rod([x-.42,y+.219,z], [x+.734,y+.764,z], .03,0x172939);
            b.rod([x-.572,CONTACT-.04,z*1.52],[x-.572,CONTACT-.141,z*2.06],.036,0x293d4f);
        }
        b.box(x-.57,CONTACT-.051,0,.263,.088,1.7,0x101e30,0x708295);
    } else {
        b.box(x,y+.031,0,2.915,.253,1.749,0x203951,0x4a6983,0x1c3449);
        b.box(x,y+.170,0,2.766,.086,1.631,0x34506c,0x5f7a92,0x394e68);
        b.box(x,y+.221,0,1.95,.025,1.383,0x33495e,0x2f465b);
        if(fans) {
            for(const side of [-1,1]){
                const u=x+side*.476;
                b.ring(u,y+.237,0,.438,.385,.048,0x162637,0x6f8795,'y',24);
                b.ring(u,y+.285,0,.385,.346,-.04,0x122234,0x1d3143,'y',24);
                b.ring(u,y+.239,0,.336,.011,.001,0x0c1727,0x122136,'y',24);
                for(let j=-3;j<=3;j++){
                    const dx=j*.09;
                    b.box(u+dx,y+.291,0,.024,.013,2*Math.sqrt(.137-dx*dx),0x2f4458,0x657c91);
                }
            }
        } else {
            for (let j=-7;j<=7;j++) b.box(x+j*.112,y+.242,0,.038,.029,1.341,0x203042,0x577089);
        }
        for (const s of [-1,1]) {
            b.sz=s;
            b.rect(x,y+.063,.879,2.405,.123,0x0b1d33);
            for(let j=-5;j<=5;j++) b.rect(x+j*.212,y+.062,.883,.039,.118,0x466076);
            b.box(x,y-.044,.905,3.061,.056,.126,0x162941,0x284051);
            b.box(x,y+.162,.831,2.73,.023,.036,0x263b50,0x70859b);
            b.box(x,y-.131,.969,3.225,.036,.055,0x1d3344,0x627d8b);
            for(const f of [-1,1])b.box(x+f*1.234,y+.041,.896,.087,.196,.048,0x4a6172,0x8ca1ad);
        }
    }
}

// Hand-drawn 夜潮 destination board in two 16 by 16 cells. Mirroring
// the rear cab would otherwise reverse its lettering.
function destination(b) {
    b.sz=b.sx;
    const paths = [
        [[7,1,8,3],[1,3,15,3],[6,4,1,10],[4,7,4,15],[10,4,6,9],[9,6,14,6,13,9,10,12,6,15],
            [7,8,10,12,15,15],[10,7.5,11.6,9]],
        [[.8,1,3,3],[.5,5,2.7,7],[.7,14,3.2,9],[4,3,10,3],[7,1,7,5],[5,5,9,5,9,10,5,10,5,5],
            [5,7.5,9,7.5],[4,12,10,12],[7,10,7,15],[9.3,15,11,11,11,2,15,2,15,15,13,14],
            [11,6,15,6],[11,10,15,10]]
    ];
    const z = (i,x) => (i===0?.123:-.123) + (8-x)*.0112;
    const y = h => 9.357 + (8-h)*.0112;
    for(let i=0;i<2;i++) {
        for(const path of paths[i]) for(let k=0;k<path.length-2;k+=2) {
            const u=z(i,path[k]), v=y(path[k+1]), a=z(i,path[k+2]), d=y(path[k+3]);
            const t=.0065/Math.hypot(u-a,v-d), du=(v-d)*t, dv=(a-u)*t;
            b.quad([18.045,v-dv,u-du],[18.045,d-dv,a-du],[18.045,d+dv,a+du],[18.045,v+dv,u+du],0x854038);
        }
    }
}

function cab(b,g,head) {
    // The narrow centre door, curved corner glass and inset crescent badge
    // are built in the cab's local ZY plane.
    const badge = (x,y,z,w,h,r,c,t=c) => b.plate(x,y,z,w,h,r,c,t,true,5);
    badge(18.005,8.297,0,.82,2.364,.09,0x0b1d2e,0x122537);
    badge(18.017,8.297,0,.685,2.305,.056,0x15354c,0x2b5169);
    badge(18.028,8.585,0,.55,1.109,.072,0x071225);
    b.glass.pane(b,18.04,8.585,0,.469,1.03,.872,.597,0,0,2);
    b.rect(18.051,8.835,0,.47,.04,0x44313b,0x794933,true);
    badge(18.052,7.561,0,.601,.601,.30,0x7b4930,0xffd798);
    badge(18.068,7.561,0,.502,.502,.25,0x0d2640,0x265069);
    badge(18.080,7.561,0,.393,.393,.196,0xeab769,0xffda81);
    badge(18.094,7.604,.057,.338,.338,.169,0x15314b,0x1d425f);
    for (const s of [-1,1]) {
        b.quad([18.105,7.604+s*.102,.09],[18.105,7.604+s*.022,.105],
            [18.105,7.604,.09],[18.105,7.604+s*.022,.075],0xffd078);
        b.quad([18.106,7.604,.09+s*.075],[18.106,7.624,.09+s*.016],
            [18.106,7.604,.09],[18.106,7.584,.09+s*.016],0xffd078);
    }
    badge(18.013,9.357,0,.609,.262,.06,0x06121f);
    badge(18.027,9.357,0,.546,.213,.03,0xffb258,0xffdc8a);
    destination(b);
    // Rounded brow, louvred vent and metallic rain gutter over the cab.
    b.box(18.028,9.528,0,.148,.044,2.313,0x132a3e,0x5a7987);
    b.box(18.073,9.556,0,.067,.026,2.292,0x294557,0x7a97aa);
    b.box(16.889,10.071,0,.51,.137,.887,0x243948,0x425e74);
    b.box(17.904,6.931,0,.464,.156,2.28,0x0d1b29,0x324958);
    b.box(17.966,6.659,0,.244,.532,1.645,0x09111c,0x243349);
    for (const s of [-1,1]) {
        b.sz=g.sz=s;
        b.box(16.889,10.139,.209,.448,.022,.365,0x102433,0x132431);
        for(let i=0;i<6;i++)b.box(16.715+i*.071,10.16,.209,.043,.03,.376,0x243848,0x587588);
        b.rod([18.09,9.536,1.12],[17.878,9.536,1.416],.044,0x1a2c3e,0x6990a5);
        b.rod([17.878,9.536,1.416],[17.54,9.536,1.47],.044,0x1a2c3e,0x6990a5);
        b.rect(18.019,8.252,.358,.013,2.204,0x264359,0x577182,true);
        b.box(18.052,8.903,.392,.071,.134,.039,0x2b4154,0x465e72);
        b.box(18.052,7.961,.392,.071,.134,.039,0x2b4154,0x465e72);
        badge(18.015,8.596,.796,.764,1.243,.108,0x040e1f,0x0c192e);
        b.glass.pane(b,18.029,8.596,.796,.674,1.159,.058,.4,0,0,3);
        b.rod([18.053,8.001,1.035],[18.053,8.646,.637],.035,0x0b1627);
        b.rod([18.066,8.32,.575],[18.066,9.017,.763],.039,0x0b1627);
        b.rod([18.021,9.269,.427],[18.02,9.269,1.157],.053,0x264058,0x628599);
        b.quad([17.074,8.008,1.481],[17.528,8.008,1.481],[17.528,9.156,1.481],[17.074,9.156,1.481],0x192d3e,0x4b6f8e);
        b.quad([17.572,8.01,1.477],[17.835,8.01,1.39],[17.835,9.15,1.39],[17.572,9.15,1.477],0x192e3e,0x587898);
        badge(18.021,7.396,.883,.56,.56,.28,0x102131,0x071524);
        b.ring(18.019,7.421,.883,.255,.204,.043,0x213749,0xb4c1b1,'x',28);
        badge(18.024,7.421,.883,.479,.479,.239,0x142739,0x6792a5);
        badge(18.049,7.421,.883,.401,.401,.20,0x261b29);
        badge(18.067,7.421,.883,.315,.315,.157,head?0xffbb64:0xcf3028,head?0xffeda9:0xff6442);
        badge(18.078,7.421,.883,.219,.219,.109,head?0xfff5ce:0xf87349);
        g.rect(18.103,7.421,.883,head?2.34:1.81,head?2.34:1.81,head?0xbd8446:0x9a2916,undefined,true);
        g.rect(18.105,7.421,.883,head?4.45:2.77,head?3.93:2.54,head?0x392a1e:0x351308,undefined,true);
        g.rect(18.104,7.421,.883,head?4.2:2.46,.089,head?0xb6885a:0x8f311d,undefined,true);
        // Side-on glints and tapered pools on the rail tops.
        g.rect(18.11,7.421,1.108,1.60,1.82,head?0x543719:0x651009);
        if (head) {
            g.quad([17.95,6.03,-.78],[17.95,6.03,2.5],[33.38,6.03,3.02],[33.38,6.03,-1.32],0xb17937,0x45250b);
        }
        // Swept pilot with recessed inspection lids and corrugated tread.
        const rim=[[18.151,.368],[18.136,.939],[18.086,1.173],[17.928,1.36],[17.64,1.417],[17.162,1.417]];
        for(let k=0;k<rim.length-1;k++){
            const [u,z]=rim[k],[v,r]=rim[k+1];
            b.quad([u-.09,6.283,z*.921],[v-.09,6.283,r*.921],[v,6.87,r],[u,6.87,z],0x0b1726,0x416077);
            b.quad([u-.08,6.278,z*.921],[v-.08,6.278,r*.921],[v-.064,6.323,r*.931],[u-.064,6.323,z*.931],0x0f1b27,0x455873);
            b.quad([u,6.865,z],[v,6.865,r],[v-.12,6.977,r*.967],[u-.12,6.977,z*.967],0x182b3f,0x2e4058);
        }
        badge(18.161,6.603,.682,.441,.253,.029,0x0c1727,0x122238);
        badge(18.166,6.603,.682,.412,.218,.021,0x172537,0x274153);
        for(const v of [.514,.843])badge(18.175,6.599,v,.027,.027,.013,0x182938,0x618799);
        for(let n=0;n<3;n++)b.box(18.11,6.849+.046*n,.878,.176,.023,.565,0x112133,0x668092);
        b.pipe([[18.078,6.785,.292],[18.139,6.571,.302],[18.235,6.334,.268],[18.228,6.257,.179],
            [18.184,6.298,.098],[18.179,6.539,.099]],.049,0x101826,0x324154);
        b.box(18.128,6.749,.29,.134,.089,.093,0x35353b,0xa77a4b);
        b.box(18.051,8.027,.835,.145,.041,.666,0x12232e,0x587383);
        badge(18.092,8.043,1.041,.068,.068,.034,0x253a4a,0x8397a3);
        b.rod([18.04,7.094,.476],[18.044,7.748,.476],.033,0x507287);
        for(const y of [7.102,7.736])b.box(18.031,y,.476,.083,.049,.053,0x254155,0x8794a0);
    }
    b.box(18.17,6.582,0,.434,.212,.242,0x192431,0x36485a);
    b.box(18.308,6.582,0,.166,.287,.396,0x111b28,0x434f5a);
    b.box(18.425,6.573,0,.09,.197,.237,0x172537,0x324155);
    b.box(18.461,6.573,0,.029,.101,.147,0x050e17);
}

// Half-profile of the rolled roof, shared by the shell and the contact
// points for the rain. Each sample is [distance from centre, height, tint].
const roof = [
    [1.48,9.488,0x1b364f],[1.447,9.625,0x2c5069],[1.36,9.777,0x497491],
    [1.15,9.915,0x5e879e],[.84,9.992,0x4b6a88],[.45,10.037,0x405d7b],[0,10.054,0x3b5873]
];

function car(b,g,i) {
    const endCar = i===0 || i===3;
    b.offset = g.offset = i===3 ? -36 : -18*i;
    b.sx = g.sx = i===3 ? -1 : 1;
    const a = .224, d = endCar ? 17.54 : 17.782;
    b.box((a+d)*.5,7.951,0,d-a,2.701,2.897,0x071423,0x102237,0x102031);
    b.box(9,6.65,0,16.945,.232,2.864,0x0b1526,0x233b4f);
    // Horizontal paint bands follow the rounded corners of each cab.
    const facets = [
        [6.671,7.043,0x0c1d2c,0x112e43],[7.043,7.086,0x345468,0x527485],
        [7.086,7.615,0x163449,0x1c5264],[7.615,7.642,0x805233,0xb98d5e],
        [7.642,7.706,0x1d485d,0x266376],[7.706,7.808,0xb37a47,0xfac983],
        [7.808,7.861,0x295366,0x376984],[7.861,9.204,0x0b1d33,0x102f46],
        [9.204,9.236,0x8d5f39,0xe2ab64],[9.236,9.414,0x1f5467,0x286b80],
        [9.414,9.46,0x478195,0x6797a6],[9.46,9.49,0x0b2034,0x0c1e30]
    ];
    for (const s of [-1,1]) {
        b.sz=g.sz=s;
        for(const [y,v,low,high] of facets) {
            b.quad([a,y,1.466],[d,y,1.466],[d,v,1.466],[a,v,1.466],low,high);
            if (endCar) {
                const edge = [[d,1.466],[17.775,1.417],[17.931,1.287],[18,1.158],[18,0]];
                for(let j=0;j<edge.length-1;j++) {
                    const [x,z]=edge[j],[x1,z1]=edge[j+1];
                    b.quad([x,y,z],[x1,y,z1],[x1,v,z1],[x,v,z],low,high);
                }
            }
        }
        for(let j=0;j<roof.length-1;j++) {
            const [z,y,c]=roof[j],[v,h,t]=roof[j+1], x=endCar?18:d;
            b.quad([a,y,z],[d,y,z],[d,h,v],[a,h,v],c,t);
            b.quad([a,y,z],[a,y,0],[a,h,0],[a,h,v],0x172a3c);
            const ratio = endCar ? .789 : 1;
            b.quad([x,y,z*ratio],[x,y,0],[x,h,0],[x,h,v*ratio],c,t);
            if (endCar) b.quad([d,y,z],[x,y,z*ratio],[x,h,v*ratio],[d,h,v],c,t);
        }
        b.box(9,9.468,1.474,17.288,.066,.066,0x172c40,0x54879c);
        b.box(9,9.941,1.135,16.853,.064,.083,0x244661,0x657f9b);
        for(let j=0;j<7;j++) windowBay(b,g,2.964+j*(endCar?1.862:1.982),i*7+j+(s<0?5:0));
        doorway(b,g,1.189,i+1);
        doorway(b,g,endCar?16.215:16.76,i+1,endCar);
        // Crescent and wave livery.
        b.plate(9,7.343,1.479,.331,.331,.165,0xb07944,0xf4c884,false,5);
        b.plate(9.058,7.388,1.488,.264,.264,.132,0x194459,0x1b4a5d,false,5);
        for(const dir of [-1,1]) {
            for(let k=0;k<3;k++) {
                const l=.62-.129*k;
                b.rect(9+dir*(.203+l*.5),7.394-.063*k,1.48,l,.025,0xc98e4f,0xedb975);
            }
        }
        for(let k=0;k<3;k++) b.rect(11.204,6.827+.052*k,1.476,1.01,.032,0x0c1828);
        // Flush fasteners, access lids and the rolled drip rail at floor level.
        for(let k=0;k<3;k++){
            const x=3.51+5.106*k;
            b.plate(x,6.878,1.473,.912,.244,.031,0x051124,0x172735,false,2);
            b.plate(x,6.878,1.479,.887,.221,.026,0x102031,0x1a3044,false,2);
            for(let f of [-1,1])b.rect(x+f*.372,6.901,1.483,.029,.048,0x445569);
        }
        for(let k=0;k<8;k++){
            const x=2.019+k*(endCar?1.862:1.982);
            b.rect(x,7.37,1.473,.012,.477,0x122432,0x17364c);
            b.rect(x+.015,7.37,1.473,.01,.442,0x253a4b,0x326074);
            for(const y of [7.166,7.586,9.344])b.rect(x+.047,y,1.484,.025,.022,0x132438,0x72919c);
        }
        b.box(9,6.712,1.462,17.292,.045,.061,0x0c1927,0x405871);
        for(let j=0;j<4;j++) {
            const x = 5.684+j*2.146;
            b.box(x,6.493,.746,1.923,j%2===0?.542:.461,.906,0x101e2f,0x233a47,0x070e1c);
            b.rect(x,6.499,1.207,1.696,.292,0x0a1727);
            for(let k=0;k<4;k++) b.rect(x,6.392+.064*k,1.218,1.618,.032,0x25364a);
        }
    }
    truck(b,2.765); truck(b,15.145);
    for(let j=0;j<3;j++) rooftop(b,3.64+j*5.06,j===0 && !endCar,(j+i)%3===1);
    if (endCar) cab(b,g,i===0);
}

function deck(b) {
    const width = 18*SPAN;
    b.box(0,5.35,0,width,.648,4.636,0x101d2f,0x182937,0x0c1626);
    b.box(0,5.047,0,width,.124,4.871,0x203347,0x314759);
    for (const s of [-1,1]) {
        b.sz=s;
        b.box(0,5.691,2.238,width,.186,.378,0x223b4b,0x507087);
        b.box(0,5.89,.854,width,.208,.104,0x1b2b40,0x91a1aa);
        b.box(0,5.804,.854,width,.047,.203,0x162434,0x374f63);
        b.box(0,5.975,.854,width,.05,.149,0x42516a,0xa6b9be);
        b.box(0,5.335,2.344,width,.119,.128,0x0d1b2c,0x415c70);
        for (const h of [6.101,6.381]) b.box(0,h,2.244,width,.049,.052,0x13263b,0x527086);
    }
    b.sz=1;
    b.box(0,CONTACT,0,width,.027,.026,0x0a1625);
}

function span(b) {
    // Three arch bays per span, with a tapered, cutwater-style pier.
    const foot=[[0,3.198],[.963,3.198]];
    for(let k=1;k<=19;k++){
        const q=(k-10)/10;
        foot.push([7+q*6.037,3.198+1.377*(1-q*q)**.713]);
    }
    foot.push([13.037,3.198],[14,3.198]);
    for (let j=0;j<3;j++) {
        const x = 14*j;
        b.box(x,.002,0,2.06,1.427,4.743,0x0b1828,0x243c52);
        b.box(x,3.218,0,2.394,.454,4.61,0x182d40,0x263e51);
        b.box(x,.724,0,2.136,.092,4.824,0x112234,0x3a5365);
        b.box(x,2.927,0,1.964,.145,4.317,0x111d2b,0x21374a);
        b.box(x,3.455,0,2.476,.074,4.696,0x091928,0x384a5a);
        for(const s of [-1,1]) {
            b.sz=s;
            b.quad([x-.892,.6,2.115],[x+.892,.6,2.115],[x+.689,3.22,1.951],[x-.689,3.22,1.951],0x213b4c,0x0d1b2b);
            b.quad([x+s*.892,.6,2.115],[x+s*.892,.6,-2.115],[x+s*.689,3.22,-1.951],[x+s*.689,3.22,1.951],0x15293c,0x0b1728);
            b.quad([x-.52,.817,2.121],[x+.52,.817,2.121],[x+.399,2.874,2.003],[x-.399,2.874,2.003],0x173348,0x0b1624);
            for(const f of [-1,1]) {
                b.quad([x+f*.52,.817,2.124],[x+f*.601,.817,2.124],[x+f*.48,2.874,2.007],[x+f*.399,2.874,2.007],0x304755,0x142634);
                b.box(x+f*.74,4.039,2.144,.11,1.116,.128,0x182b3e,0x394956,0x0a1724);
            }
            b.box(x+7,4.808,2.167,.376,.458,.149,0x182c40,0x30465b,0x0a1a2b);
            for(let k=0;k<foot.length-1;k++) {
                const [a,h] = foot[k], [d,v] = foot[k+1], z=2.103;
                b.quad([x+a,h,z],[x+d,v,z],[x+d,5.009,z],[x+a,5.009,z],0x1d3346,0x0b192a);
                b.quad([x+a,h,z+.015],[x+d,v,z+.015],[x+d,v+.162,z+.015],[x+a,h+.162,z+.015],0x112134,0x2c465d);
                if (s>0) b.quad([x+a,h,z],[x+d,v,z],[x+d,v,-z],[x+a,h,-z],0x07111f);
            }
            b.box(x,5.185,2.372,.289,1.244,.24,0x172a3a,0x375266,0x0e1d2c);
            b.rect(x,5.493,2.507,.165,.081,0x935744,0xe1a35b);
            for(let k=0;k<5;k++) {
                const px = x+2.8*k;
                b.box(px,6.102,2.244,.06,.659,.072,0x253c4d,0x496477,0x122236);
                b.box(px,5.357,2.341,.097,.682,.172,0x2b4054,0x304961,0x122134);
            }
        }
        for(let k=0;k<19;k++) b.box(x+14*k/19,5.726,0,.248,.108,2.863,0x0c1727,0x384350,0x111e2e);
    }
    b.sz=1;
    // The masts stand on the far side of the bridge. The messenger cable
    // hangs in a shallow catenary above the straight contact wire.
    b.box(0,5.072,-2.721,.743,.619,1.897,0x142238,0x345267);
    b.box(0,5.564,-3.331,.632,.51,.594,0x1b2c40,0x3e566d);
    b.box(0,9.784,-3.331,.184,8.11,.201,0x142638,0x355269,0x102031);
    b.box(0,9.784,-3.223,.24,8.11,.042,0x254256,0x43617c,0x152030);
    b.box(0,12.862,-1.11,.10,.121,4.574,0x152838,0x485e73);
    b.rod([0,10.952,-3.338],[0,12.845,-1.418],.082,0x112334,0x395169);
    b.rod([0,13.718,-3.338],[0,12.861,.287],.038,0x172332);
    b.rod([0,11.736,-2.543],[0,CONTACT,.222],.054,0x122134);
    b.box(0,12.607,0,.074,.504,.072,0x243647);
    for (let i=0;i<4;i++) b.box(0,12.512+.08*i,0,.168,.041,.168,0x182c40,0x46627a);
    const v = k => [SPAN*k/10,11.821 + .54*((k-5)/5)**2,0];
    for(let k=0;k<10;k++) {
        b.rod(v(k),v(k+1),.027,0x111e2d);
        if (k>0) b.rod(v(k),[SPAN*k/10,CONTACT,0],.013,0x192735);
    }
}

// A small filtered noise tile for water on enamel. Filtering is essential at
// the long focal distances, where a bead is much smaller than one pixel.
function wetFilm(){
    const n=256,data=new Uint8Array(n*n*4);
    let seed=138216;
    for(let i=0;i<data.length;i++){
        seed=(Math.imul(seed,1664525)+1013904223)>>>0;
        data[i]=seed>>>24;
    }
    const t=new THREE.DataTexture(data,n,n);
    t.wrapS=t.wrapT=THREE.RepeatWrapping;
    t.generateMipmaps=true;
    t.magFilter=THREE.LinearFilter;
    t.minFilter=THREE.LinearMipmapLinearFilter;
    t.needsUpdate=true;
    return t;
}

// Seed impact points once. The sheet of water, secondary drop and fine
// spray at each impact share a birth time but have different trajectories.
function roofRain(weather){
    const count=1550,geometry=new THREE.InstancedBufferGeometry();
    geometry.setAttribute('position',new THREE.Float32BufferAttribute([
        -1,-1,0,1,-1,0,1,1,0,-1,1,0
    ],3));
    geometry.setIndex([0,1,2,0,2,3]);
    const hits=[],params=[];
    let seed=89263012;
    function random(){
        seed=(Math.imul(seed,1664525)+1013904223)>>>0;
        return seed/4294967296;
    }
    for(let k=0;k<count;k++){
        const car=k%4;
        const local=.7+16.44*random();
        const x=car===3?-36-local:local-18*car;
        const z=(random()-.5)*2.736,r=Math.abs(z);
        let j=0;
        while(j<roof.length-2 && roof[j+1][0]>r)j++;
        const [z0,h0]=roof[j],[z1,h1]=roof[j+1];
        let slope=(h1-h0)/(z1-z0)*Math.sign(z);
        let y=h0+(r-z0)*(h1-h0)/(z1-z0);
        if(Math.abs(r-1.135)<.042){y=9.973;slope=0;}
        // The gutters, ventilator grilles and pantograph plinth protrude
        // above the underlying shell. Rain strikes their upper surfaces.
        for(let i=0;i<3;i++){
            const dx=Math.abs(local-3.64-i*5.06);
            if(i===0 && (car===1 || car===2)){
                if(dx<1.30 && r<.805){y=10.1975;slope=0;}
            }else if(dx<1.457 && r<.874){
                y=dx<.98 && r<.69?10.2875:dx<1.38 && r<.816?10.244:10.1885;
                slope=0;
            }
        }
        const phase=random(),period=.45+.59*random(),chance=random();
        for(let part=0;part<3;part++){
            hits.push(x,y+.004,z,slope);
            params.push(phase,period,chance,part);
        }
    }
    geometry.instanceCount=count*3;
    geometry.setAttribute('hit',new THREE.InstancedBufferAttribute(new Float32Array(hits),4));
    geometry.setAttribute('params',new THREE.InstancedBufferAttribute(new Float32Array(params),4));
    geometry.boundingSphere=new THREE.Sphere(new THREE.Vector3(-18,10,0),38);
    const mat=new THREE.ShaderMaterial({
        uniforms:weather,transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,
        vertexShader:`
            attribute vec4 hit,params;
            uniform float wet,time,speed;
            varying vec2 uvDrop;
            varying float opacity;
            void main(){
                uvDrop=position.xy;
                float cycle=time/params.y+params.x;
                float age=fract(cycle)*params.y;
                float seed=fract(params.z+floor(cycle)*.618034);
                float gust=fract(params.x*31.37+floor(cycle)*.31756);
                float strength=smoothstep(-.13,.13,wet*.85+.145-seed)*wet;
                bool bead=params.w<.5;
                bool puff=params.w>1.5;
                float lifetime=bead?.19+.102*gust:puff?.408:.166+.105*gust;
                float t=age/lifetime;
                if(t>=1. || strength<.002){
                    gl_Position=vec4(2.,2.,2.,1.);opacity=0.;return;
                }
                float sweep=.3+speed*.76;
                float slip=(gust-.5)*.28;
                float vx=slip-sweep*(bead?.97:puff?1.37:.74);
                float vz=(params.x-.5)*.44-hit.w*.34;
                float lift=bead?.012*sin(t*3.14159):puff?.058*t:.5*9.81*age*(lifetime-age);
                vec3 p=hit.xyz+vec3(vx*age,lift+vz*hit.w*age,vz*age);
                vec4 eye=modelViewMatrix*vec4(p,1.);
                float py=bead?0.:4.905*(lifetime-2.*age);
                vec2 projected=(modelViewMatrix*vec4(vx,py+vz*hit.w,vz,0.)).xy;
                vec2 tangent=normalize(projected+vec2(.0001));
                vec2 across=vec2(-tangent.y,tangent.x);
                float pixel=-eye.z/projectionMatrix[1][1]*.00112;
                float radius=puff?.056+t*.057:bead?.019:.014;
                float width=max(radius,pixel);
                float lengthwise=width+(puff?.101:bead?.059:.022)*length(projected);
                eye.xy+=across*position.y*width+tangent*position.x*lengthwise;
                float envelope=smoothstep(0.,.22,t)*(1.-smoothstep(.27,1.,t));
                float fade=min(1.,radius/width)*(1.-smoothstep(63.,132.,-eye.z));
                opacity=strength*envelope*fade*(puff?.038:bead?.247:.354)*(.73+.27*gust);
                gl_Position=projectionMatrix*eye;
            }
        `,
        fragmentShader:`
            varying vec2 uvDrop;
            varying float opacity;
            void main(){
                float a=max(0.,1.-dot(uvDrop,uvDrop));
                gl_FragColor=vec4(.463,.677,.872,opacity*a*a);
                #include <colorspace_fragment>
            }
        `
    });
    const spray=new THREE.Mesh(geometry,mat);
    spray.name='Rain on carriage roofs';
    return spray;
}

// The painted steel receives a broad cool reflection on its rolled edge.
// Copper lining and window surrounds stay darker under the eave. Reflected
// light travels over the enamel as the train passes the catenary masts.
function enamel(weather){
    return new THREE.ShaderMaterial({
        vertexColors:true,side:THREE.DoubleSide,fog:true,
        uniforms:{...THREE.UniformsUtils.clone(THREE.UniformsLib.fog),...weather},
        vertexShader:`
            #include <fog_pars_vertex>
            varying vec3 base,local;
            void main(){
                base=color;
                local=position;
                vec4 mvPosition=modelViewMatrix*vec4(position,1.);
                gl_Position=projectionMatrix*mvPosition;
                #include <fog_vertex>
            }
        `,
        fragmentShader:`
            #include <fog_pars_fragment>
            varying vec3 base,local;
            uniform float travel,time,wet,speed,route;
            uniform sampler2D film;
            ${wetHarbour}
            void main(){
                float y=local.y;
                float z=abs(local.z);
                vec3 v=normalize(cameraPosition-local);
                float x=local.x+travel;
                float bank=.54+.27*cos(.152*x+.29*y)+.19*cos(.31*x-.46*y);
                float radius=abs(mod(x+21.-.71*y,42.)-21.);
                float mask=1.-.155*exp(-radius*radius*.39);
                vec3 c=base;
                float station=local.x< -36.?-36.-local.x:mod(local.x,18.);
                vec2 shellUV=vec2(local.x+.714*local.z,y+.16*z);
                vec4 grain=texture2D(film,shellUV*vec2(.137,.213));
                vec4 clouds=texture2D(film,vec2(x*.0016,(y+z*.12)*.024));
                vec4 wash=texture2D(film,shellUV*vec2(.032,.0053));
                float edge=min(station,18.-station);
                float view=pow(1.-abs(v.z),2.);
                c*=.897+.134*grain.r+.079*wash.b;
                if(y>9.48){
                    float bevel=(y-9.804+.123*v.y)*14.5;
                    float spec=exp(-bevel*bevel)*smoothstep(1.11,1.41,z);
                    float line=exp(-abs(y-9.91)*48.);
                    c*=.594+.337*bank;
                    c+=vec3(.048,.101,.143)*(spec*.76+line*.24)*(.52+.48*bank);
                    float pod=abs(mod(station-3.64+2.53,5.06)-2.53);
                    float vents=(1.-smoothstep(1.34,1.84,pod))*(1.-smoothstep(.817,1.217,z));
                    vents*=smoothstep(1.6,2.3,station)*(1.-smoothstep(14.98,15.64,station));
                    c*=1.-.58*vents*(1.-smoothstep(10.036,10.219,y));
                    c*=.66+.34*smoothstep(.045,.63,edge);
                    c*=1.-.39*exp(-abs(z-1.136)*25.)*smoothstep(9.76,9.96,y);
                    c+=vec3(.019,.05,.086)*(.37+.63*clouds.r)*exp(-abs(y-9.864)*22.);
                    c*=.83+.24*clouds.g+.089*wash.a;
                    if(wet>.002 && y<10.082){
                        // A shallow film is dragged backwards across the crown.
                        // Narrow cool reflections break up along the shoulders.
                        float flow=.113*time+.05*travel;
                        float arc=sign(local.z)*(z+.62*(10.054-y));
                        vec2 uv=vec2(local.x+flow,arc);
                        vec2 waves=texture2D(film,uv*vec2(.026,.273)).rg;
                        float beads=texture2D(film,(uv+vec2(flow*.27,.014*time))*vec2(.134,.486)).b;
                        float ridges=texture2D(film,vec2(local.x*.031,arc*.059)).a;
                        float ripples=(waves.x-.5)*.12+(waves.y-.5)*.068;
                        float rim=exp(-abs(y-9.905+.145*v.y+ripples)*18.);
                        float wetEdge=exp(-abs(y-9.67+ripples*.31)*31.);
                        float flick=smoothstep(.675,.975,beads);
                        float glitter=(.67+.47*waves.y)*(.33+.68*ridges);
                        float silver=.39*rim+.18*wetEdge+.11*line+.104*flick;
                        silver+=.051*(.46+speed*.54)*smoothstep(.24,.87,waves.x);
                        float shell=smoothstep(.68,1.14,z)+.18;
                        float shoulder=clamp(shell,0.,1.)*(1.-smoothstep(10.043,10.08,y));
                        c=mix(c,c*.75+vec3(.261,.468,.664)*silver*glitter,wet*shoulder);
                    }
                } else if(z>1.362 && y>6.59){
                    float ridge=exp(-abs(y-7.765)*9.);
                    float rim=exp(-abs(y-9.31)*14.);
                    c*=.737+.197*bank-.16*ridge;
                    float reflected=exp(-abs(y-7.28+.106*v.y)*3.8);
                    float sheen=pow(.5+.5*cos(x*.244-.46*y),4.);
                    c+=vec3(.003,.019,.032)*reflected*(.4+.6*sheen);
                    c+=vec3(.019,.037,.053)*rim*bank;
                    // Low raking light in the recessed moulding, reflected
                    // clouds and a thin moving horizon on the enamel.
                    float glint=exp(-abs(y-7.498-.037*clouds.g-.096*v.y)*28.);
                    float deep=exp(-abs(y-7.334-.087*clouds.b)*6.4);
                    float varnish=.26+.74*clouds.r;
                    float nick=smoothstep(.67,.98,grain.a)*smoothstep(.63,.96,wash.a);
                    c*=1.-.57*exp(-abs(y-7.028)*26.)-.49*exp(-abs(y-9.413)*18.);
                    c*=1.-.44*exp(-abs(y-7.595)*26.)-.43*exp(-abs(y-7.88)*19.);
                    c*=.834+.229*wash.b+.097*grain.g;
                    c*=.54+.46*smoothstep(.166,.813,edge);
                    c+=vec3(.018,.057,.094)*deep*varnish*(.31+.69*view);
                    c+=vec3(.026,.074,.103)*glint*varnish;
                    c+=vec3(.13,.095,.056)*nick*ridge;
                    c+=vec3(.091,.078,.057)*exp(-abs(y-7.798)*99.)*bank;
                    c+=vec3(.008,.018,.032)*clouds.b*view;
                    c*=.68+.32*smoothstep(6.712,7.154,y);
                    if(wet>.002){
                        // Short runs of water trail diagonally under the gutter.
                        vec2 uv=vec2(local.x-y*(.11+.17*speed),y+time*.156);
                        float run=texture2D(film,uv*vec2(.155,.012)).a;
                        float streak=smoothstep(.57,.98,run)*(.082+.56*rim+.117*reflected);
                        c=mix(c,c*.926+vec3(.043,.087,.126)*streak,wet);
                    }
                }
                if(y<6.729){
                    c*=.5+.45*smoothstep(6.736,6.98,7.072-(y-6.))+.13*grain.g;
                    c+=vec3(.004,.008,.013)*exp(-abs(y-6.124)*3.92)*(.58+.42*wash.a);
                }
                float atEnd=max(local.x-17.,-53.-local.x);
                if(atEnd>.61){
                    float front=smoothstep(.61,1.,atEnd);
                    float curves=exp(-abs(z-1.206)*14.);
                    c*=1.-.17*front*(1.-curves);
                    c+=vec3(.03,.077,.114)*curves*(.54+.4*clouds.g)*front;
                    c*=1.-.38*front*exp(-abs(y-6.941)*16.);
                }
                if(route==3. && y>6.64 && y<9.96 && (z>1.394 || atEnd>.77 || y>9.48)){
                    float corner=smoothstep(.52,1.02,atEnd);
                    float theta=corner*1.5707963;
                    float roll=smoothstep(9.47,9.97,y);
                    // Small changes in the tangent of the stamped sheet
                    // catch the strip of light on either side of the belt.
                    float swell=.048*sin((y-7.15)*3.38)+.014*sin(local.x*.84);
                    float belt=.062*exp(-abs(y-7.39)*5.4)-.061*exp(-abs(y-7.03)*6.5);
                    float curve=swell+belt+1.44*roll;
                    vec3 n=vec3(sign(local.x+18.)*sin(theta)*cos(curve),sin(curve),sign(local.z)*cos(theta)*cos(curve));
                    float roundEdge=4.*corner*(1.-corner);
                    vec3 city=cityLight(local,v,normalize(n),.73+.78*roundEdge);
                    float strip=exp(-abs(y-7.13-v.y*.044)*74.)+exp(-abs(y-7.62)*98.);
                    strip+=.72*exp(-abs(y-9.335+v.y*.18)*43.)+.56*exp(-abs(y-9.68+v.y*.15)*56.);
                    float flare=exp(-abs(y-7.38+.094*v.y)*4.4)+.5*exp(-abs(y-9.33)*7.);
                    float skim=pow(1.-clamp(dot(n,v),0.,1.),2.);
                    float coverage=.41+.59*smoothstep(.18,.53,edge+corner);
                    float gloss=(.33+.67*wet)*(.62+skim*.42+flare*.39)*coverage;
                    float facing=abs(dot(normalize(cross(dFdx(local),dFdy(local))),n));
                    gloss*=smoothstep(.1,.83,facing)*(1.-smoothstep(9.72,9.96,y))*(1.-.39*roundEdge);
                    c*=1.-.12*gloss;
                    c+=gloss*(city*city*vec3(.203,.214,.221)+city*.019);
                    c+=strip*gloss*(vec3(.017,.031,.041)+city*.19);
                }
                float cap=smoothstep(9.4,9.935,y);
                float trace=.19+cap*.51+.32*exp(-abs(y-9.55)*11.)+.13*bank;
                if(route==5.)c=c*vec3(1.57,.91,.68)+vec3(.237,.064,.028)*trace;
                if(route==3.)c+=vec3(.029,.006,.028)*trace*pow(.5+.5*sin(.64*x),3.);
                if(route==2.)c+=vec3(.069,.013,.031)*trace;
                if(route==6.)c*=vec3(.69,.85,.71);
                if(route==4.)c+=vec3(.004,.068,.049)*trace;
                if(route==1.){
                  float ice=cap*smoothstep(.14,.62,.51*grain.r+.26*wash.b+.22*clouds.g);
                  c+=vec3(.216,.27,.326)*ice*(1.-smoothstep(10.013,10.41,y))*(.48+.54*bank);
                }
                gl_FragColor=vec4(c*mask,1.);
                #include <colorspace_fragment>
                #include <fog_fragment>
            }
        `
    });
}

// One shader for both the long rails and the instanced spans. The local
// travelling coordinate keeps mineral staining and mortar fixed to the pier.
function masonry(weather) {
    return new THREE.ShaderMaterial({
        vertexColors:true,side:THREE.DoubleSide,fog:true,
        uniforms:{...THREE.UniformsUtils.clone(THREE.UniformsLib.fog),...weather},
        vertexShader:`
            #include <fog_pars_vertex>
            varying vec3 tint,world;
            void main(){
                vec4 p=vec4(position,1.);
                #ifdef USE_INSTANCING
                    p=instanceMatrix*p;
                #endif
                world=(modelMatrix*p).xyz;
                tint=color;
                vec4 mvPosition=viewMatrix*vec4(world,1.);
                gl_Position=projectionMatrix*mvPosition;
                #include <fog_vertex>
            }
        `,
        fragmentShader:`
            #include <fog_pars_fragment>
            varying vec3 tint,world;
            uniform sampler2D film;
            uniform float travel,wet,time,route;
            float groove(float x,float radius){
                float w=max(.0015,fwidth(x));
                return 1.-smoothstep(radius-w,radius+w,abs(x));
            }
            void main(){
                float x=world.x+travel;
                float z=abs(world.z),y=world.y;
                vec3 c=tint;
                float car=smoothstep(-55.,-53.,world.x)*(1.-smoothstep(17.,19.,world.x));
                if(y<5.01) {
                    vec2 st=vec2(x+z*.58,y-z*.064);
                    vec4 patina=texture2D(film,st*vec2(.016,.0056));
                    vec4 salt=texture2D(film,st*.133);
                    float tide=1.-smoothstep(.25,.71,y+.33*patina.r);
                    float stain=.44+.36*patina.x+.27*salt.g+.14*patina.b;
                    float cap=.40+.60*smoothstep(.0,.54,abs(y-2.94));
                    float shadow=1.-.59*exp(-abs(y-4.94)*8.);
                    float face=smoothstep(1.91,2.12,z);
                    c*=stain*cap*shadow*(.78+.22*face);
                    c*=1.-.22*groove(fract(y*2.2)-.5,.018)*face;
                    c*=1.-.18*groove(fract(st.x*.81+.5*floor(y*2.2))-.5,.012)*face;
                    float moisture=1.-smoothstep(.13,.45,y+.19*salt.r);
                    c*=1.-.44*moisture;
                    c+=vec3(.003,.013,.015)*tide*(.59+.41*sin(2.31*st.x+time*.82));
                    c+=vec3(.007,.019,.026)*exp(-abs(y-.125+.068*patina.g)*8.)*salt.r;
                    float reflection=exp(-abs(y-.77)*1.01)*(.14+.86*salt.g);
                    c+=vec3(.002,.008,.012)*reflection;
                }else if(y<6.48){
                    vec4 dust=texture2D(film,vec2(x*.056,(y+z)*.192));
                    vec3 eye=normalize(cameraPosition-world);
                    float sides=smoothstep(1.43,2.47,z);
                    float asphalt=1.-smoothstep(5.7,5.942,y);
                    float rail=smoothstep(5.85,6.,y)*(1.-smoothstep(.09,.24,abs(z-.854)));
                    float contact=1.-.72*car*(1.-.81*sides);
                    c*=contact*(.52+.36*dust.r+.247*dust.g);
                    c*=1.-.65*asphalt*exp(-abs(z-.854)*5.3);
                    c*=1.-.45*car*exp(-abs(y-5.593)*6.);
                    float moving=.5+.5*cos(x*.86+z*1.28);
                    c+=vec3(.038,.061,.077)*rail*moving*(.51+.49*dust.b)*contact;
                    c+=vec3(.015,.023,.037)*sides*exp(-abs(y-5.779)*38.)*moving;
                    float beam=exp(-abs(world.x-23.)*.187)*smoothstep(17.8,20.,world.x);
                    c+=vec3(.145,.074,.027)*beam*(.34+.66*dust.b)*(1.-.75*sides);
                    c+=vec3(.018,.010,.003)*sides*car*(.68+.32*cos(world.x*3.272))*(1.+wet);
                    c*=1.-.27*groove(fract(x/2.8)-.5,.018)*sides;
                }
                if(route==1.){
                  float ledge=.6*exp(-abs(y-5.76)*27.)+.3*exp(-abs(y-3.419)*37.)+.27*exp(-abs(y-.63)*37.);
                  c+=vec3(.141,.199,.268)*ledge*(1.-.69*car);
                }
                if(route==5.)c*=vec3(1.97,.88,.61);
                if(route==4.)c*=vec3(.66,1.,.85);
                gl_FragColor=vec4(c,1.);
                #include <colorspace_fragment>
                #include <fog_fragment>
            }
        `
    });
}

export function createRail(scene) {

    const light = new THREE.MeshBasicMaterial({
        vertexColors:true, side:THREE.DoubleSide, transparent:true, map:lightMap(),
        blending:THREE.AdditiveBlending, depthWrite:false, fog:false, forceSinglePass:true
    });
    const b = new Batch(), g = new Batch(true);
    b.glass=new Glass();
    for(let i=0;i<4;i++) car(b,g,i);
    b.offset=0; b.sx=b.sz=1;
    for(const x of [0,-18,-36]) {
        b.box(x,8.105,0,.661,2.742,2.397,0x061020,0x142136);
        for(let i=-2;i<=2;i++) b.box(x+i*.084,8.105,0,.039,2.759,2.533,0x182737,0x1d3449);
    }
    const weather={jetty:{value:reflectedShore()},route:{value:0},wet:{value:0},time:{value:0},speed:{value:.62},film:{value:wetFilm()},travel:{value:0}};
    const opaque=masonry(weather);
    const train = new THREE.Mesh(b.geometry(),enamel(weather));
    train.name='Sleeper';
    const glow = new THREE.Mesh(g.geometry(),light);
    glow.name='Cab and compartment glow';
    const windows=b.glass.mesh(weather);
    const spray=roofRain(weather);
    train.add(glow,windows,spray);
    const a = new Batch(), repeat = new Batch();
    deck(a); span(repeat);
    const track = new THREE.Mesh(a.geometry(),opaque);
    track.name='Track';
    const arches = new THREE.InstancedMesh(repeat.geometry(),opaque,18);
    arches.name='Viaduct';
    const m = new THREE.Matrix4();
    for(let i=0;i<arches.count;i++) arches.setMatrixAt(i,m.makeTranslation((i-9)*SPAN,0,0));
    scene.add(train,track,arches);
    function update(time,distance,intensity=0,speed=.62,route=0) {
        weather.route.value=route;
        weather.wet.value=intensity;
        weather.time.value=time;
        weather.speed.value=speed;
        spray.visible=intensity>.002;
        train.material.uniforms.travel.value=distance;
        train.position.y = speed===0?0:.006*Math.sin(time*1.79) + .003*Math.sin(time*2.93);
        train.position.z = speed===0?0:.012*Math.sin(time*.85);
        arches.position.x = SPAN*.5 - ((distance+SPAN*.5)%SPAN+SPAN)%SPAN;
    }
    update(0,0);
    return {update};
}

// Amahama, a single-track stop on the viaduct. Coordinates in metres.
// The caller moves the platform group along x. All signs, grime, puddles and
// suspended water are attached to local coordinates, including in the mirror.
export function buildStation(group,scene,camera,renderer,mobile=false){
  const T=THREE;
  const damp={value:0},season={value:0};
  let eco=false;
  const floor=6.46, clock={value:0}, wind={value:0};
  const {sin,cos,PI}=Math,tau=PI*2;
  const V=(x,y,z)=>new T.Vector3(x,y,z);
  let seed=299124;
  const rnd=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  const pos=[],col=[],norm=[],idx=[],light=[],halo=[],c=new T.Color(),up=V(0,1,0),side=V(0,0,1);
  const steel=0x56636a,iron=0x283843,edge=0x819097,dark=0x152231,wood=0x97553a,brass=0xd5a368;
  const pine=0x447270,teal=0x2b4d51,concrete=0x657081;
  function vert(p,n,color,k,l){
    pos.push(p.x,p.y,p.z);norm.push(n.x,n.y,n.z);c.set(color);
    col.push(c.r*k,c.g*k,c.b*k);light.push(l);
  }
  function quad(a,b,c,d,tone,k=1,u=k,l=0){
    const n=b.clone().sub(a).cross(d.clone().sub(a)).normalize(),i=pos.length/3;
    vert(a,n,tone,k,l);vert(b,n,tone,k,l);vert(c,n,tone,u,l);vert(d,n,tone,u,l);
    idx.push(i,i+1,i+2,i,i+2,i+3);
  }
  function box(x,y,z,w,h,d,color,k=1,l=0){
    const a=x-w*.5,b=x+w*.5,r=z-d*.5,s=z+d*.5,t=y+h*.5,u=y-h*.5;
    quad(V(a,u,s),V(b,u,s),V(b,t,s),V(a,t,s),color,k*.74,k,l);
    quad(V(b,u,r),V(a,u,r),V(a,t,r),V(b,t,r),color,k*.84,k,l);
    quad(V(a,u,r),V(a,u,s),V(a,t,s),V(a,t,r),color,k*.82,k,l);
    quad(V(b,u,s),V(b,u,r),V(b,t,r),V(b,t,s),color,k*.86,k,l);
    quad(V(a,t,s),V(b,t,s),V(b,t,r),V(a,t,r),color,k,k,l);
    quad(V(a,u,r),V(b,u,r),V(b,u,s),V(a,u,s),color,k*.66,k*.66,l);
  }
  function rod(a,b,r,col,r2=r,count=8,k=1,l=0){
    const axis=b.clone().sub(a).normalize();
    const u=axis.clone().cross(Math.abs(axis.y)>.95?side:up).normalize(),w=axis.clone().cross(u);
    const start=pos.length/3;
    for(let j=0;j<count;j++){
      const n=u.clone().multiplyScalar(cos(j*tau/count)).addScaledVector(w,sin(j*tau/count));
      vert(a.clone().addScaledVector(n,r),n,col,k*.91,l);
      vert(b.clone().addScaledVector(n,r2),n,col,k,l);
      const i=start+j*2,m=start+2*((j+1)%count);
      idx.push(i,m,m+1,i,m+1,i+1);
    }
  }
  const post=(x,y,z,r,h,c,r2=r,k=1,l=0)=>rod(V(x,y,z),V(x,y+h,z),r,c,r2,14,k,l);
  function pipe(points,r,c,n=8){
    for(let j=1;j<points.length;j++)rod(V(...points[j-1]),V(...points[j]),r,c,r,n);
  }
  const glow=(x,y,z,w,h,strength)=>halo.push([x,y,z,w,h,strength]);
  const noise=`
    float hash(vec2 p){
      vec3 v=fract(p.xyx*vec3(.1031,.11369,.13787));
      v+=dot(v,v.yzx+19.19);
      return fract((v.x+v.y)*v.z);
    }
    float fb(vec2 p){
      vec2 a=floor(p),d=fract(p);d=d*d*(3.-2.*d);
      return mix(mix(hash(a),hash(a+vec2(1,0)),d.x),
                 mix(hash(a+vec2(0,1)),hash(a+1.),d.x),d.y);
    }
    float period(float x,float span){return mod(x+.5*span,span)-.5*span;}
    float sq(float x){return x*x;}
    float spot(vec2 offset){return exp(-dot(offset,offset));}
    float stripe(float x,float halfWidth){
      float aa=max(.0003,.66*fwidth(x));
      return 1.-smoothstep(halfWidth-aa,halfWidth+aa,abs(x));
    }
    float flood(vec2 p){
      float roof=smoothstep(-33.,-29.,p.x)*(1.-smoothstep(5.,9.,p.x));
      float covered=spot(vec2(period(p.x-3.,6.)*.32,(p.y-4.18)*.59));
      float yard=spot(vec2(period(p.x,9.)*.27,(p.y-5.17)*.45));
      return mix(yard,covered,roof);
    }
  `;
  // One additional scene pass, below the platform and looking up. The reflected
  // near plane lies on the tiles, so the concrete slab, sea and bridge below it
  // never obscure the view. Layer 1 is screen space rain or glass.
  const mirror=new T.PerspectiveCamera(), mvp=new T.Matrix4(), screen=new T.Vector2();
  const target=new T.WebGLRenderTarget(1,1,{depthBuffer:true});
  const above=new T.Plane(), clip=new T.Vector4(), farCorner=new T.Vector4(), aim=V(0,0,0);
  const reflection={value:target.texture}, strength={value:0};
  function reflect(){
    strength.value=0;
    if(!group.visible||damp.value<=.002)return;
    camera.updateWorldMatrix(true,false);
    mirror.position.setFromMatrixPosition(camera.matrixWorld);
    if(mirror.position.y<=floor+.006)return;
    renderer.getDrawingBufferSize(screen);
    // Portrait and landscape use the same pixel budget. Keep mobile and
    // battery-saving passes smaller than the main frame.
    const length=mobile?(eco?576:864):(eco?1152:1920);
    const scale=Math.min(1,length/Math.max(screen.x,screen.y),
      Math.sqrt(length*length*.5625/Math.max(1,screen.x*screen.y)));
    target.setSize(Math.max(1,Math.round(screen.x*scale)),Math.max(1,Math.round(screen.y*scale)));
    mirror.position.y=2*floor-mirror.position.y;
    camera.getWorldDirection(aim);aim.y*=-1;
    mirror.up.setFromMatrixColumn(camera.matrixWorld,1);mirror.up.y*=-1;
    mirror.lookAt(aim.add(mirror.position));
    mirror.updateMatrixWorld();
    mirror.near=camera.near;mirror.far=camera.far;
    const proj=mirror.projectionMatrix.copy(camera.projectionMatrix);
    above.set(up,-floor).applyMatrix4(mirror.matrixWorldInverse);
    clip.set(above.normal.x,above.normal.y,above.normal.z,above.constant);
    farCorner.set(Math.sign(clip.x),Math.sign(clip.y),1,1).applyMatrix4(camera.projectionMatrixInverse);
    const reach=farCorner.dot(clip);
    if(reach<=.00001)return;
    clip.multiplyScalar(2/reach);
    const e=proj.elements;
    e[2]=clip.x;e[6]=clip.y;e[10]=clip.z+1;e[14]=clip.w;
    mirror.projectionMatrixInverse.copy(proj).invert();
    mvp.multiplyMatrices(proj,mirror.matrixWorldInverse);
    const current=renderer.getRenderTarget(),visible=surface.visible;
    surface.visible=false;
    try {
      renderer.setRenderTarget(target);
      renderer.render(scene,mirror);
      strength.value=1;
    } finally {
      renderer.setRenderTarget(current);
      surface.visible=visible;
    }
  }
  // Granite edge, glazed earthenware tactile tiles and polished wet concrete.
  const deck=new T.PlaneGeometry(66,5.07);
  deck.rotateX(-PI/2);deck.translate(-10,floor,4.465);
  const surface=new T.Mesh(deck,new T.ShaderMaterial({
    uniforms:{clock,wind,damp,season,reflection,strength,mirrorVP:{value:mvp}},
    vertexShader:`
      varying vec3 point,eye;varying vec4 reflected;
      uniform mat4 mirrorVP;
      void main(){
        point=position;
        eye=-(modelViewMatrix[3].xyz*mat3(modelViewMatrix));
        reflected=mirrorVP*modelMatrix*vec4(position,1.);
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader:`
      varying vec3 point,eye;varying vec4 reflected;
      uniform float clock,wind,damp,season,strength;
      uniform sampler2D reflection;
      ${noise}
      // A rain impact expands about an irregular point, then decays completely
      // before the next impact. The intervals differ from cell to cell.
      vec3 ring(vec2 p){
        vec2 id=floor(p);
        float h=hash(id),k=hash(id+.36),s=hash(id+23.);
        vec2 r=fract(p)-.5-.39*vec2(k-.5,s-.5);
        float age=fract(clock*(.56+.49*k)+h);
        float d=length(r),wave=d-age*.48;
        float fade=(1.-smoothstep(.1,.63,age))*smoothstep(0.,.042,age);
        float a=cos(184.*wave)*exp(-362.*wave*wave)*fade;
        return vec3(r/max(.001,d)*a,a);
      }
      void main(){
        vec2 p=point.xz;
        float x=p.x,z=p.y;
        vec3 ray=normalize(point-eye);
        float d=length(point-eye), light=flood(p);
        float fine=fb(p*122.)-.5, rock=fb(p*27.)-.5;
        float rough=.58*fb(p*.85)+.24*fb(p*2.4)+.12*fb(p*8.)+.06*fb(p*22.)-.5;
        float runoff=spot(vec2(0.,(z-4.29)/1.26));
        float pool=spot(vec2((x-17.42)/1.81,(z-4.98)/.84));
        float wet=smoothstep(-.087,.025,rough+.098*runoff+.156*pool+.027-.093*(1.-damp))*smoothstep(0.,.39,damp);
        vec3 c=vec3(.157,.201,.246)+vec3(.245,.15,.076)*light;
        float tx=period(x,.68),tz=period(z-1.93,.635);
        float grid=max(stripe(tx,.0042),stripe(tz,.0042));
        c*=.89+.32*rock+.22*fine+.16*rough+.17*hash(floor(p/vec2(.68,.635)));
        c*=1.-.42*grid;
        c+=.047*stripe(tz-.007,.003);
        if(z<2.374){
          c=mix(c,vec3(.364,.389,.394)*(.76+.34*light),.71);
          c*=1.-.5*stripe(period(x,.52),.008)-.36*stripe(period(z,.061),.004);
          c+=vec3(.36,.32,.24)*stripe(z-2.285,.023);
          c+=vec3(.72,.31,.031)*stripe(z-1.962,.022);
        }
        // Raised studs catch separate pinpoints of light and cast tiny shadows.
        float caution=abs(z-2.735);
        if(caution<.178){
          vec2 b=vec2(period(x,.06),period(z-2.735,.06));
          float radius=length(b), dotMask=stripe(radius,.015);
          float shade=1.-.34*stripe(length(b+vec2(.003,.007)),.016);
          c=vec3(.84,.538,.117)*(.68+.39*light+.09*rock)*shade;
          c+=vec3(.16,.114,.071)*dotMask;
          c+=vec3(.41,.313,.144)*stripe(length(b-vec2(.003,.008)),.005);
          c*=1.-.49*stripe(period(x-.03,.30),.0035)-.54*stripe(caution-.168,.004);
        }
        float drain=abs(z-6.624);
        if(drain<.097) {
          c*=.37+.24*stripe(drain-.074,.008);
          c+=vec3(.062,.098,.143)*stripe(period(x,.029),.006);
        }
        float shadow=spot(vec2(period(x,6.)/.31,(z-5.72)/.32));
        float bx=min(abs(period(x-3.,12.)),abs(x+3.));
        float bench=spot(vec2(bx/1.62,(z-5.87)/.71));
        float foot=spot(vec2(min(bx,abs(bx-1.12))/.129,(z-5.93)/.377));
        float postShade=spot(vec2(min(abs(x-12.),abs(x+37.))/.208,(abs(z-5.43)-1.094)/.211));
        float base=spot(vec2(period(x,9.)/.32,(z-6.49)/.296));
        float under=1.-min(.89,.69*shadow+.53*bench+.53*foot+.68*postShade+.56*base);
        float covered=smoothstep(-31.,-30.,x)*(1.-smoothstep(6.,7.,x))*
                      smoothstep(2.2,2.94,z);
        // Shelter interrupts falling drops. Open platforms collect snow on the
        // mountain route and frost on the ice lake, without rain rings.
        if(season==1.||season==4.){
          float snow=season==1.?.89:.40;
          float drift=smoothstep(-.31,.095,rough+.095*rock+.049*fine+.072-.25*covered);
          float fresh=snow*(.21+.79*drift)*(1.-.27*grid);
          if(caution<.178||z<2.374)fresh*=.34;
          c=mix(c,vec3(.49,.587,.72)*(.88+.13*rock+.18*fine)+light*vec3(.32,.19,.09),fresh);
        }
        if(season==5.)c*=vec3(1.23,1.,.85);
        c+=vec3(.18,.121,.054)*spot(vec2((x-12.)*.51,(z-5.45)*1.13));
        c*=under*(1.-.24*wet);
        if(strength>.001){
          vec3 rings=(ring(p*1.72)+.7*ring(p*2.47+16.9))*(1.-.91*covered)*(1.-smoothstep(8.,27.,d))*sqrt(damp);
          float breaks=mix(1.,.12,wet);
          float breeze=(.015+.037*wind)*clock;
          vec2 ripple=vec2(fb(p*vec2(6.,9.)+breeze),fb(p*vec2(8.,12.)-breeze))-.5;
          vec2 chop=vec2(rock+.34*fine,fb(p*vec2(30.,16.)+.13*clock)-.5);
          vec2 jitter=ripple*vec2(.0037,.0091)+chop*vec2(.018,.041)*breaks;
          jitter+=rings.xy*vec2(.008,.017);
          vec2 uv=.5+.5*reflected.xy/max(.0001,reflected.w)+jitter;
          vec2 blur=vec2(.0023,.0069)*breaks;
          vec3 reflectedLight=.46*texture2D(reflection,uv).rgb;
          reflectedLight+=.175*texture2D(reflection,uv+blur).rgb;
          reflectedLight+=.175*texture2D(reflection,uv-blur).rgb;
          reflectedLight+=.095*texture2D(reflection,uv+blur*vec2(-1.4,1.6)).rgb;
          reflectedLight+=.095*texture2D(reflection,uv-blur*vec2(-1.4,1.6)).rgb;
          float grazing=pow(1.-abs(ray.y),2.);
          float coat=mix(.155,.77,wet)*(.42+.72*grazing)*smoothstep(0.,.27,damp);
          coat*=1.-.57*grid;
          if(caution<.178)coat*=.22;
          if(z<2.374)coat*=.58;
          if(drain<.097)coat*=.11;
          c=pow(max(vec3(0.),mix(pow(max(c,vec3(0.)),vec3(2.2)),reflectedLight,coat)),vec3(1./2.2));
          c+=vec3(.064,.092,.122)*rings.z*wet;
        }
        c=mix(c,vec3(.107,.178,.243),smoothstep(13.,106.,d)*.65);
        gl_FragColor=vec4(pow(clamp(c,0.,1.),vec3(2.2)),1.);
        #include <colorspace_fragment>
      }`
  }));
  group.add(surface);
  box(-10,6.21,4.465,66,.485,5.07,concrete);
  box(-10,5.835,4.49,65.8,.34,4.72,iron);
  for(const z of [2.27,4.51,6.65]){
    box(-10,5.42,z,66,.69,.23,teal);
    box(-10,5.06,z,66,.074,.41,steel);
  }
  for(let x=-42;x<=22;x+=8){
    box(x,2.11,5.4,.92,5.84,1.04,concrete);
    box(x,4.88,4.44,1.14,.44,5.02,concrete);
    for(let s of [-1,1])rod(V(x,2.82,5.4),V(x,4.98,4.5+2.02*s),.22,steel,.22,5);
  }
  for(let x=-43;x<=23;x+=1.5){
    box(x,7.026,6.93,.066,1.13,.066,teal);
    box(x,6.52,6.93,.139,.113,.12,iron);
    box(x,7.586,6.93,.11,.055,.113,edge);
  }
  for(let y of [6.73,7.04,7.32,7.573])rod(V(-43,y,6.93),V(23,y,6.93),y>7.4?.045:.021,steel);
  for(let x of [-43,23]) {
    box(x,7.02,4.81,.076,1.11,.087,teal);
    for(let y of [6.91,7.56])rod(V(x,y,2.24),V(x,y,6.93),.041,steel);
    box(x,7.027,2.25,.081,1.14,.079,steel);
  }

  // Riveted columns, cantilever braces and wood-lined weather boards.
  for(let x=-30;x<=6;x+=6){
    box(x,6.68,5.72,.38,.44,.4,concrete);
    box(x,6.92,5.72,.342,.071,.34,steel);
    box(x,8.585,5.72,.169,3.34,.195,pine);
    for(let s of [-1,1]){
      box(x+.084*s,8.58,5.72,.026,3.24,.23,teal);
      for(let a of [-1,1])for(let j of [7.08,7.22,9.14,9.25,9.78]){
        rod(V(x+.09*s,j,5.72+.071*a),V(x+.112*s,j,5.72+.071*a),.019,edge,.006,7);
      }
    }
    box(x,9.978,4.56,.16,.178,4.61,teal);
    box(x,10.081,4.56,.204,.042,4.63,edge);
    rod(V(x,8.91,5.72),V(x,10,3.58),.083,teal,.085,4);
    rod(V(x,9.06,5.72),V(x,10,6.68),.074,teal,.074,4);
    for(let s of [-1,1])rod(V(x,9.06,5.72),V(x+s*1.21,10.02,5.72),.073,pine,.073,4);
    for(let z of [2.5,4.56,6.65])box(x,10.19,z,.143,.31,.139,wood);
    if(x%12===0)pipe([[x,10.296,6.875],[x,9.77,6.88],[x,9.49,5.94],[x,6.7,5.94],[x,6.53,6.24]],.054,steel);
  }
  for(let z=2.37;z<6.92;z+=.188)box(-12,10.352-.067*(z-4.5),z,37,.127,.183,z%1<.51?0x785347:0x69433b);
  for(let x=-30.46;x<6.52;x+=.51)
    rod(V(x,10.6,2.19),V(x,10.276,6.92),.039,0x42606b,.039,5);
  for(let z of [2.204,4.55,6.886]){
    box(-12,10.287-.067*(z-4.5),z,37.17,.326,.146,teal);
    box(-12,10.467-.067*(z-4.5),z,37.3,.069,.196,steel);
    box(-12,10.133-.067*(z-4.5),z,37.22,.031,.188,edge);
  }
  for(let x=-27;x<=3;x+=6){
    for(let a of [-.44,.44])post(x+a,9.69,4.12,.013,.65,iron);
    box(x,9.739,4.12,1.58,.116,.296,iron);
    box(x,9.657,4.12,1.44,.061,.23,0xffedb4,1,1.6);
    for(let i=-3;i<=3;i++)box(x+i*.202,9.672,4.12,.015,.094,.241,steel);
    glow(x,9.625,4.12,3.91,1.71,.47);
  }
  function lamp(x){
    const z=6.49;
    post(x,floor,z,.194,.16,concrete);
    post(x,6.62,z,.131,.57,teal,.091);
    post(x,7.11,z,.078,3.22,pine,.054);
    for(const y of [6.72,7.13,7.19,9.58,10.28])post(x,y,z,y<8?.118:.081,.057,steel);
    pipe([[x,10.22,z],[x,10.44,z-.04],[x,10.55,z-.18],[x,10.55,5.23],[x,10.51,5.12],[x,10.37,5.07],[x,10.28,5.07]],.048,teal,12);
    rod(V(x,9.63,z),V(x,10.53,5.56),.027,steel);
    post(x,10.25,5.07,.112,.08,iron);
    post(x,10.019,5.07,.383,.248,pine,.118,.62);
    post(x,9.987,5.07,.399,.044,steel);
    post(x,9.96,5.07,.355,.036,0xffcc81,.355,1,1.05);
    post(x,9.926,5.07,.196,.062,0xffe3ab,.333,1,1.34);
    post(x,9.765,5.07,.112,.162,0xffdf9e,.197,1,1.9);
    post(x,9.701,5.07,.001,.065,0xffd597,.115,1,1.85);
    glow(x,9.832,5.07,4.6,4.6,.56);
  }
  for(const x of [-36,9,18])lamp(x);
  function seat(x,z){
    for(const a of [-1.12,0,1.12]){
      const u=x+a;
      box(u,6.504,z,.136,.09,.67,iron);
      for(const d of [-.213,.213])rod(V(u,6.52,z+d),V(u,6.934,z+d*.63),.052,teal,.053,5);
      box(u,6.865,z,.071,.069,.67,pine);
      rod(V(u,6.68,z+.151),V(u,7.48,z+.391),.044,teal,.042,5);
      pipe([[u,6.88,z-.21],[u,7.10,z-.21],[u,7.164,z-.16],[u,7.171,z+.235],[u,7.082,z+.31]],.024,brass);
      for(const h of [6.999,7.12,7.24,7.361,7.481])rod(V(u,h,z+.216+(h-7)*.31),V(u,h,z+.239+(h-7)*.31),.015,brass,.005);
    }
    for(let j=0;j<5;j++){
      const c=j%2?0x93573f:0xb0794e;
      box(x,6.93,z-.244+j*.113,2.71,.064,.105,c);
      box(x,7.012+j*.114,z+.257+j*.034,2.71,.104,.057,c);
    }
  }
  for(const x of [-27,-15,-3,3,15])seat(x,5.93);
  function print(w,h,draw){
    const cv=document.createElement('canvas');const resolution=mobile?.5:1;
    cv.width=w*resolution;cv.height=h*resolution;
    const p=cv.getContext('2d');p.scale(resolution,resolution);
    const text=(s,x,y,n,color='#132d34',font='sans-serif')=>{
      p.fillStyle=color;p.textAlign='center';p.textBaseline='middle';p.font='bold '+n+'px '+font;p.fillText(s,x,y);
    };
    draw(p,text);
    for(let i=0;i<w*h/57;i++){
      p.fillStyle=i%2?'#bda8800f':'#0921300a';p.fillRect(rnd()*w,rnd()*h,2+rnd()*3,2);
    }
    const map=new T.CanvasTexture(cv);map.colorSpace=T.SRGBColorSpace;map.anisotropy=mobile?2:8;
    return new T.MeshBasicMaterial({map,side:T.FrontSide});
  }
  function panel(x,y,z,w,h,s,m,round=false){
    const mesh=new T.Mesh(round?new T.CircleGeometry(w/2,80):new T.PlaneGeometry(w,h),m);
    mesh.position.set(x,y,z);mesh.rotation.y=s*PI/2;group.add(mesh);
  }
  // Open sign case. The illustrated fronts are the ONLY surfaces in the
  // central opening. No depth bias, no hidden slab behind either decal.
  function frame(x,y,z,depth,W,H,w,h,color){
    const rim=(X,width,height)=>[
      V(X,y-height/2,z-width/2),V(X,y+height/2,z-width/2),
      V(X,y+height/2,z+width/2),V(X,y-height/2,z+width/2)];
    const lo=rim(x-depth/2,W,H),hi=rim(x+depth/2,W,H);
    const innerLo=rim(x-depth/2,w,h),innerHi=rim(x+depth/2,w,h);
    for(let j=0;j<4;j++){
      const k=(j+1)%4;
      quad(hi[j],hi[k],innerHi[k],innerHi[j],color,.86,.86);
      quad(lo[k],lo[j],innerLo[j],innerLo[k],color,.82,.82);
      quad(lo[j],lo[k],hi[k],hi[j],color,.92,.92);
    }
  }
  const enamel=print(1536,768,(p,text)=>{
    const bg=p.createLinearGradient(0,0,0,768);
    bg.addColorStop(0,'#dfd5b3');bg.addColorStop(.21,'#fff5d4');bg.addColorStop(.8,'#d7d6bd');bg.addColorStop(1,'#9dabac');
    p.fillStyle=bg;p.fillRect(0,0,1536,768);
    p.fillStyle='#184944';p.fillRect(0,477,1536,114);
    text('雨 浜',768,181,250,'#1f3033','"Noto Sans TC","Yu Gothic",sans-serif');
    text('あ ま は ま',768,397,82);
    text('A M A H A M A',768,535,52,'#eae1c5');
    text('汐 見',252,680,77);text('月 浦',1284,680,77);
    text('◀',94,537,65,'#faedd5');text('▶',1440,537,65,'#faedd5');
    p.lineWidth=11;p.strokeStyle='#205651';p.beginPath();p.arc(170,155,107,0,tau);p.stroke();
    text('N T',170,108,53);text('06',170,192,87);
    p.lineWidth=8;p.strokeStyle='#4a5754';p.strokeRect(8,8,1520,752);
    for(const x of [39,1498])for(const y of [37,733]){
      p.fillStyle='#665648';p.beginPath();p.arc(x,y,8,0,tau);p.fill();
    }
  });
  const direction=print(1536,390,(p,text)=>{
    p.fillStyle='#d9cfaa';p.fillRect(0,0,1536,390);
    p.fillStyle='#1e393c';p.fillRect(0,0,367,390);
    text('1',185,209,295,'#fff0c8');
    text('汐見・月浦  方面',955,143,125);
    text('for Shiomi  &  Tsukiura',939,291,67);
    p.fillStyle='#a95b35';p.fillRect(365,0,25,390);
  });
  const dial=print(512,512,(p,text)=>{
    p.fillStyle='#e7d9b3';p.fillRect(0,0,512,512);p.translate(256,256);
    for(let i=0;i<60;i++){
      const a=i*PI/30;
      p.fillStyle='#262f33';p.save();p.rotate(a);p.fillRect(i%5?-2:-5,-234,i%5?4:10,i%5?13:28);p.restore();
      if(i%5===0)text(i===0?'12':String(i/5),174*sin(a),-174*cos(a),48);
    }
    for(let [a,w,h] of [[-.378,17,117],[1.885,10,184]]){
      p.save();p.rotate(a);p.fillRect(-w*.5,-h,w,h+25);p.restore();
    }
    p.fillStyle='#aa412b';p.beginPath();p.arc(0,0,15,0,tau);p.fill();
  });
  for(const x of [-37,12]){
    for(const side of [-1,1]){
      const z=5.43+side*1.094;
      box(x,7.752,z,.108,2.57,.106,pine);
      box(x,6.608,z,.228,.294,.243,concrete);
      box(x,9.035,z,.169,.073,.153,steel);
      panel(x+side*.088,7.92,5.43,2.226,1.113,side,enamel);
      box(x+side*.156,8.575,5.43,.153,.04,1.87,0xffe8ac,1,1.42);
      glow(x+.223*side,8.557,5.43,.54,1.41,.12);
    }
    frame(x,7.92,5.43,.176,2.36,1.21,2.226,1.113,teal);
    box(x,8.675,5.43,.531,.149,2.549,pine);
    box(x,8.765,5.43,.568,.035,2.572,edge);
  }
  for(const x of [-28,4]){
    for(const s of [-1,1]){
      post(x,9.419,4.41+.82*s,.022,.823,steel);
      panel(x+.070*s,9.18,4.41,2.06,.522,s,direction);
      panel(x+.112*s,9.156,5.998,.749,.749,s,dial,true);
      const ring=new T.Mesh(new T.RingGeometry(.3745,.395,80),new T.MeshBasicMaterial({color:0x36545b}));
      ring.position.set(x+.112*s,9.156,5.998);ring.rotation.y=s*PI/2;group.add(ring);
    }
    frame(x,9.18,4.41,.14,2.139,.601,2.06,.522,iron);
    rod(V(x-.112,9.156,5.998),V(x+.112,9.156,5.998),.395,teal,.395,56);
    post(x,9.47,5.998,.036,.635,steel);
  }
  // Sea hydrangeas in old wooden planters outside the waiting area.
  for(const x of [-41,-32,-9,8,20.3]){
    const z=6.24;
    box(x,6.691,z,1.82,.451,.649,wood);
    for(let j=-5;j<=5;j++)box(x+j*.158,6.689,z-.334,.15,.431,.027,j%2?0x90604d:0x805039);
    for(const y of [6.552,6.87])box(x,y,z,1.834,.048,.719,teal);
    for(let j=0;j<27;j++){
      const a=V(x+rnd()*1.61-.81,6.888,z+rnd()*.48-.24);
      const b=a.clone().add(V(rnd()*.33-.17,.17+rnd()*.38,rnd()*.33-.17));
      rod(a,b,.009,0x567048,.004,4);
      for(let k=0;k<5;k++){
        const h=b.clone().lerp(a,k*.135),az=k*2.4+j;
        const end=h.clone().add(V(.233*cos(az),-.025+rnd()*.158,.23*sin(az)));
        const mid=end.clone().lerp(h,.5).add(V(0,.049,0)),s=V(.054*sin(az),0,-.054*cos(az));
        quad(h,mid.clone().add(s),end,mid.clone().sub(s),k%2?0x317162:0x2a5a4b,.66,1.61);
      }
      if(j%3)continue;
      const hue=j%2?0x8e9dee:0x9f8cce;
      const count=mobile?14:41;
      for(let k=0;k<count;k++){
        const a=k*2.4,rad=.116*sqrt01(k/count);
        const p=b.clone().add(V(rad*sin(a),sqrt01(1-k/count)*.126,rad*cos(a)));
        const u=V(.034*cos(a),.015,.025*sin(a)),s=V(.013,-.027,.027);
        quad(p.clone().sub(u),p.clone().add(s),p.clone().add(u),p.clone().sub(s),hue,.47+rnd(),1.11+rnd());
      }
    }
  }
  function sqrt01(x){return Math.sqrt(Math.max(0,x));}
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(pos,3));
  geo.setAttribute('normal',new T.Float32BufferAttribute(norm,3));
  geo.setAttribute('tint',new T.Float32BufferAttribute(col,3));
  geo.setAttribute('lit',new T.Float32BufferAttribute(light,1));geo.setIndex(idx);
  const fittings=new T.Mesh(geo,new T.ShaderMaterial({
    side:T.DoubleSide,uniforms:{season},
    vertexShader:`
      attribute vec3 tint;attribute float lit;
      varying vec3 color0,N,p,eye;varying float lamp;
      void main(){
        color0=tint;lamp=lit;N=normal;p=position;
        eye=-(modelViewMatrix[3].xyz*mat3(modelViewMatrix));
        gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
      }`,
    fragmentShader:`
      varying vec3 color0,N,p,eye;varying float lamp;
      uniform float season;
      ${noise}
      void main(){
        vec3 V=normalize(eye-p),n=normalize(N);
        float direct=flood(p.xz);
        float worn=fb(p.xy*24.+p.zy*vec2(31.,.2))-.5;
        float patina=fb(p.xz*13.+p.yy*4.)-.5;
        float under=step(-30.5,p.x)*step(p.x,6.5);
        vec3 lampPos=vec3(p.x-mix(period(p.x,9.),period(p.x-3.,6.),under),
          mix(9.86,9.63,under),mix(5.07,4.12,under));
        vec3 delta=lampPos-p;
        float intensity=8.1/(dot(delta,delta)+2.);
        vec3 key=normalize(delta),halfway=normalize(key+V);
        float spec=pow(max(0.,dot(n,halfway)),29.);
        vec3 ambient=vec3(.143,.214,.345)*(.79+.49*n.y-.23*n.z);
        vec3 tungsten=vec3(1.,.605,.294)*intensity*(.16+max(0.,dot(n,key)));
        vec3 c=color0*(ambient+tungsten)*(.89+.34*worn+.23*patina);
        // Warm timber slats pick up the rain's fine horizontal striations.
        if(color0.r>color0.b*1.35){
          float grain=fb(vec2(p.x*4.,(p.y+p.z)*129.))-.5;
          c*=.87+.26*grain+.061*sin(471.*(p.z+p.y)+grain);
        }
        c+=vec3(.253,.426,.63)*(.014+.055*max(n.y,0.));
        c+=vec3(.44,.228,.096)*spec*intensity*(.73+.58*patina);
        c*=.56+.44*smoothstep(0.,.64,p.y-6.46);
        if(season==1.||season==4.){
          float frost=season==1.?.88:.45;
          float fresh=frost*smoothstep(.38,.98,n.y)*(1.-.88*under*step(p.y,10.3));
          c=mix(c,vec3(.23,.329,.54)*(.97+.16*patina)+.67*tungsten,fresh);
        }
        if(season==5.)c*=vec3(1.46,1.,.83);
        if(lamp>.0)c=color0*lamp;
        c=mix(c,vec3(.024,.055,.108),smoothstep(13.,104.,length(p-eye))*.81);
        gl_FragColor=vec4(c,1.);
        #include <colorspace_fragment>
      }`
  }));
  group.add(fittings);
  const positions=[],sizes=[],quads=[],coords=[];
  for(const [x,y,z,w,h,k] of halo){
    const base=positions.length/3;
    for(let i=0;i<4;i++){
      positions.push(x,y,z);sizes.push(w,h,k);coords.push(i%2-.5,(i>>1)-.5);
    }
    quads.push(base,base+1,base+2,base+1,base+3,base+2);
  }
  const fog=new T.BufferGeometry();
  fog.setAttribute('position',new T.Float32BufferAttribute(positions,3));
  fog.setAttribute('scaleGlow',new T.Float32BufferAttribute(sizes,3));
  fog.setAttribute('uv',new T.Float32BufferAttribute(coords,2));fog.setIndex(quads);
  const bulbs=new T.Mesh(fog,new T.ShaderMaterial({
    transparent:true,blending:T.AdditiveBlending,depthWrite:false,
    vertexShader:`
      attribute vec3 scaleGlow;varying vec2 q;varying float power;
      void main(){
        vec4 p=modelViewMatrix*vec4(position,1.);q=uv;power=scaleGlow.z;
        p.xy+=uv*scaleGlow.xy;p.z+=.22;gl_Position=projectionMatrix*p;
      }`,
    fragmentShader:`
      varying vec2 q;varying float power;
      void main(){
        float r=dot(q,q);
        gl_FragColor=vec4(1.,.557,.219,power*(.67*exp(-97.*r)+.33*exp(-22.*r))*(1.-smoothstep(.18,.25,r)));
      }`
  }));
  group.add(bulbs);
  return function update(t,air,wet,route,savePower){
    season.value=route;
    damp.value=wet;
    eco=savePower;
    clock.value=t;
    wind.value=air;
    reflect();
  };
}
