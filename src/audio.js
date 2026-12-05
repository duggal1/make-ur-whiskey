import { clamp, lerp } from './math.js';

const between=(a,b)=>lerp(a,b,Math.random());
const safeFloor=.00007;
export class PorchAudio {
  constructor(){
    this.volume=.58;this.muted=false;this.ambientVolume=.7;this.effectsVolume=.42;this.next={};this.lastUpdate=-1;
    this.emitter={x:0,y:.93,z:0};
  }
  async start(){
    if(this.ctx){if(this.ctx.state!=='running')await this.ctx.resume();return;}
    const Audio=window.AudioContext??window.webkitAudioContext;
    if(!Audio)return;
    const ctx=this.ctx=new Audio({latencyHint:'playback'});
    const running=ctx.resume();
    const master=this.master=ctx.createGain();
    const limiter=ctx.createDynamicsCompressor();
    limiter.threshold.value=-13;limiter.knee.value=8;limiter.ratio.value=12;
    limiter.attack.value=.008;limiter.release.value=.16;
    master.gain.value=0;
    master.connect(limiter).connect(ctx.destination);
    const focus=this.focus=ctx.createBiquadFilter();focus.type='lowpass';focus.Q.value=.28;focus.frequency.value=12500;
    this.sound=ctx.createGain();this.ambience=ctx.createGain();
    this.sound.gain.value=0;this.ambience.gain.value=0;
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
    room.buffer=impulse;send.gain.value=.065;
    this.sound.connect(room).connect(send).connect(master);
    // Non-tonal, seamless source textures. No repeated oscillator calls or artificial wildlife.
    const rate=22050,length=rate*16,fade=rate;
    this.noise=ctx.createBuffer(1,length,rate);
    const samples=this.noise.getChannelData(0);
    // Brown-noise texture follows the supplied HTML's integrator, with more bandwidth for material attacks.
    let brown=0;for(let i=0;i<samples.length;i++){const white=between(-1,1);brown=(brown+.02*white)/1.02;samples[i]=brown*2.5+white*.33;}
    this.nature=ctx.createBuffer(2,length,rate);
    for(let channel=0;channel<2;channel++){
      const data=this.nature.getChannelData(channel);let slow=0,mid=0,grain=0;
      for(let i=0;i<length;i++){
        const white=between(-1,1);
        slow=.994*slow+.006*white;mid=.92*mid+.08*white;grain=.54*grain+.46*white;
        data[i]=clamp(slow*5.8+mid*.78+grain*.06,-.94,.94);
      }
      // Blend the head with the tail and loop from the end of the overlap.
      for(let i=0;i<fade;i++){const blend=i/fade;data[i]=data[length-fade+i]*(1-blend)+data[i]*blend;}
    }
    this.air=this.bed('lowpass',460,.51,this.ambience,-.48);
    this.airFar=this.bed('lowpass',340,.57,this.ambience,.54);
    this.leaves=this.bed('bandpass',1370,.62,this.ambience,-.64);
    this.valley=this.bed('bandpass',820,.61,this.ambience,.64);
    this.brook=this.bed('bandpass',1160,.68,this.ambience,.32);
    this.stream=this.bed('bandpass',1470,.81,this.sound);
    this.splash=this.bed('bandpass',560,.65,this.sound);
    this.vessel=this.bed('bandpass',1600,2.1,this.sound);
    this.hearth=this.bed('lowpass',650,.65,this.sound);
    this.setVolume(this.volume,this.muted,this.ambientVolume,this.effectsVolume);
    await running;
  }
  setVolume(value,muted,ambient=this.ambientVolume,effects=this.effectsVolume){
    this.volume=value;this.muted=muted;this.ambientVolume=ambient;this.effectsVolume=effects;
    if(this.ctx){const t=this.ctx.currentTime;
      this.master.gain.setTargetAtTime(muted?0:value**1.25,t,.12);
      this.ambience.gain.setTargetAtTime(ambient,t,.2);
      this.sound.gain.setTargetAtTime(effects,t,.12);
    }
  }
  bed(type,frequency,q,target,pan=null){
    const ctx=this.ctx,source=ctx.createBufferSource(),filter=ctx.createBiquadFilter(),gain=ctx.createGain();
    source.buffer=target===this.ambience?this.nature:this.noise;source.loop=true;
    if(source.buffer===this.nature){source.loopStart=0;source.loopEnd=15;}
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
  envelope(source,output,level,duration,t,attack,pan,ambient){
    const ctx=this.ctx,gain=ctx.createGain();
    const position=ambient?ctx.createStereoPanner():ctx.createPanner();
    if(ambient)position.pan.value=clamp(pan,-1,1);
    else{
      position.panningModel='equalpower';position.distanceModel='inverse';
      position.refDistance=1.2;position.rolloffFactor=.49;
      position.positionX.value=this.emitter.x+pan*.66;
      position.positionY.value=this.emitter.y;
      position.positionZ.value=this.emitter.z+.11;
    }
    gain.gain.setValueAtTime(safeFloor,t);
    gain.gain.exponentialRampToValueAtTime(Math.max(level,safeFloor*2),t+attack);
    gain.gain.exponentialRampToValueAtTime(safeFloor,t+duration);
    output.connect(gain).connect(position).connect(this.sound);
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
    // Soft material transients rather than pitched beeps. Bound retriggers while a tool is held.
    const now=this.ctx.currentTime;
    if(now-(this.lastEvent?.[kind]??-10)<.09)return;
    (this.lastEvent??={})[kind]=now;
    const soft=(f,q,l,d,opts={})=>this.burst(f*scale,q,l,d,{attack:.014,...opts});
    switch(kind){
      case 'ui':soft(520,.85,.09,.14,{ambient:true,attack:.012});this.resonance(196,.018,.16);break;
      case 'bubble':soft(270,.75,.038,.15,{attack:.025,pan:between(-.25,.25)});break;
      case 'fire':soft(between(330,950),.7,.085,between(.08,.22),{attack:.01});break;
      case 'grain':
        for(let i=0;i<3;i++)soft(between(450,1500),.62,.052,between(.075,.13),{delay:i*.04,pan:between(-.2,.2)});
        break;
      case 'mash':
        soft(240,.6,.10,.32,{attack:.055});soft(760,.66,.046,.26,{delay:.065,attack:.06});break;
      case 'cork':
        soft(310,.65,.18,.17);soft(970,.7,.07,.12,{delay:.025});this.resonance(142,.045,.19);break;
      case 'ice':case 'clink':case 'copper':
        soft(kind==='copper'?540:1250,.9,.11,.20,{attack:.008});soft(390,.65,.07,.24,{delay:.015});this.resonance(kind==='copper'?310:710,.016,.32);break;
      case 'exhale':soft(420,.58,.052,.9,{attack:.17});break;
      default:soft(240,.6,.07,.22,{attack:.02});
    }
  }
  resonance(f,level,duration){const ctx=this.ctx,t=ctx.currentTime,osc=ctx.createOscillator();osc.frequency.value=f*between(.97,1.03);this.envelope(osc,osc,level,duration,t,.012,0,true);osc.start(t);osc.stop(t+duration+.02);}
  update(time,sky,stage,ritual,pour,emptyHeight,heat){
    if(!this.ctx||this.ctx.state!=='running'||this.muted)return;
    const now=this.ctx.currentTime, night=clamp(sky-1);
    if(now-this.lastUpdate<.10)return;
    this.lastUpdate=now;
    // The continuous bed is the foreground: slow drift, no rhythmic flutter.
    const gust=.53+.19*Math.sin(time*.071+1.6)+.12*Math.sin(time*.113);
    this.air.gain.gain.setTargetAtTime(.10+gust*.08,now,2.0);
    this.airFar.gain.gain.setTargetAtTime(.065+gust*.05,now,2.6);
    this.airFar.filter.frequency.setTargetAtTime(190+gust*90,now,2.4);
    this.valley.gain.gain.setTargetAtTime(.026+gust*.026,now,2.2);
    this.brook.gain.gain.setTargetAtTime(.085+gust*.026,now,2.4);
    this.brook.filter.frequency.setTargetAtTime(590+gust*130,now,2.4);
    this.air.filter.frequency.setTargetAtTime(290+gust*110,now,2);
    this.leaves.gain.gain.setTargetAtTime((.021+gust*.024)*(1-night*.35),now,2);
    this.leaves.filter.frequency.setTargetAtTime(680+gust*220,now,2);
    this.focus.frequency.setTargetAtTime(lerp(3300,1600,ritual),now,.8);
    this.stream.gain.gain.setTargetAtTime(pour*.22,now,.12);
    this.splash.gain.gain.setTargetAtTime(pour*.18,now,.15);
    this.vessel.filter.frequency.setTargetAtTime(clamp(343/(4*Math.max(.018,emptyHeight)),300,2200),now,.18);
    this.vessel.gain.gain.setTargetAtTime(pour*.018,now,.12);
    this.hearth.gain.gain.setTargetAtTime(heat*.21,now,.5);
    const timed=(name,delay)=>{
      if(time<(this.next[name]??0))return;
      this.event(name);this.next[name]=time+delay;
    };
    if(stage===4||pour>.025)timed('bubble',between(.65,1.8));
    if(heat>.13)timed('fire',between(1.2,3.4)/heat);
  }
}
