import * as T from 'three/webgpu';
import { random } from './math.js';
import { bakeMaterial } from './material-bake.js';

function canvasTexture(size,draw) {
  const canvas=document.createElement('canvas');
  canvas.width=canvas.height=size;
  draw(canvas.getContext('2d'),size);
  return canvas;
}
function texture(canvas,aniso,color=false) {
  const result=new T.CanvasTexture(canvas);
  result.wrapS=result.wrapT=T.RepeatWrapping;
  result.anisotropy=aniso;
  if(color)result.colorSpace=T.SRGBColorSpace;
  return result;
}
function canvasFrom(pixels,size){
  return canvasTexture(size,ctx=>ctx.putImageData(new ImageData(pixels,size,size),0,0));
}
function idle(task){
  if(typeof requestIdleCallback==='function')requestIdleCallback(task,{timeout:1400});
  else setTimeout(task,32);
}
export class Materials {
  constructor(anisotropy,mobile) {
    this.anisotropy=anisotropy;
    this.mobile=mobile;
    this.cache=new Map();
    this.pending=new Map();
    this.finished=new Set();
    this.queued=new Set();
    this.hires=false;
    this.started=false;
    this.active=null;
  }
  start(){
    if(this.started)return;
    this.started=true;
    if(typeof Worker==='function'){
      try{
        this.worker=new Worker(new URL('./material-worker.js',import.meta.url),{type:'module'});
        this.worker.onmessage=({data})=>idle(()=>this.install(data));
        this.worker.onerror=()=>{
          this.worker.terminate();
          this.worker=null;
          this.active=null;
          this.work();
        };
      }catch{}
    }
    this.work();
  }
  work(){
    if(!this.started||this.active)return;
    const next=this.pending.values().next().value;
    if(!next)return;
    this.active=next.key;
    if(this.worker)this.worker.postMessage(next);
    else idle(()=>{
      const draft=bakeMaterial(next.name,next.variant,Math.min(512,next.size));
      this.install({key:next.key,...draft});
    });
  }
  install({key,size,color,normal,surface}){
    const material=this.cache.get(key);
    for(const [target,pixels] of [[material.map,color],[material.normalMap,normal],[material.roughnessMap,surface]]){
      // Keep texture objects shared with cloned materials and retain their compiled shader variant.
      target.dispose();
      target.image=canvasFrom(pixels,size);
      target.needsUpdate=true;
    }
    this.finished.add(key);
    this.pending.delete(key);
    this.active=null;
    if(this.hires)this.upgrade(key,material);
    this.work();
  }
  detail(enabled){
    this.hires=enabled;
    for(const [key,material] of this.cache){
      if(!enabled&&material.userData.base){
        material.map.dispose();
        material.map=material.userData.base;
        material.needsUpdate=true;
        delete material.userData.base;
      }else if(enabled)this.upgrade(key,material);
    }
  }
  upgrade(key,material){
    if(!this.finished.has(key)||(!key.startsWith('oak')&&key!=='copper0')||this.queued.has(key)||material.userData.base)return;
    this.queued.add(key);
    idle(()=>{
      this.queued.delete(key);
      if(!this.hires||material.userData.base)return;
      const source=material.map,rng=random(213+key.charCodeAt(key.length-1));
      const canvas=canvasTexture(4096,(ctx,s)=>{
        ctx.drawImage(source.image,0,0,s,s);
        for(let j=0;j<54000;j++){
          const x=rng()*s,y=rng()*s,deep=rng();
          ctx.fillStyle=key==='copper0'
            ? deep>.52?'#dd9c7642':'#44291930'
            : deep>.57?'#eabf9344':'#42240d48';
          const length=(key==='copper0'?1.6:11)*rng()**2;
          ctx.fillRect(x,y,.6+rng()*1.3,.8+length);
        }
      });
      material.userData.base=source;
      material.map=texture(canvas,this.anisotropy,true);
      material.needsUpdate=true;
    });
  }
  get(name,variant=0) {
    const key=name+variant;
    if(this.cache.has(key))return this.cache.get(key);
    const metal=['copper','brass','iron','steel'].includes(name);
    const wood=['oak','end','pine'].includes(name);
    const textile=['burlap','linen','rope'].includes(name);
    const detail=['oak','copper','burlap','pine'].includes(name);
    const size=detail?(this.mobile?1024:2048):(this.mobile?512:1024);
    const draft=bakeMaterial(name,variant,128);
    const packed=texture(canvasFrom(draft.surface,draft.size),this.anisotropy);
    const material=new T.MeshPhysicalMaterial({
      map:texture(canvasFrom(draft.color,draft.size),this.anisotropy,true),
      normalMap:texture(canvasFrom(draft.normal,draft.size),this.anisotropy),
      roughnessMap:packed,aoMap:packed,metalness:metal?.94:0,
      roughness:name==='copper'?.49:metal?.58:wood?.65:name==='wax'?.54:.92,
      clearcoat:name==='oak'?.084:name==='wax'?.18:0,clearcoatRoughness:.64,
      anisotropy:metal?.22:0,sheen:textile?.35:0,sheenColor:0xbc9971,
      normalScale:new T.Vector2(.68,.68)
    });
    this.cache.set(key,material);
    this.pending.set(key,{key,name,variant,size});
    this.work();
    return material;
  }
}
export function paintedTexture(draw,size=1024){return texture(canvasTexture(size,draw),8,true);}
