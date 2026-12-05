import * as T from 'three/webgpu';
import { attribute, positionLocal, sin, uniform, vec3 } from 'three/tsl';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { box, put } from './forge.js';
import { Meadow } from './meadow.js';
import { paintedTexture } from './materials.js';
import { clamp, ease, lerp, random } from './math.js';

const matte=(color,roughness=.97)=>new T.MeshStandardMaterial({color,roughness});
const tau=Math.PI*2;
const betweenPlace=rng=>(rng()-.5)*.88;
const hill=(x,z,cx,cz,w,d,h)=>h*Math.exp(-(((x-cx)/w)**2+((z-cz)/d)**2));
export function landHeight(x,z){
  const distance=Math.hypot(x,z);
  const shoulder=1-Math.exp(-distance*.082);
  const land=-2.56-5.7*Math.exp(-(((x-6)/34)**2+((z+34)/27)**2))
    +hill(x,z,-25,-21,20,22,9.1)+hill(x,z,25,-32,20,18,8.8)
    +hill(x,z,-52,-80,38,29,12.7)+hill(x,z,8,-92,32,22,7.2)
    +hill(x,z,59,-104,43,28,15)+hill(x,z,-5,-183,62,55,14)
    +hill(x,z,91,-190,57,41,22)+hill(x,z,-100,-161,67,49,19)
    +hill(x,z,42,52,31,42,15)+hill(x,z,-52,42,34,48,12.5)
    +hill(x,z,105,89,48,53,22)+hill(x,z,-99,97,60,57,19)
    +.38*Math.sin(x*.29+z*.13)*Math.cos(z*.23)+.22*Math.cos(x*.39-z*.37);
  return lerp(-.13,land,shoulder)*ease(4.95,8.5,distance)-.13*(1-ease(4.95,8.5,distance));
}
function localField(x,z){
  return Math.sin(x*.067+z*.059+Math.sin(z*.042)*1.8)+.55*Math.cos(x*.14-z*.08);
}
function groundMaterial(){
  const map=paintedTexture((ctx,s)=>{
    const rng=random(594),pixels=ctx.createImageData(s,s);
    for(let y=0;y<s;y++)for(let x=0;x<s;x++){
      const u=x/s,v=y/s,k=(y*s+x)*4;
      const dots=Math.sin(u*1131+v*292.3+Math.sin(v*123.8)*4)*Math.cos(v*821-u*183.1);
      const flecks=Math.sin(u*142.9+v*194.7)*Math.sin(v*153.4-u*49.1);
      const grain=.23*dots+.135*flecks+rng()*.67;
      const step=clamp(177+71*grain,146,245);
      pixels.data[k]=step;pixels.data[k+1]=step;pixels.data[k+2]=step*.884;pixels.data[k+3]=255;
    }
    ctx.putImageData(pixels,0,0);
    for(let i=0;i<22000;i++){
      const x=rng()*s,y=rng()*s,t=rng();
      ctx.fillStyle=t>.64?'#ddcdb02e':'#65593f30';ctx.fillRect(x,y,.45+rng()*1.5,.6+rng()*1.9);
    }
  },1024);
  return new T.MeshStandardMaterial({vertexColors:true,roughness:1,map});
}
function terrain(size,steps,centerZ,material,cutout=0){
  const geo=new T.PlaneGeometry(size,size,steps,steps);
  geo.rotateX(-Math.PI/2);
  const points=geo.attributes.position,uv=geo.attributes.uv,tint=new Float32Array(points.count*3);
  const colors=['#34583b','#718c49','#9a9b56','#6b9290','#8e8c56'].map(c=>new T.Color(c));
  const out=new T.Color();
  for(let i=0;i<points.count;i++){
    const x=points.getX(i),z=points.getZ(i)+centerZ;
    const h=landHeight(x,z), field=localField(x,z);
    points.setXYZ(i,x,h-(cutout?.045:.009),z);uv.setXY(i,x*.178,z*.176);
    const stroke=.5+.5*Math.sin((z+Math.sin(x*.095)*3.9+x*.22)*4.7);
    const detail=.5+.5*Math.sin(x*3.7+z*1.2)*Math.sin(z*4.4-x*.9);
    const parcel=ease(-.52,-.19,field+.31*Math.sin(x*.19-z*.18));
    const distant=ease(45,176,Math.hypot(x,z));
    const fallow=ease(.26,.70,field+Math.sin((x+z)*.032)*.34)*.79;
    out.copy(colors[0]).lerp(colors[1],parcel).lerp(colors[2],fallow);
    out.lerp(colors[4],detail*.13+stroke*.23*parcel+ease(.60,1.14,field)*.24).lerp(colors[3],distant*.57);
    const hillShade=.97+.058*Math.sin(x*.21+.25*z)*Math.sin(z*.13-.064*x);
    out.multiplyScalar((.92+.18*detail)*hillShade);out.toArray(tint,i*3);
  }
  if(cutout){
    const index=geo.index.array, keep=[];
    for(let i=0;i<index.length;i+=3){
      const ids=[index[i],index[i+1],index[i+2]];
      if(ids.every(j=>Math.abs(points.getX(j))<cutout&&Math.abs(points.getZ(j)+27)<cutout))continue;
      keep.push(...ids);
    }
    geo.setIndex(keep);
  }
  geo.setAttribute('color',new T.BufferAttribute(tint,3));
  geo.computeVertexNormals();
  const mesh=new T.Mesh(geo,material);mesh.receiveShadow=!cutout;
  return mesh;
}
function roadLine(t){return [1.22+Math.sin(t*8.3)*3.45+t*7.65,-t*68+3.3];}
function road(){
  const p=[],index=[],color=[],stone=new T.Color();
  for(let i=0;i<=180;i++){
    const t=i/180,[x,z]=roadLine(t),[qx,qz]=roadLine(t+.002);
    const norm=Math.hypot(qx-x,qz-z), d=(.7+.28*Math.cos(t*8))*(1-t*.25);
    for(const k of [-1,-.74,0,.74,1]){
      const ix=x+k*d*(qz-z)/norm, iz=z-k*d*(qx-x)/norm;
      p.push(ix,landHeight(ix,iz)+.053,iz);
      stone.setHex(Math.abs(k)===1?0x8c895a:k===0?0xb3a384:0xd9c29a);
      stone.multiplyScalar(.89+.1*Math.sin(t*260+k*7));color.push(stone.r,stone.g,stone.b);
    }
    if(i<180)for(let k=0;k<4;k++){const a=i*5+k;index.push(a,a+1,a+5,a+1,a+6,a+5);}
  }
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(p,3));geo.setAttribute('color',new T.Float32BufferAttribute(color,3));
  geo.setIndex(index);geo.computeVertexNormals();
  return new T.Mesh(geo,new T.MeshStandardMaterial({vertexColors:true,roughness:1,side:T.DoubleSide}));
}
function cypressShape(){
  const pieces=[],rng=random(814);
  const core=new T.CylinderGeometry(.045,.097,1.77,6).toNonIndexed();
  core.translate(0,.85,0);pieces.push(core);
  for(let j=0;j<23;j++){
    const t=j/23,geo=new T.IcosahedronGeometry(1,0);
    const w=.53*Math.sin((t+.04)*2.76)**.84*(1-.58*t);
    geo.scale(w*(.81+rng()*.35),.41+rng()*.16,w*(.84+rng()*.29));
    geo.rotateY(rng()*tau);geo.translate((rng()-.5)*w*.48,.63+j*.159,(rng()-.5)*w*.47);
    pieces.push(geo);
  }
  return mergeGeometries(pieces);
}
function oliveCrown(){
  const rng=random(1267),pieces=[],leaf=[],color=[],index=[];
  for(let j=0;j<20;j++){
    const a=rng()*tau, radius=.89*Math.sqrt(rng()),h=.32+.61*(1-radius)+rng()*.24;
    const cx=Math.cos(a)*radius,cz=Math.sin(a)*radius*.83;
    const center=new T.Vector3(cx,h,cz);
    const geo=new T.IcosahedronGeometry(1,1);
    const cluster=.21+rng()*.19;
    geo.scale(cluster*1.16,cluster*.68,cluster*.91);
    geo.rotateY(a);geo.translate(cx,h,cz);
    const colors=new Float32Array(geo.attributes.position.count*3);
    for(let k=0;k<colors.length;k+=3){
      const shade=.26+rng()*.26;colors.set([shade*.87,shade,shade*.72],k);
    }
    geo.setAttribute('color',new T.BufferAttribute(colors,3));pieces.push(geo);
    for(let k=0;k<48;k++){
      const t=rng()*tau,e=.22+rng()*.97,r=cluster*(.57+rng()*.72);
      const u=Math.cos(t),v=Math.sin(t);
      const p=new T.Vector3(u*r,e*r*.62,v*r*.82).add(center);
      const length=.047+rng()*.096,width=(.013+rng()*.012);
      const tilt=(rng()-.24)*.085,o=leaf.length/3;
      leaf.push(p.x-u*length*.45,p.y,p.z-v*length*.45,
        p.x+v*width,p.y+tilt*.87,p.z-u*width,
        p.x+u*length*.60,p.y+tilt,p.z+v*length*.60,
        p.x-v*width,p.y+tilt*.48,p.z+u*width);
      index.push(o,o+1,o+3,o+1,o+2,o+3);
      const s=.39+rng()*.58;
      for(let l=0;l<4;l++)color.push(s*(.82+rng()*.11),s,s*(.74+rng()*.17));
    }
  }
  const blades=new T.BufferGeometry();
  blades.setAttribute('position',new T.Float32BufferAttribute(leaf,3));
  blades.setAttribute('uv',new T.Float32BufferAttribute(new Float32Array(leaf.length/3*2),2));
  blades.setAttribute('color',new T.Float32BufferAttribute(color,3));
  blades.setIndex(index);blades.computeVertexNormals();pieces.push(blades.toNonIndexed());
  return mergeGeometries(pieces);
}
function mergeStatic(parent){
  const groups=new Map();
  for(const mesh of parent.children){
    if(!mesh.isMesh||!mesh.material.isMeshStandardMaterial)continue;
    if(!groups.has(mesh.material))groups.set(mesh.material,[]);
    groups.get(mesh.material).push(mesh);
  }
  for(const [material,objects] of groups){
    if(objects.length<2)continue;
    const inputs=objects.map(mesh=>{
      mesh.updateMatrix();
      return (mesh.geometry.index?mesh.geometry.toNonIndexed():mesh.geometry.clone()).applyMatrix4(mesh.matrix);
    });
    const geometry=mergeGeometries(inputs);
    for(const input of inputs)input.dispose();
    if(!geometry)continue;
    const combined=new T.Mesh(geometry,material);
    combined.castShadow=objects.some(mesh=>mesh.castShadow);
    combined.receiveShadow=objects.some(mesh=>mesh.receiveShadow);
    for(const mesh of objects){parent.remove(mesh);mesh.geometry.dispose();}
    parent.add(combined);
  }
}
function villa(x,z){
  const house=new T.Group(), stone=matte('#d3b893'), plaster=matte('#dbc69c'), shutter=matte('#303a32'), wood=matte('#675141'), roof=matte('#606a71');
  const w=5.0,d=3.25,h=3.40;
  put(house,box(w,h,d,plaster,.035),0,h*.5,0);
  put(house,box(w+.20,.16,d+.18,stone,.017),0,.20,0);
  put(house,box(w+.17,.16,d+.16,stone,.025),0,h-.06,0);
  for(let side=0;side<2;side++){
    const r=put(house,box(w+.40,.18,2.03,roof,.018),0,h+.44,side===0?.86:-.86);
    r.rotation.x=side===0?.43:-.43;
    for(let k=0;k<26;k++){
      const tile=put(house,new T.Mesh(new T.CylinderGeometry(.042,.056,2.09,6),roof),-.5*(w+.27)+k*.21,h+.52,side===0?.86:-.86);
      tile.rotation.x=Math.PI*.5+(side===0?.43:-.43);
    }
  }
  const windows=[];
  for(const x of [-1.52,0,1.52])for(const y of [1.29,2.48]){
    put(house,box(.58,.079,.15,stone,.014),x,y-.334,d*.5+.04);
    put(house,box(.55,.678,.086,wood,.016),x,y,d*.5+.018);
    const glass=new T.MeshBasicMaterial({color:0x262c2a});
    put(house,box(.37,.47,.030,glass,.01),x,y,d*.5+.074);
    windows.push(glass);
    for(const s of [-1,1])put(house,box(.153,.635,.072,shutter,.008),x+s*.31,y,d*.5+.066);
  }
  put(house,box(.77,1.18,.12,wood,.026),0,.69,d*.5+.041);
  put(house,box(.39,.93,.42,stone,.024),1.7,h+.64,-.42);
  put(house,box(.52,.14,.54,roof,.021),1.7,h+1.13,-.42);
  mergeStatic(house);
  house.position.set(x,landHeight(x,z)-.23,z);house.rotation.y=.27;
  return {house,windows};
}
function grassTuft(blades=5,segments=3){
  const p=[],index=[],color=[],rng=random(48);
  for(let i=0;i<blades;i++){
    const angle=rng()*tau,spread=rng()*.073,slope=.052+rng()*.11;
    const length=.135+rng()*.27,x=Math.cos(angle)*spread,z=Math.sin(angle)*spread;
    const dx=Math.cos(angle),dz=Math.sin(angle);
    const width=.006+rng()*.009,start=p.length/3;
    for(let j=0;j<=segments;j++){
      const t=j/segments,w=width*(1-t**1.3),bend=t*t*slope;
      for(const side of [-1,1]){
        p.push(x+dx*bend+dz*w*side,length*(t-.18*t**3),z+dz*bend-dx*w*side);
        const l=.42+t*.41;
        color.push(l*.87,l,l*.66);
      }
      if(j<segments){
        const k=start+j*2;index.push(k,k+2,k+1,k+1,k+2,k+3);
      }
    }
  }
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(p,3));
  g.setAttribute('color',new T.Float32BufferAttribute(color,3));
  g.setIndex(index);g.computeVertexNormals();
  return g;
}
function groundShade(mesh,roots){
  const position=mesh.geometry.attributes.position, colors=mesh.geometry.attributes.color;
  const bins=new Map(),cell=8;
  const index=(x,z)=>x+z*1000;
  for(const root of roots){
    const [x,z,r]=root,extent=r*4.2;
    for(let v=Math.floor((z-extent)/cell);v<=Math.floor((z+extent)/cell);v++)
      for(let u=Math.floor((x-extent)/cell);u<=Math.floor((x+extent)/cell);u++){
        const key=index(u,v);
        if(!bins.has(key))bins.set(key,[]);
        bins.get(key).push(root);
      }
  }
  for(let i=0;i<position.count;i++){
    const x=position.getX(i),z=position.getZ(i);
    const nearby=bins.get(index(Math.floor(x/cell),Math.floor(z/cell)));
    if(!nearby)continue;
    let darkness=0;
    for(const [cx,cz,r] of nearby){
      const u=(x-cx),v=(z-cz);
      if(Math.abs(u)>r*4.2||Math.abs(v)>r*4.2)continue;
      const contact=Math.max(0,1-(u*u+v*v)/(r*r*2.4))**2;
      const along=(u*.78+v*.62)/r-.80,across=(-u*.62+v*.78)/r;
      const canopy=Math.max(0,1-along*along*.43-across*across*1.52)**2;
      darkness=Math.max(darkness,.32*contact+.24*canopy);
    }
    const light=1-darkness;
    colors.setXYZ(i,colors.getX(i)*light,colors.getY(i)*light,colors.getZ(i)*light);
  }
  colors.needsUpdate=true;
}
function plantGrass(scene,clock){
  const g=grassTuft(), rng=random(1274), temp=new T.Object3D(), tint=new T.Color();
  const material=new T.MeshStandardNodeMaterial({color:0xb5c194,roughness:1,vertexColors:true,side:T.DoubleSide});
  const root=attribute('root','vec2'),h=positionLocal.y.mul(positionLocal.y);
  const gust=sin(root.x.mul(.39).add(root.y.mul(.51)).sub(clock.mul(1.73))).add(sin(root.y.mul(.8).add(clock.mul(2.85))).mul(.32));
  material.positionNode=positionLocal.add(vec3(gust.mul(h).mul(.25),0,gust.mul(h).mul(.153)));
  const patches=[];
  for(let row=0;row<4;row++)for(let col=0;col<7;col++){
    const max=row<2?1650:1100,geo=g.clone(),patch=new T.InstancedMesh(geo,material,max);
    const roots=new Float32Array(max*2);let n=0;
    for(let i=0;i<max;i++){
      const x=(col-3.5)*6+rng()*6,z=-3.2-row*5.0-rng()*5.0;
      if(Math.abs(x-roadLine((3.3-z)/68)[0])<.76)continue;
      const cover=.46+.37*Math.sin(x*.37+Math.sin(z*.31)*1.7)*Math.cos(z*.54);
      if(rng()>.57+cover*.52)continue;
      const size=.41+rng()*.84;
      temp.position.set(x,landHeight(x,z)-.025,z);
      temp.rotation.set((rng()-.5)*.14,rng()*tau,(rng()-.5)*.16);
      temp.scale.set(size*(.84+rng()*.20),size,size);temp.updateMatrix();
      patch.setMatrixAt(n,temp.matrix);
      tint.setHSL(.139+rng()*.118,.19+rng()*.20,.37+rng()*.32);
      patch.setColorAt(n,tint);
      roots[n*2]=x;roots[n*2+1]=z;n++;
    }
    patch.count=n;geo.setAttribute('root',new T.InstancedBufferAttribute(roots,2));
    patch.computeBoundingSphere();
    scene.add(patch);patches.push({patch,total:n});
  }
  g.dispose();return patches;
}
function distantGrass(scene,height){
  const rng=random(817),geometry=grassTuft(3,1);
  const material=new T.MeshStandardMaterial({color:0xb9c59b,roughness:1,vertexColors:true,side:T.DoubleSide});
  const obj=new T.Object3D(),tint=new T.Color(),patches=[];
  for(let row=0;row<6;row++)for(let col=0;col<10;col++){
    const max=row<3?680:420,patch=new T.InstancedMesh(geometry,material,max);let n=0;
    for(let i=0;i<max;i++){
      const x=(col-5)*17+rng()*17,z=-23-row*21-rng()*21;
      const t=(3.3-z)/68;if(t>=0&&t<=1&&Math.abs(x-roadLine(t)[0])<1.05)continue;
      const size=(1.2+rng()*1.9)*(row<3?1:1.38);
      obj.position.set(x,height(x,z)-.02,z);obj.rotation.set(0,rng()*tau,0);obj.scale.set(size*1.55,size,size*1.55);obj.updateMatrix();patch.setMatrixAt(n,obj.matrix);
      tint.setHSL(.15+rng()*.085,.24+rng()*.17,.38+rng()*.25);patch.setColorAt(n,tint);n++;
    }
    patch.count=n;patch.computeBoundingSphere();scene.add(patch);patches.push({patch,total:n});
  }
  return patches;
}
export class World {
  constructor(scene,forge) {
    const ground=groundMaterial();
    this.grassClock=uniform(0);this.seasonGreen=new T.Color('#69805a');this.seasonGold=new T.Color('#b28c56');
    const nearGround=terrain(108,150,-27,ground),farGround=terrain(530,171,-139,ground,51);
    const shade=[];
    scene.add(nearGround,farGround,road());
    const limestone=matte('#cabca4'),mortar=matte('#948877');
    const stoneGrain=paintedTexture((ctx,size)=>{
      const rng=random(38);
      ctx.fillStyle='#d3ccbb';ctx.fillRect(0,0,size,size);
      for(let i=0;i<6500;i++){
        const x=rng()*size,y=rng()*size,r=rng()**3*13+.3;
        ctx.fillStyle=i%3===0?'#50453c20':'#eee5d01f';
        ctx.beginPath();ctx.ellipse(x,y,r*1.23,r,rng()*tau,0,tau);ctx.fill();
      }
      for(let i=0;i<9000;i++){
        ctx.fillStyle=i%2===0?'#645e5329':'#fff8e824';
        ctx.fillRect(rng()*size,rng()*size,.8+rng()*2.2,.8+rng()*2.1);
      }
    },1024);
    limestone.map=stoneGrain;
    const terrace=forge.asset('Tuscan terrace',g=>{
      put(g,box(8.45,.18,6.42,mortar,.025),0,-.13,.46);
      const rng=random(852);
      const stones=Array.from({length:7},(_,i)=>{
        const stone=matte(new T.Color('#bdb098').lerp(new T.Color('#e4d4ba'),i/6));
        stone.map=stoneGrain;return stone;
      });
      for(let z=0;z<12;z++)for(let x=0;x<16;x++){
        put(g,box(.493+rng()*.018,.021,.508,stones[(rng()*7)|0],.006),x*.522-3.91,-.0105,z*.526-2.43);
      }
      put(g,box(8.43,.23,.28,limestone,.018),0,.111,-2.64);
      put(g,box(8.58,.105,.35,limestone,.014),0,.278,-2.64);
      for(const x of [-3.98,3.98]){
        put(g,box(.35,.33,.36,limestone,.022),x,.18,-2.64);
        put(g,box(.42,.087,.43,limestone,.016),x,.365,-2.64);
      }
      for(const x of [-.77,.76])for(const z of [3.65,3.96,4.21]){
        put(g,box(.72,.12,.37,limestone,.012),x,-.115,z);
      }
    });
    mergeStatic(terrace);scene.add(terrace);
    const rng=random(715), shape=cypressShape(), cedar=matte('#324d3c');
    const grove=new T.InstancedMesh(shape,cedar,182), dummy=new T.Object3D(), green=new T.Color();
    for(let i=0;i<grove.count;i++){
      let x,z;
      if(i<20){
        const t=.20+i*.031,[px,pz]=roadLine(t);
        x=px+(i%2===0?-1.2:1.2)+rng()*.6;z=pz;
      } else {
        const cluster=i<134?i%4:4+i%4;
        const cx=[-26,25,-44,55,-24,34,-53,62][cluster];
        const cz=[-35,-48,-85,-106,23,41,78,95][cluster];
        x=cx+(rng()-.5)*46;z=cz+(rng()-.5)*32;
      }
      dummy.position.set(x,landHeight(x,z),z);
      const size=.64+rng()*.87;
      dummy.scale.set(size*(.65+rng()*.23),size,size*.86);
      dummy.rotation.set((rng()-.5)*.07,rng()*tau,(rng()-.5)*.09);dummy.updateMatrix();
      grove.setMatrixAt(i,dummy.matrix);shade.push([x,z,size*.82]);green.setHSL(.25+rng()*.11,.16+rng()*.19,.26+rng()*.32);
      grove.setColorAt(i,green);
    }
    grove.computeBoundingSphere();scene.add(grove);
    this.grove=grove;
    this.houses=[villa(11.2,-34),villa(-18,-48),villa(26,-78)];
    for(const villa of this.houses)scene.add(villa.house);
    const bushParts=[];
    for(let j=0;j<4;j++){
      const unit=new T.IcosahedronGeometry(1,1);
      unit.scale(.56,.36,.49);unit.translate((j%2-.5)*.62,.37+Math.floor(j/2)*.28,(j%2-.5)*.22);
      bushParts.push(unit);
    }
    const shrubs=mergeGeometries(bushParts);
    const vines=new T.InstancedMesh(shrubs,matte('#69805a'),780);
    for(let i=0;i<vines.count;i++){
      const row=Math.floor(i/52), k=i%52, z=-11-k*.58+(row-7)*.28;
      const x=(row<8?-22+(row%8)*1.07:14+(row-8)*1.12)+Math.sin(z*.10)*2.4;
      dummy.position.set(x,landHeight(x,z),z);
      const t=.54+rng()*.37;
      dummy.scale.set(t,t*(.79+rng()*.29),t*.8);dummy.rotation.set(0,.3+rng()*.42,0);
      dummy.updateMatrix();vines.setMatrixAt(i,dummy.matrix);
      green.setHSL(.18+.065*rng(),.16+.25*rng(),.34+.21*rng());vines.setColorAt(i,green);
    }
    vines.computeBoundingSphere();scene.add(vines);this.vines=vines;
    const leafMaterial=new T.MeshStandardMaterial({color:0x8e9e76,vertexColors:true,roughness:.98,side:T.DoubleSide});
    const olives=new T.InstancedMesh(oliveCrown(),leafMaterial,116);
    const trunks=new T.InstancedMesh(new T.CylinderGeometry(.052,.113,1.57,7),matte('#76634c'),116);
    for(let i=0;i<olives.count;i++){
      const row=Math.floor(i/13),j=i%13,side=j%2===0?-1:1;
      const x=side*(5.8+j*.89+Math.sin(row*.7)*2)+betweenPlace(rng),z=-15-row*2.15+(rng()-.5)*.9;
      const y=landHeight(x,z),r=.71+rng()*.59,angle=rng()*tau;
      dummy.position.set(x,y+.89,z);dummy.scale.set(r*1.34,r*.91,r*1.32);dummy.rotation.set(0,angle,0);
      dummy.updateMatrix();olives.setMatrixAt(i,dummy.matrix);
      green.setHSL(.17+rng()*.16,.14+rng()*.13,.58+rng()*.18);olives.setColorAt(i,green);
      shade.push([x,z,r*1.14]);
      dummy.position.y=y+.67;dummy.scale.set(r,.89,r);dummy.rotation.set(0,angle,(rng()-.5)*.25);
      dummy.updateMatrix();trunks.setMatrixAt(i,dummy.matrix);
    }
    olives.computeBoundingSphere();trunks.computeBoundingSphere();scene.add(olives,trunks);
    this.shadows=[olives,trunks];
    this.olives=olives;this.trunks=trunks;
    this.grass=plantGrass(scene,this.grassClock);
    const near=(x,z)=>Math.abs(x)<=54&&Math.abs(z+27)<=54;
    const groundHeight=(x,z)=>{
      const [size,ticks,middle]=near(x,z)?[108,150,-27]:[530,171,-139];
      const step=size/ticks,u=(x+size/2)/step,v=(z-middle+size/2)/step;
      const ix=Math.floor(u),iz=Math.floor(v),sx=u-ix,sz=v-iz;
      const wx=ix*step-size/2,wz=iz*step+middle-size/2;
      const h=landHeight(wx,wz),ex=landHeight(wx+step,wz),ez=landHeight(wx,wz+step);
      const result=sx+sz<=1?h+(ex-h)*sx+(ez-h)*sz:
        landHeight(wx+step,wz+step)*(sx+sz-1)+ex*(1-sz)+ez*(1-sx);
      return result-(near(x,z)?.009:.045);
    };
    this.distantGrass=distantGrass(scene,groundHeight);
    this.meadow=new Meadow(scene,groundHeight,(x,z)=>{
      if(Math.abs(x)<4.35&&z>-2.77&&z<3.80)return true;
      const t=(3.3-z)/68;
      return t>=0&&t<=1&&Math.abs(x-roadLine(t)[0])<.69;
    },this.grassClock);
    groundShade(nearGround,shade);groundShade(farGround,shade);
  }
  setQuality(tier){
    this.meadow.quality(tier);
    this.vines.count=tier==='Low'||tier==='Mobile'?600:780;
    const density=tier==='Mobile'?.42:tier==='Low'?.57:tier==='Medium'?.85:1;
    for(const {patch,total} of this.grass)patch.count=Math.ceil(total*density);
    for(const {patch,total} of this.distantGrass)patch.count=Math.ceil(total*(tier==='Mobile'?.25:tier==='Low'?.36:tier==='Medium'?.58:tier==='High'?.8:1));
    this.olives.count=this.trunks.count=tier==='Mobile'?91:116;
    for(const object of this.shadows)object.castShadow=tier==='Ultra'||tier==='4K';
  }
  surface(x,z){return Math.abs(x)<4.22&&z>-2.74&&z<3.67?0:landHeight(x,z);}
  update(time,_dt,sky,reduce,season,camera,exploring){
    this.meadow.update(camera,exploring);
    this.grassClock.value=reduce?0:time;
    const night=ease(1.18,1.9,sky), tint=season>0 ? .20+.20*Math.sin(season*tau-1) :0;
    this.vines.material.color.copy(this.seasonGreen).lerp(this.seasonGold,tint);
    for(const {windows} of this.houses)
      for(const [i,window] of windows.entries())
        window.color.setRGB(.019+night*(i%3===1?.04:.37),.027+night*(i%3===1?.020:.15),.024+night*.042);
  }
}
