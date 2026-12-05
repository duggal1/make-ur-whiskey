import { SingleMalt } from './single-malt.js';
import { Interface } from './ui.js';
import { PorchAudio } from './audio.js';
import { clamp } from './math.js';

const audio=new PorchAudio();
const model=new SingleMalt((kind,cinematic=true)=>{
  if(cinematic)scene?.gesture(kind);
  audio.event(kind);
});
let scene;
const status=document.getElementById('scene-status');
const display=matchMedia('(dynamic-range: high)');
const ui=new Interface(model,display,(key,value)=>{
  if(['mute','volume','ambientVolume','effectsVolume'].includes(key))audio.setVolume(ui.settings.volume/100,ui.settings.mute,ui.settings.ambientVolume/100,ui.settings.effectsVolume/100);
  scene?.setting(key,value);
},()=>void audio.start().catch(console.error),(enabled,overview)=>{
  model.release();
  scene?.explore(enabled,overview);
});
audio.setVolume(ui.settings.volume/100,ui.settings.mute,ui.settings.ambientVolume/100,ui.settings.effectsVolume/100);
// Keep interface feedback separate from the spatial sounds of physical tools.
document.getElementById('game').addEventListener('click',event=>{
  const button=event.target.closest('button');
  if(!button||button.disabled||button.id==='perform'||button.id==='retry'||button.id==='settings-open'||button.id==='settings-close'||ui.settings.mute)return;
  void audio.start().then(()=>audio.event('ui')).catch(console.error);
});
performance.mark('cask:ledger-ready');
window.addEventListener('pagehide',()=>model.checkpoint());
window.addEventListener('blur',()=>model.release());

let previous=performance.now(),lastRefresh=0,lastRevision=-1;
function tick(now){
  const dt=clamp((now-previous)/1000,0,.21);
  previous=now;
  if(ui.playing){
    if(!ui.paused&&!document.hidden)model.update(dt);
    if(now-lastRefresh>40||lastRevision!==model.revision){
      ui.refresh();lastRefresh=now;lastRevision=model.revision;
    }
  }
  requestAnimationFrame(tick);
}
requestAnimationFrame(tick);
const waiting=setTimeout(()=>{status.hidden=false;},750);
function painted(){
  clearTimeout(waiting);
  status.hidden=true;
  document.getElementById('game').classList.add('scene-ready');
}
import('./main.js').then(async({startScene})=>{
  scene=await startScene(ui,model,audio,painted);
  ui.setHDRSupport(scene.extended);
}).catch(error=>{
  console.error(error);painted();
  const errorText=error instanceof TypeError?'The 3D view could not load. Reload to try again.':error.message;
  document.getElementById('problem').textContent=errorText;
  document.getElementById('fatal').hidden=false;
});
