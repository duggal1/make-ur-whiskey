import * as T from 'three/webgpu';
import { cameraPosition, modelWorldMatrixInverse, modelWorldMatrix, positionLocal, texture, uniform, vec4, wgslFn } from 'three/tsl';
import { profiles } from './forge.js';

const f = x => Number(x).toFixed(6);
const radius = (name, points) => /* wgsl */ `
fn ${name}(y:f32)->f32 {
 ${points.slice(1).map(([r,y],i)=>`if(y<=${f(y)}){return mix(${f(points[i][0])},${f(r)},clamp((y-${f(points[i][1])})/${f(y-points[i][1])},0.,1.));}`).join('\n')}
 return ${f(points.at(-1)[0])};
}`;
function shader(profile) {
  return /* wgsl */ `
fn vesselRay(pos:vec3f, eye:vec3f, basis:mat4x4f, sky:texture_2d<f32>, waves:texture_2d<f32>, fill:vec4f, ice:vec4f, tint:vec3f, motion:vec4f, time:f32)->vec3f {
 var d=normalize(pos-eye);
 var p=pos-d*.0012;
 var light=vec3f(0.);
 var gain=vec3f(1.);
 var medium=0;
 for(var bounce=0;bounce<7;bounce++){
  var traveled=0.;
  var crossed=false;
  var next=medium;
  for(var step=0;step<30;step++){
   let rayPos=p+d*traveled;
   let distances=boundaries(rayPos,fill,ice,waves,motion);
   next=phase(distances);
   if(next!=medium){crossed=true;break;}
   let wall=min(abs(distances.x),abs(distances.y));
   let contents=select(.3,min(abs(distances.z),abs(distances.w)),distances.y<0.);
   traveled+=clamp(min(wall,contents)*.78,.00019,.12);
   if(traveled>.61){break;}
  }
  if(medium==2){
   let nearIce=exp(-abs(p.x-ice.x)*95.)*smoothstep(.002,.031,ice.y-p.y)*motion.z;
   d=normalize(d+vec3f(.05,0,.052)*sin(p.y*912.+time*.83)*nearIce);
   gain*=exp(-tint*traveled);
  }
  if(medium==1){gain*=exp(-vec3f(.72,.39,.55)*traveled);}
  if(medium==3){
   let frost=exp(-dot((p-ice.xyz)*37.,(p-ice.xyz)*37.));
   let scratch=abs(sin((p.x-ice.x)*268.+(p.y-ice.y)*507.+sin(p.z*199.)*.40));
   let fracture=exp(-scratch*12.)*smoothstep(.018,.05,motion.y)*min(.15,traveled*5.);
   gain*=exp(-vec3f(.7,.39,.23)*traveled*2.);
   light+=gain*vec3f(.59,.66,.69)*fracture;
   light+=gain*vec3f(.53,.64,.69)*frost*min(.15,traveled*4.);
  }
  p+=d*traveled;
  if(!crossed){break;}
  let boundary=select(0,1,(medium!=0&&next!=0)||((medium==1||next==1)&&boundaries(p,fill,ice,waves,motion).y<.001&&boundaries(p,fill,ice,waves,motion).x<-.001));
  let index=select(select(boundary,2,(medium==2&&next==0)||(medium==0&&next==2)),3,medium==3||next==3);
  let actual=select(index,2,(medium==2||next==2)&&(medium==0||next==0)&&abs(boundaries(p,fill,ice,waves,motion).z)<.0015);
  let e=.00035;
  var n=normalize(vec3f(
   boundaries(p+vec3f(e,0,0),fill,ice,waves,motion)[actual]-boundaries(p-vec3f(e,0,0),fill,ice,waves,motion)[actual],
   boundaries(p+vec3f(0,e,0),fill,ice,waves,motion)[actual]-boundaries(p-vec3f(0,e,0),fill,ice,waves,motion)[actual],
   boundaries(p+vec3f(0,0,e),fill,ice,waves,motion)[actual]-boundaries(p-vec3f(0,0,e),fill,ice,waves,motion)[actual]));
  if(dot(n,d)>0.){n=-n;}
  if(index<2){
   let wear=sin(p.y*1660.+sin(p.z*790.))*sin(p.x*763.);
   let az=atan2(p.z,p.x);
   let finger=sin(length(vec2f((az-1.3)*.50,(p.y-.052)*19.))*266.)*exp(-pow((az-1.3)*3.,2.)-pow((p.y-.052)*68.,2.));
   let drips=pow(max(0.,cos(az*47.+sin(floor(az*4.))*2.)),30.)*smoothstep(.024,.056,p.y)*(.6+.4*sin(p.y*137.+time*.32));
   let marks=wear*.002+finger*.004+drips*.028*(min(1.,abs(motion.w*5.))+motion.z);
   n=normalize(n+vec3f(1.,.36,1.)*marks);
  }
  let n1=ior(medium);
  let n2=ior(next);
  let cosTheta=clamp(-dot(d,n),0.,1.);
  let f0=pow((n1-n2)/(n1+n2),2.);
  let reflectance=f0+(1.-f0)*pow(1.-cosTheta,5.);
  let reflected=reflect(d,n);
  let bent=refract(d,n,n1/n2);
  if(dot(bent,bent)<.1){d=reflected;p+=n*.0006;}
  else{
   light+=gain*reflectance*surround(p,reflected,basis,sky);
   gain*=1.-reflectance;
   d=bent;
   p-=n*.0006;
   medium=next;
  }
 }
 return light+gain*surround(p,d,basis,sky);
}
${radius('outerRadius',profile.outer)}
${radius('innerRadius',profile.inner)}
fn ior(phase:i32)->f32 {
 switch phase { case 1:{return 1.50;} case 2:{return 1.355;} case 3:{return 1.31;} default:{return 1.;} }
}
fn boundaries(p:vec3f,fill:vec4f,ice:vec4f,waves:texture_2d<f32>,motion:vec4f)->vec4f {
 let a=atan2(p.z,p.x);
 let r=length(p.xz);
 let flutes=${profile===profiles.rocks ? '.00026*cos(a*28.)*(1.-smoothstep(.025,.085,p.y))' : '.00016*sin(a*3.+p.y*9.)'};
 let outer=max(r-outerRadius(p.y)+flutes,max(-p.y,p.y-${f(profile.height)}));
 let inner=max(r-innerRadius(p.y),${f(profile.inner[0][1])}-p.y);
 let wavePos=vec2i(clamp((p.xz/.087+.5)*32.,vec2f(0.),vec2f(31.)));
 var wave=0.;
 if(motion.x>0. && abs(p.y-fill.w)<.012){wave=textureLoad(waves,wavePos,0).r;}
 let liquid=dot(p,fill.xyz)-fill.w-.0011*exp(-abs(inner)*770.)-wave;
 let turn=.24+ice.y*2.;
 let relative=p-ice.xyz;
 let local=vec3f(relative.x*cos(turn)-relative.z*sin(turn),relative.y+relative.x*.14,relative.z*cos(turn)+relative.x*sin(turn));
 let q=abs(local)-vec3f(.022*ice.w);
 let cube=length(max(q,vec3f(0.)))+min(max(q.x,max(q.y,q.z)),0.)-.003*ice.w;
 return vec4f(outer,inner,liquid,select(1.,cube,ice.w>0.));
}
fn phase(v:vec4f)->i32{
 if(v.w<0.){return 3;}
 if(v.x>0.){return 0;}
 if(v.y>0.){return 1;}
 return select(0,2,v.z<0.);
}
fn surround(p:vec3f,d:vec3f,basis:mat4x4f,sky:texture_2d<f32>)->vec3f {
 let dir=normalize((basis*vec4f(d,0.)).xyz);
 let pos=(basis*vec4f(p,1.)).xyz;
 let uv=vec2f(fract(atan2(dir.z,dir.x)*.15915494+.5),clamp(asin(dir.y)*.31830989+.5,0.,.9999));
 let dims=vec2i(textureDimensions(sky));
 let px=vec2i(uv*vec2f(dims));
 let rgb=textureLoad(sky,clamp(px,vec2i(0),dims-vec2i(1)),0).rgb;
 // These nearby planes stand in for off-screen porch geometry during secondary rays.
 let range=(.7509-pos.y)/min(-.0001,dir.y);
 let floor=pos+dir*range;
 let grain=.72+.13*sin(floor.z*490.+sin(floor.x*39.)*1.4)+.08*sin(floor.z*107.+floor.x*4.);
 let plank=vec3f(.28,.135,.055)*grain*(.34+min(1.,rgb.r*2.4));
 let oak=select(rgb,plank,dir.y<-.03&&range>0.&&abs(floor.z)<.505);
 let foliage=mix(oak,vec3f(.083,.085,.026)*(rgb.r+.08)*3.,(1.-smoothstep(.025,.135,dir.y))*smoothstep(-.22,.03,dir.y)*step(dir.z,0.));
 let porch=pow(max(0.,dot(dir,normalize(vec3f(-.77,.35,.38)))),31.);
 let rim=pow(max(0.,dot(dir,normalize(vec3f(.59,.42,-.68)))),57.);
 return foliage+vec3f(1.65,1.13,.71)*porch+vec3f(1.1,.83,.56)*rim;
}`;
}
export function vesselOptics(kind, sky, waves) {
  const material=new T.MeshBasicNodeMaterial();
  const fill=uniform(new T.Vector4(0,1,0,kind==='rocks'?.057:0));
  const ice=uniform(new T.Vector4(.005,.035,0,kind==='rocks'?1:0));
  const tint=uniform(new T.Vector3(3.8,24.5,58));
  const time=uniform(0), disturbance=uniform(new T.Vector4());
  const trace=wgslFn(shader(profiles[kind]));
  material.colorNode=trace({
    pos:positionLocal,eye:modelWorldMatrixInverse.mul(vec4(cameraPosition,1)).xyz,
    basis:modelWorldMatrix,sky:texture(sky),waves:texture(waves),fill,ice,tint,motion:disturbance,time
  });
  const fallback=new T.MeshPhysicalMaterial({color:0xfff9eb,transparent:true,opacity:.23,depthWrite:false,roughness:.08,clearcoat:.76,ior:1.5});
  return {material,fallback,fill,ice,tint,time,disturbance};
}
