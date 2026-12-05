import { bakeMaterial } from './material-bake.js';

self.onmessage=({data:{key,name,variant,size}})=>{
  const maps=bakeMaterial(name,variant,size);
  self.postMessage({key,...maps},[maps.color.buffer,maps.normal.buffer,maps.surface.buffer]);
};
