// Free-play state deliberately lives outside the scored batch and saved bottle history.
const CAPACITY=125, BOTTLE=700, POUR_RATE=38, POSITION_TIME=.65;
export class TastingTable {
  constructor(poured,ritual){
    this.ritual=ritual;this.enabled=false;this.action='';this.elapsed=0;this.automatic=false;
    this.glass=Math.min(CAPACITY,Math.max(0,Math.round((Number(poured)||0)*1000)));
    this.bottle=BOTTLE-this.glass;this.corked=false;
  }
  setEnabled(enabled){this.stop();this.enabled=enabled;}
  can(action){
    if(!this.enabled)return false;
    if(action==='pour')return !this.corked&&this.bottle>0&&this.glass<CAPACITY-.01;
    if(action==='swirl'||action==='lift')return this.glass>.01;
    return false;
  }
  start(action,automatic=false){
    if(!this.can(action)||this.action)return false;
    this.action=action;this.elapsed=0;this.automatic=automatic;
    if(action!=='pour')this.ritual('clink',false);
    return true;
  }
  stop(){this.action='';this.elapsed=0;this.automatic=false;}
  release(){if(!this.automatic)this.stop();}
  toggleCork(){if(!this.enabled||this.action)return false;this.corked=!this.corked;this.ritual('cork',false);return true;}
  reset(){if(!this.enabled)return;this.stop();this.glass=0;this.bottle=BOTTLE;this.corked=false;this.ritual('wood',false);}
  get flow(){return this.action==='pour'&&this.elapsed>=POSITION_TIME;}
  get lift(){return this.action==='lift'?Math.min(1,this.elapsed*3):0;}
  update(dt){
    if(!this.enabled||!this.action||!Number.isFinite(dt)||dt<=0)return;
    const previous=this.elapsed;this.elapsed+=dt;
    if(this.action==='pour'){
      const flowTime=Math.max(0,this.elapsed-POSITION_TIME)-Math.max(0,previous-POSITION_TIME);
      const transfer=Math.min(this.bottle,CAPACITY-this.glass,flowTime*POUR_RATE);
      this.glass+=transfer;this.bottle-=transfer;
      if(previous<POSITION_TIME&&this.elapsed>=POSITION_TIME)this.ritual('mash',false);
      if(this.glass>=CAPACITY-.001||this.bottle<=.001)this.stop();
    }else if(this.automatic&&this.elapsed>=(this.action==='lift'?2.4:2.8))this.stop();
  }
}
