import * as THREE from './vendor/three.module.js';

// Small islands are built in metres, facing +Z. Each is a single flat-shaded
// mesh plus one batch of soft, camera-facing pools of light.
const tau = 2 * Math.PI;
const { cos, sin } = Math;
const ink = 0x081220;
const tile = 0x182e45;
const silver = 0x577b94;

function makeIsland(kind, seed, stone, glow) {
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
  function rock(x, y, z, w, h, d, base = 0x122339, top = 0x28435a, n = 6) {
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
    const n = Math.round(20 + w*0.65);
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
      const t=tau*i/n, k=0.78+0.39*cos(t);
      quad(bottom[i],bottom[j],mid[j],mid[i],0x0e2031,k);
      tri(mid[i],mid[j],lip[i],0x21374b,k*between(0.75,1.08));
      tri(mid[j],lip[i],lip[j],0x20344c,k*between(0.65,1.1));
      quad(lip[i],lip[j],turf[j],turf[i],0x1e4145,k);
      tri(turf[i],turf[j],point(x,y+h,z),0x142e37);
      const [rx,,rz] = rim(t,1.015,0);
      const r = between(0.8,2.9);
      rock(rx,y-0.42,rz,r,between(0.95,2.75),r*0.72);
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

  function pine(x, y, z, h) {
    const shade = pick([0x102a31,0x0a202a,0x112832,0x101e2a]);
    const lean = between(-0.1,0.065)*h, spread = between(0.13,0.26)*h;
    drum(x,y-0.8,z,0.035*h,0.8+h*0.56,0.014*h,0x141d27,0x142635,5);
    for (let b=0; b<4; b++) {
      const u = 0.22 + b*0.166, r = (1-b*0.19)*spread;
      const a = between(0,tau);
      const tip = point(x+lean*(u+0.34),y+h*(b===3?1:u+0.36),z);
      const nodes = [];
      for (let j=0;j<10;j++) {
        const t=tau*j/10+a, s=r*(j%2 ? 0.54 : between(0.88,1.24));
        nodes.push(point(x+lean*u+s*cos(t),y+h*(u+between(-0.06,0.055)),z+s*sin(t)));
      }
      for (let j=0;j<10;j++) {
        const gain = 0.73 + 0.4*cos(tau*j/10+a);
        tri(nodes[j],nodes[(j+1)%10],tip,shade,gain*(1+b*0.11));
      }
    }
  }

  function grove(x, y, z, rx, rz, n, h) {
    for (let i=0;i<n;i++) {
      const a=between(0,tau), r=Math.sqrt(random());
      const u=x+rx*r*cos(a), v=z+rz*r*sin(a);
      pine(u,y-0.25,v,between(0.47,1.2)*h*(1-r*0.34));
      rock(u,y-0.3,v,1.62,between(0.9,2.4),1.41,0x0e252b,0x19383e,5);
    }
  }

  // Deep eaves, gently raised corners and a ceramic ridge cap.
  function roof(w, d, h) {
    const x=w/2+0.73, z=d/2+0.83, r=Math.max(0.52,x-z*0.73);
    for (const side of [-1,1]) {
      const edge = (u,dy) => point(u*x,Math.pow(Math.abs(u),4)*0.24+dy,z*side);
      const ridge = u => point(u*r,h,0);
      for (let i=0;i<8;i++) {
        const u=i/4-1, v=u+0.25;
        quad(edge(u,0),edge(v,0),ridge(v),ridge(u),tile,side===1?1.06:0.65);
        quad(edge(u,-0.042),edge(v,-0.042),edge(v,-0.16),edge(u,-0.16),ink);
        quad(edge(u,0.01),edge(v,0.01),edge(v,-0.042),edge(u,-0.042),silver);
      }
      tri(ridge(side),point(side*x,0.24,z),point(side*x,0.24,-z),tile,side>0?1.48:0.65);
    }
    box(0,h-0.06,0,r*2+0.47,0.22,0.24,0x0b1726,silver);
  }

  function house(x, y, z, angle, w, d, floors) {
    at(x,y,z,angle, () => {
      box(0,-1.2,0,w+0.54,1.7,d+0.55,0x192538,0x3c4f5f);
      for (let f=0; f<floors; f++) {
        const h=0.5+3*f, width=w-f*0.45, depth=d-f*0.32;
        box(0,h,0,width,3,depth,0x42434b);
        box(0,h+0.01,0,width+0.07,0.64,depth+0.06,0x161d2a);
        box(0,h+2.51,0,width+0.23,0.34,depth+0.24,0x281f26);
        for (let k=0; k<4; k++) {
          const a = tau*k/4, size = k%2 ? depth : width, dz=(k%2 ? width : depth)/2;
          at(sin(a)*dz,h,cos(a)*dz,a, () => {
            const count = Math.max(1,Math.round(size/2.3));
            const panel=(size-0.52)/count;
            for (let j=0; j<count; j++) {
              const px=(j+0.5-count/2)*panel;
              const lit=random()<(k===0?0.77:0.43);
              const pane = lit ? pick([0xe8a45d,0xb5683c,0xffcc79,0xf1b365,0x875138]) : 0x172c43;
              const p=(s,v) => point(px+s*panel,v,0.035);
              quad(p(-0.44,0.77),p(-0.44,2.4),p(0.44,2.4),p(0.44,0.77),pane);
              box(px,0.76,0.064,0.076,1.66,0.065,0x3c2925);
              box(px,1.94,0.072,panel,0.068,0.069,0x2f292a);
              box(px-panel*0.5,0,0.06,0.137,2.63,0.13,0x171626);
              if (lit) light(px,1.51,0.09,2.67,0.22);
            }
          });
        }
        const last=f===floors-1;
        at(0,h+2.85,0,0, () => roof(width,depth,last?Math.min(2.9,d*0.31):0.93));
      }
      if (floors>1) {
        box(0,3.3,d/2+0.46,w+0.31,0.19,1.41,0x151621,silver);
        box(0,4.28,d/2+1.07,w+0.32,0.113,0.113,0x261921,silver);
        for (let i=0;i<=w*2;i++)
          box(i*0.5-w/2,3.41,d/2+1.07,0.073,0.91,0.073,0x201822);
      }
    });
  }

  function lantern(x, y, z, h) {
    box(x,y,z,0.14,h,0.15,ink);
    box(x,y+h,z,0.41,0.63,0.41,0xffcb74);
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
  function shorePine(x, y, z, height, dir) {
    const h=height;
    drum(x,y-0.18,z,0.049*h,0.91*h,0.016*h,0x182333,0x2a3b4a,6);
    for (let i=0;i<5;i++) {
      const sign=i%2 ? -1:1, size=h*(0.39-0.031*i);
      const dy=y+h*(0.38+i*0.125), dx=dir*size*(0.44+sign*0.85);
      const a=(u,v)=>point(x+dx*u,dy+h*(v+u*0.15),z);
      quad(a(0,0),a(1,0),a(1,0.041),a(0,0.063),0x101d2a);
      for(let j=0;j<3;j++)
        rock(x+dx+size*(j-1)*0.52,dy+h*0.12,z+between(-0.65,0.65),size*0.71,
          h*between(0.13,0.22),size*0.71,0x102732,0x214249,7);
    }
  }

  function tower() {
    const white = 0x9bb4c1, trim=0x253947, red=0x80383c;
    drum(0,0,0,3.65,0.72,3.52,trim,silver,20);
    drum(0,0.71,0,3.09,15.65,1.94,white,white,28);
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
    grove(-7,8.19,-5,16.89,6.2,87,14.67);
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
  const beacon=makeIsland('beacon',871,stone,glow);
  const inn=makeIsland('inn',842,stone,glow);
  const cottage=makeIsland('cottage',201,stone,glow);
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
  function update(time,distance) {
    for (const [obj, origin] of strip) {
      const x = origin-distance;
      obj.position.x = x - 1560*Math.floor(x/1560 + 0.5);
      obj.visible = Math.abs(obj.position.x) < 620;
    }
  }
  update(0,0);
  return {update};
}
