import { SettingsPanel,normalizeSettings } from './settings.js';
const get=id=>document.getElementById(id);
const skies=['Day','Sunset','Night'];
const skyLabels={Day:'Daylight',Sunset:'Golden hour',Night:'Aqua night'};
const shortcut=matchMedia('(pointer: coarse)').matches;
function element(tag,name,value=''){
  const node=document.createElement(tag);
  if(name)node.className=name;
  node.textContent=value;return node;
}
const extras={
  kiln:'Add peat',inspectCask:'Choose oak',age:'Choose age',finish:'Choose a finish',seal:'Name your whisky'
};
export class Interface {
  constructor(model,display,onSetting,onPlay,onExplore){
    this.model=model;this.playing=false;this.exploring=false;this.freePlaying=false;this.inspecting=false;this.barrelOpen=false;this.last=-1;
    this.settings=normalizeSettings({time:'Auto',motion:matchMedia('(prefers-reduced-motion: reduce)').matches,
      mute:false,volume:59,hdr:display.matches,...model.record.settings});
    if(!['Auto',...skies].includes(this.settings.time))this.settings.time='Auto';
    this.skyTone='Day';this.play=get('play');this.perform=get('perform');
    this.choices=get('choices');this.choicesToggle=get('choices-toggle');this.result=get('result');
    this.marker=get('target');this.readout=get('readout');this.progress=get('progress');
    const measureCue=()=>get('game').style.setProperty('--cue-height',`${Math.ceil(this.play.getBoundingClientRect().height)}px`);
    new ResizeObserver(measureCue).observe(this.play);
    this.status=get('status');this.steps=Array.from({length:model.total},()=>element('i'));
    get('steps').replaceChildren(...this.steps);
    const begin=get('begin'),explore=get('explore'),sound=get('sound'),sky=get('sky-toggle');
    const saveSetting=(key,value,persist=true)=>{
      this.settings[key]=value;if(persist)model.settings(this.settings);onSetting(key,value);
    };
    this.settingsPanel=new SettingsPanel(this.settings,saveSetting,open=>{if(open){model.release();this.closeChoices();}onSetting('settingsVisible',open);});
    const soundLabel=()=>{
      sound.setAttribute('aria-label',this.settings.mute?'Unmute sound':'Mute sound');
      sound.setAttribute('aria-pressed',String(this.settings.mute));
    };
    soundLabel();sound.onclick=()=>{
      saveSetting('mute',!this.settings.mute);soundLabel();
      if(!this.settings.mute)onPlay();
    };
    sky.onclick=()=>{
      const old=this.settings.time==='Auto'?this.skyTone:this.settings.time;
      saveSetting('time',skies[(skies.indexOf(old)+1)%skies.length]);
    };
    display.addEventListener('change',()=>saveSetting('hdr',display.matches));
    this.setHDRSupport=available=>{if(!available)this.settings.hdr=false;};
    const fullscreen=get('fullscreen');
    if(document.fullscreenEnabled&&document.documentElement.requestFullscreen){
      fullscreen.hidden=false;
      fullscreen.onclick=()=>{
        const request=document.fullscreenElement?document.exitFullscreen():document.documentElement.requestFullscreen();
        request.catch(()=>{});
      };
      document.addEventListener('fullscreenchange',()=>{
        fullscreen.setAttribute('aria-label',document.fullscreenElement?'Exit fullscreen':'Enter fullscreen');
      });
    }
    begin.disabled=false;
    begin.textContent=model.batch.stage||model.batch.phase?'Pick up where you left off':'Start';
    begin.onclick=()=>{
      onPlay();this.playing=true;get('intro').hidden=true;get('journey').hidden=false;
      this.play.hidden=this.exploring;this.refresh();
    };
    get('navigation').hidden=false;
    this.toggleExplore=(enabled=!this.exploring,overview=true)=>{
      if(this.exploring===enabled)return;
      this.exploring=enabled;this.closeChoices();
      get('intro').hidden=enabled||this.playing;
      get('journey').hidden=enabled||!this.playing;
      this.play.hidden=enabled||!this.playing||(model.batch.tasted&&!this.freePlaying);
      this.result.hidden=enabled||!model.batch.tasted||this.freePlaying;
      if(this.freePlaying){model.freePlay(!enabled);onSetting('tableOrbit',!enabled);}
      get('move-pad').hidden=get('elevation').hidden=!enabled;
      get('input-hint').hidden=!enabled||shortcut;
      explore.setAttribute('aria-pressed',String(enabled));explore.textContent=enabled?(model.batch.tasted?'Back to the table':'Back to making whisky'):'Look around';
      this.marker.hidden=true;
      if(enabled)onPlay();
      onExplore(enabled,overview);
    };
    explore.onclick=()=>{this.endInspection();this.toggleExplore();};
    const inspect=get('inspect-barrel'),lid=get('barrel-lid');
    inspect.onclick=()=>{model.release();this.closeChoices();this.inspecting=true;this.barrelOpen=false;get('game').classList.add('inspecting');get('barrel-controls').hidden=false;inspect.setAttribute('aria-pressed','true');lid.setAttribute('aria-pressed','false');lid.textContent='Open barrel';onSetting('inspect',true);};
    lid.onclick=()=>{this.barrelOpen=!this.barrelOpen;lid.setAttribute('aria-pressed',String(this.barrelOpen));lid.textContent=this.barrelOpen?'Close barrel':'Open barrel';onSetting('barrelOpen',this.barrelOpen);};
    this.endInspection=()=>{if(!this.inspecting)return;this.inspecting=false;this.barrelOpen=false;get('game').classList.remove('inspecting');get('barrel-controls').hidden=true;inspect.setAttribute('aria-pressed','false');onSetting('inspect',false);this.last=-1;};
    get('barrel-done').onclick=()=>{this.endInspection();inspect.focus({preventScroll:true});};
    this.perform.onclick=()=>{
      const tool=model.activeTool;
      if(tool)model.tap(tool.id);
      else if(model.cuttingStage)model.press(model.batch.cutting?'closeCut':'openCut');
    };
    const tableButtons={pour:get('table-pour'),swirl:get('table-swirl'),lift:get('table-lift')};
    for(const [action,button] of Object.entries(tableButtons))button.onclick=()=>{
      const table=model.table;if(!table?.enabled)return;
      if(table.action===action)table.stop();else{table.stop();table.start(action,true);}
      this.refresh();
    };
    get('table-cork').onclick=()=>{model.table?.toggleCork();this.refresh();};
    get('table-reset').onclick=()=>{model.table?.reset();this.refresh();};
    this.syncTable=()=>{
      const table=model.table;if(!this.freePlaying||!table)return;
      for(const [action,button] of Object.entries(tableButtons)){
        const active=table.action===action;
        button.disabled=!active&&!table.can(action);
        button.setAttribute('aria-pressed',String(active));
        const label=active?'Stop '+(action==='lift'?'lifting':action==='swirl'?'swirling':'pouring'):{pour:'Pour',swirl:'Swirl',lift:'Lift glass'}[action];
        if(button.textContent!==label)button.textContent=label;
      }
      const cork=get('table-cork');cork.disabled=!!table.action;
      cork.setAttribute('aria-pressed',String(table.corked));
      const label=table.corked?'Unseal bottle':'Seal bottle';if(cork.textContent!==label)cork.textContent=label;
    };
    const freePlay=enabled=>{
      if(!model.freePlay(enabled))return;
      this.freePlaying=enabled;onSetting('tableOrbit',enabled);this.last=-1;this.refresh();
      (enabled?get('table-pour'):get('keep-playing')).focus({preventScroll:true});
    };
    get('keep-playing').onclick=()=>freePlay(true);
    get('table-notes').onclick=()=>freePlay(false);
    get('restart').onclick=()=>{this.freePlaying=false;onSetting('tableOrbit',false);model.press('reset');this.refresh();};
    this.closeTasting=()=>freePlay(false);
    this.choicesToggle.onclick=()=>this.choices.hidden?this.openChoices():this.closeChoices();
    get('choices-close').onclick=()=>this.closeChoices();
    document.addEventListener('keydown',event=>{
      if(this.settingsPanel.isOpen)return;
      if(event.key==='Escape'){
        if(this.inspecting)this.endInspection();else if(!this.choices.hidden)this.closeChoices();else if(this.exploring)this.toggleExplore(false);else if(this.freePlaying)this.closeTasting();
      }
      if(event.key===' '&&event.target.id==='view'&&this.playing&&!this.paused){
        event.preventDefault();if(!event.repeat){if(this.freePlaying)get('table-pour').click();else this.perform.click();}
      }
    });
  }
  get paused(){return this.inspecting||this.exploring||!this.choices.hidden||this.settingsPanel.isOpen;}
  openChoices(){
    if(this.choicesToggle.hidden)return;
    this.model.release();
    this.choices.hidden=false;
    this.choicesToggle.setAttribute('aria-expanded','true');
    this.renderChoices();
    get('controls').querySelector('button,input')?.focus({preventScroll:true});
  }
  closeChoices(){
    if(this.choices.hidden)return;
    const hadFocus=this.choices.contains(document.activeElement);
    this.choices.hidden=true;
    this.choicesToggle.setAttribute('aria-expanded','false');
    if(hadFocus&&!this.choicesToggle.hidden)this.choicesToggle.focus({preventScroll:true});
  }
  renderChoices(){
    const model=this.model,controls=get('controls');
    controls.replaceChildren();
    for(const definition of model.controls()){
      if(definition.type==='select'){
        const group=element('div','choice-group'),row=element('div','choice-row');
        const title=element('p','choice-title',definition.label);
        row.setAttribute('role','group');row.setAttribute('aria-label',definition.label);
        const selected=model.controlValue(definition.id);
        for(const value of definition.options){
          const button=element('button','glass',String(value));
          button.setAttribute('aria-pressed',String(value===selected));
          button.onclick=()=>{
            model.change(definition.id,value);
            for(const peer of row.children)peer.setAttribute('aria-pressed',String(peer===button));
          };
          row.append(button);
        }
        group.append(title,row);controls.append(group);
      }else if(definition.type==='text'){
        const label=element('label','name-field',definition.label),field=element('input','');
        field.type='text';field.maxLength=38;field.value=model.batch[definition.id];
        field.oninput=()=>model.change(definition.id,field.value);
        label.append(field);controls.append(label);
      }
    }
  }
  markerAt(x,y,hot,working){
    if(this.marker.hidden)this.marker.hidden=false;
    this.marker.style.transform=`translate(${Math.round(x)}px,${Math.round(y)}px)`;
    this.marker.classList.toggle('hot',hot);this.marker.classList.toggle('work',working);
  }
  refresh(){
    if(!this.playing)return;
    const model=this.model,b=model.batch;
    if(model.revision!==this.last){
      this.last=model.revision;
      const key=`${b.stage}/${b.phase}`;
      if(this.key!==key){this.closeChoices();this.key=key;}
      get('stage-title').textContent=this.freePlaying?b.name:model.title;
      get('stage-position').textContent=`${b.stage+1} of ${model.total}`;
      for(const [i,step] of this.steps.entries())step.className=b.tasted||i<b.stage?'done':i===b.stage?'current':'';
      this.play.hidden=this.exploring||(b.tasted&&!this.freePlaying);
      this.result.hidden=this.exploring||!b.tasted||this.freePlaying;
      get('tasting-controls').hidden=!this.freePlaying;
      get('cue-actions').hidden=this.freePlaying;
      if(b.tasted){
        const result=model.verdict;
        get('bottle-title').textContent=b.name;
        get('bottle-meta').textContent=`${Math.floor(b.age)} years · ${b.abv}% ABV · ${result.color}`;
        get('tasting-notes').replaceChildren(...[
          `Aroma  ·  ${result.aroma}`,`Palate  ·  ${result.palate}`,`Finish  ·  ${result.finish}`,
          `Balance ${result.balance} · Complexity ${result.complexity}`
        ].map(note=>element('li','',note)));
        get('score').textContent=`${result.score} / 100`;
      }
      const extra=extras[model.activeTool?.id];
      get('inspect-barrel').hidden=!(b.stage===5&&b.phase>=1||b.stage===6);
      this.choicesToggle.hidden=!extra;
      this.choicesToggle.textContent=extra??'';
      get('options-title').textContent=extra??'';
      this.status.textContent=model.message;
    }
    const {hint,cue}=model;
    const visibleHint=this.freePlaying?'Drag to look around · Pinch or scroll to zoom':this.inspecting?'Drag to orbit · Pinch or scroll to zoom':hint;
    if(visibleHint!==this.lastHint){get('stage-hint').textContent=visibleHint;this.lastHint=visibleHint;}
    const table=model.table;
    const visibleCue=this.freePlaying&&table?`${Math.round(table.glass)} mL in glass · ${Math.round(table.bottle)} mL in bottle`:cue;
    if(visibleCue!==this.lastCue){this.readout.textContent=visibleCue;this.readout.hidden=!visibleCue;this.lastCue=visibleCue;}
    this.syncTable();
    const action=model.cuttingStage?(b.cutting?'Send to feints':'Keep the hearts'):model.activeTool?.label;
    const show=action&&!model.held&&!this.inspecting;
    if(this.perform.hidden===Boolean(show))this.perform.hidden=!show;
    if(this.perform.textContent!==action)this.perform.textContent=action??'';
    const progress=this.freePlaying?null:model.progress;
    if(this.progress.hidden===(progress!==null))this.progress.hidden=progress===null;
    const barValue=progress?.toFixed(2);
    if(barValue!==this.lastBar){
      this.progress.style.setProperty('--progress',barValue??'0');this.lastBar=barValue;
    }
  }
  sky(value){
    const tone=this.settings.time==='Auto'?(value<.46?'Day':value>1.55?'Night':'Sunset'):this.settings.time;
    if(tone!==this.skyTone){this.skyTone=tone;get('sky-toggle').title=skyLabels[tone];}
  }
}
