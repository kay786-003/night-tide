import {routes} from './routes.js';
import {rotationSettings,bindRotation} from './rotation.js?v=4';
import {createWeather,forecastText} from './weather.js?v=3';
import {journey,views} from './journey.js?v=5';
import {icon} from './icons.js';
import {createAudio} from './audio.js';

const $=id=>document.getElementById(id);
const all=sel=>[...document.querySelectorAll(sel)];
const presets={
  '夜行':[52,34,30,14,0,0,0,0],
  '雨巷':[83,0,0,12,0,14,0,0],
  '潮汐':[0,77,0,24,0,0,8,12],
  '靜心':[0,0,0,0,14,38,42,0]
};
const initial={route:0,autoRoute:true,master:36,follow:true,weather:true,linkRain:true,layers:[...presets['夜行']],view:0,speed:.62,auto:true,
  rain:0,brightness:88,deep:false,eco:false};
const storageKey='night-tide:'+location.pathname.replace(/index\.html$/,'');
let saved;
try{saved=JSON.parse(localStorage.getItem(storageKey))}catch{}
const cfg={...initial,layers:[...initial.layers]};
for(let [k,v] of Object.entries(cfg)){
  const x=saved?.[k];
  if(Array.isArray(v)){
    if(Array.isArray(x)&&x.length===8&&x.every(i=>Number.isInteger(i)&&i>=0&&i<=100))cfg[k]=x;
  }else if(typeof v==='boolean'){
    if(typeof x==='boolean')cfg[k]=x;
  }else if(Number.isInteger(x)&&x>=0&&x<=({route:routes.length-1,view:views.length-1}[k]??100))cfg[k]=x;
}
// Retain any pre-existing split between rain audio and visual rain.
if(saved && saved.linkRain===undefined && cfg.rain!==cfg.layers[0])cfg.linkRain=false;
if(cfg.linkRain)cfg.rain=cfg.layers[0];
Object.assign(cfg,rotationSettings(saved));
cfg.brightness=Math.max(5,cfg.brightness);
cfg.master=Math.min(cfg.master,50);
cfg.speed=[.3,.62,1,1.5].includes(saved?.speed)?saved.speed:initial.speed;

// A shared view always wins for this visit. It does not change the recipient's
// preferred starting view until they choose another one themselves.
const requested=Number(new URLSearchParams(location.search).get('view'))-1;
let view=Number.isInteger(requested)&&views[requested]?requested:cfg.view;
let running=false,muted=false,opened='',trip=null,idleTimer,saveTimer,noticeTimer,failed=false;
const audio=createAudio(soundFailed);
function saveNow(){try{localStorage.setItem(storageKey,JSON.stringify(cfg));}catch{}}
function save(){
  clearTimeout(saveTimer);
  saveTimer=setTimeout(saveNow,160);
}
window.addEventListener('pagehide',e=>{
  saveNow();
  if(e.persisted){audio.pause();running=false;updateMix();}
  else audio.dispose();
});
const weather=createWeather(cfg,layers=>{
  audio.mix(cfg.master,layers,muted);
},(rain,wind)=>{
  const message=forecastText(placeId,cfg.rain*rain,wind,cfg.weather);
  if($('forecast').textContent!==message)$('forecast').textContent=message;
});
function mix(){
  if(cfg.linkRain){
    cfg.rain=cfg.layers[0];showRain(cfg.rain);
  }
  weather.tick();
  updateMix();
  save();
}
function note(message){
  clearTimeout(noticeTimer);
  $('error').textContent=message;$('error').hidden=false;
  noticeTimer=setTimeout(()=>$('error').hidden=true,5200);
  interact();
}
function soundFailed(msg){
  audio.pause();running=false;updateMix();
  note(msg);
}
for(const el of all('[data-i]')){
  el.innerHTML=icon(el.dataset.i)+el.textContent;
  if(!el.textContent)el.setAttribute('aria-label',el.title);
}
const names={mix:'聲音混合',picture:'旅程畫面',keys:'操作指南'};
function toggle(name=''){
  opened=opened===name?'':name;
  $('panel').hidden=!opened;
  $('heading').textContent=names[opened]||'';
  for(let id in names)$(id).hidden=opened!==id;
  for(const b of all('[data-panel]')){
    b.classList.toggle('active',b.dataset.panel===opened);
    b.setAttribute('aria-expanded',b.dataset.panel===opened);
  }
  if(opened)$('bodyPanel').scrollTop=0;
  interact();
}
for(let el of all('[data-panel]'))el.onclick=()=>toggle(el.dataset.panel);
$('dismiss').onclick=()=>toggle();
$('world').addEventListener('pointerdown',()=>{if(opened)toggle()});
const shortcuts=[
 ['切換風景','↑  ↓'],
 ['開啟或暫停聲音','空白鍵'],['上一個、下一個視角','←  →'],['直接選擇視角','1 – 5'],['旅程畫面','V'],
 ['聲音混合','S'],['靜音','M'],['隱藏介面','H'],['收起面板','Esc']
];
if(document.fullscreenEnabled)shortcuts.push(['切換全螢幕','F']);
for(const [text,key] of shortcuts){
  const row=document.createElement('div');
  row.textContent=text;
  const k=document.createElement('kbd');k.textContent=key;row.append(k);$('shortcuts').append(row);
}
const refreshChoices=[];
function choices(id,items,get,select){
  const parent=$(id);
  for(let [label,value] of items){
    const b=document.createElement('button');b.textContent=label;
    b.onclick=()=>{select(value);paintChoices();save();};
    parent.append(b);
    refreshChoices.push(()=>{
      const on=get()===value;
      b.classList.toggle('picked',on);
      b.setAttribute('aria-pressed',String(on));
    });
  }
}
function paintChoices(){refreshChoices.forEach(f=>f());}
function slider(parent,title,key,value,set,min=0){
  let row=parent;
  if(!parent.classList.contains('slider')){
    row=document.createElement('div');row.className='slider';parent.append(row);
  }
  const id=parent.id+'_'+key;
  row.innerHTML='<label for="'+id+'">'+icon(key)+title+'</label><input id="'+id+'" type="range" min="'+min+'" max="100" aria-label="'+title+'"><output></output>';
  const input=row.querySelector('input');
  function show(v){
    input.value=v;
    input.style.setProperty('--v',(v-min)*100/(100-min)+'%');
    input.setAttribute('value',v);
    row.querySelector('output').textContent=v+'%';
    row.classList.toggle('on',v>0);
  }
  show(value);
  input.oninput=()=>{show(+input.value);set(+input.value);save();};
  return show;
}
slider($('masterRow'),'總音量','volume',cfg.master,v=>{cfg.master=v;muted=false;mix();});
const master=$('masterRow').querySelector('label');
master.innerHTML='<button id="mute" title="靜音  M"></button>總音量';
$('mute').onclick=e=>{e.preventDefault();muted=!muted;mix();};
const layerSliders=[
  ['細雨','rain'],['海浪','waves'],['輪軌','rail'],['晚風','wind'],
  ['白噪音','noise'],['粉紅噪音','pink'],['棕噪音','brown'],['風鈴','bell']
].map(([name,sym],i)=>slider($('channels'),name,sym,cfg.layers[i],v=>{cfg.layers[i]=v;muted=false;mix();}));
function replaceLayers(values){
  cfg.layers=[...values];
  layerSliders.forEach((f,i)=>f(cfg.layers[i]));
  muted=false;mix();
}
const currentPreset=()=>Object.keys(presets).find(k=>presets[k].every((v,i)=>v===cfg.layers[i]));
choices('presets',Object.keys(presets).map(k=>[k,k]),currentPreset,key=>replaceLayers(presets[key]));
$('clear').onclick=()=>replaceLayers(Array(8).fill(0));
function updateMix(){
  const silent=muted||!cfg.master||!cfg.layers.some(Boolean);
  $('mute').innerHTML=icon(muted?'mute':'volume');
  $('mute').title=muted?'解除靜音  M':'靜音  M';
  $('mute').setAttribute('aria-label',$('mute').title);
  const soundButton=document.querySelector('.control [data-panel=mix]');
  soundButton.innerHTML=icon(silent?'mute':'mix')+(silent?'靜音':'音效');
  const labels={夜行:'夜行 · 細雨與海浪',雨巷:'雨巷 · 風中聽雨',潮汐:'潮汐 · 海風與風鈴',靜心:'靜心 · 柔和噪音'};
  $('summary').textContent=silent?'已靜音 · 調整音效':(labels[currentPreset()]||'自訂 · '+cfg.layers.filter(Boolean).length+' 種聲音');
  $('play').innerHTML=icon(running?'pause':'play')+(running?'暫停聲音':'開啟聲音');
  $('play').setAttribute('aria-pressed',String(running));
  $('soundNote').textContent=muted?'已靜音，點選喇叭即可恢復。':silent?'請調高總音量，並開啟至少一種聲音。':
    running?'可同時混合多種聲音。調整音量時，聲音會平順過渡。':'按「開啟聲音」即可播放，風景會持續流動。';
  paintChoices();
}
$('play').onclick=async()=>{
  if(running){
    audio.pause();running=false;
  }else{
    if(!cfg.master||!cfg.layers.some(Boolean)){if(opened!=='mix')toggle('mix');note('請先選擇音景並調高總音量。');return;}
    muted=false;mix();
    $('play').disabled=true;
    try{await audio.play();running=true;}
    catch(e){soundFailed(e.message);}
    finally{$('play').disabled=false;}
  }
  updateMix();interact();
};
function selectView(i){
  if(failed){note('目前顯示靜態風景，請在支援 WebGL 2 的瀏覽器中切換視角。');return;}
  cfg.view=(i+views.length)%views.length;
  trip?.switchTo(cfg.view);
  save();
}
const perspectives=[
  '橋上遠望，水聲與遠處的輪軌聲交疊。',
  '車窗隔去部分風浪，保留低沉的輪軌聲。',
  '鏡頭靠近車頭，迎面風聲和輪軌聲更清晰。',
  '靠近海面，浪聲較突出，列車在上方駛過。',
  '拉遠鏡頭，海風更開闊，輪軌聲退至遠方。',
  '站在月台邊緣，風聲和車身的雨聲更清楚。'
];
function syncPerspective(){
  const angle=cfg.follow?(view===5?2:view):-1;
  audio.setPerspective(angle);
  $('follow').setAttribute('aria-pressed',String(cfg.follow));
  $('perspective').textContent=cfg.follow?perspectives[view]:'切換風景或視角時維持相同聲場。';
}
$('follow').onclick=()=>{cfg.follow=!cfg.follow;syncPerspective();weather.tick();save();};
let placeId=cfg.route;
const hotPlace=Number(new URLSearchParams(location.search).get('scene'))-1;
if(Number.isInteger(hotPlace)&&routes[hotPlace])placeId=hotPlace;
function setPlace(id){
  if(failed){note('目前顯示靜態風景，請在支援 WebGL 2 的瀏覽器中切換風景。');return;}
  const next=(id+routes.length)%routes.length;
  if(!trip)return;
  cfg.route=next;
  trip.chooseRoute(next);
  showPlace(next);
  save();
}
function showPlace(id){
  placeId=id;
  $('sceneLabel').textContent=routes[id];
  weather.scene.currentRoute=id;
  const field=$('visualSliders_rain');
  const label=id===1?'雪量':id===4?'雨量預設':'雨絲';
  field.setAttribute('aria-label',label);
  field.previousElementSibling.lastChild.nodeValue=label;
  const link=id===1?'雪量與細雨聲道同步':id===4?'沿用細雨聲道設定':'雨絲與雨聲同步';
  $('linkRain').setAttribute('aria-label',link);
  $('linkRain').parentElement.firstChild.nodeValue=link;
  weather.tick();
  $('routeSummary').textContent=[
    '海風掠過白塔，月色落在長橋下。',
    '山間雪落，溫泉旅館的窗燈映在水面。',
    '河岸亮起燈籠，花瓣越過車窗。',
    '沿港夜行，樓群和橋燈在海面延伸。',
    '極光掠過雪峰，湖面映着流動的綠光。',
    '落日沉入海灣，遠方的風機緩緩轉動。',
    '竹林臨水，螢火在溪岸和樹影間飄動。'
  ][id];
  paintChoices();
}
choices('sceneChoices',routes.map((v,i)=>[v,i]),()=>placeId,setPlace);
const rotatePlace=$('autoRoute');
function displayTour(){
  rotatePlace.setAttribute('aria-pressed',String(cfg.autoRoute));
  $('routeNote').textContent=cfg.autoRoute?(cfg.auto?'每兩次自動運鏡換景，順序由下方設定。':'開啟自動運鏡後，每兩次運鏡換景。'):'固定目前風景，仍可切換視角。';
}
rotatePlace.onclick=()=>{
  cfg.autoRoute=!cfg.autoRoute;
  if(!cfg.autoRoute&&!failed)cfg.route=placeId;
  displayTour();save();
};
displayTour();
function showView(i,id){
  if(id!==undefined&&id!==placeId)showPlace(id);
  view=i;
  syncPerspective();
  $('viewnum').textContent=String(i+1).padStart(2,'0');
  document.querySelector('.eyebrow i').style.background='linear-gradient(90deg,#efd5a7 '+(i+1)*20+'%,#a4c1db7a 0)';
  $('place').textContent=views[i];paintChoices();
}
choices('viewChoices',views.map((label,i)=>[label,i]),()=>view,selectView);
const paintRotation=bindRotation(cfg,choices,save);
choices('speedChoices',[['輕緩',.3],['慢行',.62],['原速',1],['快行',1.5]],()=>cfg.speed,v=>{cfg.speed=v;syncSpeed();});
function syncSpeed(){
  audio.setSpeed(cfg.speed);
}
syncSpeed();
choices('deepChoices',[['月夜',false],['深夜',true]],()=>cfg.deep,v=>cfg.deep=v);
slider($('visualSliders'),'亮度','sun',cfg.brightness,v=>{cfg.brightness=v;refresh();},5);
const showRain=slider($('visualSliders'),'雨絲','rain',cfg.rain,v=>{
  cfg.rain=v;
  if(cfg.linkRain){cfg.layers[0]=v;layerSliders[0](v);mix();}
  else weather.tick();
});
showPlace(placeId);
for(const id of ['weather','linkRain']){
  const b=$(id);
  b.setAttribute('aria-pressed',cfg[id]);
  b.onclick=()=>{
    cfg[id]=!cfg[id];b.setAttribute('aria-pressed',cfg[id]);
    mix();
  };
}
for(const k of ['auto','eco']){
  const b=$(k);
  b.setAttribute('aria-pressed',cfg[k]);
  b.setAttribute('aria-label',k==='auto'?'自動運鏡':'省電模式');
  b.onclick=()=>{
    cfg[k]=!cfg[k];
    b.setAttribute('aria-pressed',cfg[k]);
    if(k==='auto'){
      if(!cfg.auto&&!failed){cfg.view=view;cfg.route=placeId;}
      paintRotation();displayTour();
    }
    save();refresh();
  };
}
function refresh(){
  $('shade').style.opacity=String(1-cfg.brightness*.01);
  $('quality').textContent=failed?'這個瀏覽器目前只顯示靜態風景。':(cfg.eco?'省電模式最高 15 fps。':'畫面會依裝置效能調整，最高 4K、30 fps。')+
    (cfg.auto?'':'已固定目前視角。');
}
function hide(){
  if(document.activeElement instanceof HTMLElement)document.activeElement.blur();
  if(opened)toggle();
  clearTimeout(idleTimer);
  document.body.classList.add('idle');$('ui').inert=true;
}
function interact(){
  document.body.classList.remove('idle');$('ui').inert=false;
  clearTimeout(idleTimer);
  if(!opened)idleTimer=setTimeout(hide,running?7600:15000);
}
$('hide').onclick=hide;
$('share').onclick=async()=>{
  const url=new URL(location.pathname,location.origin);
  url.searchParams.set('view',view+1);
  url.searchParams.set('scene',placeId+1);
  try{
    await navigator.clipboard.writeText(url.href);
    note('已複製「'+routes[placeId]+' · '+views[view]+'」的連結');
  }catch{window.prompt('複製這個視角的連結',url.href);}
};
function fullIcon(){
  const on=!!document.fullscreenElement;
  $('full').hidden=!document.fullscreenEnabled;
  $('full').innerHTML=icon(on?'small':'full');$('full').title=on?'返回視窗  F':'全螢幕  F';
  $('full').setAttribute('aria-label',$('full').title);
}
document.addEventListener('fullscreenchange',fullIcon);
$('full').onclick=async()=>{
  if(!document.fullscreenEnabled)return;
  try{
    if(document.fullscreenElement)await document.exitFullscreen();
    else await document.documentElement.requestFullscreen();
  }catch{note('這個瀏覽器目前無法切換全螢幕。');}
};
$('prev').onclick=()=>selectView(view-1);
$('next').onclick=()=>selectView(view+1);
window.addEventListener('pointermove',e=>{if(e.movementX||e.movementY)interact();});
window.addEventListener('pointerdown',interact,true);
window.addEventListener('wheel',interact,{passive:true});
window.addEventListener('keydown',e=>{
  if(e.ctrlKey||e.altKey||e.metaKey||e.isComposing)return;
  if(e.repeat){if(e.key===' ')e.preventDefault();return;}
  interact();
  const k=e.key.toLowerCase();
  if(e.target.matches('input[type=number]')&&k!=='escape'){
    if(k==='enter')e.target.blur();
    return;
  }
  if(e.target.matches('input[type=range]')&&k.startsWith('arrow'))return;
  if(k==='escape'){if(opened)toggle();else return;}
  else if(k===' '){
    if(e.target.matches('button:focus-visible'))return;
    $('play').click();
  }else if(k==='f')$('full').click();
  else if(k==='m')$('mute').click();
  else if(k==='h')hide();
  else if(k==='s')toggle('mix');
  else if(k==='v')toggle('picture');
  else if(k==='?')toggle('keys');
  else if(k==='arrowup'||k==='arrowdown')setPlace(placeId+(k==='arrowup'?-1:1));
  else if(k==='arrowleft'||k==='arrowright')selectView(view+(k==='arrowleft'?-1:1));
  else if(/^[1-6]$/.test(k))selectView(+k-1);
  else return;
  e.preventDefault();
});
function unavailable(error){
  console.warn('WebGL 2',error.message);
  failed=true;
  $('world').hidden=true;$('cut').hidden=true;
  document.body.classList.add('poster');
  showView(0,0);refresh();note('3D 畫面暫不可用，改為靜態風景。仍可聆聽環境聲。');
}
showView(view);mix();fullIcon();refresh();interact();
try{
  const preferred=cfg.view;
  cfg.view=view;
  try{trip=journey($('world'),weather.scene,showView,unavailable);}
  finally{cfg.view=preferred;}
}catch(e){unavailable(e);}
