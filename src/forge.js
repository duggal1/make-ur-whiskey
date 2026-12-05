import * as T from 'three/webgpu';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { random } from './math.js';
import { paintedTexture } from './materials.js';

export const tabletop = .75;
export const profiles = {
  rocks:{height:.092, outer:[[.034,0],[.039,.004],[.042,.033],[.044,.078],[.045,.092]], inner:[[.001,.011],[.034,.013],[.038,.035],[.040,.076],[.0415,.092]]},
  bottle:{height:.286,outer:[[.034,0],[.039,.008],[.039,.173],[.037,.195],[.026,.216],[.014,.232],[.012,.268],[.015,.276],[.015,.286]],inner:[[.001,.013],[.0359,.015],[.0369,.174],[.033,.193],[.023,.215],[.009,.232],[.009,.286]]},
  glencairn:{height:.119,outer:[[.026,0],[.029,.004],[.028,.01],[.012,.017],[.011,.029],[.031,.045],[.035,.066],[.029,.096],[.023,.119]],inner:[[.001,.029],[.023,.041],[.032,.064],[.026,.097],[.021,.119]]},
  jar:{height:.164,outer:[[.022,0],[.025,.005],[.024,.151],[.027,.159],[.027,.164]],inner:[[.001,.009],[.021,.01],[.021,.157],[.024,.164]]}
};
const mat=(color,roughness=.74,metalness=0)=>new T.MeshStandardMaterial({color,roughness,metalness});
export const put=(parent,object,x=0,y=0,z=0)=>{
  object.position.set(x,y,z);
  parent.add(object);
  return object;
};
export function mesh(geometry,material,shadow=true) {
  const item=new T.Mesh(geometry,material);
  item.castShadow=item.receiveShadow=shadow;
  return item;
}
export function box(w,h,d,material,bevel=.002) {
  return mesh(new RoundedBoxGeometry(w,h,d,2,Math.min(bevel,w*.24,h*.24,d*.24)),material);
}
export function profileGeometry(points, smooth=true) {
  const vectors=points.map(([r,y])=>new T.Vector2(r,y));
  if(!smooth) return new T.LatheGeometry(vectors,144);
  const curve=new T.SplineCurve(vectors);
  const samples=curve.getPoints(Math.max(64,points.length*6));
  for(const point of samples) point.x=Math.max(0,point.x);
  return new T.LatheGeometry(samples,144);
}
export function lathe(points,material,smooth=true){return mesh(profileGeometry(points,smooth),material);}
export function pipe(points,radius,material,segments=56) {
  const path=new T.CatmullRomCurve3(points.map(p=>new T.Vector3(...p)));
  return mesh(new T.TubeGeometry(path,segments,radius,12,false),material);
}
export function ball(r,material,sx=1,sy=1,sz=1) {
  const item=mesh(new T.SphereGeometry(r,24,14),material);
  item.scale.set(sx,sy,sz);
  return item;
}
export class AssetForge {
  constructor(materials){this.materials=materials;this.registry=new Map();}
  asset(name,builder){const asset=new T.Group();asset.name=name;builder(asset);this.registry.set(name,asset);return asset;}
  async export(name) {
    const original=this.registry.get(name);
    if(!original) throw new Error('Unknown asset: '+name);
    const copy=object=>{
      let result;
      const material=object.material?.isNodeMaterial ? object.userData.exportMaterial ?? mat(0xc6af85) : object.material;
      if(object.isInstancedMesh){
        result=new T.InstancedMesh(object.geometry,material,object.count);
        result.instanceMatrix.copy(object.instanceMatrix);
        if(object.instanceColor)result.instanceColor=object.instanceColor.clone();
      }else if(object.isMesh)result=new T.Mesh(object.geometry,material);
      else result=new T.Group();
      result.name=object.name;
      result.position.copy(object.position);
      result.quaternion.copy(object.quaternion);
      result.scale.copy(object.scale);
      for(const child of object.children)result.add(copy(child));
      return result;
    };
    const asset=copy(original);
    const { GLTFExporter }=await import('three/addons/exporters/GLTFExporter.js');
    return new GLTFExporter().parseAsync(asset,{binary:true,onlyVisible:false});
  }
  table() {
    return this.asset('Oak table',g=>{
      const oak=[0,1,2].map(v=>this.materials.get('oak',v));
      const end=this.materials.get('end'), dark=this.materials.get('iron'), rng=random(181);
      for(let i=0;i<5;i++){
        const depth=.198+(rng()-.5)*.008;
        const plank=box(2.17+(rng()-.5)*.012,.059,depth,[end,end,oak[i%3],oak[i%3],oak[(i+1)%3],oak[i%3]],.003);
        const pos=plank.geometry.getAttribute('position'), uv=plank.geometry.getAttribute('uv');
        for(let j=0;j<pos.count;j++){
          const x=pos.getX(j), z=pos.getZ(j);
          pos.setY(j,pos.getY(j)+Math.pow(z/depth,2)*.003+Math.sin(x*4+i)*.00048);
          uv.setXY(j,z/depth*.90+.5,x/2.17*.92+.5);
        }
        plank.geometry.computeVertexNormals();
        put(g,plank,0,tabletop-.030,i*.202-.40);
      }
      const wear=paintedTexture((ctx,s)=>{
        const seed=random(137);
        for(let i=0;i<175;i++){
          const x=seed()*s,y=seed()*s,length=1+seed()**3*110,angle=(seed()-.5)*2.4;
          ctx.save();ctx.translate(x,y);ctx.rotate(angle);
          ctx.strokeStyle=i%3===0?'#c5905b30':'#170b052b';ctx.lineWidth=.6+seed()*1.6;
          ctx.beginPath();ctx.moveTo(0,0);ctx.lineTo(length*.71,seed()*2.7);ctx.lineTo(length,seed()*3.8);ctx.stroke();ctx.restore();
        }
        for(const [x,y,r] of [[.57,.38,83],[.73,.69,125],[.31,.54,58]]){
          ctx.save();ctx.translate(x*s,y*s);ctx.scale(1,1.63);
          for(let i=0;i<24;i++){
            ctx.beginPath();ctx.arc(0,0,r+(seed()-.5)*6,seed()*6.2,6.29);
            ctx.lineWidth=.7+3*seed();ctx.strokeStyle=i%2===0?'#4727110d':'#b37c4510';ctx.stroke();
          }
          ctx.restore();
        }
      },2048);
      const surface=mesh(new T.PlaneGeometry(2.17,.988),new T.MeshStandardMaterial({map:wear,transparent:true,depthWrite:false,roughness:.86}),false);
      surface.rotation.x=-Math.PI/2;put(g,surface,0,tabletop+.0013,0);
      for(const x of [-1.12,1.12]){
        put(g,box(.068,.060,1.014,[oak[1],oak[1],end,end,oak[1],oak[1]],.004),x,.72,0);
        for(let z=-.4;z<.42;z+=.20) put(g,ball(.008,end,1,.21,1),x,.751,z);
      }
      for(const x of [-.98,.98]) for(const z of [-.389,.389]){
        const leg=put(g,box(.092,.686,.088,oak[1],.004),x,.344,z);
        leg.rotation.z=x*.018;leg.rotation.x=z*.031;
      }
      for(const z of [-.427,.427]) {
        put(g,box(2.05,.127,.034,oak[1],.004),0,.648,z);
        for(const x of [-.91,.92]){
          put(g,box(.043,.133,.005,dark,.001),x,.658,z*1.048);
          for(const y of [.628,.693]) put(g,ball(.006,dark,1,1,.54),x,y,z*1.06);
        }
      }
    });
  }
  vessel(kind,material,name=kind) {
    const p=profiles[kind];
    return this.asset(name,g=>{
      const boundary=lathe([[0,0],...p.outer,[0,p.height]],material,false);
      boundary.castShadow=false;
      boundary.userData.exportMaterial=new T.MeshPhysicalMaterial({color:0xffffff,roughness:.055,transmission:1,ior:1.5,thickness:.004});
      put(g,boundary);
      if (kind==='bottle') {
        const lip=lathe([[.012,.265],[.016,.267],[.016,.274],[.014,.277]],boundary.userData.exportMaterial,false);
        put(g,lip);
      }
    });
  }
  ledger() {
    return this.asset('Ledger',g=>{
      const leather=this.materials.get('leather'), paper=this.materials.get('paper');
      put(g,box(.212,.012,.271,leather,.003),0,.006);
      put(g,box(.203,.018,.259,paper,.003),0,.018);
      const ink = paintedTexture((ctx,s)=>{
        ctx.fillStyle='#d3bb94';ctx.fillRect(0,0,s,s);
        ctx.strokeStyle='#9d8062';ctx.lineWidth=1.5;
        for(let y=201;y<920;y+=44){ctx.beginPath();ctx.moveTo(88,y);ctx.lineTo(928,y);ctx.stroke();}
        ctx.fillStyle='#463422';ctx.textAlign='center';ctx.font='64px Georgia';ctx.fillText('Distiller’s Ledger',s/2,146);
        ctx.font='italic 38px Georgia';ctx.fillText('Oak County',s/2,246);
        ctx.fillText('Corn · Rye · Malt',s/2,423);
      });
      const page=new T.MeshStandardMaterial({map:ink,roughness:.93});
      const top=mesh(new T.PlaneGeometry(.20,.257),page);
      top.rotation.x=-Math.PI/2;put(g,top,0,.028);
      put(g,box(.012,.026,.265,leather,.004),-.101,.017);
    });
  }
  lantern() {
    return this.asset('Oil lantern',g=>{
      const iron=this.materials.get('iron'), brass=this.materials.get('brass');
      const light=new T.MeshStandardMaterial({color:0xd59243,emissive:0xff9632,emissiveIntensity:2.8,roughness:.7});
      put(g,lathe([[0,0],[.051,0],[.056,.007],[.053,.023],[.044,.033],[.034,.05],[.028,.058],[0,.058]],iron));
      put(g,lathe([[.033,.059],[.039,.08],[.034,.146],[.023,.185]],new T.MeshPhysicalMaterial({color:0xe9c692,roughness:.14,transparent:true,opacity:.33,depthWrite:false,ior:1.48,side:T.DoubleSide})));
      put(g,lathe([[.023,.164],[.035,.171],[.036,.186],[.027,.193],[.027,.205],[.018,.212]],iron));
      put(g,ball(.010,light,.55,2.1,.65),0,.083,0);
      for(const x of [-1,1]) put(g,pipe([[x*.042,.025,0],[x*.057,.078,0],[x*.053,.165,0],[x*.028,.19,0]],.004,iron));
      put(g,pipe([[-.026,.195,0],[-.038,.233,0],[0,.252,0],[.038,.233,0],[.026,.195,0]],.0026,brass));
    });
  }
}
