import { TastingTable } from './tasting-table.js';
import { clamp, ease, lerp } from './math.js';
import { yeastProfiles } from './flavor.js';
import { waterFor } from './science.js';

export const ages=[12,15,18,21,25,30,40,50];
export const casks=['Ex-bourbon','Oloroso','Pedro Ximénez'];
const store='cask-and-corn/single-malt-v1';
function load(key){
  try{return JSON.parse(localStorage.getItem(key))??{};}catch{return {};}
}
const ratio=(value,max=1)=>clamp(value/max);
const percent=value=>`${Math.round(value*100)}%`;
const choice=(id,label,options)=>({id,label,options,type:'select'});
const text=(id,label)=>({id,label,type:'text'});
const slider=(id,label,min,max,step,suffix)=>({id,label,min,max,step,suffix,type:'range'});
const tool=(id,label,seconds,sound,rate=0)=>({id,label,seconds,sound,rate,type:'action',hold:true});
const click=(id,label)=>({id,label,type:'action'});
const startBatch=()=>({
  stage:0,phase:0,work:0,temperature:17,mass:0,sorting:0,moisture:12,turns:0,peat:0,kiln:55,
  gap:1,grist:1,extract:0,wort:0,water:.71,heat:.66,yeast:'Clean distiller',ferment:0,og:1.065,
  fg:1.065,washABV:0,fusel:0,lowWines:0,run:0,cutting:false,heads:0,tails:0,hearts:0,spiritSum:0,
  newMake:68,proof:0,cask:'Ex-bourbon',seal:0,entry:63.5,years:12,age:0,sampled:false,
  finish:'Keep cask',finalAge:12,combine:'Single cask',abv:46,filter:'Coarse filter',fill:0,
  name:'Glenbrae No. 1',typeface:'Serif',labelNote:'',pour:0,nosed:false,tasted:false
});
const chapters=['Pick the barley','Make the malt','Make the mash','Let it ferment','Run the stills','Fill a cask','Let it age','Bottle it','The first sip'];
const chapterTools=[
  [tool('lift','Scoop barley',.55,'grain',.010),tool('sort','Sift the barley',.37,'grain',.009),tool('weigh','Weigh the barley',.40,'wood',.010)],
  [tool('steep','Soak the barley',1.20,'mash',.005),tool('spread','Rake the malt',.76,'grain',.013),tool('turn','Turn the malt',.41,'grain',.013),tool('kiln','Light the kiln',1.10,'fire',.007)],
  [tool('crank','Turn the crank',.92,'grain',.013),tool('stir','Stir the mash',1.03,'mash',.011),tool('drain','Drain the mash',.78,'mash',.009),tool('cool','Cool it down',.53,'clink',.009)],
  [tool('pitch','Pour in the yeast',.65,'mash',.010),null,tool('measure','Check the wash',.68,'clink',.013)],
  [tool('washStill','Light the first still',1.12,'copper',.008),tool('spiritStill','Start the second still',.95,'copper',.009),null],
  [tool('inspectCask','Check the cask',.79,'wood',.011),tool('fillCask','Fill the cask',3.7,'mash')],
  [tool('age','Let it rest',1.88,'wood'),tool('thief','Draw a sample',.68,'clink',.018),tool('finish','Settle the whisky',.67,'wood',.010)],
  [tool('filter','Get it ready',.63,'clink',.009),tool('fill','Fill the bottle',3.2,'mash'),tool('seal','Seal the bottle',.76,'cork',.012)],
  [tool('cork','Pull the cork',.54,'cork',.013),tool('pour','Pour the whisky',3.0,'mash'),tool('swirl','Swirl the glass',.65,'clink',.014),tool('sip','Take a sip',.58,'exhale',.011)]
];
const followups={lift:'sort',sort:'weigh',spread:'turn',drain:'cool'};
export function maltVerdict(b){
  const oak=1-Math.exp(-b.age*.058),style=casks.indexOf(b.cask);
  const finish=b.finish==='Keep cask'?0:.20;
  const peat=b.peat, fruit=yeastProfiles[b.yeast].fruit*.61;
  const entries=[
    ['malted biscuit',.58+b.extract*.19-oak*.34],['vanilla',oak*(style===0?.82:.33)],
    ['orange peel',oak*(style===1?.71:.34)+fruit*.25],['raisins',oak*(style===2?.82:style===1?.52:.16)+finish],
    ['orchard fruit',fruit+.11],['walnut',oak*(style===1?.67:.27)],['heather smoke',peat*.82],
    ['dark chocolate',oak*(style===2?.75:.28)+finish*.48],['dry oak',oak*.51+Math.max(0,b.age-26)*.017]
  ].sort((a,b)=>b[1]-a[1]);
  const defect=b.heads*.42+b.tails*.56+b.fusel*.28+Math.max(0,b.age-32)*.008;
  const balance=Math.round(clamp(81+9*b.extract+5*b.sorting+3*b.grist-defect*49,0,100));
  const complexity=Math.round(clamp(67+oak*23+Math.min(.45,peat)*10+finish*21,0,100));
  const warmth=b.combine==='Marry casks'? .97:1;
  return {
    notes:entries.slice(0,4).map(([name])=>name),
    aroma:`${entries[0][0]}, ${entries[2][0]}`,
    palate:`${entries[1][0]}, ${entries[3][0]}`,
    finish:defect>.26?'Dry and hot':peat>.30?'Lingering peat':b.age>20?'Long oak finish':'Soft malt finish',
    color:oak>.72||style===2?'Deep amber':oak>.48?'Amber gold':'Pale gold',
    balance,complexity,
    score:Math.round((balance*.72+complexity*.28)*warmth),
    evaporation:1-(1-(style===0?.020:.018))**b.age
  };
}
export class SingleMalt {
  constructor(ritual){
    this.record=load(store);
    this.record.settings??=load('cask-and-corn/v1').settings;
    this.batch={...startBatch(),...this.record.batch};
    this.ritual=ritual;this.held='';this.message='';this.revision=0;this.soundClock=0;this.transition=0;this.transferLead=0;this.table=null;
  }
  freePlay(enabled){
    if(!this.batch.tasted)return false;
    this.table??=new TastingTable(this.batch.pour,this.ritual);
    this.table.setEnabled(enabled);return true;
  }
  checkpoint(){
    this.record.batch={...this.batch};
    try{localStorage.setItem(store,JSON.stringify(this.record));}catch{}
  }
  settings(value){this.record.settings={...value};this.checkpoint();}
  get title(){return chapters[this.batch.stage];}
  get total(){return chapters.length;}
  get verdict(){return maltVerdict(this.batch);}
  get cuttingStage(){return this.batch.stage===4&&this.batch.phase===2;}
  get hint(){
    const b=this.batch;
    if(this.ready)return `Next · ${chapters[b.stage+1]}`;
    if(this.cuttingStage){
      if(b.run<.21)return b.cutting?'Sharp and solventy. Send it away from the jar.':'Sharp and solventy. Let the first drops pass.';
      if(b.run<.69)return b.cutting?'That sweet, clean spirit is the heart of your whisky.':'Sweet malt and pear. Move the lever to the jar.';
      return b.cutting?'It smells oily now. Move the lever back.':'The oily drops can go to feints.';
    }
    return [
      ['Grab the scoop and lift the barley.','Shake the loose husks from the grain.','Tip the clean barley onto the scale.'],
      ['Open the tub and soak the barley.','Drag the rake across the wet grain.','Turn the damp malt so it can breathe.','Open the kiln. Let the warm air dry the malt.'],
      ['Grab the handle and crank the mill.','Take the paddle and stir.','Open the tap and drain the sweet wort.','Let the wort cool.'],
      ['Tip the yeast jar into the wash.','Watch the foam rise and settle.','Lift the glass gauge to check the wash.'],
      ['Light the bigger still.','Charge the smaller still with the first run.'],
      ['Lift the bung and check the cask.','Guide the spirit into the cask and seal it.'],
      ['Rest the cask through the seasons.','Lift the copper sampler by the glass.','Keep this oak or try a different finish.'],
      ['Let the whisky settle before filling.','Set the bottle under the funnel.','Press the cork in to seal your bottle.'],
      ['Catch the cork and pull it out.','Grab the bottle and tip it over the glass.','Take the glass and give it a swirl.','Lift it for the first sip.']
    ][b.stage][b.phase]??'Enjoy your whisky.';
  }
  get cue(){
    const b=this.batch;
    if(this.cuttingStage)return b.cutting?'Collecting hearts':b.run>.69?'Collecting feints':'First drops';
    if(b.stage===5&&b.phase===1&&b.work)return `${Math.round(b.work*100)}% filled`;
    if(b.stage===7&&b.phase===1)return `${Math.round(b.fill*700)} / 700 mL`;
    if(b.stage===8&&b.phase===1)return `${Math.round(b.pour*1000)} mL in the glass`;
    if(b.stage===6&&b.phase===0&&b.work)return `${Math.floor(b.age)} years`;
    if(b.stage===6&&b.phase>=2&&b.sampled)return `${this.verdict.color} · ${this.verdict.aroma}`;
    if(b.stage===0&&b.mass)return 'Barley weighed';
    if(b.stage===3&&b.phase===1)return 'Bubbling away';
    if(b.stage===4&&b.phase===1)return 'First run collected';
    if(b.stage===8&&b.nosed&&!b.tasted)return `Aroma · ${this.verdict.aroma}`;
    return '';
  }
  get sceneStage(){
    const {stage,phase}=this.batch;
    return [1,9,phase===0?1:2,phase===0?3:4,5,6,6,7,8][stage];
  }
  get progress(){
    const b=this.batch;
    if(b.stage===3&&b.phase===1)return b.ferment;
    if(b.stage===4&&b.phase===2)return b.run;
    if(b.stage===6&&b.phase===0)return ratio(b.age,b.years);
    return this.activeTool?b.work:null;
  }
  get ready(){
    const b=this.batch;
    return b.stage<8&&b.phase>=[3,4,4,3,3,2,3,3][b.stage];
  }
  get activeTool(){
    const b=this.batch;
    if(this.ready)return null;
    return chapterTools[b.stage][b.phase]??null;
  }
  controls(){
    const b=this.batch;
    if(b.tasted)return [click('reset','Start another malt')];
    if(this.ready)return [];
    const controls=[];
    if(b.stage===1&&b.phase===3)controls.push(choice('peat','How smoky?',['Clean air','Light peat','Full peat']));

    if(b.stage===4&&b.phase===2)controls.push(click(b.cutting?'closeCut':'openCut',b.cutting?'Divert to feints':'Collect hearts'));
    if(b.stage===5&&b.phase===0)controls.push(choice('cask','Seasoned oak',casks));
    if(b.stage===6&&b.phase===0)controls.push(choice('years','Years in oak',ages));
    if(b.stage===6&&b.phase===2)controls.push(choice('finish','Finishing oak',['Keep cask',...casks.filter(cask=>cask!==b.cask)]),
      choice('finalAge','Final age',ages.filter(age=>age>=b.age)));
    if(b.stage===7&&b.phase===2)controls.push(text('name','Bottle name'),choice('typeface','Lettering',['Serif','Sans','Mono']));
    if(this.activeTool)controls.push(this.activeTool);
    return controls;
  }
  change(id,value){
    const b=this.batch;
    if(id==='peat')b.peat={'Clean air':0,'Light peat':.32,'Full peat':.78}[value];
    else if(id==='name'||id==='labelNote')b[id]=String(value).slice(0,id==='name'?38:56);
    else b[id]=value;
    if(id==='years'&&b.phase===0&&b.stage===6){b.age=0;b.work=0;b.finalAge=value;}
    this.checkpoint();
  }
  controlValue(id){
    if(id==='peat')return this.batch.peat>.6?'Full peat':this.batch.peat>0?'Light peat':'Clean air';
    return this.batch[id];
  }
  touch(message=''){this.message=message;this.revision++;this.checkpoint();}
  advance(){
    if(!this.ready)return;
    this.batch.stage++;this.batch.phase=0;this.batch.work=0;this.transition=0;
    this.release();this.touch();this.ritual('wood');
  }
  press(id){
    const b=this.batch;
    if(this.activeTool?.id===id){
      if(this.held!==id){this.held=id;this.transferLead=0;this.ritual(this.activeTool.sound,false);}
      return;
    }
    if(id==='openCut'&&b.stage===4&&b.phase===2){
      b.cutting=true;this.touch('Hearts jar in place.');this.ritual('clink');
    }else if(id==='closeCut'&&b.stage===4&&b.phase===2){
      b.cutting=false;this.touch('Switched to feints.');this.ritual('clink');
    }else if(id==='nose'){
      b.nosed=true;this.touch(`Aroma · ${maltVerdict(b).aroma}`);this.ritual('clink');
    }else if(id==='reset'&&b.tasted){
      this.table?.setEnabled(false);this.table=null;this.batch=startBatch();this.transition=0;this.release();this.touch();
    }
  }
  drag(dx,dy){
    const tool=this.activeTool;
    if(this.held!==tool?.id||!tool.rate)return;
    this.use(Math.min(25,Math.hypot(dx,dy))*tool.rate);
  }
  tap(id){this.press(id);}
  release(){this.held='';this.table?.stop();}
  update(dt){
    const b=this.batch,tool=this.activeTool;
    if(b.tasted){this.table?.update(dt);return;}
    if(this.ready){
      this.transition+=dt;
      if(this.transition>=.68)this.advance();
      return;
    }
    if(b.stage===7&&b.phase===0&&!this.held)this.tap('filter');
    if(this.held&&this.held===tool?.id){
      const transfer=['fillCask','fill','pour'].includes(tool.id);
      this.transferLead+=dt;
      if(!transfer||this.transferLead>=.65)this.use(dt/tool.seconds);
      if(this.held&&this.soundClock<=0&&['crank','stir','sort','turn','washStill','kiln'].includes(tool.id)){
        this.ritual(tool.sound,false);this.soundClock=.34;
      }
    }
    this.soundClock-=dt;
    if(b.stage===3&&b.phase===1){
      b.ferment=clamp(b.ferment+dt*.36);
      b.temperature=lerp(b.temperature,26+Math.sin(Math.PI*b.ferment)*(12-b.water*10),dt*.70);
      b.fusel=clamp(b.fusel+Math.max(0,b.temperature-32)*dt*.10);
      b.fg=lerp(b.og,1.004,ease(0,1,b.ferment));
      if(b.ferment===1){b.phase++;this.touch('The wash has settled.');}
    }
    if(b.stage===4&&b.phase===2){
      // The two pot runs and changing fractions are time-compressed tasting models.
      const step=dt*.128;
      b.run=clamp(b.run+step);
      b.proof=lerp(81,45,b.run**1.25);
      if(b.cutting){
        b.hearts+=step;
        b.heads+=step*(1-ease(.15,.26,b.run))*2;
        b.tails+=step*ease(.64,.87,b.run)*2;
        b.spiritSum+=step*b.proof;
      }
      if(b.run>=1){
        b.cutting=false;
        if(b.hearts<.08){
          Object.assign(b,{run:0,hearts:0,heads:0,tails:0,spiritSum:0,phase:1});
          this.touch('Too little heart spirit. Run the spirit still again.');
        }else{
          b.newMake=b.spiritSum/b.hearts;
          b.heads=clamp(b.heads/b.hearts);b.tails=clamp(b.tails/b.hearts);
          b.entry=Math.min(63.5,b.newMake);b.phase++;this.touch('Heart spirit collected.');
        }
      }
    }
  }
  use(amount){
    const b=this.batch,tool=this.activeTool;
    if(!tool)return;
    const next=clamp(b.work+amount);
    b.work=next;
    if(tool.id==='age')b.age=lerp(0,b.years,next);
    if(tool.id==='pour')b.pour=next*.09;
    if(tool.id==='fill')b.fill=next;
    if(tool.id==='stir')b.extract=clamp((1-Math.abs(b.temperature-64)*.065)*b.grist*next,.14,1);
    if(tool.id==='cool')b.temperature=lerp(64,23,next);
    if(next<1)return;
    this.finish(tool.id);
    b.phase++;b.work=0;
    this.release();this.touch(this.message);this.ritual(tool.sound);
    const followup=followups[tool.id];
    if(followup)this.tap(followup);
  }
  finish(id){
    const b=this.batch;
    this.message='';
    switch(id){
      case 'lift':this.message='Barley lifted from the sack.';break;
      case 'sort':b.sorting=.96;this.message='Stones and loose husks removed.';break;
      case 'weigh':b.mass=5;this.message='5.0 kg clean barley.';break;
      case 'steep':b.moisture=44;this.message='Wet rests and air rests complete.';break;
      case 'spread':b.turns=1;this.message='An even malting bed.';break;
      case 'turn':b.turns=3;this.message='The green malt is evenly aerated.';break;
      case 'kiln':b.moisture=5;this.message=b.peat?'Peat smoke absorbed into the malt.':'Clean, dry malt.';break;
      case 'crank':b.grist=clamp(1-Math.abs(b.gap-1.05)*.52-Math.max(0,b.kiln-65)*.015,.45,1);this.message='Husk, grits and flour.';break;
      case 'drain':b.wort=lerp(17,23,b.extract);b.og=lerp(1.051,1.075,b.extract);break;
      case 'pitch':b.fg=b.og;b.ferment=0;break;
      case 'measure':b.washABV=(b.og-b.fg)*131.25;this.message='Wash measured.';break;
      case 'washStill':b.lowWines=clamp(14+b.washABV*1.12,19,27);this.message='Low wines collected.';break;
      case 'spiritStill':b.run=0;this.message='Watch the proof and aroma.';break;
      case 'inspectCask':b.seal=1;this.message='Hoops, heads and bung seal checked.';break;
      case 'fillCask':b.entry=Math.min(b.entry,b.newMake);b.abv=Math.min(46,b.entry);this.message='Cask filled and bung secured.';break;
      case 'age':b.age=b.years;b.finalAge=b.age;this.message='The cask is ready to sample.';break;
      case 'thief':b.sampled=true;this.message=`${maltVerdict(b).color} · ${maltVerdict(b).aroma}`;break;
      case 'finish':
        if(b.finish!=='Keep cask'&&b.finalAge===b.age)b.age+=.5;
        else b.age=b.finalAge;
        this.message=b.finish==='Keep cask'?'The whisky stays in its original oak.':'Whisky settled in the finishing oak.';break;
      case 'filter':this.message=`${b.filter} · ${b.abv.toFixed(1)}% ABV`;break;
      case 'seal':b.name=b.name.trim()||'Glenbrae No. 1';this.message='Bottle sealed.';break;
      case 'swirl':b.nosed=true;this.message=`Aroma · ${maltVerdict(b).aroma}`;break;
      case 'sip':{
        b.tasted=true;
        const verdict=maltVerdict(b);
        this.record.bottles=[{...b,verdict,date:Date.now()},...(this.record.bottles??[])].slice(0,24);
        break;
      }
    }
  }
  readout(){
    const b=this.batch;
    if(b.tasted){
      const v=maltVerdict(b);
      return `${b.name} · ${Math.floor(b.age)} years · ${b.abv}% ABV\nAroma · ${v.aroma}\nPalate · ${v.palate}\nFinish · ${v.finish}\nComplexity ${v.complexity} · Balance ${v.balance}\nCraftsmanship · ${v.score} / 100`;
    }
    if(b.stage===0)return b.mass?`${b.mass.toFixed(1)} kg · clean barley`:this.message;
    if(b.stage===1){
      if(b.phase===0&&b.work>0)return ['Wet rest','Drain and air','Second wet rest','Final air rest'][Math.min(3,Math.floor(b.work*4))];
      if(b.phase===3)return `${lerp(b.moisture,5,b.work).toFixed(0)}% moisture`;
    }
    if(b.stage===2&&b.phase===1)return `${b.temperature} °C · ${percent(b.extract)} extraction`;
    if(b.stage===2&&b.phase===3)return `${b.temperature.toFixed(1)} °C · ${b.wort.toFixed(1)} L wort`;
    if(b.stage===3&&b.phase>=1)return `Hour ${Math.round(b.ferment*76)} · SG ${b.fg.toFixed(3)}${b.washABV?' · '+b.washABV.toFixed(1)+'% ABV':''}`;
    if(b.stage===4&&b.phase===1)return `Low wines · ${b.lowWines.toFixed(1)}% ABV`;
    if(b.stage===4&&b.phase===2){
      const aroma=b.run<.21?'Solvent and sharp fruit':b.run<.69?'Clean malt and pear':'Oily grain and damp wood';
      return `${b.proof.toFixed(1)}% ABV · ${aroma}\n${b.cutting?'Hearts':'Feints'} · ${percent(b.run)} of run`;
    }
    if(b.stage===4&&this.ready)return `New make · ${b.newMake.toFixed(1)}% ABV`;
    if(b.stage===6)return `${b.age.toFixed(1)} years · ${percent(maltVerdict(b).evaporation)} evaporation${b.sampled?'\n'+maltVerdict(b).aroma:''}`;
    if(b.stage===7&&b.phase===0)return `${waterFor(100,b.entry,b.abv).toFixed(1)} L water per 100 L`;
    if(b.stage===7&&b.phase===1)return `${Math.round(b.fill*700)} / 700 mL`;
    if(b.stage===8&&b.phase===1)return `${Math.round(b.pour*1000)} mL in the glass`;
    return this.message;
  }
}
