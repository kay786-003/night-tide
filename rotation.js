// Manual selections begin a fresh tour. A round contains every view once,
// including the initial view. Round boundaries never repeat the last shot.
function seconds(value,fallback){
  return Number.isFinite(value)?Math.min(600,Math.max(5,Math.round(value))):fallback;
}
export function rotationSettings(saved){
  const min=seconds(saved?.holdMin,15);
  const max=seconds(saved?.holdMax,40);
  return {shuffle:saved?.shuffle!==false,holdMin:Math.min(min,max),holdMax:Math.max(min,max)};
}

export function createRotation(options,count,random=Math.random){
  const all=Array.from({length:count},(_,i)=>i);
  let remaining,pool,shuffle,enabled,min,max;

  function delay(){
    return min+Math.floor(random()*(max-min+1));
  }
  function restart(current){
    ({shuffle,holdMin:min,holdMax:max}=rotationSettings(options));
    enabled=options.auto;
    remaining=delay();
    pool=all.filter(i=>i!==current);
  }
  restart(options.view);

  function pick(current){
    if(!shuffle)return (current+1)%count;
    if(!pool.length)pool=all.slice();
    const choices=pool.filter(i=>i!==current);
    const selected=choices[Math.floor(random()*choices.length)];
    pool.splice(pool.indexOf(selected),1);
    return selected;
  }
  return {
    restart,
    get seconds(){return Math.ceil(remaining);},
    advance(dt,current,dragging,transitioning){
      if(enabled!==options.auto||shuffle!==(options.shuffle??true)){
        restart(current);
      }else if(min!==(options.holdMin??15)||max!==(options.holdMax??40)){
        ({holdMin:min,holdMax:max}=rotationSettings(options));
        remaining=delay();
      }
      if(!enabled||dragging||count<2)return null;
      remaining-=dt;
      if(remaining>1e-8||transitioning)return null;
      remaining=delay();
      return pick(current);
    }
  };
}

export function bindRotation(cfg,choices,save){
  const byId=id=>document.getElementById(id);
  const low=byId('holdMin'), high=byId('holdMax');
  function paint(){
    low.value=cfg.holdMin;
    high.value=cfg.holdMax;
    byId('rotationSettings').hidden=!cfg.auto;
    byId('orderNote').textContent=cfg.shuffle?'每輪六個視角不重複':'按視角編號循環';
  }
  choices('shuffleChoices',[['隨機',true],['依序',false]],()=>cfg.shuffle,v=>{
    cfg.shuffle=v;
    paint();
  });
  for(const field of [low,high]){
    field.onfocus=()=>field.select();
    field.onchange=()=>{
      if(field===low){
        cfg.holdMin=seconds(field.valueAsNumber,cfg.holdMin);
        cfg.holdMax=Math.max(cfg.holdMin,cfg.holdMax);
      }else{
        cfg.holdMax=seconds(field.valueAsNumber,cfg.holdMax);
        cfg.holdMin=Math.min(cfg.holdMin,cfg.holdMax);
      }
      paint();
      save();
    };
  }
  paint();
  return paint;
}