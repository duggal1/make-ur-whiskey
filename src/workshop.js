import * as T from 'three/webgpu';
import { box, put, tabletop } from './forge.js';
import { paintedTexture } from './materials.js';

export const workstations={
  1:{title:'Mill',x:-2.44,z:.63,width:1.49,center:.17,depth:.69},
  2:{title:'Mash',x:-2.38,z:-.98,width:1.54,center:.16,depth:.88},
  3:{title:'Yeast',x:-2.43,z:2.13,width:1.47,center:.21,depth:.71},
  4:{title:'Ferment',x:.05,z:-1.57,width:1.44,center:.24,depth:.90},
  5:{title:'Still',x:1.62,z:-1.60,width:1.60,center:.31,depth:.86},
  6:{title:'Casks',x:3.16,z:-.16,width:.52,center:-.21,depth:.43,sample:true},
  7:{title:'Bottle',x:2.28,z:1.44,width:1.51,center:.23,depth:.72},
  9:{title:'Maltings',x:-.67,z:2.11,width:1.66,center:.18,depth:.90}
};
export function bench(forge,station){
  const {title,width,center,depth,sample}=station;
  const oak=forge.materials.get('oak',1),pine=forge.materials.get('pine'),metal=forge.materials.get('iron');
  const group=forge.asset(title+' bench',g=>{
    const tabletopCenterZ=sample?.235:0;
    for(let i=0;i<3;i++){
      const plank=box(width,.064,depth/3-.0025,[pine,pine,oak,oak,oak,oak],.004);
      const positions=plank.geometry.attributes.position,uv=plank.geometry.attributes.uv;
      for(let j=0;j<uv.count;j++){
        uv.setXY(j,positions.getZ(j)/(depth/3)+.5,positions.getX(j)/width+.5);
      }
      put(g,plank,center,tabletop-.032,tabletopCenterZ+(i-1)*depth/3);
    }
    for(const x of [center-width*.43,center+width*.43]){
      for(const z of [-depth*.38,depth*.38])put(g,box(.066,.688,.065,pine,.004),x,.344,z+tabletopCenterZ);
      put(g,box(.055,.095,depth*.80,metal,.003),x,.67,tabletopCenterZ);
    }
    put(g,box(width*.91,.109,.034,pine,.004),center,.640,tabletopCenterZ+depth*.39);
    const board=paintedTexture((ctx,size)=>{
      ctx.fillStyle='#514234';ctx.fillRect(0,0,size,size);
      ctx.fillStyle='#dcc5a3';ctx.font='500 106px Georgia';ctx.textAlign='center';
      ctx.fillText(title,256,287,392);
    },512);
    const plate=new T.Mesh(new T.PlaneGeometry(.198,.065),new T.MeshStandardMaterial({map:board,roughness:.88}));
    put(g,plate,center,.642,tabletopCenterZ+depth*.39+.018);
  });
  return group;
}
