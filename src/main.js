import * as T from 'three/webgpu';
import { graphics } from './renderer.js';
import { Sky } from './sky.js';
import { World } from './world.js';
import { Materials, paintedTexture } from './materials.js';
import { ball, box, lathe, put, tabletop } from './forge.js';
import { Toolshed } from './toolshed.js';
import { bench, workstations } from './workshop.js';
import { animateMalting, maltings } from './maltings.js';
import { Liquids } from './liquids.js';
import { Director } from './director.js';
import { clamp, decay, random } from './math.js';

function lightMark(caustic){
  return paintedTexture((ctx,size)=>{
    const grid=ctx.createImageData(size,size);
    for(let y=0;y<size;y++)for(let x=0;x<size;x++){
      const u=x/size*2-1,v=y/size*2-1,r=Math.hypot(u,v), i=(y*size+x)*4;
      const distortion=.07*Math.sin(u*16+v*5)+.035*Math.cos(v*34);
      grid.data[i]=255;grid.data[i+1]=caustic?172:255;grid.data[i+2]=caustic?60:255;
      grid.data[i+3]=(caustic?Math.exp(-((r+distortion-.47)**2)*88)*Math.max(0,.58+u*.70)*(.7+.3*Math.sin(u*24+v*6)):Math.exp(-r*r*14))*255;
    }
    ctx.putImageData(grid,0,0);
  },256);
}
function tableLight(scene,caustic){
  const material=new T.MeshBasicMaterial({transparent:true,depthWrite:false,map:lightMark(caustic),
    color:caustic?0xffffff:0x1a0b05,opacity:caustic?.68:.89,
    blending:caustic?T.AdditiveBlending:T.NormalBlending});
  const plane=put(scene,new T.Mesh(new T.PlaneGeometry(.23,.15),material),caustic?.168:.221,tabletop+(caustic?.0018:.0014),caustic?.054:.025);
  plane.rotation.set(-Math.PI/2,0,caustic?.35:0);
  return plane;
}
function microTexture(){
  const rng=random(773);
  return paintedTexture((ctx,s)=>{
    const glow=ctx.createRadialGradient(s*.44,s*.44,s*.06,s*.50,s*.50,s*.52);
    glow.addColorStop(0,'#e0c299');glow.addColorStop(.83,'#866d4e');glow.addColorStop(1,'#29221d');
    ctx.fillStyle=glow;ctx.fillRect(0,0,s,s);
    for(let i=0;i<79;i++){
      const x=rng()*s,y=rng()*s,r=7+rng()*28,a=rng()*6.28;
      ctx.save();ctx.translate(x,y);ctx.rotate(a);
      for(let j=0;j<(i%4===0?1:2);j++){
        ctx.beginPath();ctx.ellipse(j*r*.88,0,r*(j?.55:1),r*(j?.43:.72),0,0,6.2832);
        ctx.fillStyle='#a7895d63';ctx.fill();ctx.strokeStyle='#4a392b9e';ctx.lineWidth=2.8;ctx.stroke();
        ctx.beginPath();ctx.ellipse(r*.15+j*r*.85,r*.1,r*.14,r*.1,1,0,6.2832);
        ctx.fillStyle='#624e399f';ctx.fill();
      }
      ctx.restore();
    }
  },512);
}
export async function startScene(ui,model,audio,painted){
const canvas=document.querySelector('#view');
const scene=new T.Scene();
const camera=new T.PerspectiveCamera(39,1,.025,470);
function failure(error){
  console.error(error);
  const fatal=document.querySelector('#fatal');
  fatal.hidden=false;
  document.querySelector('#problem').textContent=error.message||'The WebGPU scene could not be started.';
  document.querySelector('#intro').hidden=true;
}
  const gpu=await graphics(canvas,scene,camera);
  performance.mark('cask:gpu-ready');
  const sky=new Sky(scene,gpu.renderer,gpu.mobile);
  performance.mark('cask:sky-ready');
  const materials=new Materials(gpu.renderer.getMaxAnisotropy(),gpu.mobile);
  const forge=new Toolshed(materials);
  scene.add(forge.table());
  const world=new World(scene,forge);
  performance.mark('cask:world-ready');
  const liquids=new Liquids(scene,forge,sky,gpu.renderer);
  const hero=liquids.vessel('glencairn',.221,tabletop,.012,'Tasting glass');
  const bottle=liquids.vessel('bottle',.396,tabletop,-.159);
  const cork=put(bottle.group,forge.cork(),0,.263,0);
  forge.label(bottle.group,{name:'Glenbrae No. 1',age:12,abv:46,notes:'Ex-bourbon oak',typeface:'Serif'});
  const shadow=tableLight(scene,false), caustic=tableLight(scene,true), bottleShadow=tableLight(scene,false);
  bottleShadow.material.opacity=.75;
  bottleShadow.scale.set(.77,.78,1);
  const journal=put(scene,forge.ledger(),-.137,tabletop,.163);
  journal.rotation.y=-.27;
  const lantern=put(scene,forge.lantern(),-.407,tabletop,-.185);
  lantern.rotation.y=.38;

  const dustSeed=random(939), dustPosition=Float32Array.from({length:720},()=>0);
  const dustGeometry=new T.BufferGeometry();
  dustGeometry.setAttribute('position',new T.BufferAttribute(dustPosition,3));
  const dust=new T.Points(dustGeometry,new T.PointsMaterial({color:0xe3cda3,opacity:.26,transparent:true,size:.004,depthWrite:false}));
  dust.frustumCulled=false;scene.add(dust);
  const dustPoints=Array.from({length:240},()=>[dustSeed()*3-1.5,dustSeed()*1.1+.74,dustSeed()*2.1-1.35,dustSeed()*6.28]);

  const director=new Director(camera,gpu.focus,(x,z)=>world.surface(x,z));
  const props=new Map(), focusPoint=new T.Vector3();
  let visibleStage=-2, runtime=0;
  let lastLabel='',glassTwist=0;
  const frameCenter=new T.Vector3();
  const pointers=new Map();
  function setQuality(tier){
    gpu.setQuality(tier);world.setQuality(gpu.quality);
    const lightweight=gpu.quality==='Low'||gpu.quality==='Mobile';
    sky.sun.shadow.autoUpdate=false;
    sky.sun.shadow.needsUpdate=true;
    const resolution=lightweight?768:gpu.quality==='Ultra'?2048:gpu.quality==='High'?1536:1024;
    if(sky.sun.shadow.mapSize.x!==resolution){
      sky.sun.shadow.map?.dispose();sky.sun.shadow.map=null;
      sky.sun.shadow.mapSize.set(resolution,resolution);
    }
  }
  function setting(key,value){
    if(key==='settingsVisible'){
      director.keys.clear();director.joystick.set(0,0);director.up=0;model.release();
      for(const id of pointers.keys())if(canvas.hasPointerCapture(id))canvas.releasePointerCapture(id);
      pointers.clear();canvas.classList.remove('is-grab');
      gpu.resetPacing();
    }
    if(key==='quality'&&rendered)setQuality(value);
    if(key==='hdr')gpu.setHDR(value);
    if(key==='fps')gpu.setFPS(value);
    if(key==='inspect')director.inspect(value);
    if(key==='tableOrbit')director.tastingOrbit(value);
  }
  function explore(enabled,overview){
    director.explore(enabled,overview);
    if(enabled)canvas.focus({preventScroll:true});
  }
  let rendered=false;
  setQuality(gpu.mobile?'Mobile':'Low');
  gpu.setHDR(ui.settings.hdr);
  gpu.setFPS(ui.settings.fps);
  if(ui.exploring)explore(true,true);
  if(ui.freePlaying&&!ui.exploring)director.tastingOrbit(true);

  function microscope(){
    return forge.asset('Yeast viewing lens',g=>{
      const iron=materials.get('iron'), brass=materials.get('brass');
      put(g,box(.14,.02,.16,iron,.005),0,.011);
      put(g,lathe([[0,0],[.03,0],[.034,.01],[.021,.026],[.019,.104],[.031,.113],[.029,.137],[.023,.141]],brass),0,.022);
      const lens=put(g,new T.Mesh(new T.CircleGeometry(.023,60),new T.MeshBasicMaterial({map:microTexture()})),0,.164);
      lens.rotation.x=-Math.PI/2;
      const disc=put(g,new T.Mesh(new T.CircleGeometry(.09,90),new T.MeshBasicMaterial({map:lens.material.map})),0,.205,-.012);
      disc.rotation.x=-.53;g.userData.disc=disc;
    });
  }
  function station(stage){
    if(props.has(stage))return props.get(stage);
    const spec=workstations[stage];
    const station=put(scene,new T.Group(),spec?.x??0,0,spec?.z??0);
    station.name=spec?spec.title+' station':stage===0?'Recipe ledger':'Tasting station';
    if(spec)station.add(bench(forge,spec));
    const installVessel=(kind,x,y,z,name)=>{
      const vessel=liquids.vessel(kind,x,y,z,name);
      station.add(vessel.group);return vessel;
    };
    switch(stage){
      case 9:station.userData.malt=put(station,maltings(forge),.08,tabletop);break;
      case 1:
        station.userData.grain=put(station,forge.grain(),.09,tabletop,-.018);
        station.userData.mill=put(station,forge.mill(),.38,tabletop,.036);break;
      case 2:
        station.userData.tun=put(station,forge.mash(),.26,tabletop,-.07);
        station.userData.tray=put(station,forge.sampling(),-.16,tabletop,.178);
        station.userData.wort=installVessel('jar',.53,tabletop,.174,'Wort sample');
        break;
      case 3:
        station.userData.scope=put(station,microscope(),.239,tabletop,.010);
        station.userData.jar=installVessel('jar',.391,tabletop,-.041,'Starter jar');
        station.userData.scope.userData.disc.visible=false;
        liquids.level(station.userData.jar,.047,0,0);break;
      case 4:{
        station.userData.vat=put(station,forge.vat(),.263,tabletop,-.050);
        station.userData.vat.userData.froth.visible=false;
        const jar=installVessel('jar',.478,tabletop,.231,'Hydrometer jar');
        const gauge=lathe([[0,0],[.004,.001],[.006,.016],[.004,.042],[.002,.044],[.002,.137],[0,.138]],new T.MeshPhysicalMaterial({color:0xe2d7b1,roughness:.21,clearcoat:1}));
        gauge.name='Hydrometer';put(jar.group,gauge,.003,.049,0);
        liquids.level(jar,.106,0,0);
        station.userData.jar=jar;break;
      }
      case 5:
        station.userData.still=put(station,forge.still('Copper wash still'),-.15,tabletop,-.14);
        station.userData.still.scale.setScalar(.85);
        station.userData.spirit=put(station,forge.still('Copper spirit still'),.377,tabletop,-.17);
        station.userData.spirit.scale.setScalar(.68);
        station.userData.safe=put(station,forge.spiritSafe(),.69,tabletop,.185);
        station.userData.still.userData.fire.visible=station.userData.spirit.userData.fire.visible=false;
        break;
      case 6:
        station.userData.barrel=put(station,forge.barrel(),.28,.005,-.11);
        station.userData.thief=put(station,forge.sampling(),-.186,tabletop,.07);
        station.userData.glencairn=installVessel('glencairn',-.13,tabletop,.235);
        station.userData.source=installVessel('bottle',-.24,tabletop,.02,'Cask filling vessel');station.userData.source.group.scale.setScalar(1.65);break;
      case 7:{
        station.userData.funnel=put(station,forge.sampling(),.46,tabletop,.116);
        const glass=installVessel('bottle',.289,tabletop,.052,'Bottling bottle');
        station.userData.glass=glass;
        station.userData.cork=put(glass.group,forge.cork(),0,.263,0);
        station.userData.cork.visible=false;
        station.userData.source=installVessel('bottle',.06,tabletop,.01,'Bottling source');station.userData.source.group.scale.setScalar(1.65);
        break;
      }
    }
    props.set(stage,station);
    liquids.low();
    return station;
  }
  function changeStage(stage){
    const current=station(stage);
    frameCenter.copy(current.position);
    director.setStation(frameCenter);
    director.dolly=0;director.pitch*=.4;director.yaw*=.4;
    visibleStage=stage;sky.sun.shadow.needsUpdate=true;
    const detailed=stage===8?[hero,bottle]:stage===7?[current.userData.glass]:[];
    liquids.low(detailed);
  }
  for(const stage of Object.keys(workstations).map(Number))station(stage);
  performance.mark('cask:workshop-ready');
  liquids.level(hero,.134,46,4);
  liquids.level(bottle,.54,46,4);
  const mouthOffset=new T.Vector3(), transferGoal=new T.Vector3(), transferRest=new T.Vector3(), transferTarget=new T.Vector3();
  function transferBottle(vessel,goal,rest,active,dt){
    const group=vessel.group;
    group.rotation.z+=((active?-1.72:0)-group.rotation.z)*decay(8,dt);
    group.rotation.y=0;
    mouthOffset.set(0,.286,0).multiply(group.scale).applyQuaternion(group.quaternion);
    transferGoal.copy(goal).sub(mouthOffset);
    group.position.lerp(active?transferGoal:rest,decay(8,dt));
    group.updateWorldMatrix(true,false);
    liquids.streamOrigin.set(0,.286,0).applyMatrix4(group.matrixWorld);
  }
  function updateProps(stage,b,dt,t){
    if(visibleStage!==stage)changeStage(stage);
    const props=station(stage).userData;
    focusPoint.set(.23,tabletop+.055,.018);
    let pour=0;
    switch(stage){
      case -1:break;
      case 0:focusPoint.copy(journal.position).add(new T.Vector3(0,.026,0));break;
      case 1:{
        if(model.held==='crank')props.mill.userData.rotor.rotation.x+=dt*9;
        const {scoop,weighed}=props.grain.userData;
        const picking=b.stage===0;
        const lifted=picking&&(b.phase>0||model.held==='lift');
        const target=picking&&b.phase===2?.005+.05*b.work:-.059;
        scoop.position.x+=(target-scoop.position.x)*decay(9,dt);
        scoop.position.y+=((lifted?.08+.055*b.work:.002)-scoop.position.y)*decay(10,dt);
        scoop.rotation.x=(model.held==='sort'?Math.sin(t*22)*.22:0)+(b.phase===2&&picking?b.work*.96:0);
        weighed.visible=b.mass>0;
        focusPoint.set(picking?.07:.32,.895,.025);break;
      }
      case 9:
        animateMalting(props.malt,b,model.held,dt,t,true);
        focusPoint.set(.31,.89,.035);
        break;
      case 2:{
        const tun=props.tun.userData;
        tun.needle.rotation.z=1.99-b.temperature*.042;
        if(model.held==='stir')tun.paddle.rotation.y+=dt*5;
        liquids.level(props.wort,b.phase===2?b.work*.088:b.phase>=3?.088:0,0,2,0,t);
        if(model.held==='drain'){
          liquids.splash(dt,t,b.work*.34,new T.Vector3(.476,.936,.16).add(frameCenter),
            new T.Vector3(.530,.801+.07*b.work,.174).add(frameCenter),false);
        }

        focusPoint.copy(props.tun.position).add(new T.Vector3(0,.24,.12));break;
      }
      case 3:{
        const lens=props.scope.userData.disc;lens.visible=model.held==='pitch';
        lens.scale.setScalar(.7+b.work*.3);
        props.jar.group.rotation.z=-b.work*.65;
        const gauge=props.jar.group.getObjectByName('Hydrometer');if(gauge)gauge.visible=false;
        liquids.level(props.jar,.047,0,0,0,t);focusPoint.set(.25,.916,0);break;
      }
      case 4:{
        const vat=props.vat.userData;
        vat.froth.scale.y=1+.009*Math.sin(t*11)*Math.sin(b.ferment*Math.PI);
        vat.froth.visible=b.phase>0&&b.ferment<1;
        liquids.level(props.jar,.147,Math.max(0,b.washABV),.34,Math.sin(t*3)*.016,t);
        const gauge=props.jar.group.getObjectByName('Hydrometer');
        gauge.position.y=.024+(b.fg-1)*.64+(model.held==='measure'?b.work*.046:0);
        focusPoint.set(.38,1.046,.08);break;
      }
      case 5:{
        const wash=b.phase===0, unit=wash?props.still:props.spirit,still=unit.userData;
        const running=b.phase===2||model.held==='washStill'||model.held==='spiritStill';
        props.still.userData.fire.visible=running&&wash;
        props.spirit.userData.fire.visible=running&&!wash;
        props.safe.userData.gate.rotation.x+=( (b.cutting?.73:-.42)-props.safe.userData.gate.rotation.x)*decay(11,dt);
        still.needle.rotation.z=1.6-b.heat*2.6;
        for(const [i,flame] of still.fire.children.entries()){
          if(!i)continue;
          flame.scale.y=1+1.2*b.heat+Math.sin(t*17+i*3.2)*.68;
          flame.material.emissiveIntensity=2.3+b.heat*2.4+Math.sin(t*16+i)*.6;
        }
        if(running){
          unit.updateWorldMatrix(true,false);
          const start=unit.localToWorld(new T.Vector3(.543,.047,.215));
          const impact=unit.localToWorld(new T.Vector3(.543,.019,.220));
          liquids.splash(dt,t,b.heat*.17,start,impact,false);
        }
        focusPoint.set(wash?.05:.43,1.034,.08);break;
      }
      case 6:{
        const barrel=props.barrel;
        const prep=b.stage===5;
        const inspection=prep&&b.phase===0&&model.held==='inspectCask'||ui.inspecting&&ui.barrelOpen;
        const filling=prep&&b.phase===1&&model.held==='fillCask';
        const opened=inspection||filling;
        const head=barrel.userData.head,stamp=barrel.userData.stamp;
        // Removable head moves aside; the hollow staves and liquid remain visible.
        const lidX=opened?-.61:0;
        head.position.x+=(lidX-head.position.x)*decay(8,dt);
        stamp.position.x=head.position.x;
        barrel.userData.bung.visible=!opened;
        barrel.rotation.z+=(0-barrel.rotation.z)*decay(5,dt);
        barrel.rotation.x+=(0-barrel.rotation.x)*decay(5,dt);
        barrel.position.y=.005;
        barrel.scale.setScalar(1+Math.sin(b.age*6.28)*.0017);
        barrel.userData.char.color.setHex({ 'Ex-bourbon':0x92826c,Oloroso:0x6c5439,'Pedro Ximénez':0x4d3327}[b.cask]);
        const fraction=prep?b.phase>=2?1:b.phase===1?b.work:0:1;
        const liquid=barrel.userData.liquid;
        liquid.visible=opened&&fraction>.001;
        liquid.position.y=.032+fraction*.69;
        liquid.scale.setScalar(.225+.044*Math.sin(Math.PI*liquid.position.y/.88));
        const source=props.source;source.group.visible=prep&&b.phase>=1&&!ui.inspecting;
        transferTarget.set(barrel.position.x,.985,barrel.position.z);
        transferRest.set(-.24,tabletop,.02);
        transferBottle(source,transferTarget,transferRest,filling,dt);
        liquids.level(source,source.maximum*(1-fraction*.98),b.entry,0,0,t);
        pour=filling&&model.transferLead>=.65?.8:0;
        if(pour>0){barrel.updateWorldMatrix(true,false);liquids.target.set(0,liquid.position.y,0).applyMatrix4(barrel.matrixWorld);liquids.splash(dt,t,pour,liquids.streamOrigin,liquids.target,false);}
        const sample=model.held==='thief'?b.work*.047:b.sampled?.047:0;
        liquids.level(props.glencairn,sample,b.entry,b.age,0,t);
        props.thief.rotation.z=model.held==='thief'?-b.work*.45:0;
        // Frame the sampler and its glass while drawing the sample; the barrel
        // otherwise fills the shot and pushes both off-screen (esp. portrait).
        if(!prep&&b.phase===1)focusPoint.set(-.16,tabletop+.055,.15);
        else focusPoint.set(.19,.58,-.07);
        break;
      }
      case 7:{
        const glass=props.glass;
        glass.group.rotation.y=glassTwist;
        const filling=model.held==='fill';
        props.source.group.visible=b.phase<=1;
        transferTarget.copy(glass.group.position).add(new T.Vector3(0,.39,0));transferRest.set(.06,tabletop,.01);
        transferBottle(props.source,transferTarget,transferRest,filling,dt);
        liquids.level(props.source,props.source.maximum*(1-b.fill*.98),b.abv,b.age,0,t);
        pour=filling&&model.transferLead>=.65?.78:0;
        if(pour){glass.group.updateWorldMatrix(true,false);liquids.target.set(0,.285,0).applyMatrix4(glass.group.matrixWorld);liquids.splash(dt,t,pour,liquids.streamOrigin,liquids.target,false);}
        props.cork.visible=b.phase>=3;
        const labelData=`${b.name}/${b.age.toFixed(1)}/${b.abv}/${b.labelNote}/${b.typeface}`;
        if(b.phase>=3&&labelData!==lastLabel){
          forge.label(glass.group,{name:b.name,age:b.age,abv:b.abv,notes:b.labelNote,typeface:b.typeface});
          forge.label(bottle.group,{name:b.name,age:b.age,abv:b.abv,notes:b.labelNote,typeface:b.typeface});
          lastLabel=labelData;
        }
        liquids.level(glass,Math.min(.700,glass.maximum)*b.fill,b.abv,b.age,0,t);
        focusPoint.set(.282,.905,.021);
        break;
      }
      case 8:{
        const table=b.tasted?model.table:null;
        const tipping=table?table.action==='pour':model.held==='pour';
        pour=(table?table.flow:tipping&&model.transferLead>=.65)?.83:0;
        const swirl=table?table.action==='swirl':model.held==='swirl';
        liquids.pourVolume=table?table.glass/1000:b.pour;
        liquids.update(dt,swirl?Math.sin(t*9)*.7:director.sway*.4+pour*.1);
        const dst=new T.Vector3(tipping?.524:.403,tabletop+(tipping?.247:0),tipping?.022:-.117);
        bottle.group.position.lerp(dst,decay(ui.settings.motion?15:7,dt));
        bottle.group.rotation.z+=((tipping?1.77:0)-bottle.group.rotation.z)*decay(9,dt);
        bottle.group.rotation.y=tipping?0:.08+glassTwist;
        if(tipping){mouthOffset.set(0,.286,0).applyQuaternion(bottle.group.quaternion);transferGoal.copy(hero.group.position).add(new T.Vector3(0,.235,0)).sub(mouthOffset);bottle.group.position.lerp(transferGoal,decay(12,dt));}
        hero.group.rotation.y=swirl?Math.sin(t*6.2)*.64:glassTwist*.21;
        const sipping=table?table.lift:model.held==='sip'?b.work:0;
        hero.group.position.y+=(tabletop+sipping*.084-hero.group.position.y)*decay(8,dt);
        hero.group.rotation.z+=(sipping*.36-hero.group.rotation.z)*decay(7,dt);
        cork.visible=table?table.corked:b.phase===0;
        cork.position.y=.263+(model.held==='cork'?b.work*.067:0);
        const labelData=`${b.name}/${b.age.toFixed(1)}/${b.abv}/${b.labelNote}/${b.typeface}`;
        if(labelData!==lastLabel){
          forge.label(bottle.group,{name:b.name,age:b.age,abv:b.abv,notes:b.labelNote,typeface:b.typeface});lastLabel=labelData;
        }
        liquids.level(hero,liquids.pourVolume,b.abv,b.age,liquids.slosh,t);
        liquids.level(bottle,table?table.bottle/1000:Math.min(.700,bottle.maximum)-liquids.pourVolume,b.abv,b.age,liquids.slosh,t);
        {
          bottle.group.updateWorldMatrix(true,false);
          liquids.streamOrigin.set(0,.284,0).applyMatrix4(bottle.group.matrixWorld);
          liquids.target.copy(hero.group.position).add(new T.Vector3(.001,Math.max(.022,hero.optical.fill.value.w),.004));
          liquids.splash(dt,t,pour,liquids.streamOrigin,liquids.target,gpu.quality!=='Low'&&gpu.quality!=='Mobile');
        }
        focusPoint.set(.234,.815,.021);break;
      }
    }
    focusPoint.add(frameCenter);
    if(stage!==5&&stage!==8&&!(stage===6&&pour>0)&&!(stage===7&&pour>0)&&!(stage===2&&model.held==='drain')){liquids.stream.visible=liquids.streamParts.visible=false;for(const ring of liquids.rings)ring.visible=false;liquids.droplets.points.visible=false;}
    if(stage===5&&b.phase!==2&&model.held!=='washStill'&&model.held!=='spiritStill')liquids.stream.visible=liquids.streamParts.visible=false;
    bottleShadow.position.set(bottle.group.position.x,tabletop+.0017,bottle.group.position.z);
    bottleShadow.visible=bottle.group.visible&&pour===0;
    return pour;
  }
  let shadowSky=-1,spatialAt=0,statsAt=0;
  gpu.renderer.setAnimationLoop(()=>{
    if(ui.settingsPanel.isOpen){audio.update(runtime,sky.position,ui.playing?model.sceneStage:-1,0,0,.04,0);return;}
    const frame=gpu.frame(performance.now());
    if(!frame||!gpu.ensureSize())return;
    const {dt,elapsed}=frame;
    runtime+=dt;
    const stage=ui.playing?model.sceneStage:-1;
    const b=model.batch;
    try{
      const pour=updateProps(stage,b,dt,runtime);
      const timeOfDay=director.sky(ui.playing?b:null,ui.settings.time,stage);
      sky.update(dt,runtime,timeOfDay);
      if(Math.abs(shadowSky-sky.position)>.37){
        sky.sun.shadow.needsUpdate=true;shadowSky=sky.position;
      }
      world.update(runtime,dt,sky.position,ui.settings.motion,stage===6?b.age:0,camera,ui.exploring);
      dust.visible=!gpu.mobile&&!ui.exploring&&sky.position<1.62&&!ui.settings.motion;
      if(dust.visible){
        for(const [i,[x,y,z,p]] of dustPoints.entries()){
          dustPosition[i*3]=x+Math.sin(runtime*.19+p)*.18;
          dustPosition[i*3+1]=y+Math.sin(runtime*.39+p)*.084;
          dustPosition[i*3+2]=z+Math.cos(runtime*.12+p)*.17;
        }
        dustGeometry.attributes.position.needsUpdate=true;
      }
      caustic.material.opacity=Math.max(.15,1-sky.position*.33)*(1+.18*Math.sin(runtime*3)*pour);
      director.update(ui.playing?b:null,ui.settings,dt,runtime,focusPoint,stage);
      if(runtime-spatialAt>.085){audio.spatial(camera,director.direction,frameCenter);spatialAt=runtime;}
      audio.update(runtime,sky.position,stage,director.ritual,pour,.097-Math.max(.014,hero.optical.fill.value.w),stage===5?b.heat:stage===9&&model.held==='kiln'?.44:0);
      ui.sky(sky.position);
      gpu.render(dt,sky.position,director.ritual,elapsed);
      if(runtime-statsAt>.85){ui.settingsPanel.stats(gpu.stats());statsAt=runtime;}
      if(!rendered){
        rendered=true;
        performance.mark('cask:first-frame');
        painted();
        requestAnimationFrame(()=>requestAnimationFrame(()=>{
          setQuality(ui.settings.quality);
          materials.start();
          setTimeout(()=>{sky.enableEnvironment(runtime);},180);
        }));
      }
    }catch(error){gpu.renderer.setAnimationLoop(null);failure(error);}
  });
  const pickRay=new T.Raycaster(),pointer=new T.Vector2(),targetBox=new T.Box3();
  function toolTarget(){
    const data=station(model.sceneStage).userData;
    const id=model.activeTool?.id;
    switch(model.sceneStage){
      case 1:return id==='crank'?data.mill:data.grain;
      case 9:return id==='steep'?data.malt.userData.steep:id==='kiln'?data.malt.userData.kiln:data.malt;
      case 2:return data.tun;
      case 3:return data.jar.group;
      case 4:return data.jar.group;
      case 5:return model.batch.phase===0?data.still:data.spirit;
      case 6:return id==='thief'?data.thief:id==='fillCask'?data.source.group:data.barrel;
      case 7:return id==='fill'?data.source.group:data.glass.group;
      case 8:return id==='swirl'||id==='sip'?hero.group:bottle.group;
    }
  }
  canvas.onpointerdown=event=>{
    if(ui.settingsPanel.isOpen)return;
    canvas.setPointerCapture(event.pointerId);
    const point={x:event.clientX,y:event.clientY,tool:''};
    const active=ui.playing&&!ui.paused;
    const cut=active&&model.batch.stage===4&&model.batch.phase===2;
    const tool=active&&model.activeTool;
    const target=cut?station(5).userData.safe:tool&&toolTarget();
    if(active&&ui.freePlaying&&model.table?.enabled&&!pointers.size){
      const bounds=canvas.getBoundingClientRect();
      pointer.set((event.clientX-bounds.left)/bounds.width*2-1,1-(event.clientY-bounds.top)/bounds.height*2);pickRay.setFromCamera(pointer,camera);
      for(const [action,object] of [['pour',bottle.group],['swirl',hero.group]]){
        targetBox.setFromObject(object).expandByScalar(.025);
        if(pickRay.ray.intersectsBox(targetBox)&&model.table.start(action)){point.table=true;break;}
      }
    }else if(target&&!pointers.size){
      const bounds=canvas.getBoundingClientRect();
      pointer.set((event.clientX-bounds.left)/bounds.width*2-1,1-(event.clientY-bounds.top)/bounds.height*2);
      pickRay.setFromCamera(pointer,camera);
      targetBox.setFromObject(target).expandByScalar(.047);
      if(pickRay.ray.intersectsBox(targetBox)){
        if(cut)model.press(model.batch.cutting?'closeCut':'openCut');
        else{point.tool=tool.id;model.press(tool.id);}
      }
    }
    pointers.set(event.pointerId,point);canvas.classList.add('is-grab');
  };
  canvas.onpointermove=event=>{
    const point=pointers.get(event.pointerId);
    if(!point)return;
    const dx=event.clientX-point.x,dy=event.clientY-point.y;
    if(point.table&&pointers.size===1){/* Direct object hold; keep the camera steady. */}
    else if(point.tool)model.drag(dx,dy);
    else if(pointers.size>1){
      const other=[...pointers.entries()].find(([id])=>id!==event.pointerId)[1];
      const distance=Math.hypot(point.x-other.x,point.y-other.y);
      const next=Math.hypot(event.clientX-other.x,event.clientY-other.y);
      director.scroll((next-distance)*3);
    }else if(!ui.exploring&&ui.playing&&model.batch.stage>=7&&event.shiftKey)glassTwist+=dx*.012;
    else director.drag(dx,dy);
    point.x=event.clientX;point.y=event.clientY;
  };
  canvas.onpointerup=canvas.onpointercancel=canvas.onlostpointercapture=event=>{
    if(pointers.get(event.pointerId)?.table)model.table?.release();
    else if(pointers.get(event.pointerId)?.tool&&pointers.get(event.pointerId).tool===model.held)model.release();
    pointers.delete(event.pointerId);if(!pointers.size)canvas.classList.remove('is-grab');
  };
  canvas.addEventListener('wheel',event=>{event.preventDefault();director.scroll(-event.deltaY);},{passive:false});
  const movePad=document.getElementById('move-pad'),thumb=document.getElementById('move-thumb');
  let moveId=null,moveX=0,moveY=0;
  function touchMove(event){
    if(moveId!==event.pointerId)return;
    director.joystick.set((event.clientX-moveX)/40,(event.clientY-moveY)/40).clampLength(0,1);
    thumb.style.transform=`translate(${director.joystick.x*32}px,${director.joystick.y*32}px)`;
  }
  movePad.onpointerdown=event=>{
    if(moveId!==null)return;
    moveId=event.pointerId;movePad.setPointerCapture(moveId);
    const box=movePad.getBoundingClientRect();
    moveX=box.left+box.width/2;moveY=box.top+box.height/2;touchMove(event);
  };
  movePad.onpointermove=touchMove;
  movePad.onpointerup=movePad.onpointercancel=movePad.onlostpointercapture=event=>{
    if(moveId!==event.pointerId)return;
    moveId=null;director.joystick.set(0,0);thumb.style.transform='';
  };
  for(const [id,direction] of [['rise',1],['sink',-1]]){
    const button=document.getElementById(id);
    button.onpointerdown=event=>{button.setPointerCapture(event.pointerId);director.up=direction;};
    button.onpointerup=button.onpointercancel=button.onlostpointercapture=()=>{director.up=0;};
    button.onkeydown=event=>{if(event.key===' '||event.key==='Enter'){event.preventDefault();director.up=direction;}};
    button.onkeyup=event=>{if(event.key===' '||event.key==='Enter')director.up=0;};
  }
  const cameraKeys=['w','a','s','d','arrowleft','arrowright','arrowup','arrowdown','q','e','shift'];
  window.addEventListener('keydown',event=>{
    const key=event.key.toLowerCase();
    if(ui.settingsPanel.isOpen||!cameraKeys.includes(key)||event.altKey||event.metaKey||event.ctrlKey||event.target.closest?.('input,select,button,summary'))return;
    if(!ui.exploring&&['w','a','s','d','q','e'].includes(key))ui.toggleExplore(true,false);
    if(!ui.exploring)return;
    event.preventDefault();director.keys.add(key);
  });
  window.addEventListener('keyup',event=>director.keys.delete(event.key.toLowerCase()));
  window.addEventListener('blur',()=>{director.keys.clear();director.joystick.set(0,0);director.up=0;model.release();});
  globalThis.cask={forge,model,gpu,camera,scene};
  return {extended:gpu.extended,setting,explore,gesture:kind=>director.gesture(kind)};
}
