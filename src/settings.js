export const qualityOptions=['Auto','Low','Medium','High','Ultra'];
export const fpsOptions=['Auto','30','60','120'];
const get=id=>document.getElementById(id);
const descriptions={Auto:'Adapts to your device',Low:'Lower power use',Medium:'Balanced detail',High:'Sharper scenery',Ultra:'Maximum detail'};
const frameDescriptions={Auto:'60 FPS target','30':'Save battery','60':'Smooth motion','120':'High-refresh display'};
export function normalizeSettings(value){
  const s={...value};
  s.quality=qualityOptions.includes(s.quality)?s.quality:'Auto';
  s.fps=fpsOptions.includes(String(s.fps))?String(s.fps):'Auto';
  for(const [key,fallback] of [['ambientVolume',70],['effectsVolume',42],['volume',59]]){
    s[key]=Number.isFinite(s[key])?Math.max(0,Math.min(100,s[key])):fallback;
  }
  return s;
}
export class SettingsPanel {
  constructor(settings,save,onVisibility){
    this.settings=settings;this.save=save;this.onVisibility=onVisibility;
    this.overlay=get('settings-overlay');this.panel=get('settings');this.game=get('game');this.opener=get('settings-open');
    this.menu=null;this.lastStats=null;
    this.opener.addEventListener('click',()=>this.open());
    get('settings-close').addEventListener('click',()=>this.close());
    get('settings-done').addEventListener('click',()=>this.close());
    this.overlay.addEventListener('click',event=>{if(event.target===this.overlay)this.close();});
    // Keep all modal keyboard handling local, away from the camera and game shortcuts.
    this.overlay.addEventListener('keydown',event=>{
      if(event.key==='Escape'){
        event.preventDefault();event.stopPropagation();
        if(this.menu){const menu=this.menu;menu.close();menu.trigger.focus();}else this.close();
      }else if(event.key==='Tab'){
        const nodes=[...this.panel.querySelectorAll('button:not(:disabled),input:not(:disabled)')].filter(node=>!node.closest('[hidden]'));
        if(!nodes.length){event.preventDefault();this.panel.focus();return;}
        const first=nodes[0],last=nodes.at(-1);
        if(event.shiftKey&&(document.activeElement===first||document.activeElement===this.panel)){event.preventDefault();last.focus();}
        else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first.focus();}
      }
    });
    const container=get('graphics-options');container.replaceChildren();
    this.dropdown(container,'Quality','quality',qualityOptions,descriptions);
    this.dropdown(container,'Frame rate','fps',fpsOptions,frameDescriptions);
    for(const [id,key,outId] of [['ambient-volume','ambientVolume','ambient-value'],['effects-volume','effectsVolume','effects-value']]){
      const input=get(id),out=get(outId);
      const sync=()=>{out.value=input.value+'%';input.style.setProperty('--fill',input.value+'%');};
      input.value=String(settings[key]);sync();
      input.addEventListener('input',()=>{sync();this.apply(key,Number(input.value),false);});
      input.addEventListener('change',()=>{this.apply(key,Number(input.value));sync();});
    }
  }
  get isOpen(){return !this.overlay.hidden;}
  open(){
    if(this.isOpen)return;
    this.overlay.hidden=false;
    this.opener.setAttribute('aria-expanded','true');
    this.game.inert=true;
    this.panel.scrollTop=0;
    this.panel.focus({preventScroll:true});
    this.updateStatus();
    this.onVisibility(true);
  }
  close(){
    if(!this.isOpen)return;
    this.menu?.close();
    this.overlay.hidden=true;
    this.game.inert=false;
    this.opener.setAttribute('aria-expanded','false');
    this.opener.focus({preventScroll:true});
    this.onVisibility(false);
  }
  apply(key,value,persist=true){
    const error=get('settings-error');
    try{this.save(key,value,persist);error.hidden=true;this.updateStatus();return true;}
    catch(cause){console.error('Settings update failed',cause);error.textContent='Could not apply this setting. Try again.';error.hidden=false;return false;}
  }
  dropdown(container,label,key,values,descriptions){
    const group=document.createElement('div');group.className='setting-dropdown';
    const trigger=document.createElement('button');trigger.type='button';trigger.className='setting-trigger';
    trigger.setAttribute('aria-expanded','false');trigger.setAttribute('aria-controls','setting-'+key);
    const title=document.createElement('span');title.textContent=label;
    const current=document.createElement('span');current.className='setting-current';
    const format=v=>key==='fps'&&v!=='Auto'?v+' FPS':v;
    current.textContent=format(this.settings[key]);
    const chevron=document.createElement('span');chevron.className='setting-chevron';chevron.setAttribute('aria-hidden','true');
    trigger.append(title,current,chevron);
    const list=document.createElement('div');list.className='setting-options';list.id='setting-'+key;list.hidden=true;list.setAttribute('role','group');list.setAttribute('aria-label',label);
    const menu={trigger,close:()=>{list.hidden=true;trigger.setAttribute('aria-expanded','false');if(this.menu===menu)this.menu=null;}};
    for(const v of values){
      const button=document.createElement('button');button.type='button';button.className='setting-option';button.setAttribute('aria-pressed',String(v===this.settings[key]));
      const copy=document.createElement('span');copy.className='setting-option-copy';
      const name=document.createElement('span');name.textContent=format(v);
      const hint=document.createElement('small');hint.textContent=descriptions[v];
      const check=document.createElement('span');check.className='setting-check';check.setAttribute('aria-hidden','true');check.textContent='✓';
      copy.append(name,hint);button.append(copy,check);
      button.addEventListener('click',()=>{
        if(!this.apply(key,v))return;
        current.textContent=format(v);
        for(const peer of list.children)peer.setAttribute('aria-pressed',String(peer===button));
        menu.close();trigger.focus({preventScroll:true});
      });
      list.append(button);
    }
    const expand=()=>{this.menu?.close();this.menu=menu;list.hidden=false;trigger.setAttribute('aria-expanded','true');};
    trigger.addEventListener('click',()=>{if(list.hidden)expand();else menu.close();});
    trigger.addEventListener('keydown',event=>{if(event.key==='ArrowDown'||event.key==='ArrowUp'){event.preventDefault();if(list.hidden)expand();list.querySelector('button[aria-pressed="true"]')?.focus();}});
    list.addEventListener('keydown',event=>{
      if(!['ArrowDown','ArrowUp','Home','End'].includes(event.key))return;
      event.preventDefault();const items=[...list.children],i=items.indexOf(document.activeElement);
      items[event.key==='Home'?0:event.key==='End'?items.length-1:(i+(event.key==='ArrowDown'?1:-1)+items.length)%items.length]?.focus();
    });
    group.append(trigger,list);container.append(group);
  }
  stats(stats){this.lastStats=stats;if(this.isOpen)this.updateStatus();}
  updateStatus(){
    const status=get('graphics-status'),stats=this.lastStats;
    const target=this.settings.fps==='Auto'?60:Number(this.settings.fps);
    const previous=stats?.fps>0?' · Last measured '+Math.round(stats.fps)+' FPS':'';
    const next=this.isOpen?`${target} FPS target${previous}. Scene paused.`:` ${target} FPS target`;
    if(status.textContent!==next)status.textContent=next;
  }
}
