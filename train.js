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

const glassShader=`
    #include <fog_pars_fragment>
    varying vec2 pane;
    varying vec3 point,dir;
    varying vec4 room;
    uniform float time,wet,speed;
    uniform sampler2D film;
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
    // Exposure, lamp temperature, blind height and layout are chosen per room.
    vec3 sleeper(vec2 ray) {
        vec2 wall=pane-ray*vec2(.145,.202);
        vec2 lamp=pane-ray*vec2(.066,.091);
        vec2 seat=pane-ray*vec2(.031,.048);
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
            c=mix(c,mix(tungsten,gold,.94-.23*sin(p.y*17.)),shade);
            c+=gold*.18*stroke(p.y+.076,.009)*stroke(p.x,.105);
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
        if(lounge){
            c=mix(c,umber,stroke(seat.y-.162,.019)*stroke(seat.x-.5,.236));
            c+=tungsten*.32*stroke(seat.y-.183,.007)*stroke(seat.x-.5,.24);
        }
        // Pleated drapes, half-drawn blackout shades and rail.
        float edge=min(pane.x,1.-pane.x);
        float width=.052+.037*cos(id*.86)+.068*pow(abs(pane.y-.292)*1.4,2.);
        float roll=.5+.5*cos(edge*141.+pane.y*1.89);
        vec3 fold=mix(umber*.68,tungsten*.49,roll);
        c=mix(c,fold,1.-smoothstep(width-blur,width+blur,edge));
        if(room.z>.02){
            float h=pane.y+room.z-1.;
            float sheen=pool(vec2(pane.x-.48,h),vec2(2.1,3.5));
            vec3 cloth=tungsten*(.31+.32*sheen+.053*glow)+umber*.62;
            c=mix(c,cloth,smoothstep(-blur,blur,h));
            c=mix(c,umber*.84,stroke(h,.011));
            c+=gold*.21*stroke(h+.013,.005);
        }
        // Local bounce and occlusion in the deep window reveal.
        c*=.66+.34*smoothstep(.002,.108,edge);
        c*=.43+.57*smoothstep(.01,.136,min(pane.y,1.-pane.y));
        c+=tungsten*.085*glow;
        c=clamp(c*vec3(1.1,1.017,.947),0.,1.)*(room.x*.82+.18);
        return c+vec3(.024,.048,.071)*(1.-room.x);
    }
    vec3 vestibule(vec2 ray) {
        vec2 p=pane-ray*vec2(.117,.158);
        vec3 c=vec3(.13,.074,.056);
        c+=mix(vec3(.82,.397,.202),vec3(.869,.685,.474),room.y)*
            (.26+pool(p-vec2(.554,.667),vec2(1.985,2.4))*.81);
        c+=vec3(.23,.16,.085)*panel(p-vec2(.49,.805),vec2(.258,.032),.023);
        c*=1.-.6*stroke(p.x-.194,.026)-.26*stroke(p.y-.348,.022);
        c*=.57+.43*smoothstep(.02,.167,min(pane.y,1.-pane.y));
        return c*room.x*vec3(1.126,1.,.86)+vec3(.024,.04,.053);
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
        vec3 c=dir.z<.5?sleeper(ray):vestibule(ray);
        // Cool reflections move across each pane as the viewing angle
        // changes. Grazing rays see a stronger reflection of the sky.
        vec3 v=normalize(view);
        float fresnel=pow(1.-abs(v.z),3.);
        float x=point.x*.48+time*.033;
        float y=pane.y-v.y*.29;
        float sky=smoothstep(.24,.83,y+.09*sin(x));
        float cloud=.5+.5*sin(x*2.33+y*6.32+sin(x*1.6-y*7.));
        float shore=stroke(y-.41-.038*cos(x*2.73),.028);
        vec3 blue=mix(vec3(.045,.084,.149),vec3(.177,.318,.424),sky);
        blue+=vec3(.068,.105,.146)*cloud*sky+vec3(.087,.106,.119)*shore;
        float sheen=pool(vec2(pane.x-.42-.34*y+.24*v.x,0.),vec2(11.,1.));
        blue+=vec3(.091,.139,.163)*sheen;
        c=mix(c,blue,.041+.287*fresnel+.47*(1.-room.x));
        c+=vec3(.006,.024,.052)*sky;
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
            c+=wet*drops*(vec3(.078,.113,.142)*(.48+.52*bead.y)-c*.173);
        }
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
    b.plate(x,y,1.471,1.716,1.235,.12,0x46647a,0x061627);
    b.plate(x,y,1.476,1.67,1.18,.11,0x091426);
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
            b.plate(x,6.434,.893,.857,.857,.428,0x3a4b5c,0x192934,false,5);
            b.plate(x,6.434,.907,.796,.796,.398,0x090f1f,0x0b1625,false,5);
            b.plate(x,6.434,1.038,.402,.402,.201,0x1a2637,0x415065,false,3);
            b.box(x,6.435,1.142,.303,.288,.209,0x182337,0x303e52);
            b.plate(x,6.427,1.26,.182,.182,.091,0x2a3f53,0x42546a,false,2);
        }
        b.box(center,6.582,1.115,3.064,.149,.162,0x152435,0x334458);
        b.box(center,6.418,1.136,1.648,.232,.163,0x0e1b2a,0x2b3645);
        for(const dx of [-.548,.548]) {
            for(let j=0;j<4;j++) b.rect(center+dx,6.409+j*.067,1.238,.313,.043,0x223349,0x30485b);
        }
    }
}

function rooftop(b,x,withPan) {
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
        for (let j=-7;j<=7;j++) b.box(x+j*.112,y+.242,0,.038,.029,1.341,0x203042,0x577089);
        for (const s of [-1,1]) {
            b.sz=s;
            b.rect(x,y+.063,.879,2.405,.123,0x0b1d33);
            for(let j=-5;j<=5;j++) b.rect(x+j*.212,y+.062,.883,.039,.118,0x466076);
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
    for (const s of [-1,1]) {
        b.sz=g.sz=s;
        badge(18.015,8.596,.796,.764,1.243,.108,0x040e1f,0x0c192e);
        b.glass.pane(b,18.029,8.596,.796,.674,1.159,.058,.4,0,0,3);
        b.rod([18.053,8.001,1.035],[18.053,8.646,.637],.035,0x0b1627);
        b.rod([18.066,8.32,.575],[18.066,9.017,.763],.039,0x0b1627);
        b.rod([18.021,9.269,.427],[18.02,9.269,1.157],.053,0x264058,0x628599);
        b.quad([17.074,8.008,1.481],[17.528,8.008,1.481],[17.528,9.156,1.481],[17.074,9.156,1.481],0x192d3e,0x4b6f8e);
        b.quad([17.572,8.01,1.477],[17.835,8.01,1.39],[17.835,9.15,1.39],[17.572,9.15,1.477],0x192e3e,0x587898);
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
        b.box(17.79,6.623,.849,.511,.512,.87,0x132235,0x456683,0x1c3248);
        b.box(18.0,6.402,.832,.145,.067,.932,0x294458,0x4f667b);
        b.box(18.061,6.851,.97,.082,.065,.47,0x213953,0x7696a8);
        b.rod([18.04,7.094,.476],[18.044,7.748,.476],.033,0x507287);
    }
    b.box(17.928,6.732,0,.391,.264,.501,0x071527,0x3e5269);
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
        for(let j=0;j<4;j++) {
            const x = 5.684+j*2.146;
            b.box(x,6.493,.746,1.923,j%2===0?.542:.461,.906,0x101e2f,0x233a47,0x070e1c);
            b.rect(x,6.499,1.207,1.696,.292,0x0a1727);
            for(let k=0;k<4;k++) b.rect(x,6.392+.064*k,1.218,1.618,.032,0x25364a);
        }
    }
    truck(b,2.765); truck(b,15.145);
    for(let j=0;j<3;j++) rooftop(b,3.64+j*5.06,j===0 && !endCar);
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
    for (let j=0;j<3;j++) {
        const x = 14*j;
        b.box(x,.002,0,2.06,1.427,4.743,0x0b1828,0x243c52);
        b.box(x,3.218,0,2.394,.454,4.61,0x182d40,0x263e51);
        for(const s of [-1,1]) {
            b.sz=s;
            b.quad([x-.892,.6,2.115],[x+.892,.6,2.115],[x+.689,3.22,1.951],[x-.689,3.22,1.951],0x213b4c,0x0d1b2b);
            b.quad([x+s*.892,.6,2.115],[x+s*.892,.6,-2.115],[x+s*.689,3.22,-1.951],[x+s*.689,3.22,1.951],0x15293c,0x0b1728);
            const foot = [[0,3.198],[.963,3.198],[1.808,3.701],[3.14,4.151],[4.895,4.465],[7,4.575],
                [9.105,4.465],[10.86,4.151],[12.192,3.701],[13.037,3.198],[14,3.198]];
            for(let k=0;k<foot.length-1;k++) {
                const [a,h] = foot[k], [d,v] = foot[k+1], z=2.103;
                b.quad([x+a,h,z],[x+d,v,z],[x+d,5.009,z],[x+a,5.009,z],0x1d3346,0x0b192a);
                b.quad([x+a,h,z+.015],[x+d,v,z+.015],[x+d,v+.087,z+.015],[x+a,h+.087,z+.015],0x132237,0x35536c);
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
        uniforms:{...THREE.UniformsUtils.clone(THREE.UniformsLib.fog),...weather,travel:{value:0}},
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
            uniform float travel,time,wet,speed;
            uniform sampler2D film;
            void main(){
                float y=local.y;
                float z=abs(local.z);
                vec3 v=normalize(cameraPosition-local);
                float x=local.x+travel;
                float bank=.54+.27*cos(.152*x+.29*y)+.19*cos(.31*x-.46*y);
                float radius=abs(mod(x+21.-.71*y,42.)-21.);
                float mask=1.-.155*exp(-radius*radius*.39);
                vec3 c=base;
                if(y>9.48){
                    float bevel=(y-9.804+.123*v.y)*14.5;
                    float spec=exp(-bevel*bevel)*smoothstep(1.11,1.41,z);
                    float line=exp(-abs(y-9.91)*48.);
                    c*=.594+.337*bank;
                    c+=vec3(.048,.101,.143)*(spec*.76+line*.24)*(.52+.48*bank);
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
                    if(wet>.002){
                        // Short runs of water trail diagonally under the gutter.
                        vec2 uv=vec2(local.x-y*(.11+.17*speed),y+time*.156);
                        float run=texture2D(film,uv*vec2(.155,.012)).a;
                        float streak=smoothstep(.57,.98,run)*(.082+.56*rim+.117*reflected);
                        c=mix(c,c*.926+vec3(.043,.087,.126)*streak,wet);
                    }
                }
                gl_FragColor=vec4(c*mask,1.);
                #include <colorspace_fragment>
                #include <fog_fragment>
            }
        `
    });
}

export function createRail(scene) {
    const opaque = new THREE.MeshBasicMaterial({vertexColors:true,side:THREE.DoubleSide});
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
    const weather={wet:{value:0},time:{value:0},speed:{value:.62},film:{value:wetFilm()}};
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
    function update(time,distance,intensity=0,speed=.62) {
        weather.wet.value=intensity;
        weather.time.value=time;
        weather.speed.value=speed;
        spray.visible=intensity>.002;
        train.material.uniforms.travel.value=distance;
        train.position.y = .006*Math.sin(time*1.79) + .003*Math.sin(time*2.93);
        train.position.z = .012*Math.sin(time*.85);
        arches.position.x = SPAN*.5 - ((distance+SPAN*.5)%SPAN+SPAN)%SPAN;
    }
    update(0,0);
    return {update};
}


