import * as T from 'three/webgpu';
import { pass,renderOutput,smoothstep,uniform,vec4 } from 'three/tsl';
import { clamp,decay,lerp } from './math.js';

export const mobileDevice=matchMedia('(pointer: coarse)').matches ||
  /iPhone|iPad|iPod/.test(navigator.userAgent)||(navigator.maxTouchPoints>1&&/Macintosh/.test(navigator.userAgent));
const pixels={Mobile:740_000,Low:850_000,Medium:1_510_000,High:2_550_000,Ultra:4_150_000};
const minimum={Mobile:330_000,Low:360_000,Medium:480_000,High:600_000,Ultra:760_000};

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
  let quality=defaultTier,ratio=1,floor=1,ceiling=1,average=0,interval=0,target=60;
  let lastFrame=0,nextFrame=0,sampleTime=0,samples=0,measured=0,lastTick=0,fastDisplay=false;
  const effectiveTarget=()=>target===120&&!fastDisplay?60:target;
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
      floor=Math.min(ceiling,Math.sqrt(minimum[quality]/(width*height)));
      ratio=ceiling;applySize();dirty=false;
    }
    return true;
  }
  return {
    renderer,focus,display,extended,ensureSize,mobile:mobileDevice,
    get quality(){return quality;},
    setQuality(tier){
      const next=Object.hasOwn(pixels,tier)?tier:defaultTier;
      if(next===quality&&!dirty)return;
      quality=next;dirty=true;interval=0;average=0;
    },
    resetPacing(){nextFrame=0;lastFrame=0;lastTick=0;average=0;interval=0;sampleTime=0;samples=0;},
    setFPS(value){target=['30','60','120'].includes(String(value))?Number(value):60;this.resetPacing();measured=0;},
    frame(now){
      if(document.hidden){nextFrame=0;lastFrame=0;lastTick=0;return null;}
      const tickGap=lastTick?now-lastTick:Infinity;lastTick=now;
      if(tickGap>=5&&tickGap<12)fastDisplay=true;
      const budget=1000/effectiveTarget();
      if(nextFrame&&now+1.2<nextFrame)return null;
      const elapsed=lastFrame?now-lastFrame:budget;
      if(elapsed>500){average=0;interval=0;sampleTime=0;samples=0;}
      else if(lastFrame){sampleTime+=elapsed;samples++;if(sampleTime>=1000){measured=samples*1000/sampleTime;sampleTime=0;samples=0;}}
      lastFrame=now;
      nextFrame=nextFrame&&now-nextFrame<budget?nextFrame+budget:now+budget;
      return {dt:clamp(elapsed/1000,.001,.085),elapsed:Math.min(elapsed,100)};
    },
    stats(){return {fps:measured,target:effectiveTarget(),quality,scale:ceiling?ratio/ceiling:1};},
    setHDR(enabled){hdr.value=Number(enabled&&extended&&display.matches);},
    render(dt,sky,gesture,elapsed){
      if(!ensureSize())return;
      const budget=1000/effectiveTarget();
      average=average?lerp(average,elapsed,.10):elapsed;interval+=dt;
      // Hysteresis avoids reallocating render targets every few frames.
      if(interval>=1.25){
        const factor=average>budget*1.48?.86:average>budget*1.18?.94:average<budget*1.04?1.04:1;
        const next=clamp(ratio*factor,floor,ceiling);
        if(Math.abs(next-ratio)>.025){ratio=next;applySize();}
        interval=0;
      }
      const exposure=sky<1?lerp(1.08,1.18,sky):lerp(1.18,1.64,(sky-1)**.75);
      renderer.toneMappingExposure=lerp(renderer.toneMappingExposure,exposure*(1+gesture*.043),decay(1.3,dt));
      pipe.render();
    }
  };
}
