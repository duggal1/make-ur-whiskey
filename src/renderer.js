import * as T from 'three/webgpu';
import { pass,renderOutput,smoothstep,uniform,vec4 } from 'three/tsl';
import { clamp,decay,lerp } from './math.js';

export const mobileDevice=matchMedia('(pointer: coarse)').matches ||
  /iPhone|iPad|iPod/.test(navigator.userAgent)||(navigator.maxTouchPoints>1&&/Macintosh/.test(navigator.userAgent));
const pixels={Mobile:820_000,Low:1_050_000,Medium:1_510_000};

async function extendedCanvas(adapter,display){
  if(!display.matches)return false;
  let device,context;
  try{
    device=await adapter.requestDevice();
    context=document.createElement('canvas').getContext('webgpu');
    if(!context)return false;
    device.pushErrorScope('validation');
    context.configure({device,format:'rgba16float',toneMapping:{mode:'extended'}});
    const error=await device.popErrorScope();
    const configuration=context.getConfiguration?.();
    return !error&&(!configuration||configuration.toneMapping?.mode==='extended');
  }catch{return false;}
  finally{context?.unconfigure();device?.destroy();}
}

export async function graphics(canvas,scene,camera){
  const adapter=await navigator.gpu?.requestAdapter({powerPreference:'high-performance'});
  if(!adapter)throw new Error('This browser could not start the 3D scene.');
  const display=matchMedia('(dynamic-range: high)'),extended=await extendedCanvas(adapter,display);
  const renderer=new T.WebGPURenderer({
    canvas,antialias:false,alpha:false,powerPreference:'high-performance',
    outputType:extended?T.HalfFloatType:undefined,outputBufferType:T.HalfFloatType
  });
  await renderer.init();
  if(!renderer.backend.isWebGPUBackend)throw new Error('This browser could not start the 3D scene.');
  renderer.shadowMap.enabled=true;
  renderer.shadowMap.type=T.PCFShadowMap;
  renderer.toneMapping=T.NeutralToneMapping;
  const pipe=new T.RenderPipeline(renderer),hdr=uniform(0);
  const beauty=pass(scene,camera,{type:T.HalfFloatType}).getTextureNode();
  const graded=renderOutput(beauty);
  const luma=beauty.rgb.dot(new T.Vector3(.2126,.7152,.0722));
  pipe.outputColorTransform=false;
  pipe.outputNode=vec4(graded.rgb.add(smoothstep(1.4,5,luma).mul(hdr).mul(.23)),1);
  const defaultTier=mobileDevice?'Mobile':'Medium',focus=uniform(.78);
  let quality=defaultTier,ratio=1,floor=1,ceiling=1,average=16.7,interval=0;
  let width=0,height=0,dpr=0,dirty=true;
  const surface=canvas.parentElement;
  const resized=()=>{dirty=true;};
  new ResizeObserver(resized).observe(surface);
  window.addEventListener('resize',resized);
  window.visualViewport?.addEventListener('resize',resized);
  document.addEventListener('fullscreenchange',resized);
  function applySize(){
    renderer.setPixelRatio(ratio);
    renderer.setSize(width,height,false);
    camera.aspect=width/height;
    camera.updateProjectionMatrix();
  }
  function ensureSize(){
    if(document.hidden)return false;
    if(dirty||dpr!==devicePixelRatio){
      const {width:w,height:h}=surface.getBoundingClientRect();
      if(w<48||h<48)return false;
      width=Math.floor(w);height=Math.floor(h);dpr=devicePixelRatio;
      ceiling=Math.min(dpr,Math.sqrt(pixels[quality]/(width*height)));
      floor=Math.min(ceiling,Math.sqrt((mobileDevice?390_000:590_000)/(width*height)));
      ratio=ceiling;applySize();dirty=false;
    }
    return true;
  }
  return {
    renderer,focus,display,extended,ensureSize,mobile:mobileDevice,
    get quality(){return quality;},
    setQuality(tier){quality=Object.hasOwn(pixels,tier)?tier:defaultTier;dirty=true;interval=0;average=16.7;},
    setHDR(enabled){hdr.value=Number(enabled&&extended&&display.matches);},
    render(dt,sky,gesture){
      if(!ensureSize())return;
      average=lerp(average,dt*1000,.12);interval+=dt;
      if(interval>=.48){
        const next=clamp(ratio*(average>24?.84:average>19?.94:average<16.3?1.035:1),floor,ceiling);
        if(Math.abs(next-ratio)>.016){ratio=next;applySize();}
        interval=0;
      }
      const exposure=sky<1?lerp(1.00,1.115,sky):lerp(1.115,1.59,(sky-1)**.75);
      renderer.toneMappingExposure=lerp(renderer.toneMappingExposure,exposure*(1+gesture*.043),decay(1.3,dt));
      pipe.render();
    }
  };
}
