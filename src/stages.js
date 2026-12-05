import { clamp, ease, lerp } from './math.js';
import { verdict, yeastProfiles } from './flavor.js';
import { waterFor } from './science.js';

const STORAGE='cask-and-corn/v1';
const stages=['Mash bill','Grain & milling','Mashing','Yeast','Fermentation','Distillation','Barrel aging','Bottling','The pour'];
const hints=[
  'Choose a grain bill for your batch. Bourbon begins with at least 51% corn.',
  'Inspect the grain, then hold the crank. A steady crush makes a coarse, even grist.',
  'Cook the corn first, then cool before adding rye and malt. Hold the paddle to stir.',
  'Look for budding cells in the starter. Pitch once the mash reaches 26–30 °C.',
  'Keep the vat cool and read the hydrometer once the airlock settles.',
  'Collect the sweet middle of the run. Watch proof, flow, and aroma together.',
  'Char the oak, cut to entry proof, then sample the barrel before it dries out.',
  'Cut to bottle proof, filter the spirit, and make the label your own.',
  'Pull the cork and hold to pour. Swirl the glass and take a breath before tasting.'
];
const defaults=()=>({
  stage:0,phase:0,corn:70,rye:15,barley:15,style:'Classic',gap:1.0,grist:1,work:0,temperature:23,
  heat:.86,water:.45,scorch:0,conversion:0,pH:5.63,backset:0,sanitized:false,yeast:'Clean distiller',
  rate:.73,starter:0,ferment:0,og:1.070,fg:1.008,fusel:0,infection:0,washABV:0,
  cleanStill:.35,run:0,hearts:0,heads:0,tails:0,abvSum:0,newMake:0,cutting:false,
  char:3,charTime:0,entry:62.5,floor:'Middle',age:0,sample:-1,abv:46,name:'Oak County No. 1',
  labelNote:'',fill:0,saved:false,bottles:0
});
export function load(){
  try{
    const record=JSON.parse(localStorage.getItem(STORAGE));
    if(record&&typeof record==='object')return record;
  }catch{}
  return {};
}
function save(record){
  try{localStorage.setItem(STORAGE,JSON.stringify(record));}catch{}
}
const range=(id,label,min,max,step=1,suffix='')=>({id,label,min,max,step,suffix,type:'range'});
const choice=(id,label,options)=>({id,label,options,type:'select'});
const action=(id,label,hold=false)=>({id,label,hold,type:'action'});
const input=(id,label)=>({id,label,type:'text'});
const charTimes=[15,30,35,55];
const holdLabels={crank:'Hold to crank',stir:'Hold to stir',heat:'Hold to char the staves',pour:'Hold to pour',swirl:'Hold to swirl',fill:'Hold to fill the bottle'};
export class Distillery {
  constructor(ritual){
    this.record=load();
    this.batch={...defaults(),...this.record.batch};
    this.ritual=ritual;this.held='';this.message='';this.revision=0;
    this.tick=0;
  }
  checkpoint(){
    this.record.batch={...this.batch};
    save(this.record);
  }
  settings(settings){this.record.settings={...settings};save(this.record);}
  reset(){this.batch=defaults();this.message='';this.touch();this.checkpoint();}
  touch(message=''){this.message=message;this.revision++;}
  get title(){return stages[this.batch.stage];}
  get hint(){
    if(this.batch.stage!==2)return hints[this.batch.stage];
    return ['Cook the corn until the starch opens.','Cool to 70 °C before adding the next grain.',
      'Cool to 64 °C before adding malt.','Hold near 64 °C. Stir to convert faster.',
      'Cool to 28 °C for the yeast.','','Mash ready for yeast.'][this.batch.phase];
  }
  get ready(){
    const b=this.batch;
    return [true,b.phase===2,b.phase===6,b.phase===2,b.phase===2,b.phase===3,b.phase===4,b.phase===4,false][b.stage];
  }
  advance(){
    if(!this.ready)return;
    const b=this.batch;
    b.stage++;b.phase=0;b.work=0;this.held='';this.touch();this.checkpoint();this.ritual('wood');
  }
  controls(){
    const b=this.batch;
    switch(b.stage){
      case 0:return [choice('style','Style',['Classic','High rye','Wheated']),range('corn','Corn',51,95,1,'%'),range('rye',b.style==='Wheated'?'Wheat':'Rye',0,44,1,'%'),range('barley','Malted barley',5,34,1,'%')];
      case 1:return b.phase===0?[action('inspect','Inspect the grain'),action('sanitize',b.sanitized?'Tools rinsed':'Rinse the tools')]:b.phase===1?[range('gap','Roller gap',.30,2.1,.05,' mm'),action('crank',holdLabels.crank,true),...(!b.sanitized?[action('sanitize','Rinse the tools')]:[])]:[];
      case 2:
        if(b.phase===6)return [];
        return [
          ...({0:[action('mashGuide','Cook at 96 °C')],1:[action('mashGuide','Cool to 70 °C'),action('rye',b.style==='Wheated'?'Add the wheat':'Add the rye')],
            2:[action('mashGuide','Cool to 64 °C'),action('malt','Add the malt')],
            3:[action('mashGuide','Hold at 64 °C'),action('iodine','Test with iodine'),...(!b.backset?[action('backset','Add backset')]:[])],
            4:[action('mashGuide','Cool to 28 °C')],5:[action('mashGuide','Cool to 28 °C')]}[b.phase]??[]),
          action('stir','Stir mash',true),{type:'group',label:'Manual heat',items:[
            range('heat','Fire',0,1,.01),range('water','Cooling water',0,1,.01)
          ]}
        ];
      case 3:return b.phase===0?[choice('yeast','Yeast strain',Object.keys(yeastProfiles)),range('rate','Pitch rate',.35,1.18,.01,' M cells / mL / °P'),action('starter','Grow and inspect starter')]:b.phase===1?[action('pitch','Pitch the starter')]:[];
      case 4:return b.phase===0?[action('ferment','Start the fermentation')]:b.phase===1?[range('water','Cooling water',0,1,.01),action('gravity','Read the hydrometer')]:[];
      case 5:
        return b.phase===0?[action('polish','Clean the copper'),action('strip','Run the stripping pass')]:
          b.phase===1?[range('heat','Fire',0,1,.01),range('water','Condenser water',0,1,.01),action('spirit','Begin the spirit run')]:
          b.phase===2?[range('heat','Fire',0,1,.01),range('water','Condenser water',0,1,.01),action('cut',b.cutting?'Divert to feints':'Collect in the hearts jar')]:[];
      case 6:
        return b.phase===0?[choice('char','Char level',[1,2,3,4]),action('heat',holdLabels.heat,true),action('charDone','Inspect the char')]:
          b.phase===1?[range('entry','Entry strength',48,62.5,.5,'% ABV'),action('bung','Dilute, fill and bung')]:
          b.phase===2?[choice('floor','Rickhouse floor',['Lower','Middle','Upper']),action('roll','Roll the barrel into the rickhouse')]:
          b.phase===3?[action('sample','Draw a thief sample'),action('ageDone','Empty the cask')]:[];
      case 7:
        return b.phase===0?[range('abv','Bottle strength',40,Math.min(65,b.entry),.5,'% ABV'),action('filter','Dilute and filter')]:
          b.phase===1?[action('fill',holdLabels.fill,true)]:b.phase===2?[action('seal','Cork and wax-dip')]:
          b.phase===3?[input('name','Bottle name'),input('labelNote','Label notes'),action('label','Press the label')]:[];
      case 8:
        return b.phase===0?[action('cork','Pull the cork')]:b.phase===1?[action('pour',holdLabels.pour,true)]:
          b.phase===2?[action('swirl',holdLabels.swirl,true),action('nose','Nose the whiskey')]:
          b.phase===3?[action('sip','Take a sip')]:[action('reset','Begin another batch')];
    }
    return [];
  }
  change(id,value){
    const b=this.batch;
    if(id==='style'){
      b.style=value;
      [b.corn,b.rye,b.barley]=({Classic:[70,15,15],'High rye':[59,28,13],Wheated:[68,19,13]})[value];
      this.touch();
    }else if(id==='corn'){
      b.corn=Number(value);b.barley=clamp(b.barley,5,100-b.corn);b.rye=100-b.corn-b.barley;
    }else if(id==='rye'){
      b.rye=clamp(Number(value),0,44);b.barley=clamp(b.barley,5,49-b.rye);b.corn=100-b.rye-b.barley;
    }else if(id==='barley'){
      b.barley=Number(value);b.rye=clamp(b.rye,0,49-b.barley);b.corn=100-b.barley-b.rye;
    }else if(id==='name'||id==='labelNote'){
      b[id]=String(value).slice(0,id==='name'?36:62);
    }else{
      b[id]=value;
      if(b.stage===2&&(id==='heat'||id==='water'))b.mashTarget=null;
    }
    this.checkpoint();
  }
  press(id){
    const b=this.batch;
    const phase=(number,text='')=>{b.phase=number;this.touch(text);this.checkpoint();};
    const event=(kind)=>this.ritual(kind);
    if(holdLabels[id]){this.held=id;return;}
    switch(id){
      case 'inspect':phase(1,'Corn · dry and golden. Rye · peppery and slender. Malt · toasted and intact.');event('grain');break;
      case 'sanitize':b.sanitized=true;this.touch('The tools are clean.');break;
      case 'mashGuide':
        b.mashTarget=[96,70,64,64,28,28][b.phase];
        this.message=b.temperature>b.mashTarget+1
          ? `Cooling to ${b.mashTarget} °C.` : `Holding at ${b.mashTarget} °C.`;
        this.checkpoint();
        break;
      case 'rye':
        if(b.temperature>73||b.temperature<66){this.message='Bring the mash to about 70 °C first.';break;}
        if(b.mashTarget!==null&&b.mashTarget!==undefined)b.mashTarget=64;
        phase(2);event('mash');break;
      case 'malt':
        if(b.temperature>66||b.temperature<61){this.message='Add malt between 62 and 65 °C to protect its enzymes.';break;}
        b.mashTarget=64;
        phase(3);event('mash');break;
      case 'iodine':
        if(b.conversion<.97){
          this.message=b.temperature<61||b.temperature>67
            ? 'Blue-black. Select Hold at 64 °C to resume converting.'
            : 'Blue-black. Give the mash a little more time.';
          event('clink');break;
        }
        b.mashTarget=28;
        phase(4,'Amber. Conversion is complete. Cool the mash for pitching.');event('clink');break;
      case 'backset':b.backset=.25;b.pH=5.24;this.touch('Backset added. The mash settles around pH 5.2.');event('mash');break;
      case 'starter': b.starter=0;phase(1,'The yeast begins to bud.');event('clink');break;
      case 'pitch':
        if(b.starter<1){this.message='Give the starter a few more moments to bud.';break;}
        if(b.temperature<26||b.temperature>30){this.message='Pitch at 26–30 °C.';break;}
        b.infection=b.sanitized?.02:.43;phase(2,'The starter disperses through the mash.');event('mash');break;
      case 'ferment':
        b.water=.45;b.og=1.061+b.grist*.011;b.fg=b.og;
        phase(1);event('bubble');break;
      case 'gravity':
        if(b.ferment<1){this.message='Gravity is still falling.';event('clink');break;}
        b.washABV=(b.og-b.fg)*131.25;phase(2);event('clink');break;
      case 'polish':b.cleanStill=1;this.message='Copper rinsed and ready.';event('copper');break;
      case 'strip':b.lowWines=clamp(54+b.washABV*.86,55,65);b.heat=.66;b.water=.73;phase(1);event('copper');break;
      case 'spirit':phase(2);event('clink');break;
      case 'cut':b.cutting=!b.cutting;this.touch(b.cutting?'Hearts jar in position.':'Feints jar in position.');event('clink');break;
      case 'charDone':
        if(b.charTime<charTimes[b.char-1]*.86){this.message='The staves still have uncharred patches.';break;}
        phase(1);event('wood');break;
      case 'bung':b.entry=Math.min(b.entry,b.newMake,62.5);phase(2);event('wood');break;
      case 'roll':phase(3);event('wood');break;
      case 'sample':
        if(b.age<.1){this.message='Let the barrel rest a little longer.';break;}
        b.sample=b.age;
        this.message=`${b.age.toFixed(1)} years · ${verdict(b).notes.slice(0,3).join(', ')}`;
        event('clink');break;
      case 'ageDone':
        if(b.sample<0){this.message='Draw a thief sample before deciding.';break;}
        b.abv=Math.min(b.entry,46);phase(4);event('wood');break;
      case 'filter':phase(1);event('clink');break;
      case 'seal':phase(3);event('cork');break;
      case 'label':b.name=b.name.trim()||'Oak County No. 1';phase(4);event('wood');break;
      case 'cork':phase(1);event('cork');break;
      case 'nose':{
        const note=verdict(b).notes.slice(0,2).join(' and ');
        phase(3,`On the nose: ${note}.`);event('clink');break;
      }
      case 'sip':
        b.saved=true;this.result=verdict(b);
        this.record.bottles=[{...b,verdict:this.result,date:Date.now()},...(this.record.bottles??[])].slice(0,24);
        phase(4);event('exhale');break;
      case 'reset':this.reset();break;
    }
  }
  release(){this.held='';}
  update(dt){
    const b=this.batch;
    // Time, heat flow, extraction and congener curves are compressed gameplay models.
    if(b.stage===1&&b.phase===1&&this.held==='crank'){
      b.work=clamp(b.work+dt*.29);
      this.pulse('grain',.12,dt);
      if(b.work===1){
        b.grist=clamp(1-Math.abs(b.gap-1.05)*.65,.28,1);
        b.phase=2;this.release();this.touch(b.gap<.65?'Flour-heavy grist can make a stuck mash.':b.gap>1.45?'Some kernels are still too coarse.':'Coarse meal and opened kernels.');this.checkpoint();
      }
    }
    if(b.stage===2&&b.phase<6){
      const stirred=this.held==='stir';
      const target=clamp(b.mashTarget??(23+94*b.heat-28*b.water),24,98);
      b.temperature=lerp(b.temperature,target,Math.min(1,dt*(b.mashTarget!=null?1.35:stirred?.64:.42)));
      if(stirred)this.pulse('mash',.37,dt);
      if(b.temperature>90&&b.phase===0){
        b.work=clamp(b.work+dt*.43);
        if(!stirred)b.scorch=clamp(b.scorch+dt*.085);
        if(b.work===1){
          b.phase=1;
          if(b.mashTarget!=null)b.mashTarget=70;
          this.touch('Corn cooked.');
          this.checkpoint();
        }
      }
      if(b.phase===3){
        const enzyme=ease(56,62,b.temperature)*(1-ease(65,71,b.temperature));
        const incomplete=b.conversion<.97;
        b.conversion=clamp(b.conversion+dt*enzyme*(stirred?.47:.24)*(.67+b.grist*.33));
        if(incomplete&&b.conversion>=.97){
          this.message='Conversion ready. Test with iodine.';
          this.checkpoint();
        }
      }
      if(b.phase===4&&b.temperature>=26&&b.temperature<=30){b.phase=6;this.touch();this.checkpoint();}
    }
    if(b.stage===3&&b.phase===1)b.starter=clamp(b.starter+dt*.43);
    if(b.stage===4&&b.phase===1){
      const peak=Math.sin(b.ferment*Math.PI);
      const temp=27+peak*(12.5-b.water*12);
      b.temperature=lerp(b.temperature,temp,dt*.38);
      const progress=b.ferment;
      b.ferment=clamp(progress+dt*.077);
      b.fusel=clamp(b.fusel+Math.max(0,b.temperature-32.5)*dt*.055);
      b.fg=lerp(b.og,1.002+(1-b.grist)*.006+Math.abs(b.rate-.77)*.011+b.infection*.003,ease(0,1,b.ferment));
    }
    if(b.stage===5&&b.phase===2){
      const speed=dt*(.036+b.heat*.065)*(.57+b.water*.42);
      const was=b.run;
      b.run=clamp(b.run+speed);
      if(was===0)this.ritual('clink');
      if(b.cutting){
        const heads=1-ease(.102,.242,b.run),tails=ease(.64,.89,b.run);
        const qty=speed*(.25+b.heat*.75);
        b.hearts+=qty;
        b.heads+=qty*heads*2.7;
        b.tails+=qty*(tails*2.9+Math.max(0,.40-b.water));
        b.abvSum+=qty*this.proofNow()/2;
      }
      if(b.run>=1){
        if(b.hearts<.035){
          b.phase=1;b.run=0;b.hearts=0;b.heads=0;b.tails=0;b.abvSum=0;b.cutting=false;
          this.touch('There were too few hearts to fill a sample. Try the spirit run again.');
        }else{
          b.newMake=clamp(b.abvSum/b.hearts,49,80);
          b.heads=clamp(b.heads/b.hearts);b.tails=clamp(b.tails/b.hearts);
          b.cutting=false;b.phase=3;this.touch();this.checkpoint();
        }
      }
    }
    if(b.stage===6){
      if(b.phase===0&&this.held==='heat'){
        b.charTime=clamp(b.charTime+dt*14,0,75);
        this.pulse('fire',.17,dt);
      }
      if(b.phase===3)b.age=Math.min(14,b.age+dt*.29);
    }
    if(b.stage===7&&b.phase===1&&this.held==='fill'){
      b.fill=clamp(b.fill+dt*.36);
      if(b.fill===1){b.phase=2;this.release();this.touch();this.checkpoint();}
    }
    if(b.stage===8&&b.phase===1&&this.held==='pour'){
      b.work=clamp(b.work+dt*.22);
      if(b.work>.18&&b.work<.18+dt*.22)this.ritual('ice');
      if(b.work===1){b.phase=2;this.release();this.touch();this.checkpoint();}
    }
  }
  pulse(kind,interval,dt){this.tick+=dt;if(this.tick>=interval){this.tick=0;this.ritual(kind,false);}}
  proofNow(){const b=this.batch;return Math.min(160,2*(79.6-22*b.run**1.16-Math.max(0,b.heat-.73)*8));}
  readout(){
    const b=this.batch;
    if(b.stage===0)return `${b.corn+b.rye+b.barley}% total grain`;
    if(b.stage===1)return this.message || `Grist milled · ${Math.round(b.work*100)}%`;
    if(b.stage===2){
      const label=b.phase===0?`Cooked ${Math.round(b.work*100)}%`:b.phase>=3?`Converted ${Math.round(b.conversion*100)}%`:'';
      return [`${b.temperature.toFixed(1)} °C`,label].filter(Boolean).join(' · ')+(this.message?'\n'+this.message:'');
    }
    if(b.stage===3)return `${b.temperature.toFixed(1)} °C · Starter ${Math.round(b.starter*100)}%\n${this.message}`;
    if(b.stage===4)return `Hour ${Math.round(b.ferment*87)} · ${b.temperature.toFixed(1)} °C · SG ${b.fg.toFixed(3)}\n${b.phase===2?`OG ${b.og.toFixed(3)} · wash ${b.washABV.toFixed(2)}% ABV`:this.message}`;
    if(b.stage===5){
      if(b.phase===1)return `Low wines · ${b.lowWines?.toFixed(1)}% ABV\n${this.message}`;
      if(b.phase===2){
        const aroma=b.run<.18?'solvent and pear drop':b.run<.70?'sweet grain and fruit':'oily grain and damp cardboard';
        return `${this.proofNow().toFixed(1)} proof · ${aroma}\n${b.cutting?'Hearts jar':'Feints jar'} · ${Math.round(b.run*100)}% of run`;
      }
      if(b.phase===3)return `New make · ${b.newMake.toFixed(1)}% ABV`;
    }
    if(b.stage===6){
      if(b.phase===0)return `${Math.round(b.charTime)} s · Target ${charTimes[b.char-1]} s\n${this.message}`;
      if(b.phase===1)return `Water per 100 L of new make · ${waterFor(100,b.newMake,b.entry).toFixed(1)} L`;
      if(b.phase>=3)return `${b.age.toFixed(1)} years · ${(verdict(b).evaporation*100).toFixed(1)}% angel’s share\n${this.message}`;
    }
    if(b.stage===7)return `${(b.abv*2).toFixed(0)} proof · ${waterFor(100,b.entry,b.abv).toFixed(1)} L water per 100 L\n${b.phase===1?`Bottle filled · ${Math.round(b.fill*750)} / 750 mL`:this.message}`;
    if(b.stage===8){
      if(b.phase===4){
        const r=this.result??verdict(b);
        return `${b.name}\n${b.age.toFixed(1)} years · ${r.proof.toFixed(0)} proof · ${r.color}\n${r.notes.join(', ')}${r.defects.length?' · '+r.defects.join(', '):''}\n${r.score} / 100`;
      }
      if(b.phase===1)return `${Math.round(b.work*105)} mL in the glass`;
    }
    return this.message;
  }
}
