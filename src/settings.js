export const qualityOptions=['Auto','Low','Medium','High','Ultra'];
export const fpsOptions=['Auto','30','60','120'];
const descriptions={Auto:'Adjusts to this device',Low:'Cooler, longer battery life',Medium:'Balanced detail',High:'Sharper scenery',Ultra:'Maximum detail'};
const get=id=>document.getElementById(id);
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
  constructor(settings,save,onOpen){
    this.settings=settings;this.dialog=get('settings');this.menu=null;
    const opener=get('settings-open');
    opener.onclick=()=>{if(this.dialog.open)return;onOpen();this.dialog.showModal();opener.setAttribute('aria-expanded','true');};
    get('settings-close').onclick=()=>this.dialog.close();
    this.dialog.addEventListener('click',event=>{
      if(event.target===this.dialog){const r=this.dialog.getBoundingClientRect();
        if(event.clientX<r.left||event.clientX>r.right||event.clientY<r.top||event.clientY>r.bottom)this.dialog.close();}
    });
    this.dialog.addEventListener('close',()=>{this.menu?.close();this.menu=null;opener.setAttribute('aria-expanded','false');opener.focus({preventScroll:true});});
    this.dialog.addEventListener('keydown',event=>{
      if(event.key==='Escape'&&this.menu){event.preventDefault();event.stopPropagation();const menu=this.menu;menu.close();menu.trigger.focus();}
    });
    const container=get('graphics-options');
    this.dropdown(container,'Quality','quality',qualityOptions,descriptions,save);
    this.dropdown(container,'Frame rate','fps',fpsOptions,{'Auto':'60 FPS target','30':'Battery saver','60':'Smooth','120':'High refresh display required'},save);
    for(const [id,key,output] of [['ambient-volume','ambientVolume','ambient-value'],['effects-volume','effectsVolume','effects-value']]){
      const input=get(id),out=get(output);
      const sync=()=>{out.value=input.value+'%';input.style.setProperty('--fill',input.value+'%');};
      input.value=settings[key];sync();
      input.addEventListener('input',()=>{sync();save(key,Number(input.value),false);});
      input.addEventListener('change',()=>save(key,Number(input.value)));
    }
  }
  dropdown(container,label,key,values,descriptions,save){
    const details=document.createElement('div');details.className='setting-dropdown';
    const summary=document.createElement('button');summary.type='button';summary.className='setting-trigger';summary.setAttribute('aria-expanded','false');summary.setAttribute('aria-controls','setting-'+key);
    const title=document.createElement('span');title.textContent=label;
    const current=document.createElement('span');current.className='setting-current';
    const format=v=>key==='fps'&&v!=='Auto'?v+' FPS':v;
    current.textContent=format(this.settings[key]);summary.append(title,current);
    const chevron=document.createElement('span');chevron.className='setting-chevron';chevron.setAttribute('aria-hidden','true');summary.append(chevron);
    details.append(summary);
    const list=document.createElement('div');list.className='setting-options';list.id='setting-'+key;list.hidden=true;list.setAttribute('role','group');list.setAttribute('aria-label',label);
    for(const v of values){
      const button=document.createElement('button');button.type='button';button.className='setting-option';button.setAttribute('aria-pressed',String(v===this.settings[key]));
      const name=document.createElement('span');name.textContent=format(v);
      const hint=document.createElement('small');hint.textContent=descriptions[v];
      button.append(name,hint);
      button.onclick=()=>{save(key,v);current.textContent=format(v);for(const peer of list.children)peer.setAttribute('aria-pressed',String(peer===button));menu.close();summary.focus({preventScroll:true});};
      list.append(button);
    }
    details.append(list);container.append(details);
    const menu={trigger:summary,close:()=>{list.hidden=true;summary.setAttribute('aria-expanded','false');if(this.menu===menu)this.menu=null;}};
    summary.onclick=()=>{if(!list.hidden){menu.close();return;}this.menu?.close();this.menu=menu;list.hidden=false;summary.setAttribute('aria-expanded','true');};
    summary.addEventListener('keydown',event=>{if(event.key==='ArrowDown'){event.preventDefault();if(list.hidden)summary.click();list.querySelector('button[aria-pressed="true"]')?.focus();}});
    list.addEventListener('keydown',event=>{if(!['ArrowDown','ArrowUp','Home','End'].includes(event.key))return;event.preventDefault();const options=[...list.children],i=options.indexOf(document.activeElement);options[event.key==='Home'?0:event.key==='End'?options.length-1:(i+(event.key==='ArrowDown'?1:-1)+options.length)%options.length]?.focus();});
  }
  stats({fps,target,quality,scale}){
    if(!this.dialog.open)return;
    const status=get('graphics-status');
    const limited=this.settings.fps==='120'&&target===60?' · 60 FPS display fallback':'';
    const next=fps>0?`${Math.round(fps)} FPS · ${quality} · ${Math.round(scale*100)}% render scale${limited}`:`${quality} · ${target} FPS target`;
    if(status.textContent!==next)status.textContent=next;
  }
}
