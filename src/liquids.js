import * as T from 'three/webgpu';
import { Fn, If, float, hash, instanceIndex, instancedArray, positionLocal, textureStore, uint, uniform, uvec2, vec2, vec4 } from 'three/tsl';
import { box, lathe, profiles, put, tabletop } from './forge.js';
import { vesselOptics } from './optics.js';
import { clamp, decay, lerp } from './math.js';

import { density } from './science.js';

function radiusAt(profile,y){
  const i=profile.findIndex(([,h])=>h>=y);
  if(i<=0) return profile[i<0?profile.length-1:0][0];
  const [r0,h0]=profile[i-1], [r1,h1]=profile[i];
  return lerp(r0,r1,(y-h0)/(h1-h0));
}
export function liters(profile,limit,normal=new T.Vector3(0,1,0)){
  const min=profile[0][1], max=profile.at(-1)[1], step=(max-min)/100;
  const tilt=Math.hypot(normal.x,normal.z);
  let volume=0;
  for(let i=0;i<100;i++){
    const y=min+(i+.5)*step,r=radiusAt(profile,y);
    const chord=tilt<.00001?(limit>y*normal.y?1:-1):clamp((limit-y*normal.y)/(r*tilt),-1,1);
    volume+=r*r*(Math.PI-Math.acos(chord)+chord*Math.sqrt(1-chord*chord))*step*1000;
  }
  return volume;
}
export function fillPlane(profile,volume,normal){
  let low=-.13,high=profile.at(-1)[1]+.13;
  for(let i=0;i<15;i++){
    const mid=(low+high)*.5;
    if(liters(profile,mid,normal)<volume) low=mid;else high=mid;
  }
  return (low+high)*.5;
}
class SurfaceWave {
  constructor(renderer) {
    const width=32, count=width**2;
    this.renderer=renderer;
    this.texture=new T.StorageTexture(width,width);
    this.texture.type=T.HalfFloatType;
    const state=instancedArray(count,'vec2'), next=instancedArray(count,'vec2');
    this.drive=uniform(0);this.time=uniform(0);
    this.step=Fn(()=>{
      const i=instanceIndex,y=i.div(width),x=i.mod(width);
      const cell=state.element(i), dest=next.element(i);
      const left=state.element(x.greaterThan(0).select(i.sub(1),i)).x;
      const right=state.element(x.lessThan(width-1).select(i.add(1),i)).x;
      const back=state.element(y.greaterThan(0).select(i.sub(width),i)).x;
      const front=state.element(y.lessThan(width-1).select(i.add(width),i)).x;
      const laplacian=left.add(right).add(back).add(front).sub(cell.x.mul(4));
      const distance=float(x).sub(16).pow(2).add(float(y).sub(17).pow(2));
      const pulse=distance.mul(-.31).exp().mul(this.drive).mul(this.time.mul(27).sin()).mul(.00075);
      const speed=cell.y.add(laplacian.mul(.21)).add(pulse).mul(.956);
      dest.assign(vec2(cell.x.add(speed),speed));
    })().compute(count);
    this.write=Fn(()=>{
      const i=instanceIndex, cell=next.element(i), x=i.mod(width), y=i.div(width);
      state.element(i).assign(cell);
      textureStore(this.texture,uvec2(uint(x),uint(y)),vec4(cell.x,0,0,1)).toWriteOnly();
    })().compute(count);
    this.carry=0;
  }
  advance(dt,time,amount){
    this.carry=Math.min(.06,this.carry+dt);
    this.drive.value=amount;this.time.value=time;
    while(this.carry>=1/60){
      this.renderer.compute(this.step);
      this.renderer.compute(this.write);
      this.carry-=1/60;
    }
  }
}
class Droplets {
  constructor(scene,renderer){
    this.renderer=renderer;
    const count=240;
    const positions=instancedArray(count,'vec4'), speeds=instancedArray(count,'vec4');
    const dt=uniform(0), clock=uniform(0), active=uniform(0), origin=uniform(new T.Vector3());
    this.dt=dt;this.clock=clock;this.active=active;this.origin=origin;
    this.compute=Fn(()=>{
      const p=positions.element(instanceIndex),v=speeds.element(instanceIndex);
      const seed=float(instanceIndex).add(clock.mul(771.92));
      const a=hash(seed).mul(Math.PI*2),r=hash(seed.add(173)).mul(.18).add(.045);
      If(p.w.lessThanEqual(0),()=>{
        If(active.greaterThan(0).and(hash(seed.add(79.9)).lessThan(dt.mul(1.8).mul(active))),()=>{
          p.assign(vec4(origin,hash(seed.add(19.4)).mul(.24).add(.1)));
          v.assign(vec4(a.cos().mul(r),hash(seed.add(526.4)).mul(.42).add(.16),a.sin().mul(r),1));
        });
      }).Else(()=>{
        v.y.subAssign(dt.mul(9.81));
        p.xyz.addAssign(v.xyz.mul(dt));
        p.w.subAssign(dt);
        If(p.y.lessThan(origin.y.sub(.001)),()=>{p.w.assign(0);});
      });
    })().compute(count);
    const mat=new T.MeshPhysicalNodeMaterial({color:0xbf793a,metalness:.12,roughness:.11,clearcoat:1});
    const particle=positions.toAttribute();
    mat.positionNode=particle.xyz.add(positionLocal.mul(particle.w.greaterThan(0).select(1,0)));
    this.points=new T.InstancedMesh(new T.IcosahedronGeometry(.00165,0),mat,count);
    this.points.frustumCulled=false;this.points.visible=false;
    scene.add(this.points);
  }
  update(dt,t,active,pos){
    this.dt.value=dt;this.clock.value=t;this.active.value=active;this.origin.value.copy(pos);
    this.renderer.compute(this.compute);
    this.points.visible=true;
  }
}
export class Liquids {
  constructor(scene,forge,sky,renderer) {
    this.scene=scene;this.forge=forge;this.sky=sky;this.renderer=renderer;
    this.vessels=new Map();
    this.water=new T.MeshPhysicalMaterial({color:0xb76625,ior:1.355,transparent:true,opacity:.81,roughness:.19,clearcoat:.9});
    this.stream=new T.Mesh(new T.BufferGeometry(),new T.MeshPhysicalMaterial({
      color:0xd09450,roughness:.078,metalness:.19,clearcoat:1,transparent:true,opacity:.78,depthWrite:false,ior:1.355
    }));
    scene.add(this.stream);this.stream.visible=false;
    this.streamParts=new T.InstancedMesh(new T.CylinderGeometry(1,1,1,8,1),this.stream.material,18);
    this.streamParts.frustumCulled=false;this.streamParts.visible=false;scene.add(this.streamParts);
    this.streamDummy=new T.Object3D();this.streamAxis=new T.Vector3(0,1,0);
    this.streamA=new T.Vector3();this.streamB=new T.Vector3();this.streamDelta=new T.Vector3();
    this.rings=Array.from({length:4},()=>{
      const ring=new T.Mesh(new T.TorusGeometry(1,.026,5,64),new T.MeshBasicMaterial({
        color:0xffd39a,opacity:0,transparent:true,depthWrite:false
      }));
      ring.rotation.x=-Math.PI/2;ring.visible=false;scene.add(ring);return ring;
    });
    this.droplets=new Droplets(scene,renderer);
    this.wave=new SurfaceWave(renderer);
    this.pourVolume=0;this.melt=0;this.slosh=0;this.sloshVelocity=0;this.lastSwap=0;
    this.streamOrigin=new T.Vector3();
    this.target=new T.Vector3();
  }
  vessel(kind,x,y,z,name=kind){
    const optical=vesselOptics(kind,this.sky.texture,this.wave.texture), group=this.forge.vessel(kind,optical.material,name);
    const profile=profiles[kind], maximum=liters(profile.inner,profile.height);
    const cheap=lathe([[0,0],[profile.inner.at(-2)[0]*.83,0],[profile.inner.at(-2)[0]*.92,.006],[profile.inner.at(-2)[0]*.92,profile.height*.65],[0,profile.height*.65]],this.water,false);
    cheap.castShadow=false;cheap.visible=false;
    put(group,cheap,0,profile.inner[0][1]);
    const lowIce=kind==='rocks'?put(group,box(.05,.05,.05,new T.MeshPhysicalMaterial({color:0xf4f8f8,transparent:true,opacity:.35,metalness:0,roughness:.096,ior:1.31,thickness:.043}),.004)):null;
    if(lowIce) lowIce.visible=false;
    put(this.scene,group,x,y,z);
    const vessel={group,optical,profile,maximum,cheap,lowIce,amount:0};
    this.vessels.set(name,vessel);return vessel;
  }
  level(vessel,amount,abv=45,age=4,wave=0,time=0){
    const {group,optical,profile,maximum,cheap,lowIce}=vessel;
    const normal=new T.Vector3(0,1,0).applyQuaternion(group.quaternion.clone().invert());
    normal.x+=wave*.08;normal.z+=wave*.035;normal.normalize();
    const volume=clamp(amount,0,maximum);
    const plane=optical.fill.value;
    const samePlane=volume===vessel.amount&&normal.x===plane.x&&normal.y===plane.y&&normal.z===plane.z;
    const level=volume<=.0001 ? -.2 : samePlane ? plane.w : fillPlane(profile.inner,volume,normal);
    vessel.amount=volume;
    vessel.cheap.visible=vessel.simple&&volume>.0002;
    plane.set(normal.x,normal.y,normal.z,level);
    const strength=clamp((1-Math.exp(-age*.34))*1.3,.006,1.13);
    optical.tint.value.set(.8+3.8*strength,1.8+21*strength,2.9+54*strength).multiplyScalar(1-this.melt*.8);
    optical.time.value=time;
    optical.disturbance.value.set(lowIce?1:0,this.pourVolume,this.melt,wave);
    cheap.scale.y=Math.max(.001,(level-profile.inner[0][1])/(profile.height*.65));
    if(lowIce){
      const size=1-this.melt*1.6,submerged=917/density(abv*(1-this.melt));
      const low=profile.inner[0][1]+.025*size;
      const iceY=submerged>=1?low:Math.max(low,level+(.5-submerged)*.049*size);
      optical.ice.value.set(.006+wave*.002,iceY,0,size);
      lowIce.position.set(.006,iceY,0);lowIce.scale.setScalar(size);
      lowIce.rotation.set(.12,.31,.08);
    }
  }
  low(detailed=[]){
    for(const vessel of this.vessels.values()){
      const simple=!detailed.includes(vessel);
      vessel.group.children[0].material=simple?vessel.optical.fallback:vessel.optical.material;
      vessel.simple=simple;vessel.cheap.visible=simple&&vessel.amount>0;
      if(vessel.lowIce)vessel.lowIce.visible=simple;
    }
  }
  splash(dt,time,amount,start,end,gpuParticles){
    this.stream.visible=false;
    this.streamParts.visible=amount>.025&&start.y>end.y+.01;
    if(this.streamParts.visible){
      const duration=clamp(Math.sqrt(Math.max(.0005,2*(start.y-end.y)/9.81)),.045,.37);
      const initial=this.streamDelta.copy(end).sub(start).multiplyScalar(1/duration);initial.y+=4.905*duration;
      const point=(out,t)=>{out.copy(start).addScaledVector(initial,t);out.y-=4.905*t*t;};
      const dummy=this.streamDummy,axis=this.streamAxis,count=this.streamParts.count;
      point(this.streamA,0);
      for(let i=0;i<count;i++){
        const t=(i+1)/count*duration;point(this.streamB,t);
        dummy.position.copy(this.streamA).lerp(this.streamB,.5);
        const length=this.streamA.distanceTo(this.streamB);
        dummy.quaternion.setFromUnitVectors(axis,this.streamA.sub(this.streamB).normalize());
        const radius=.0035*Math.sqrt(amount)*clamp(1.12-i/count*.3,.7,1.1);
        dummy.scale.set(radius,length+.0009,radius);dummy.updateMatrix();this.streamParts.setMatrixAt(i,dummy.matrix);this.streamA.copy(this.streamB);
      }
      this.streamParts.instanceMatrix.needsUpdate=true;this.lastSwap=time;
    }
    if(gpuParticles)this.wave.advance(dt,time,amount);
    if(gpuParticles&&time-this.lastSwap<.66&&this.lastSwap>0) this.droplets.update(dt,time,amount,end);
    else this.droplets.points.visible=false;
    for(const [i,ring] of this.rings.entries()){
      const phase=(time*2.7+i*.25)%1;
      ring.visible=amount>.025;
      ring.position.set(end.x,end.y+.0006,end.z);
      ring.scale.setScalar(.003+phase*.033);ring.material.opacity=(1-phase)*.30*amount;
    }
  }
  update(dt,force){
    this.sloshVelocity+=(force-this.slosh)*dt*58;
    this.sloshVelocity*=Math.exp(-dt*6.8);
    this.slosh+=this.sloshVelocity*dt;
    if(this.pourVolume>.002) this.melt=lerp(this.melt,.19,decay(.0035,dt));
  }
}
