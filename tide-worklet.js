// Stereo soundscape. All event clocks follow rendered samples, independent of
// screen refresh, hidden tabs and the animation load. No audio files or loops.
const rate = sampleRate, tau = 2 * Math.PI;
const noise = () => Math.random() * 2 - 1;
const between = (a,b) => a + (b-a)*Math.random();
const make = (n, factory) => Array.from({length:n}, (_,i) => factory(i));
const notes = [293.665, 329.628, 391.995, 440, 493.883, 587.33, 659.255];
const spacing = [.109,.289,.109,.493];
const roofLevel = [.46,.23,.57,1,.15,.04];
const glassLevel = [.46,.14,1,.42,.08,.03];

// Extra drops and axles at high speeds do not consume randomness from the
// sea, noise or chime generators.
class Events {
  constructor() { this.state = Math.floor(between(1,4294967295)); }
  next() {
    let x = this.state;
    x ^= x<<13; x ^= x>>>17; x ^= x<<5;
    this.state = x;
    return (x>>>0)/4294967296;
  }
  interval(density) { return 1+Math.floor(-Math.log(1-this.next())*rate/density); }
}

class Osc {
  constructor(hz = 100, amp = 0, decay = 1) { this.set(hz,amp,decay); }
  set(hz, amp, decay) {
    const phase = tau*hz/rate, r = Math.exp(-1/(rate*decay));
    this.x = amp;
    this.y = 0;
    this.c = r*Math.cos(phase);
    this.s = r*Math.sin(phase);
  }
  next() {
    const v = this.x*this.c - this.y*this.s;
    this.y = this.x*this.s + this.y*this.c;
    this.x = v;
    return this.y;
  }
}

// Randomised impulses, built only once. Short resonant taps on different
// surfaces sit on top of a diffuse wash of rain.
function makeDrop(type) {
  const hz = type < 49 ? between(1270,3290) : between(400,1490);
  const decay = between(.004,.018);
  const ring = new Osc(hz,type < 84 ? .010 : .030,decay*.46);
  const body = new Osc(hz*.47,.010,decay*.76);
  const data = new Float32Array(Math.floor(rate*decay*7));
  const c = 1-Math.exp(-tau*hz/rate), r = Math.exp(-1/(rate*decay));
  let env = 1, attack = 1, wash = 0, top = 0, foam = 0;
  for (let i=0;i<data.length;i++) {
    wash += c*1.45*(noise()-wash);
    top += c*.43*(wash-top);
    foam += c*.63*(noise()-foam);
    data[i] = (1-attack)*(env*(.067*(wash-top)+.09*foam)+ring.next()+body.next());
    attack *= .91;
    env *= r;
  }
  return data;
}

// A damped roof panel has a lower, longer-lived response than window glass.
function makeImpact(pane) {
  const hz = pane ? between(1190,2780) : between(188,342);
  const decay = pane ? between(.0025,.0056) : between(.013,.026);
  const ring = new Osc(hz,pane ? .030 : .021,decay);
  const edge = new Osc(hz*(pane ? 1.74 : 2.32),.014,decay*.53);
  const data = new Float32Array(Math.floor(rate*decay*7));
  let strike = 1, envelope = 1, low = 0, high = 0;
  const fall = Math.exp(-1/(rate*decay*.66));
  for (let i=0;i<data.length;i++) {
    low += (pane ? .64 : .19)*(noise()-low);
    high += (pane ? .21 : .024)*(low-high);
    data[i] = (1-strike)*(ring.next()+edge.next()+envelope*.105*(low-high));
    strike *= pane ? .78 : .94;
    envelope *= fall;
  }
  return data;
}

// A low cabin thump and the higher, shorter vibration of steel. Two early
// reflections put the source just outside the carriage.
function makeJoint(type) {
  const pitch = between(.976,1.028)*(type < 8 ? 1 : .91);
  const floor = new Osc(68*pitch,.070,.064), body = new Osc(134*pitch,.078,.046);
  const edge = new Osc(364*pitch,.036,.038), rail = new Osc(912*pitch,.016,.055);
  const data = new Float32Array(Math.floor(rate*.58));
  const short = Math.round(rate*.02548), long = Math.round(rate*.07092);
  let a = 1, b = 1, c = 1, low = 0, high = 0;
  for (let i=0;i<data.length;i++) {
    const n = noise();
    low += .16*(n-low);
    high += .40*(n-high);
    const strike = floor.next()+body.next()+edge.next()+rail.next();
    data[i] = (1-c)*(strike+.36*low*a+.09*high*b);
    if (i>=short) data[i] += data[i-short]*.27;
    if (i>=long) data[i] += data[i-long]*.11;
    a *= .99946;
    b *= .9974;
    c *= .977;
  }
  return data;
}

// Fixed pools keep the rendering thread allocation-free in dense showers.
class Pool {
  constructor(count) {
    this.voices = make(count,()=>({data:null, left:0, right:0, l:0, r:0}));
    this.cursor = 0;
  }
  clear() {
    for (let i=0;i<this.voices.length;i++) this.voices[i].data = null;
    this.cursor = 0;
  }
  start(data, delay, amp, pan) {
    const v = this.voices[this.cursor];
    this.cursor = (this.cursor+1)%this.voices.length;
    const lag = Math.trunc(pan*rate*.00054);
    v.data = data;
    v.left = -delay-Math.max(lag,0);
    v.right = -delay+Math.min(lag,0);
    v.l = amp*Math.sqrt(1-pan);
    v.r = amp*Math.sqrt(1+pan);
  }
  add(L,R) {
    const frames = L.length;
    for (let i=0;i<this.voices.length;i++) {
      const v = this.voices[i], data = v.data;
      if (!data) continue;
      const endL = Math.min(frames,data.length-v.left);
      const endR = Math.min(frames,data.length-v.right);
      for (let n=Math.max(0,-v.left);n<endL;n++) L[n] += v.l*data[v.left+n];
      for (let n=Math.max(0,-v.right);n<endR;n++) R[n] += v.r*data[v.right+n];
      v.left += frames;
      v.right += frames;
      if (v.left >= data.length && v.right >= data.length) v.data = null;
    }
  }
}

// Independent, persistent filter state for each ear and each layer.
function rain(x,s) {
  s[0] += .048*(x-s[0]);
  s[1] += .012*(s[0]-s[1]);
  s[2] += .43*(x-s[2]);
  s[3] += .17*(s[2]-s[3]);
  return .19*(s[0]-s[1])+.047*(s[2]-s[3]);
}
function sea(low,n,s) {
  s[0] += .024*(low-s[0]);
  s[1] += .0054*(s[0]-s[1]);
  s[2] += .16*(n-s[2]);
  s[3] += .49*(n-s[3]);
  s[4] += .095*(s[3]-s[4]);
  return s[5]*(.48*(s[0]-s[1])+.055*s[2])+s[6]*.060*(s[3]-s[4]);
}
function carriage(low,n,s) {
  s[0] += .017*s[1];
  s[1] += .017*(low-s[0]-.36*s[1]);
  s[2] += .012*(low-s[2]);
  s[3] += .0052*(s[2]-s[3]);
  s[4] += .065*(n-s[4]);
  s[5] += .30*(n-s[5]);
  return .52*(s[2]-s[3])+.22*s[1]+.039*s[4]+.007*s[5];
}
function breeze(x,f,s) {
  s[0] += f*s[1];
  s[1] += f*(x-s[0]-.74*s[1]);
  s[2] += .022*(x-s[2]);
  s[3] += .006*(s[2]-s[3]);
  s[4] += .21*(x-s[4]);
  return .48*(s[2]-s[3])+.19*s[1]+.032*s[4];
}
function pink(x,s) {
  // Parallel poles fitted to equal power per octave at 48 kHz.
  s[0] += .0026*(x-s[0]);
  s[1] += .008*(x-s[1]);
  s[2] += .024*(x-s[2]);
  s[3] += .072*(x-s[3]);
  s[4] += .21*(x-s[4]);
  s[5] += .52*(x-s[5]);
  s[6] += .9*(x-s[6]);
  s[7] += 1.45*(x-s[7]);
  const y = 63.274*s[0]+8.411*s[1]+7.7075*s[2]+4.415*s[3]+2.517*s[4]+
    1.8255*s[5]+1.1002*s[6]-.13854*s[7];
  s[8] += .0019*(y-s[8]);
  return .0112*(y-s[8]);
}
function brown(x,s) {
  s[0] += .005*(x-s[0]);
  s[1] += .0026*(s[0]-s[1]);
  s[2] += .851*(s[0]-s[1]-s[2]);
  return 2.56*s[2];
}
function crest(t,rise,fall) {
  return t<0 ? Math.exp(-t*t/(rise*rise)) : Math.exp(-t/fall);
}

class Bell {
  constructor() {
    this.parts = make(6,()=>new Osc());
    this.left = 0;
    this.attack = this.l = this.r = 0;
  }
  strike(doublet) {
    const hz = notes[Math.floor(Math.random()*notes.length)]*between(.998,1.002);
    const pan = noise()*.49, v = between(.045,.071)*(doublet ? .68 : 1);
    this.parts[0].set(hz,v,1.99);
    this.parts[1].set(hz*1.0033,.42*v,1.63);
    this.parts[2].set(hz*2.008,.41*v,.93);
    this.parts[3].set(hz*2.766,.29*v,.59);
    this.parts[4].set(hz*5.404,.16*v,.147);
    this.parts[5].set(hz*1.502,.28*v,1.50);
    this.l = Math.sqrt(1-pan);
    this.r = Math.sqrt(1+pan);
    this.attack = 1;
    this.left = 14*rate;
  }
  add(L,R) {
    const count = Math.min(L.length,this.left);
    for (let i=0;i<count;i++) {
      let x = 0;
      for (let j=0;j<6;j++) x += this.parts[j].next();
      x *= (1-this.attack)*Math.min(1,this.left/rate);
      this.attack *= .9986;
      L[i] += x*this.l;
      R[i] += x*this.r;
      this.left--;
    }
  }
}

function limit(x) {
  const excess = Math.abs(x)-.56;
  return excess > 0 ? Math.sign(x)*(.56+.40*excess/(.40+excess)) : x;
}

// Match Sound.cs. Each group of four gives gain, stereo crossfeed, low-pass
// coefficient, wet fraction. The groups are rain, sea, rail and wind.
const spaces = [
  [1, 0,.4,0,       1, 0,.4,0,       1, 0,.4,0,        1, 0,.4,0       ], // off
  [.92,.02,.48,.45, .85,.06,.40,.65, .91,.08,.31,.80,  1.02,.01,.43,.62], // bridge
  [.93,.11,.18,.76, .60,.23,.12,.92, 1.36,.12,.043,.45,.62,.22,.053,.89], // cabin
  [1.05,0,.55,.20,  .74,.10,.35,.71, 1.17,.05,.38,.40, 1.14,0,.55,.25  ], // nose
  [.98,.01,.60,.36, 1.23,0,.67,.22,  .64,.15,.21,.74,  .85,.06,.40,.57 ], // water
  [.76,.07,.26,.57, .52,.17,.15,.83, .45,.26,.11,.87,  .96,.04,.22,.71 ]  // islands
];

class NightTideProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.left = make(8,()=>new Float64Array(9));
    this.right = make(8,()=>new Float64Array(9));
    this.gains = new Float64Array(8);
    this.target = new Float32Array(8);
    this.perspective = 0;
    this.room = new Float64Array(16);
    this.lowL = new Float64Array(4);
    this.lowR = new Float64Array(4);
    this.destination = new Int32Array(4);
    this.ramps = new Int32Array(4);
    this.idle = true;
    this.drops = make(96,makeDrop);
    this.knocks = make(16,makeJoint);
    this.rainEvents = new Events();
    this.railEvents = new Events();
    this.roof = make(32,()=>makeImpact(false));
    this.glass = make(32,()=>makeImpact(true));
    this.impacts = new Pool(32);
    this.strength = this.roofMix = this.glassMix = 0;
    this.nextRoof = this.nextGlass = 0;
    this.axle = this.span = this.jointLevel = 0;
    this.travel = this.speedRamp = 0;
    this.requested = 1;
    this.shower = new Pool(48);
    this.bogies = new Pool(16);
    this.waves = make(3,i=>({time:-3.2*i,size:.65,pan:noise()*.42}));
    this.bells = make(4,()=>new Bell());
    this.nextDrop = this.nextJoint = this.nextBell = this.bellIndex = 0;
    this.doublet = false;
    this.dcL = this.dcR = this.rainTime = this.railTime = this.windTime = 0;
    this.setFrames(128);
    this.port.onmessage = ({data}) => {
      if (typeof data === 'number') {
        this.perspective = Number.isInteger(data) && data >= 0 && data < 5 ? data+1 : 0;
        return;
      }
      if (data.speed > 0) {
        this.requested = Math.min(1.5,Math.max(.3,data.speed))/.62;
        this.speedRamp = Math.ceil(2.4/this.dt);
        return;
      }
      this.target.set(data);
      this.idle = false;
    };
  }
  setFrames(n) {
    this.L = new Float32Array(n);
    this.R = new Float32Array(n);
    this.dt = n/rate;
    this.rise = 1-Math.exp(-this.dt/.354);
    this.fall = 1-Math.exp(-this.dt/.101);
  }
  place(k,L,R,first) {
    const p = 4*k, room = this.room, next = spaces[this.perspective];
    if (first) {
      // Start active layers in the selected scene. Drop any previous filter tail.
      for (let j=p;j<p+4;j++) room[j] = next[j];
      this.lowL[k] = this.lowR[k] = 0;
      this.ramps[k] = 0;
    } else if (this.destination[k] !== this.perspective) {
      this.ramps[k] = Math.ceil(2.4/this.dt);
    }
    this.destination[k] = this.perspective;
    const blocks = this.ramps[k], scale = blocks ? 1/(blocks*L.length) : 0;
    let gain = room[p], cross = room[p+1], c = room[p+2], wet = room[p+3];
    const dg = (next[p]-gain)*scale, dx = (next[p+1]-cross)*scale;
    const dc = (next[p+2]-c)*scale, dw = (next[p+3]-wet)*scale;
    let l = this.lowL[k], r = this.lowR[k];
    for (let i=0;i<L.length;i++) {
      let x = L[i], y = R[i];
      l += c*(x-l);
      r += c*(y-r);
      // The direct path preserves the little taps on the cabin glass.
      x += wet*(l-x);
      y += wet*(r-y);
      const exchange = cross*(y-x);
      L[i] = gain*(x+exchange);
      R[i] = gain*(y-exchange);
      gain += dg; cross += dx; c += dc; wet += dw;
    }
    this.lowL[k] = l;
    this.lowR[k] = r;
    if (blocks) {
      for (let j=p;j<p+4;j++) room[j] = blocks===1 ? next[j] : room[j]+(next[j]-room[j])/blocks;
      this.ramps[k]--;
    }
  }
  rain(L,R,l,r) {
    this.rainTime += this.dt;
    const events = this.rainEvents;
    const strength = this.strength = (.97+.08*Math.sin(.54*this.rainTime)+.11*Math.sin(.19*this.rainTime))*(.89+.11*this.travel);
    for (let i=0;i<L.length;i++) {
      L[i] = strength*rain(noise(),l);
      R[i] = strength*rain(noise(),r);
    }
    while (this.nextDrop < L.length) {
      const v = events.next();
      const drop = this.drops[Math.floor(events.next()*this.drops.length)];
      this.shower.start(drop,this.nextDrop,strength*(.22+1.4*v*v*v),(2*events.next()-1)*.93);
      this.nextDrop += events.interval(118*strength*(.74+.26*this.travel));
    }
    this.nextDrop -= L.length;
    this.shower.add(L,R);
  }
  contacts(L,R,first) {
    const events = this.rainEvents, view = this.perspective;
    if (first) {
      this.impacts.clear();
      this.nextRoof = events.interval(25);
      this.nextGlass = events.interval(15);
    }
    this.roofMix += (roofLevel[view]-this.roofMix)/(this.ramps[0]+1);
    this.glassMix += (glassLevel[view]-this.glassMix)/(this.ramps[0]+1);
    const density = this.strength*(.53+.47*this.travel);
    while (this.nextRoof < L.length) {
      this.impacts.start(this.roof[Math.floor(events.next()*this.roof.length)],this.nextRoof,
        this.roofMix*this.strength*(.41+.73*events.next()),.57*(2*events.next()-1));
      this.nextRoof += events.interval(26*density);
    }
    while (this.nextGlass < L.length) {
      this.impacts.start(this.glass[Math.floor(events.next()*this.glass.length)],this.nextGlass,
        this.glassMix*this.strength*(.51+.91*events.next()),.88*(2*events.next()-1));
      this.nextGlass += events.interval(15*density);
    }
    this.nextRoof -= L.length;
    this.nextGlass -= L.length;
    this.impacts.add(L,R);
  }
  surf(L,R,l,r) {
    // Low swell leads the foam, which arrives and recedes more abruptly.
    let a = .30, b = .30, f = .09, g = .09;
    for (let i=0;i<this.waves.length;i++) {
      const w = this.waves[i];
      w.time += this.dt;
      if (w.time >= 6) {
        w.time = between(-9.8,-5.3);
        w.size = between(.61,1.13);
        w.pan = noise()*.52;
      }
      const power = w.size*crest(w.time,2.40,2.38);
      const foam = w.size*crest(w.time-.80,.98,2.21);
      a += power*(1-w.pan*.6);
      b += power*(1+w.pan*.6);
      f += foam*(1-w.pan);
      g += foam*(1+w.pan);
    }
    const dl = (Math.sqrt(a)-l[5])/L.length, dr = (Math.sqrt(b)-r[5])/L.length;
    const df = (f-l[6])/L.length, dg = (g-r[6])/L.length;
    for (let i=0;i<L.length;i++) {
      l[5] += dl; r[5] += dr;
      l[6] += df; r[6] += dg;
      const center = noise()*.77;
      L[i] = sea(center+noise()*.63,noise(),l);
      R[i] = sea(center+noise()*.63,noise(),r);
    }
  }
  train(L,R,l,r) {
    this.railTime += this.dt*this.travel;
    const rumble = .94+.055*Math.sin(this.railTime*6.4)+.045*Math.sin(this.railTime*.42);
    for (let i=0;i<L.length;i++) {
      const center = noise()*.81;
      L[i] = rumble*carriage(center+.59*noise(),noise(),l);
      R[i] = rumble*carriage(center+.59*noise(),noise(),r);
    }
    // Integrate distance so speed changes alter axle timing without repitching.
    const events = this.railEvents;
    while (this.nextJoint < L.length*this.travel) {
      const k = this.axle;
      if (!k) {
        this.span = rate*(1.38+.043*Math.sin(.19*this.railTime)+.032*events.next()-.016);
        this.jointLevel = .70+.28*events.next();
      }
      const ix = Math.floor(events.next()*8)+(k<2?0:8);
      const pan = (k<2 ? -.28 : .25)+(2*events.next()-1)*.08;
      const amp = this.jointLevel*(k<2 ? 1 : .72)*(k%2===0 ? .88 : .86);
      this.bogies.start(this.knocks[ix],Math.floor(this.nextJoint/this.travel),amp,pan);
      this.nextJoint += this.span*spacing[k]*(.991+.018*events.next());
      this.axle = (k+1)%4;
    }
    this.nextJoint -= L.length*this.travel;
    this.bogies.add(L,R);
  }
  wind(L,R,l,r) {
    const t = this.windTime += this.dt;
    const gust = .86+.19*Math.sin(t*.69)+.10*Math.sin(t*1.42)+.16*Math.sin(t*.22);
    const pan = .11*Math.sin(t*.83), w = (.018+.026*gust)*(.72+.28*this.travel);
    const pressure = Math.pow(this.travel,.32);
    for (let i=0;i<L.length;i++) {
      const center = noise()*.5;
      L[i] = pressure*(gust+pan)*breeze(center+.87*noise(),w,l);
      R[i] = pressure*(gust-pan)*breeze(center+.87*noise(),w*1.04,r);
    }
  }
  chimes(L,R,first) {
    if (first) {
      for (let i=0;i<this.bells.length;i++) this.bells[i].left = 0;
      this.doublet = false;
      this.nextBell = rate/2;
    }
    if (this.nextBell < L.length) {
      this.bells[this.bellIndex].strike(this.doublet);
      this.bellIndex = (this.bellIndex+1)%this.bells.length;
      this.doublet = !this.doublet && noise()>-.14;
      this.nextBell += Math.round(rate*(this.doublet?between(.66,2.09):between(5.6,12.2)));
    }
    this.nextBell -= L.length;
    L.fill(0);
    R.fill(0);
    for (let i=0;i<this.bells.length;i++) this.bells[i].add(L,R);
  }
  process(inputs,outputs) {
    if (this.idle) return true;
    const outL = outputs[0][0], outR = outputs[0][1];
    const n = outL.length;
    if (n !== this.L.length) this.setFrames(n);
    if (this.travel===0) this.speedRamp = 1;
    if (this.speedRamp>0) this.travel += (this.requested-this.travel)/this.speedRamp--;
    const L = this.L, R = this.R;
    let active = false;
    for (let k=0;k<8;k++) {
      let gain = this.gains[k];
      const goal = this.target[k];
      if (gain===0 && goal===0) continue;
      active = true;
      let next = gain+(goal-gain)*(goal>gain ? this.rise : this.fall);
      if (goal===0 && next<.0001) next = 0;
      this.gains[k] = next;
      const delta = (next-gain)/n;
      const l = this.left[k], r = this.right[k];
      switch (k) {
        case 0: this.rain(L,R,l,r); break;
        case 1: this.surf(L,R,l,r); break;
        case 2: this.train(L,R,l,r); break;
        case 3: this.wind(L,R,l,r); break;
        case 4:
          for (let i=0;i<n;i++) { L[i]=.04*noise(); R[i]=.04*noise(); }
          break;
        case 5:
          for (let i=0;i<n;i++) { L[i]=pink(noise(),l); R[i]=pink(noise(),r); }
          break;
        case 6:
          for (let i=0;i<n;i++) { L[i]=brown(noise(),l); R[i]=brown(noise(),r); }
          break;
        case 7: this.chimes(L,R,gain===0); break;
      }
      if (k<4) this.place(k,L,R,gain===0);
      if (k===0) this.contacts(L,R,gain===0);
      for (let i=0;i<n;i++,gain+=delta) {
        outL[i] += gain*L[i];
        outR[i] += gain*R[i];
      }
    }
    if (!active) {
      this.idle = true;
      this.travel = 0;
      this.dcL = this.dcR = 0;
      this.port.postMessage('idle');
      return true;
    }
    for (let i=0;i<n;i++) {
      this.dcL += .001*(outL[i]-this.dcL);
      this.dcR += .001*(outR[i]-this.dcR);
      outL[i] = limit(outL[i]-this.dcL);
      outR[i] = limit(outR[i]-this.dcR);
    }
    return true;
  }
}

registerProcessor('night-tide', NightTideProcessor);
