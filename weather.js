// Alternating weather fronts, slow local squalls and an earlier wind front.
// Times are in real seconds, independent of train speed and frame rate.
const smooth=u=>u*u*(3-2*u);
function value(i,seed) {
  let v=Math.imul(i^seed,0x45d9f3b);
  v=Math.imul(v^(v>>>16),0x45d9f3b);
  return ((v^(v>>>16))>>>0)/4294967296;
}
function noise(x,seed){
  const i=Math.floor(x),a=value(i,seed);
  return a+(value(i+1,seed)-a)*smooth(x-i);
}
function front(t) {
  const phase=t/146+.27*noise(t/183,1327)+.05*noise(t/57,23);
  return smooth(.5+.5*Math.sin(2*Math.PI*phase));
}
export function weatherAt(t){
  const rain=.41+.45*front(t)+.14*noise(t/18,952);
  const wind=.39+.34*front(t+12)+.18*noise(t/12,311)+.09*noise(t/4.4,655);
  return {rain,wind};
}

// Keep slider positions as the user's base mix. Only the effective values
// change over time. Never unmute a zero channel or accelerate the weather.
export function createWeather(cfg,apply,describe){
  const scene=Object.create(cfg);
  let phase=Math.random()*20000,previous=performance.now(),blend=cfg.weather?1:0;
  function tick(){
    const now=performance.now(),dt=Math.min(2,Math.max(0,(now-previous)*.001));
    phase+=dt;previous=now;
    blend+=((cfg.weather?1:0)-blend)*(1-Math.exp(-dt*1.48));
    if(Math.abs(blend-Number(cfg.weather))<.001)blend=Number(cfg.weather);
    const w=weatherAt(phase),rain=1+(w.rain-1)*blend,wind=1+(w.wind-1)*blend;
    scene.rain=cfg.rain*rain;
    scene.wind=wind;
    const layers=cfg.layers.slice();
    layers[0]*=rain;
    layers[3]*=wind;
    apply(layers);
    describe(rain,wind);
  }
  setInterval(()=>{if(cfg.weather||blend>0)tick();},500);
  return {scene,tick};
}