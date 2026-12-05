import * as T from 'three/webgpu';
import { clamp, decay, lerp } from './math.js';

const shots=[
  [.15,1.08,.80,.03,.878,-.23,0],[.18,1.07,.93,.07,.90,-.25,0],
  [.16,1.22,1.35,.12,1.075,-.19,0],[.15,1.06,.80,.06,.869,-.30,0],
  [.15,1.29,1.36,.16,1.02,-.19,2],[.14,1.39,1.68,.11,1.10,-.20,1],
  [.12,1.15,1.71,.11,.65,-.14,1],[.16,1.13,.94,.054,.91,-.23,1],
  [.11,1.045,.79,.040,.88,-.27,2],[.07,1.29,1.49,.19,.87,-.17,0]
];
const hero=[.14,2.81,6.94,.01,1.86,-.88,0];
export class Director {
  constructor(camera,focus,ground){
    this.camera=camera;this.focus=focus;this.ground=ground;
    this.look=new T.Vector3(...hero.slice(3,6));
    this.target=new T.Vector3();this.aim=new T.Vector3();this.direction=new T.Vector3();
    this.position=new T.Vector3();this.velocity=new T.Vector3();this.station=new T.Vector3();
    this.camera.position.set(...hero.slice(0,3));this.camera.lookAt(this.look);
    this.ritual=0;this.yaw=0;this.pitch=0;this.flyYaw=0;this.flyPitch=0;
    this.inspecting=false;this.tasting=false;this.orbitYaw=0;this.orbitPitch=.42;this.orbitDistance=1.65;
    this.dolly=0;this.sway=0;this.exploring=false;this.lift=0;this.up=0;
    this.joystick=new T.Vector2();this.keys=new Set();
  }
  explore(enabled,overview){
    if(this.exploring===enabled)return;
    this.exploring=enabled;this.wide=enabled&&overview;this.velocity.set(0,0,0);this.keys.clear();this.joystick.set(0,0);this.up=0;
    if(!enabled){this.yaw=0;this.pitch=0;this.dolly=0;return;}
    this.position.copy(this.camera.position);
    if(overview){
      this.position.set(...hero.slice(0,3));
      this.direction.set(...hero.slice(3,6)).sub(this.position).normalize();
    }else this.camera.getWorldDirection(this.direction);
    this.flyYaw=Math.atan2(-this.direction.x,-this.direction.z);
    this.flyPitch=Math.asin(this.direction.y);
    this.lift=Math.max(0,this.position.y-this.ground(this.position.x,this.position.z)-1.54);
  }
  setStation(position){this.station.copy(position);}
  gesture(kind){this.ritual=1;this.kind=kind;}
  inspect(enabled){this.inspecting=enabled;this.orbitYaw=0;this.orbitPitch=.42;this.orbitDistance=1.65;}
  tastingOrbit(enabled){this.tasting=enabled;this.orbitYaw=0;this.orbitPitch=.30;this.orbitDistance=.94;}
  drag(dx,dy){
    if(this.inspecting||this.tasting){this.orbitYaw-=dx*.007;this.orbitPitch=clamp(this.orbitPitch+dy*.005,.08,1.35);return;}
    if(this.exploring){
      this.flyYaw-=dx*.0052;
      this.flyPitch=clamp(this.flyPitch-dy*.0047,-1.43,1.43);
      return;
    }
    this.yaw=clamp(this.yaw+dx*.00175,-.96,.96);
    this.pitch=clamp(this.pitch+dy*.0012,-.20,.20);
    this.sway=clamp(dx*.012,-1,1);
  }
  scroll(dy){
    if(this.inspecting||this.tasting){this.orbitDistance=clamp(this.orbitDistance-dy*.002,this.tasting?.62:1.05,this.tasting?1.65:2.8);return;}
    if(this.exploring){
      this.lift=clamp(this.lift+dy*.004,0,46);
    }else this.dolly=clamp(this.dolly+dy*.00080,-.47,.33);
  }
  sky(batch,preset,station){
    if(preset!=='Auto')return {Day:0,Sunset:1,Night:2}[preset];
    if(!batch)return 0;
    if(batch.stage===6&&batch.phase===0)return .98+Math.sin(batch.age*6.283)*.96;
    return shots[station][6];
  }
  update(batch,settings,dt,time,subject,station){
    this.ritual*=Math.exp(-dt*(this.kind==='exhale'?.56:1.64));
    this.sway*=Math.exp(-dt*4);
    const narrow=easePortrait(this.camera.aspect);
    // Widen in portrait so the tool being used stays in frame (at 39° vertical
    // the horizontal field is only ~19° on a phone, which cropped the sampler
    // and its glass off-screen left during the sample draw).
    const fov=(!batch||this.wide)?48:39+narrow*18;
    const nextFov=lerp(this.camera.fov,fov,decay(5,dt));
    if(Math.abs(nextFov-this.camera.fov)>.02){this.camera.fov=nextFov;this.camera.updateProjectionMatrix();}
    if(this.exploring){this.fly(dt);return;}
    if(this.inspecting||this.tasting){const d=this.orbitDistance+narrow*.25,p=this.orbitPitch;this.aim.copy(this.station).add(this.tasting?new T.Vector3(.29,.88,-.04):new T.Vector3(.28,.53,-.11));this.target.copy(this.aim).add(new T.Vector3(Math.sin(this.orbitYaw)*Math.cos(p)*d,Math.sin(p)*d,Math.cos(this.orbitYaw)*Math.cos(p)*d));this.camera.position.lerp(this.target,decay(9,dt));this.look.lerp(this.aim,decay(10,dt));this.camera.lookAt(this.look);this.direction.copy(this.look).sub(this.camera.position).normalize();return;}
    const reduced=settings.motion,shot=batch?shots[station]:hero;
    const breath=reduced?0:.0028*Math.sin(time*1.36);
    const sip=this.kind==='exhale'?this.ritual:0;
    const subjectX=subject.x-this.station.x;
    const cx=lerp(shot[0],batch?subjectX+.09:.27,narrow);
    const lookX=lerp(shot[3],batch?subjectX:.23,narrow);
    const distance=shot[2]+narrow*(batch?.23:1.01)-this.dolly;
    const focusY=batch?lerp(shot[4],subject.y-this.station.y-distance*.121,narrow):lerp(shot[4],1.64,narrow);
    const lookZ=lerp(shot[5],batch?subject.z-this.station.z:shot[5],narrow);
    this.target.set(cx+Math.sin(this.yaw)*distance+breath*.50,
      shot[1]+breath+this.pitch*.22,
      -.064+Math.cos(this.yaw)*(distance+.064)-(reduced?0:this.ritual*.045+sip*.055));
    this.aim.set(lookX+this.yaw*.11,focusY+this.pitch+(reduced?0:sip*.023),lookZ);
    this.target.add(this.station);this.aim.add(this.station);
    this.camera.position.lerp(this.target,decay(3.8,dt));this.look.lerp(this.aim,decay(3.6,dt));this.camera.lookAt(this.look);
    this.direction.copy(this.look).sub(this.camera.position).normalize();
    const focus=Math.max(.22,this.direction.dot(this.target.copy(subject).sub(this.camera.position)));
    this.focus.value=lerp(this.focus.value,focus,decay(3.1,dt));
  }
  fly(dt){
    const keys=this.keys;
    const forward=Number(keys.has('w')||keys.has('arrowup'))-Number(keys.has('s')||keys.has('arrowdown'))-this.joystick.y;
    const side=Number(keys.has('d')||keys.has('arrowright'))-Number(keys.has('a')||keys.has('arrowleft'))+this.joystick.x;
    const lift=Number(keys.has('e'))-Number(keys.has('q'))+this.up;
    const speed=keys.has('shift')?9:2.55+Math.min(5,this.lift*.16);
    const s=Math.sin(this.flyYaw),c=Math.cos(this.flyYaw),cp=Math.cos(this.flyPitch);
    this.direction.set(-s*cp,Math.sin(this.flyPitch),-c*cp);
    this.target.set(-s*forward+c*side,0,-c*forward-s*side);
    if(this.target.lengthSq()>1)this.target.normalize();
    this.target.multiplyScalar(speed);this.velocity.lerp(this.target,decay(9,dt));
    this.lift=clamp(this.lift+lift*dt*(keys.has('shift')?10:3.2),0,46);
    const prevX=this.position.x,prevZ=this.position.z;
    this.position.addScaledVector(this.velocity,dt);
    this.position.x=clamp(this.position.x,-134,134);
    this.position.z=clamp(this.position.z,-198,48);
    if(this.lift<.52&&Math.abs(this.position.x)<1.20&&Math.abs(this.position.z)<.55){
      if(Math.abs(prevX)>=1.20)this.position.x=prevX;
      if(Math.abs(prevZ)>=.55)this.position.z=prevZ;
    }
    this.position.y=this.ground(this.position.x,this.position.z)+1.54+this.lift;
    this.camera.position.lerp(this.position,decay(10,dt));
    this.look.copy(this.camera.position).add(this.direction);
    this.camera.lookAt(this.look);
    this.focus.value=lerp(this.focus.value,34,decay(7,dt));
  }
}
function easePortrait(aspect){return clamp((1.24-aspect)/.64);}
