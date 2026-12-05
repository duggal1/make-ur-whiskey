import * as T from 'three/webgpu';
import { ball, box, lathe, pipe, put } from './forge.js';
import { kernels } from './toolshed.js';
import { clamp, decay, lerp } from './math.js';

export function maltings(forge){
  return forge.asset('Floor maltings and kiln',g=>{
    const iron=forge.materials.get('iron'),oak=forge.materials.get('oak'),steel=forge.materials.get('steel');
    const limestone=new T.MeshStandardMaterial({color:0x82796e,roughness:.89});
    const tin=new T.MeshStandardMaterial({color:0x534d46,metalness:.75,roughness:.60});
    const water=new T.MeshPhysicalMaterial({color:0x8b7350,roughness:.23,clearcoat:.86});
    const steep=put(g,new T.Group(),-.085,0,-.027);
    put(steep,lathe([[0,0],[.111,0],[.124,.011],[.130,.139],[.134,.145],[.128,.150],[.121,.139],[.113,.018],[0,.018]],steel));
    const surface=put(steep,ball(.118,water,1,.013,1),0,.087);
    const valve=put(steep,pipe([[0,.029,.109],[0,.031,.149],[0,.045,.174]],.010,iron));
    const spout=put(steep,new T.Group(),0,.043,.159);
    put(spout,box(.048,.010,.011,steel,.003));
    const tray=put(g,box(.345,.031,.335,limestone,.012),.244,.017,.022);
    const bed=put(g,kernels('barley',320,.125),.242,.037,.013);
    bed.scale.set(1.06,.72,1.21);
    const rake=put(g,new T.Group(),.227,.054,.077);
    put(rake,box(.112,.023,.034,oak,.004));
    put(rake,pipe([[0,0,.012],[0,.018,.110],[0,.049,.214]],.008,oak));
    const kiln=put(g,new T.Group(),.575,0,-.08);
    put(kiln,box(.248,.261,.230,limestone,.016),0,.129,.003);
    put(kiln,box(.193,.127,.012,iron,.009),0,.123,.126);
    const door=put(kiln,new T.Group(),-.10,.122,.138);
    put(door,box(.198,.126,.021,tin,.007),.098);
    put(door,box(.039,.013,.032,steel,.004),.175,0,.017);
    const embers=new T.MeshStandardMaterial({color:0x55220f,emissive:0xf05f26,emissiveIntensity:.2,roughness:.92});
    for(let i=0;i<14;i++){
      put(kiln,ball(.009,embers,1.7,.69,.81),(i%7-3)*.023,.075+Math.floor(i/7)*.013,.145);
    }
    put(kiln,lathe([[.031,.238],[.032,.254],[.026,.315],[.027,.355],[.032,.357],[.031,.361]],iron),-.054,0,-.031);
    Object.assign(g.userData,{steep,surface,valve,spout,tray,bed,rake,kiln,door,embers});
  });
}
export function animateMalting(asset,b,held,dt,time,active){
  if(!active)return;
  const {surface,spout,bed,rake,door,embers}=asset.userData;
  const steep=b.phase===0 ? Math.sin(b.work*Math.PI*2.75)**2:0;
  surface.position.y=lerp(.032,.129,steep);
  surface.scale.y=.012+Math.sin(time*13)*.003*steep;
  spout.rotation.z+=((held==='steep'?b.work*Math.PI*2:0)-spout.rotation.z)*decay(9,dt);
  const even=b.phase===1?b.work:b.phase>1?1:0;
  bed.scale.set(.52+even*.55,.95-even*.61, .55+even*.61);
  bed.material.color.setRGB(.51+even*.12,.34+even*.11,.14+even*.04);
  const rakeActive=held==='spread'||held==='turn';
  rake.position.x+=((rakeActive?.244+Math.sin(b.work*16)*.107:.228)-rake.position.x)*decay(12,dt);
  rake.position.y+=( (rakeActive?.085:.046)-rake.position.y)*decay(12,dt);
  const heat=held==='kiln' ? clamp(b.work+.12) : 0;
  door.rotation.y+=((-heat*.62)-door.rotation.y)*decay(8,dt);
  embers.emissiveIntensity=.15+heat*(1.9+.35*Math.sin(time*17)+b.peat);
}
