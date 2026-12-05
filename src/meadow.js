import * as T from 'three/webgpu';
import { attribute, cameraPosition, positionLocal, sin, smoothstep, uniform, vec3 } from 'three/tsl';
import { random } from './math.js';

const width=7;
function blades(){
  const positions=[],indices=[],colors=[];
  for(let i=0;i<3;i++){
    const theta=i*2.399,dx=Math.cos(theta),dz=Math.sin(theta);
    const height=[.235,.178,.144][i], root=[.021,.042,.034][i], lean=[.060,.104,.079][i];
    const start=positions.length/3;
    for(let j=0;j<4;j++){
      const h=j/3,bend=root+lean*h*h,w=.014*(1-h**1.35);
      for(const side of [-1,1]){
        positions.push(dx*bend+dz*w*side,h*height-.025,dz*bend-dx*w*side);
        colors.push(.40+.40*h,.50+.41*h,.28+.34*h);
      }
      if(j<3){
        const k=start+j*2;indices.push(k,k+1,k+2,k+1,k+3,k+2);
      }
    }
  }
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute(positions,3));
  geometry.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  geometry.setIndex(indices);geometry.computeVertexNormals();
  return geometry;
}
export class Meadow {
  constructor(scene,height,exclusion,wind){
    this.scene=scene;this.height=height;this.exclusion=exclusion;
    this.geometry=blades();this.tiles=new Map();this.todo=[];
    this.matrix=new T.Object3D();this.tint=new T.Color();
    this.limit=550;this.radius=2;this.center='';this.range=uniform(36);
    this.material=new T.MeshStandardNodeMaterial({color:0xd1dbb0,roughness:1,vertexColors:true,side:T.DoubleSide});
    const root=attribute('meadowRoot','vec2');
    const gust=sin(root.x.mul(.41).add(root.y.mul(.63)).add(wind.mul(1.33)))
      .add(sin(root.x.mul(.15).sub(wind.mul(2.57))).mul(.32));
    const h=positionLocal.y.max(0).pow(2);
    const distance=root.sub(cameraPosition.xz).length();
    const fade=smoothstep(this.range.sub(6),this.range,distance).oneMinus();
    this.material.positionNode=positionLocal.mul(vec3(1,fade,1)).add(vec3(gust.mul(h).mul(.52),0,gust.mul(h).mul(.29)));
  }
  quality(tier){
    const next=tier==='Mobile'?380:tier==='Low'?470:tier==='Medium'?720:980;
    if(this.limit===next)return;
    this.limit=next;
    this.center='';
    for(const patch of this.tiles.values())this.remove(patch);
    this.tiles.clear();
  }
  remove(patch){this.scene.remove(patch);patch.geometry.dispose();patch.dispose();}
  update(camera,active){
    if(!active){
      for(const patch of this.tiles.values())patch.visible=false;
      return;
    }
    const x=Math.floor(camera.position.x/width),z=Math.floor(camera.position.z/width),key=`${x},${z}`;
    const altitude=camera.position.y-this.height(camera.position.x,camera.position.z);
    const radius=altitude<38?(this.limit<500?3:5):0;
    this.range.value=radius*width;
    if(key!==this.center||radius!==this.radius){
      this.center=key;this.radius=radius;
      const wanted=new Set(),todo=[];
      if(radius)for(let i=-radius;i<=radius;i++)for(let j=-radius;j<=radius;j++){
        if(i*i+j*j>(radius+.6)**2)continue;
        const name=`${x+i},${z+j}`;wanted.add(name);
        if(!this.tiles.has(name))todo.push({x:x+i,z:z+j,name,d:i*i+j*j});
      }
      for(const [name,patch] of this.tiles){
        if(wanted.has(name))continue;
        this.remove(patch);this.tiles.delete(name);
      }
      this.todo=todo.sort((a,b)=>a.d-b.d);
    }
    for(const patch of this.tiles.values())patch.visible=true;
    const next=this.todo.shift();
    if(next)this.build(next);
  }
  build({x,z,name,d}){
    const max=Math.max(135,Math.round(this.limit*(d>13?.24:d>4?.57:1)));
    const rng=random(Math.imul(x,190995041)^Math.imul(z,2389769));
    const geometry=this.geometry.clone(),roots=new Float32Array(max*2);
    const patch=new T.InstancedMesh(geometry,this.material,max);
    const object=this.matrix,tint=this.tint;
    let count=0;
    for(let i=0;i<max;i++){
      const wx=(x+rng())*width,wz=(z+rng())*width;
      if(this.exclusion(wx,wz))continue;
      const wet=.49+.25*Math.sin(wx*.26+wz*.14)+.13*Math.cos(wx*.32-wz*.41);
      if(rng()>.68+wet*.28)continue;
      const size=(.62+rng()*.99)*(.83+wet*.24)*(d>13?1.19:1);
      object.position.set(wx,this.height(wx,wz)-.016,wz);
      object.rotation.set(0,rng()*Math.PI*2,0);object.scale.set(size,size,size);
      object.updateMatrix();patch.setMatrixAt(count,object.matrix);
      tint.setHSL(.147+wet*.14+rng()*.033,.19+wet*.18,.39+rng()*.28);
      patch.setColorAt(count,tint);
      roots[count*2]=wx;roots[count*2+1]=wz;count++;
    }
    patch.count=count;geometry.setAttribute('meadowRoot',new T.InstancedBufferAttribute(roots,2));
    patch.computeBoundingSphere();
    this.scene.add(patch);this.tiles.set(name,patch);
  }
}
