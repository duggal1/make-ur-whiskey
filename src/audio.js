import { clamp, lerp } from './math.js';

const between=(a,b)=>lerp(a,b,Math.random());
const chance=p=>Math.random()<p;
const safeFloor=.00007;
export class PorchAudio {
  constructor(){
    this.volume=.58;this.muted=false;this.next={bird:2.6,wood:17};
    this.emitter={x:0,y:.93,z:0};
  }
  async start(){
    if(this.ctx){await this.ctx.resume();return;}
    const Audio=window.AudioContext??window.webkitAudioContext;
    if(!Audio)return;
    const ctx=this.ctx=new Audio({latencyHint:'interactive'});
    const running=ctx.resume();
    const master=this.master=ctx.createGain();
    const limiter=ctx.createDynamicsCompressor();
    limiter.threshold.value=-13;limiter.knee.value=8;limiter.ratio.value=12;
    limiter.attack.value=.008;limiter.release.value=.16;
    master.gain.value=0;
    master.connect(limiter).connect(ctx.destination);
    const focus=this.focus=ctx.createBiquadFilter();focus.type='lowpass';focus.Q.value=.28;focus.frequency.value=12500;
    this.sound=ctx.createGain();this.ambience=ctx.createGain();
    this.sound.connect(master);this.ambience.connect(focus).connect(master);
    const impulse=ctx.createBuffer(2,Math.floor(ctx.sampleRate*.92),ctx.sampleRate);
    for(let channel=0;channel<2;channel++){
      const samples=impulse.getChannelData(channel), tapTimes=[.019,.036,.053,.081,.111,.168];
      let previous=0;
      for(let i=0;i<samples.length;i++){
        const t=i/ctx.sampleRate;
        previous=.52*previous+between(-.48,.48);
        let reflections=0;
        for(const tap of tapTimes)reflections+=Math.exp(-Math.abs(t-tap-channel*.0017)*1530)*.14;
        samples[i]=previous*(reflections+.11*Math.exp(-t*6.8));
      }
    }
    const room=ctx.createConvolver(),send=ctx.createGain();
    room.buffer=impulse;send.gain.value=.12;
    this.sound.connect(room).connect(send).connect(master);
    this.noise=ctx.createBuffer(1,ctx.sampleRate*12,ctx.sampleRate);
    const samples=this.noise.getChannelData(0);
    for(let i=0;i<samples.length;i++)samples[i]=between(-1,1);
    this.air=this.bed('lowpass',460,.51,this.ambience,-.48);
    this.airFar=this.bed('lowpass',340,.57,this.ambience,.54);
    this.leaves=this.bed('bandpass',1370,.62,this.ambience,-.64);
    this.valley=this.bed('bandpass',820,.61,this.ambience,.64);
    this.brook=this.bed('bandpass',1160,.68,this.ambience,.32);
    this.stream=this.bed('bandpass',1470,.81,this.sound);
    this.splash=this.bed('bandpass',560,.65,this.sound);
    this.vessel=this.bed('bandpass',1600,2.1,this.sound);
    this.hearth=this.bed('lowpass',204,.65,this.ambience);
    this.setVolume(this.volume,this.muted);
    await running;
  }
  setVolume(value,muted){
    this.volume=value;this.muted=muted;
    if(this.ctx)this.master.gain.setTargetAtTime(muted?0:value**1.65,this.ctx.currentTime,.07);
  }
  bed(type,frequency,q,target,pan=null){
    const ctx=this.ctx,source=ctx.createBufferSource(),filter=ctx.createBiquadFilter(),gain=ctx.createGain();
    source.buffer=this.noise;source.loop=true;
    filter.type=type;filter.Q.value=q;filter.frequency.value=frequency;gain.gain.value=0;
    source.connect(filter).connect(gain);
    if(pan!==null){const stereo=ctx.createStereoPanner();stereo.pan.value=pan;gain.connect(stereo).connect(target);}
    else gain.connect(target);
    source.start(0,between(0,10));
    return {filter,gain};
  }
  burst(frequency,q,level,duration,{pan=0,delay=0,attack=.009,ambient=false,lowpass=0}={}){
    if(!this.ctx)return;
    const ctx=this.ctx,t=ctx.currentTime+delay,source=ctx.createBufferSource(),filter=ctx.createBiquadFilter();
    source.buffer=this.noise;
    filter.type=lowpass?'lowpass':'bandpass';filter.frequency.value=frequency;filter.Q.value=q;
    source.connect(filter);
    this.envelope(source,filter,level,duration,t,attack,pan,ambient);
    source.start(t,between(0,11-duration));source.stop(t+duration+.02);
  }
  partial(curve,level,duration,{pan=0,delay=0,attack=.013,ambient=false,type='sine'}={}){
    if(!this.ctx)return;
    const ctx=this.ctx,t=ctx.currentTime+delay,osc=ctx.createOscillator();
    osc.type=type;
    if(typeof curve==='number')osc.frequency.value=curve;
    else osc.frequency.setValueCurveAtTime(Float32Array.from(curve),t,duration*.90);
    this.envelope(osc,osc,level,duration,t,attack,pan,ambient);
    osc.start(t);osc.stop(t+duration+.025);
  }
  envelope(source,output,level,duration,t,attack,pan,ambient){
    const ctx=this.ctx,gain=ctx.createGain();
    const position=ambient?ctx.createStereoPanner():ctx.createPanner();
    if(ambient)position.pan.value=clamp(pan,-1,1);
    else{
      position.panningModel='HRTF';position.distanceModel='inverse';
      position.refDistance=1.2;position.rolloffFactor=.49;
      position.positionX.value=this.emitter.x+pan*.66;
      position.positionY.value=this.emitter.y;
      position.positionZ.value=this.emitter.z+.11;
    }
    gain.gain.setValueAtTime(safeFloor,t);
    gain.gain.exponentialRampToValueAtTime(Math.max(level,safeFloor*2),t+attack);
    gain.gain.exponentialRampToValueAtTime(safeFloor,t+duration);
    output.connect(gain).connect(position).connect(ambient?this.ambience:this.sound);
    source.onended=()=>{source.disconnect();if(output!==source)output.disconnect();gain.disconnect();position.disconnect();};
  }
  spatial(camera,forward,station){
    this.emitter.x=station.x+.22;this.emitter.z=station.z+.02;
    if(!this.ctx)return;
    const listener=this.ctx.listener,t=this.ctx.currentTime,p=camera.position;
    if(listener.positionX){
      const axes=[[listener.positionX,p.x],[listener.positionY,p.y],[listener.positionZ,p.z],
        [listener.forwardX,forward.x],[listener.forwardY,forward.y],[listener.forwardZ,forward.z]];
      for(const [axis,value] of axes)axis.setTargetAtTime(value,t,.10);
    }else{
      listener.setPosition(p.x,p.y,p.z);
      listener.setOrientation(forward.x,forward.y,forward.z,0,1,0);
    }
  }
  event(kind){
    if(!this.ctx||this.ctx.state!=='running'||this.muted)return;
    const scale=between(.88,1.11);
    switch(kind){
      case 'ui':
        this.burst(680*scale,.82,.033,.115,{attack:.008,pan:0,ambient:true});
        this.partial([224*scale,188*scale,154*scale],.023,.14,{attack:.009,ambient:true});
        this.partial(590*scale,.006,.19,{attack:.018,ambient:true});
        break;
      case 'bubble':{
        const frequency=3.26/between(.0032,.020),dur=between(.04,.098);
        this.partial([frequency*1.18,frequency,frequency*.79,frequency*.64],.032*scale,dur,{attack:.005,pan:between(-.31,.30)});
        this.burst(510*scale,1.04,.030,dur*.81,{attack:.006});
        break;
      }
      case 'bird':{
        const f=between(890,1920),pan=between(-.76,.79),phrase=chance(.45)?3:2;
        let offset=0;
        for(let i=0;i<phrase;i++){
          const pitch=f*between(.83,1.27),duration=between(.09,.20);
          const shape=i===0?[pitch*.69,pitch*.87,pitch*1.37,pitch*1.17,pitch*.79]:[pitch*1.14,pitch*1.31,pitch*1.18,pitch*.82,pitch*.69];
          this.partial(shape,.0088*scale,duration,{pan,delay:offset,attack:.021,ambient:true});
          this.partial(shape.map(n=>n*2.04),.0022,duration*.81,{pan,delay:offset,attack:.020,ambient:true});
          this.burst(pitch,1.9,.0045,duration,{pan,delay:offset,attack:.032,ambient:true});
          offset+=duration*between(.8,1.3);
        }
        break;
      }
      case 'cricket':{
        const f=between(2520,4400),pan=between(-.86,.86),d=between(.029,.043);
        for(let i=0;i<5;i++)this.burst(f,9, .019*scale,d,{pan,delay:i*between(.033,.046),attack:.008,ambient:true});
        break;
      }
      case 'fire':{
        const pitch=between(520,1850);
        this.burst(pitch,.85,.043*scale,between(.027,.090),{attack:.003,pan:between(-.23,.22)});
        if(chance(.35))this.burst(pitch*1.85,1.15,.024,.037,{attack:.002,delay:between(.01,.038)});
        break;
      }
      case 'grain':
        for(let i=0;i<4;i++)this.burst(between(540,3950),between(.69,1.42),.052*scale,between(.037,.081),{pan:between(-.14,.29),delay:i*.013,attack:.003});
        this.partial([91*scale,76*scale,59*scale],.033,.102,{attack:.007,pan:.13});
        break;
      case 'mash':
        this.burst(326*scale,1.03,.092*scale,.24,{attack:.025,pan:.12});
        this.burst(880*scale,1.18,.038*scale,.18,{attack:.036,delay:.047,pan:.16});
        break;
      case 'cork':
        this.burst(920*scale,.72,.15,.085,{attack:.003,pan:.23});
        this.partial([scale*280,scale*190,scale*99],.13,.102,{attack:.004,pan:.14});
        this.burst(330*scale,.93,.050,.14,{attack:.015,delay:.025,pan:.18});
        break;
      case 'ice':
      case 'clink':{
        const tint=kind==='ice'?1.46:1;
        for(const [i,f] of [1024,2221,3190,5744,7125].entries()){
          this.partial(f*scale*tint,.060/(1+i*1.42),.40/(1+i*.88),{attack:.004,pan:.17});
        }
        this.burst(kind==='ice'?4300:3170,1.96,.064,.047,{attack:.003,pan:.17});
        break;
      }
      case 'copper':
        for(const [i,f] of [201,510,936,1557].entries())this.partial(f*scale,.058/(i+1),.45/(i+1),{attack:.004,pan:.15});
        this.burst(744*scale,1.77,.058,.092,{attack:.004,pan:.14});
        break;
      case 'exhale':
        this.burst(450,.61,.051,1.05,{attack:.096});
        this.burst(1120,.63,.025,.78,{attack:.14,delay:.065});
        break;
      default:
        this.burst(224*scale,1.26,.091,.18,{attack:.008,pan:-.19});
        this.partial([93*scale,76*scale,63*scale],.049,.18,{attack:.008,pan:-.18});
    }
  }
  update(time,sky,stage,ritual,pour,emptyHeight,heat){
    if(!this.ctx||this.ctx.state!=='running'||this.muted)return;
    const now=this.ctx.currentTime, night=clamp(sky-1);
    const gust=.55+.26*Math.sin(time*.217+1.6)+.13*Math.sin(time*.61)+.063*Math.sin(time*1.78);
    const flutter=.71+.16*Math.sin(time*5.2)+.085*Math.cos(time*8.3);
    this.air.gain.gain.setTargetAtTime(.037+gust*.067,now,.65);
    this.airFar.gain.gain.setTargetAtTime(.028+gust*.051,now,.83);
    this.airFar.filter.frequency.setTargetAtTime(250+gust*190,now,1.1);
    this.valley.gain.gain.setTargetAtTime((.022+gust*.026)*(1-night*.25),now,.8);
    this.brook.gain.gain.setTargetAtTime(.024+.012*Math.sin(time*.27),now,.9);
    this.brook.filter.frequency.setTargetAtTime(1070+180*gust,now,.9);
    this.air.filter.frequency.setTargetAtTime(314+gust*235,now,.42);
    this.leaves.gain.gain.setTargetAtTime((.014+gust*.033)*(1-night*.53)*flutter,now,.31);
    this.leaves.filter.frequency.setTargetAtTime(1020+gust*535,now,.41);
    this.focus.frequency.setTargetAtTime(lerp(12600,1200,ritual),now,.25);
    this.stream.gain.gain.setTargetAtTime(pour*.154*flutter,now,.042);
    this.splash.gain.gain.setTargetAtTime(pour*(.076+gust*.028),now,.062);
    this.vessel.filter.frequency.setTargetAtTime(clamp(343/(4*Math.max(.018,emptyHeight)),400,5200),now,.078);
    this.vessel.gain.gain.setTargetAtTime(pour*.024,now,.057);
    this.hearth.gain.gain.setTargetAtTime(heat*.067,now,.2);
    const timed=(name,delay)=>{
      if(time<(this.next[name]??0))return;
      this.event(name);this.next[name]=time+delay;
    };
    if(night>.48)timed('cricket',between(3.2,8.4));else timed('bird',between(8.7,18.9));
    if(stage===4)timed('bubble',between(.18,.89));
    if(pour>.025)timed('bubble',between(.19,.60));
    if(heat>.13)timed('fire',between(.23,.94)/heat);
    if(night<.5)timed('wood',between(38,76));
  }
}
