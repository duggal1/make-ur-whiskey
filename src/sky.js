import * as T from 'three/webgpu';
import { equirectUV, normalWorldGeometry, texture } from 'three/tsl';
import { decay, ease, lerp, random } from './math.js';

const sunDirections=[new T.Vector3(-.61,.65,-.46),new T.Vector3(.64,.16,-.75),new T.Vector3(-.28,.44,-.86)];
const sunColors=['#fff4dc','#ffd4a4','#b9f0ff'].map(c=>new T.Color(c));
const fogColors=['#b8cdd1','#caab98','#163c55'].map(c=>new T.Color(c));
const sunPower=[2.29,2.13,.35], envPower=[.97,.72,.68], tau=Math.PI*2;
const fract=x=>x-Math.floor(x);
const hash=(x,y)=>fract(Math.sin(x*127.1+y*311.7)*43758.5453);
function noise(x,y){
  const a=Math.floor(x),b=Math.floor(y),u=ease(0,1,fract(x)),v=ease(0,1,fract(y));
  return lerp(lerp(hash(a,b),hash(a+1,b),u),lerp(hash(a,b+1),hash(a+1,b+1),u),v);
}
function makeStars(scene,mobile){
  const rng=random(70662),count=mobile?1740:2980;
  const canvas=document.createElement('canvas');canvas.width=canvas.height=32;
  const context=canvas.getContext('2d'),gradient=context.createRadialGradient(16,16,0,16,16,15);
  gradient.addColorStop(0,'#fff');gradient.addColorStop(.24,'#fffe');gradient.addColorStop(.49,'#fff5');gradient.addColorStop(1,'#fff0');
  context.fillStyle=gradient;context.fillRect(0,0,32,32);
  const map=new T.CanvasTexture(canvas);
  const material=new T.MeshBasicMaterial({map,transparent:true,depthWrite:false,blending:T.AdditiveBlending,fog:false,toneMapped:false});
  const mesh=new T.InstancedMesh(new T.PlaneGeometry(1,1),material,count);
  const object=new T.Object3D(), color=new T.Color();
  for(let i=0;i<count;i++){
    const a=rng()*tau, height=i<count*.66?.025+rng()*.92:
      Math.max(.047,.17+.125*Math.sin(a-1.05)+Math.sin(a*2.45)*.026+(rng()-.5)*.105);
    const r=Math.sqrt(1-height*height)*235;
    object.position.set(Math.cos(a)*r,height*235,Math.sin(a)*r);
    object.lookAt(0,0,0);
    const magnitude=rng(),radius=.22+magnitude**9*.66;
    object.scale.setScalar(radius);object.updateMatrix();mesh.setMatrixAt(i,object.matrix);
    color.setRGB(.63+magnitude*.62,.83+magnitude*.27,.98+magnitude*.39);
    color.multiplyScalar(.31+magnitude**6*.81);mesh.setColorAt(i,color);
  }
  mesh.frustumCulled=false;mesh.renderOrder=-10;scene.add(mesh);
  return mesh;
}
export class Sky {
  constructor(scene,renderer,mobile){
    this.scene=scene;this.position=0;this.last=-10;
    this.detailWidth=mobile?256:512;this.width=256;this.height=this.width/2;
    this.pixels=new Uint16Array(this.width*this.height*4);
    this.texture=new T.DataTexture(this.pixels,this.width,this.height,T.RGBAFormat,T.HalfFloatType);
    this.texture.mapping=T.EquirectangularReflectionMapping;
    this.texture.colorSpace=T.LinearSRGBColorSpace;
    this.texture.minFilter=this.texture.magFilter=T.LinearFilter;
    this.texture.wrapS=T.RepeatWrapping;
    scene.backgroundNode=texture(this.texture,equirectUV(normalWorldGeometry));
    scene.fog=new T.FogExp2(fogColors[0],.0058);
    this.renderer=renderer;
    this.sun=new T.DirectionalLight(0xffedcf,2.5);
    this.sun.castShadow=true;this.sun.shadow.mapSize.set(mobile?1024:2048,mobile?1024:2048);
    Object.assign(this.sun.shadow.camera,{left:-3.2,right:3.2,top:3.2,bottom:-3.2,near:.1,far:19});
    this.sun.shadow.bias=-.00011;this.sun.shadow.normalBias=.006;this.sun.shadow.radius=3;
    this.sun.target.position.set(0,.65,-.20);scene.add(this.sun,this.sun.target);
    this.bounce=new T.HemisphereLight(0xc9e8f4,0x9f8875,.70);scene.add(this.bounce);
    this.fill=new T.DirectionalLight(0xc5d9f4,.27);
    this.fill.position.set(1.7,2.6,3.9);scene.add(this.fill);
    this.lantern=new T.PointLight(0xffc391,2.4,4,2);
    this.lantern.position.set(-.28,.96,.13);scene.add(this.lantern);
    this.direction=new T.Vector3();
    this.rebuildAxes();
    this.stars=makeStars(scene,mobile);
    this.update(0,0,0,true);
  }
  rebuildAxes(){
    this.axes=Array.from({length:this.width},(_,x)=>{
      const u=(x+.5)/this.width,a=(u-.5)*tau;
      return [u,Math.cos(a),Math.sin(a)];
    });
  }
  enableEnvironment(time){
    if(this.pmrem)return;
    this.pmrem=new T.PMREMGenerator(this.renderer);
    this.width=this.detailWidth;this.height=this.width/2;
    this.pixels=new Uint16Array(this.width*this.height*4);
    this.texture.dispose();
    this.texture.image={data:this.pixels,width:this.width,height:this.height};
    this.rebuildAxes();
    this.update(0,time,this.position,true);
  }
  update(dt,time,target,force=false){
    this.position=force?target:lerp(this.position,target,decay(1.95,dt));
    const p=this.position,i=Math.min(1,Math.floor(p)),amount=p-i,night=ease(1.07,1.84,p);
    this.direction.copy(sunDirections[i]).lerp(sunDirections[i+1],amount).normalize();
    this.sun.position.copy(this.direction).multiplyScalar(8).add(this.sun.target.position);
    this.sun.color.copy(sunColors[i]).lerp(sunColors[i+1],amount);
    this.sun.intensity=lerp(sunPower[i],sunPower[i+1],amount);
    this.scene.fog.color.copy(fogColors[i]).lerp(fogColors[i+1],amount);
    this.scene.environmentIntensity=lerp(envPower[i],envPower[i+1],amount);
    this.bounce.intensity=lerp(.68,.32,night);
    this.fill.intensity=lerp(.26,.095,night);
    this.lantern.intensity=lerp(.026,1.83,night)*(1+.022*Math.sin(time*9)+.010*Math.sin(time*29));
    this.stars.visible=night>.17;
    this.stars.material.opacity=night*(.65+.035*Math.sin(time*.39));
    if(force || Math.abs(p-this.last)>.24 && time>this.nextBake){
      this.bake(night);
      this.last=p;
      this.nextBake=time+1.15;
    }
  }
  bake(night){
    const {width,height,pixels}=this,d=this.direction;
    const sunset=1-Math.abs(this.position-1),half=T.DataUtils.toHalfFloat;
    for(let y=0;y<height;y++){
      const h=Math.sin(((y+.5)/height-.5)*Math.PI),xz=Math.sqrt(1-h*h);
      const heightBand=Math.max(0,h), zenith=ease(0,.78,heightBand);
      const air=1/(heightBand+.18*Math.pow(3.885+Math.asin(heightBand)*57.296,-1.253));
      const horizon=Math.min(1,(1-Math.exp(-air*.047))*.98);
      for(let x=0;x<width;x++){
        const [u,cx,sz]=this.axes[x],rx=cx*xz,rz=sz*xz;
        const toward=rx*d.x+h*d.y+rz*d.z;
        const dawnGlow=Math.pow(Math.max(0,toward),10)*sunset*(1-night)*.18;
        const disc=ease(.99995,.999987,toward)*(1-night);
        const broad=Math.pow(Math.max(0,toward),48)*(1-night)*.13;
        const cloud=ease(.49,.74,
          noise(u*20+h*2,h*15)*.57+noise(u*54+h*4,h*36)*.29+noise(u*177,h*94)*.14
        ) * ease(.02,.155,h) * (1-ease(.37,.85,h)*.84);
        const nightBand=Math.exp(-((h-.29-Math.sin(u*tau-1.3)*.18)**2)*37);
        const haze=(noise(u*64,h*62)*.63+noise(u*141,h*103)*.37)*nightBand*(.2+.8*ease(.02,.17,h));
        const daylight=[
          lerp(.137,.051,zenith)+horizon*.28+dawnGlow+disc*9+broad,
          lerp(.315,.201,zenith)+horizon*.34+dawnGlow*.62+disc*6.6+broad*.76,
          lerp(.534,.427,zenith)+horizon*.36+dawnGlow*.40+disc*4.1+broad*.57
        ];
        daylight[0]+=sunset*.26*horizon;
        daylight[1]*=1-sunset*.22;daylight[2]*=1-sunset*.37;
        const moonH=.162,moonAngle=-1.35;
        const moonX=Math.cos(moonAngle)*Math.sqrt(1-moonH**2),moonZ=Math.sin(moonAngle)*Math.sqrt(1-moonH**2);
        const moonDot=rx*moonX+h*moonH+rz*moonZ;
        const moonAir=Math.pow(Math.max(0,moonDot),170)*.048;
        const phase=moonDot+rx*.0014-.00049;
        const moon=ease(.999858,.999922,moonDot)*(1-ease(.999904,.999972,phase))*2.3;
        const dusk=[
          lerp(.011,.002,zenith)+haze*.006+moonAir*.42+moon*.64,
          lerp(.093,.013,zenith)+haze*.037+moonAir*.78+moon*.88,
          lerp(.158,.049,zenith)+haze*.076+moonAir+moon
        ];
        const q=(y*width+x)*4;
        for(let k=0;k<3;k++){
          daylight[k]=lerp(daylight[k],.49+(.21-k*.045)*sunset+horizon*.16,cloud*.66);
          dusk[k]*=1-cloud*.30;
          const ground=[.075,.090,.058][k];
          const below=ease(0,.30,-h);
          pixels[q+k]=half(lerp(lerp(daylight[k],dusk[k],night),ground*(1-night*.76),below));
        }
        pixels[q+3]=half(1);
      }
    }
    this.texture.needsUpdate=true;
    if(this.pmrem){
      const old=this.env;
      this.env=this.pmrem.fromEquirectangular(this.texture);
      this.scene.environment=this.env.texture;old?.dispose();
    }
  }
}
