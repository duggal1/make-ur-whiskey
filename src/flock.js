import * as T from 'three/webgpu';
import { Fn, If, Loop, float, instanceIndex, instancedArray, positionLocal, sin, uniform, vec3, vec4 } from 'three/tsl';
import { random } from './math.js';

export class Flock {
  constructor(scene,renderer) {
    this.renderer=renderer;
    const count=24, rng=random(361);
    const state=new Float32Array(count*4), speed=new Float32Array(count*4);
    for(let i=0;i<count;i++){
      state.set([-8+rng()*6,2.5+rng()*2.3,-19-rng()*4,0],i*4);
      speed.set([.7+rng()*.48,(rng()-.5)*.35,-.22+rng()*.4,0],i*4);
    }
    const positions=instancedArray(state,'vec4'), velocities=instancedArray(speed,'vec4');
    const next=instancedArray(count,'vec4');
    this.time=uniform(0);this.dt=uniform(0);
    this.integrate=Fn(()=>{
      const self=positions.element(instanceIndex).xyz;
      const velocity=velocities.element(instanceIndex).xyz;
      const alignment=vec3(0).toVar(), cohesion=vec3(0).toVar(), separation=vec3(0).toVar(), neighbors=float(0).toVar();
      Loop(count,({i})=>{
        const distance=positions.element(i).xyz.sub(self).toVar();
        const dist=distance.length().toVar();
        If(dist.greaterThan(.0001).and(dist.lessThan(3.7)),()=>{
          neighbors.addAssign(1);
          alignment.addAssign(velocities.element(i).xyz);
          cohesion.addAssign(distance);
          separation.subAssign(distance.mul(float(.92).sub(dist).max(0)).div(dist));
        });
      });
      const centroid=vec3(this.time.mul(.094).sin().mul(12),this.time.mul(.21).sin().mul(.75).add(3.8),this.time.mul(.078).cos().mul(4).sub(23));
      const safe=neighbors.max(1);
      const pull=centroid.sub(self).mul(.29);
      const flow=alignment.div(safe).sub(velocity).mul(.56).add(cohesion.div(safe).mul(.34)).add(separation.mul(1.24)).add(pull);
      const v=velocity.add(flow.mul(this.dt)).toVar();
      next.element(instanceIndex).assign(vec4(v.normalize().mul(v.length().clamp(.78,3.15)),0));
    })().compute(count);
    this.commit=Fn(()=>{
      const velocity=next.element(instanceIndex);
      positions.element(instanceIndex).xyz.addAssign(velocity.xyz.mul(this.dt));
      velocities.element(instanceIndex).assign(velocity);
    })().compute(count);
    const geometry=new T.BufferGeometry();
    geometry.setAttribute('position',new T.Float32BufferAttribute([-.24,0,0,-.105,0,-.075,0,0,.04,.103,0,-.075,.24,0,0,0,0,-.062],3));
    geometry.setIndex([0,1,2,1,5,2,2,5,3,2,3,4]);
    const material=new T.MeshBasicNodeMaterial({color:0x302821,side:T.DoubleSide});
    const center=positions.toAttribute(), direction=velocities.toAttribute();
    material.positionNode=Fn(()=>{
      const frequency=float(instanceIndex).mul(.076).add(9.4);
      const forward=direction.xz.normalize();
      const flutter=sin(this.time.mul(frequency).add(float(instanceIndex).mul(.31)));
      const p=positionLocal;
      return center.xyz.add(vec3(
        forward.y.mul(p.x).add(forward.x.mul(p.z)),
        p.y.add(flutter.mul(p.x.abs()).mul(.9)),
        forward.x.negate().mul(p.x).add(forward.y.mul(p.z))
      ));
    })();
    this.birds=new T.InstancedMesh(geometry,material,count);
    this.birds.frustumCulled=false;
    scene.add(this.birds);
  }
  update(time,dt,visible){
    this.birds.visible=visible;
    if(!visible)return;
    this.time.value=time;
    this.dt.value=dt;
    this.renderer.compute(this.integrate);
    this.renderer.compute(this.commit);
  }
}
