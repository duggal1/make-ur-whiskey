import * as T from 'three/webgpu';
import { AssetForge, ball, box, lathe, mesh, pipe, put } from './forge.js';
import { paintedTexture } from './materials.js';
import { random } from './math.js';

const color=(v,roughness=.77,metalness=0)=>new T.MeshStandardMaterial({color:v,roughness,metalness});
const kind={corn:[0xd7a047,.0069,.006,.0037],rye:[0x92754a,.0033,.0075,.0025],barley:[0xbf9b5e,.0036,.0077,.0027]};
const standardGlass=new T.MeshPhysicalMaterial({color:0xf7ebd0,roughness:.07,transparent:true,opacity:.23,depthWrite:false,clearcoat:.8,ior:1.5});

export function kernels(name,count,spread) {
  const [tone,x,y,z]=kind[name], rng=random(count+81);
  const geo=new T.SphereGeometry(1,8,6);
  const p=geo.attributes.position;
  for(let i=0;i<p.count;i++){
    const u=p.getX(i), v=p.getY(i), w=p.getZ(i);
    p.setXYZ(i,u*x*(1-.23*v),v*y,w*z*(1+.18*Math.sin(v*4+u*2)));
  }
  geo.computeVertexNormals();
  const grains=new T.InstancedMesh(geo,color(tone,.59),count);
  const temp=new T.Object3D(), tint=new T.Color();
  for(let j=0;j<count;j++){
    const a=rng()*Math.PI*2,r=Math.sqrt(rng())*spread;
    temp.position.set(Math.cos(a)*r,(1-r/spread)*.028+rng()*.014,Math.sin(a)*r);
    temp.rotation.set(rng()*5,rng()*5,rng()*5);temp.scale.setScalar(.76+rng()*.43);temp.updateMatrix();
    grains.setMatrixAt(j,temp.matrix);tint.setScalar(.63+rng()*.37);grains.setColorAt(j,tint);
  }
  grains.castShadow=true;grains.receiveShadow=true;
  return grains;
}
function therm(parent, brass, x,y,z) {
  const gauge=put(parent,new T.Group(),x,y,z);
  put(gauge,lathe([[0,0],[.026,0],[.029,.005],[.029,.014],[.027,.017]],brass,false)).rotation.x=Math.PI/2;
  const face=paintedTexture((ctx,s)=>{
    ctx.fillStyle='#e6d8b4';ctx.fillRect(0,0,s,s);ctx.strokeStyle='#2d2018';ctx.fillStyle='#2d2018';
    ctx.font='48px Georgia';ctx.textAlign='center';
    for(let i=0;i<=10;i++){
      const a=(i/10*1.54+.73)*Math.PI;
      ctx.beginPath();ctx.moveTo(s*(.5+.43*Math.cos(a)),s*(.5+.43*Math.sin(a)));
      ctx.lineTo(s*(.5+.37*Math.cos(a)),s*(.5+.37*Math.sin(a)));ctx.lineWidth=5;ctx.stroke();
      ctx.fillText(String(i*10),s*(.5+.31*Math.cos(a)),s*(.52+.31*Math.sin(a)));
    }
    ctx.fillText('°C',s*.5,s*.68);
  },512);
  const plate=put(gauge,mesh(new T.CircleGeometry(.025,48),new T.MeshStandardMaterial({map:face,roughness:.82})),0,0,.0007);
  const needle=put(gauge,new T.Group(),0,0,.0015);
  put(needle,box(.0012,.020,.001,color(0xb34a29),.0003),0,.007);
  plate.castShadow=false;
  parent.userData.needle=needle;
}
function stave(radius,height,start,end,thick,bow,material,innerMat) {
  const positions=[],uv=[],outside=[],inside=[],n=13;
  for(let surface=0;surface<2;surface++){
    for(let i=0;i<=n;i++){
      const t=i/n,r=radius+bow*Math.sin(Math.PI*t)**.78-surface*thick;
      for(const [j,a] of [start,end].entries()){
        positions.push(r*Math.cos(a),t*height,r*Math.sin(a));uv.push(j*.65+.18,t);
      }
    }
  }
  const half=(n+1)*2;
  for(let i=0;i<n;i++){
    const a=i*2,b=a+half;
    outside.push(a,a+2,a+1,a+1,a+2,a+3);
    inside.push(b,b+1,b+2,b+1,b+3,b+2);
    outside.push(a,b,a+2,b,b+2,a+2,a+1,a+3,b+1,b+1,a+3,b+3);
  }
  outside.push(0,1,half,half,1,half+1,2*n,half+2*n,2*n+1,2*n+1,half+2*n,half+2*n+1);
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(positions,3));geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  geo.setIndex([...outside,...inside]);geo.computeVertexNormals();
  if(material===innerMat)return mesh(geo,material);
  geo.addGroup(0,outside.length,0);geo.addGroup(outside.length,inside.length,1);
  return mesh(geo,[material,innerMat]);
}
function vesselFace(parent,radius,y,material) {
  const face=lathe([[0,y],[radius*.97,y],[radius,y+.002],[radius,y+.019],[radius*.97,y+.021],[0,y+.021]],material,false);
  put(parent,face);return face;
}
function tubing(parent,points,radius,material){return put(parent,pipe(points,radius,material));}
export class Toolshed extends AssetForge {
  mill(){
    return this.asset('Roller mill',g=>{
      const oak=this.materials.get('oak'), iron=this.materials.get('iron'), steel=this.materials.get('steel');
      put(g,box(.24,.027,.17,oak,.003),0,.013);
      for(const x of [-.083,.083]) put(g,box(.019,.139,.121,iron,.006),x,.095);
      for(const z of [-.030,.03]){
        const roller=lathe([[.001,0],[.023,0],[.026,.003],[.026,.151],[.023,.155],[.001,.156]],steel,false);
        roller.rotation.z=Math.PI/2;put(g,roller,.078,.117,z);
        for(let i=0;i<26;i++){
          const a=i*2*Math.PI/26, rib=box(.15,.002,.002,iron,.0004);
          rib.rotation.x=a;put(g,rib,0,.117+Math.cos(a)*.026,z+Math.sin(a)*.026);
        }
      }
      for(const z of [-.068,.068]) put(g,box(.19,.041,.015,iron,.003),0,.174,z).rotation.x=z*5;
      const rotor=put(g,new T.Group(),.093,.117,.03);
      tubing(rotor,[[0,0,0],[.022,0,0],[.036,.024,.006],[.036,.085,.012],[.061,.102,.012]],.006,iron);
      const knob=lathe([[0,0],[.009,0],[.011,.008],[.010,.042],[.006,.046],[0,.046]],oak);
      knob.rotation.z=-Math.PI/2;put(rotor,knob,.055,.102,.012);
      g.userData.rotor=rotor;
    });
  }
  grain(){
    return this.asset('Grain and burlap',g=>{
      const canvas=this.materials.get('burlap'), rope=this.materials.get('rope'), oak=this.materials.get('oak');
      const names=['barley','barley','barley'];
      for(let i=0;i<3;i++){
        const x=(i-1)*.124, y=i===0?.163:.119;
        const sack=lathe([[0,0],[.044,0],[.056,.016],[.059,.043],[.055,y-.017],[.053,y],[.048,y+.005],[.045,y-.008]],canvas);
        const p=sack.geometry.attributes.position;
        for(let j=0;j<p.count;j++){
          const a=Math.atan2(p.getZ(j),p.getX(j)),u=p.getY(j)/y;
          const wrinkle=1+.052*Math.sin(a*7+u*5)+.032*Math.cos(a*12-u*7);
          p.setXYZ(j,p.getX(j)*wrinkle,p.getY(j)+.005*Math.sin(a*5)*u*u,p.getZ(j)*wrinkle);
        }
        sack.geometry.computeVertexNormals();put(g,sack,x,0,-.024);
        put(g,kernels(names[i],i===0?290:330,.046),x,y-.027,-.024);
        for(let k=0;k<25;k++){
          const a=k*.25;put(g,ball(.0018,rope,1.3,.62,1.3),x+Math.sin(a)*.054,y-.010,-.024+Math.cos(a)*.054);
        }
      }
      const scoop=put(g,new T.Group(),-.059,.002,.126);
      put(scoop,lathe([[0,0],[.031,0],[.043,.011],[.045,.028],[.041,.033],[.038,.017],[.023,.008],[0,.008]],oak));
      put(scoop,kernels('barley',94,.034),0,.005);
      tubing(scoop,[[.041,.016,0],[.099,.027,.005],[.163,.032,.012]],.009,oak);
      g.userData.scoop=scoop;
      const stand=put(g,new T.Group(),-.20,0,.091), brass=this.materials.get('brass');
      const iron=this.materials.get('iron');
      put(stand,lathe([[0,0],[.042,0],[.045,.004],[.044,.011],[.027,.014],[.012,.02],[.009,.104],[.013,.119],[.005,.129]],iron));
      tubing(stand,[[-.071,.112,.002],[-.044,.123,0],[0,.134,0],[.042,.126,0],[.071,.116,0]],.0038,brass);
      const cups=[[-.066,.043], [.066,.050]];
      for(const [x,y] of cups){
        put(stand,lathe([[0,0],[.020,0],[.032,.004],[.036,.010],[.034,.011],[.029,.007],[0,.005]],brass),x,y,.003);
        for(const sign of [-1,1])tubing(stand,[[x,.114,0],[x+sign*.012,y+.030,.004],[x+sign*.024,y+.009,.005]],.0008,brass,10);
      }
      g.userData.weighed=put(stand,kernels('barley',34,.023),-.066,.046,.003);
      g.userData.weighed.visible=false;
      put(stand,lathe([[0,0],[.010,.001],[.011,.010],[.008,.015],[.008,.019],[0,.019]],iron),.065,.057,.006);
    });
  }
  mash(){
    return this.asset('Copper mash tun',g=>{
      const copper=this.materials.get('copper'), brass=this.materials.get('brass'), wood=this.materials.get('oak');
      put(g,lathe([[0,0],[.285,0],[.314,.019],[.326,.055],[.338,.315],[.352,.33],[.352,.341],[.345,.35],[.33,.347],[.322,.322],[.309,.048],[.249,.026],[0,.026]],copper));
      for(const h of [.056,.316]) for(let i=0;i<24;i++){
        const a=i*Math.PI/12,r=h>.1?.337:.326;put(g,ball(.006,brass),r*Math.cos(a),h,r*Math.sin(a));
      }
      for(const x of [-1,1]) tubing(g,[[x*.32,.235,0],[x*.393,.243,.024],[x*.402,.27,0],[x*.33,.288,-.024]],.009,brass);
      const broth=new T.MeshPhysicalMaterial({color:0x806030,roughness:.31,metalness:0,clearcoat:.74});
      vesselFace(g,.316,.213,broth);
      const paddle=put(g,new T.Group(),-.065,.197,.013);
      put(paddle,box(.044,.109,.009,wood,.004),0,.054);
      tubing(paddle,[[0,.09,0],[.012,.232,-.023],[.045,.424,-.052]],.010,wood);
      paddle.rotation.z=-.2;g.userData.paddle=paddle;
      therm(g,brass,.066,.276,.33);
    });
  }
  vat(){
    return this.asset('Cypress fermenter',g=>{
      const wood=this.materials.get('pine'), iron=this.materials.get('steel');
      for(let i=0;i<30;i++){
        const a=i/30*6.28318;
        put(g,stave(.224,.439,a+.002,a+6.28318/30-.002,.019,.018,wood,wood));
      }
      for(const y of [.06,.362]){
        const r=.224+.018*Math.sin(Math.PI*y/.439)**.78;
        put(g,lathe([[r,y],[r+.005,y+.002],[r+.005,y+.025],[r,y+.027]],iron,false));
      }
      vesselFace(g,.227,.338,new T.MeshPhysicalMaterial({color:0x685037,roughness:.32,clearcoat:.7}));
      const froth=new T.Group(), foam=color(0x9f8553,.82), rng=random(77);
      for(let i=0;i<110;i++){
        const a=rng()*6.283,r=Math.sqrt(rng())*.223;
        put(froth,ball(.005+rng()*.008,foam,1,.28,1),r*Math.cos(a),.36+rng()*.005,r*Math.sin(a));
      }
      g.add(froth);g.userData.froth=froth;
    });
  }
  still(name='Copper pot still'){
    return this.asset(name,g=>{
      const copper=this.materials.get('copper'), brass=this.materials.get('brass'), iron=this.materials.get('iron');
      put(g,lathe([[0,0],[.202,0],[.222,.014],[.224,.127],[.211,.147],[0,.147]],iron));
      put(g,lathe([[0,.14],[.162,.14],[.199,.155],[.224,.206],[.226,.286],[.203,.343],[.171,.371],[.093,.402],[.067,.449],[.058,.496],[.046,.536]],copper));
      tubing(g,[[0,.52,0],[.012,.622,0],[.059,.653,0],[.117,.606,0],[.21,.544,0],[.342,.518,.005],[.416,.472,.035]],.023,copper);
      for(const y of [.208,.37,.494]){
        const r=y<.3?.224:y<.4?.172:.058;put(g,lathe([[r,y],[r+.003,y+.003],[r+.003,y+.013],[r,y+.014]],brass,false));
      }
      for(let i=0;i<22;i++){
        const a=i*Math.PI/11;put(g,ball(.004,brass),Math.cos(a)*.226,.214,Math.sin(a)*.226);
      }
      const tub=put(g,new T.Group(),.397,.02,.028), pine=this.materials.get('pine');
      put(tub,lathe([[0,0],[.122,0],[.126,.014],[.128,.17],[.118,.174],[.113,.162],[.11,.013],[0,.013]],pine));
      const water=new T.MeshPhysicalMaterial({color:0x576c65,roughness:.12,clearcoat:1});
      vesselFace(tub,.113,.099,water);
      const worm=[];
      for(let i=0;i<98;i++){
        const a=i*.35;worm.push([.073*Math.cos(a),.267-i*.0024,.073*Math.sin(a)]);
      }
      tubing(tub,worm,.009,copper);
      tubing(g,[[.47,.48,.035],[.47,.421,.07],[.49,.30,.06],[.47,.262,.028]],.013,copper);
      tubing(g,[[.49,.066,.055],[.523,.062,.092],[.54,.052,.169],[.54,.047,.214]],.013,copper);
      vesselFace(g,.038,0,standardGlass).position.set(.54,0,.217);
      put(g,lathe([[.036,.015],[.037,.069],[.032,.075],[.032,.08]],standardGlass,false),.54,0,.217);
      const fire=put(g,new T.Group(),0,.069,.205);
      put(fire,box(.157,.092,.010,color(0x120d0a),.004));
      for(let i=0;i<14;i++){
        const ember=new T.MeshStandardMaterial({color:0xe66918,emissive:0xff5b0e,emissiveIntensity:2.5,transparent:true,opacity:.81});
        put(fire,ball(.012,ember,.8,1.7,.48),(i-6.6)*.009,Math.sin(i*4)*.008-.01,.010+i*.0004);
      }
      g.userData.fire=fire;
      therm(g,brass,-.04,.328,.206);
    });
  }
  spiritSafe(){
    return this.asset('Spirit safe',g=>{
      const brass=this.materials.get('brass');
      const glass=new T.MeshPhysicalMaterial({color:0xdce5d8,opacity:.24,ior:1.5,roughness:.10,transparent:true,depthWrite:false});
      put(g,box(.133,.029,.093,brass,.003),0,.014);
      put(g,box(.128,.112,.080,glass,.004),0,.081);
      put(g,box(.140,.015,.093,brass,.003),0,.144);
      for(const x of [-.062,.062])for(const z of [-.039,.039])put(g,box(.008,.118,.009,brass,.0015),x,.081,z);
      const gate=put(g,new T.Group(),0,.101,.060);
      put(gate,box(.011,.071,.011,brass,.0015),0,.033,0);
      put(gate,ball(.012,brass),0,.072,0);
      g.userData.gate=gate;
    });
  }
  barrel() {
    return this.asset('New American oak barrel',g=>{
      const oak=this.materials.get('oak'), end=this.materials.get('end'), char=this.materials.get('char').clone(), steel=this.materials.get('steel');
      g.userData.char=char;
      const height=.88, radius=.256, bow=.046, n=36;
      for(let i=0;i<n;i++){
        const a=i*Math.PI*2/n;
        const wood=i%4===0?this.materials.get('oak',1):oak;
        put(g,stave(radius+Math.sin(i*13)*.0018,height,a+.001,a+Math.PI*2/n-.001,.026,bow,wood,char));
      }
      vesselFace(g,.242,.019,char);
      const head=vesselFace(g,.245,.835,end);g.userData.head=head;
      put(g,lathe([[.228,.818],[.238,.820],[.238,.828],[.229,.829]],oak,false));
      const brand=paintedTexture((ctx,s)=>{
        ctx.clearRect(0,0,s,s);ctx.fillStyle='#372113c6';ctx.strokeStyle='#372113b3';ctx.lineWidth=9;
        ctx.beginPath();ctx.arc(s/2,s/2,s*.36,0,2*Math.PI);ctx.stroke();
        ctx.font='bold 55px Georgia';ctx.textAlign='center';ctx.fillText('OAK COUNTY',s/2,s*.48);
        ctx.font='42px Georgia';ctx.fillText('COOPERAGE',s/2,s*.59);
      },512);
      const stamp=put(g,mesh(new T.PlaneGeometry(.255,.255),new T.MeshStandardMaterial({map:brand,transparent:true,depthWrite:false,roughness:.98})),0,.857,0);stamp.rotation.x=-Math.PI/2;
      g.userData.stamp=stamp;
      const surface=put(g,new T.Mesh(new T.CircleGeometry(1,64),new T.MeshPhysicalMaterial({color:0xb27635,roughness:.17,metalness:.07,clearcoat:.9})),0,.032,0);surface.rotation.x=-Math.PI/2;surface.visible=false;g.userData.liquid=surface;
      for(const [k,y] of [.027,.108,.254,.59,.748,.816].entries()){
        const r=radius+bow*Math.sin(Math.PI*y/height)**.78;
        put(g,lathe([[r,y],[r+.005,y+.001],[r+.008,y+.004],[r+.007,y+.038],[r+.005,y+.041],[r,y+.042]],steel,false));
        for(let j=0;j<3;j++){
          const a=1.3+k*.22+j*.06;
          put(g,ball(.005,steel),Math.cos(a)*(r+.01),y+.023,Math.sin(a)*(r+.01));
        }
      }
      const bung=lathe([[0,0],[.024,0],[.024,.012],[.021,.016],[0,.016]],this.materials.get('cork'),false);
      bung.rotation.x=Math.PI/2;put(g,bung,0,.461,.315);g.userData.bung=bung;
      const flames=put(g,new T.Group(),0,.240,0), rng=random(247);
      for(let i=0;i<17;i++){
        const a=rng()*Math.PI*2,r=.055+rng()*.14;
        const ember=new T.MeshStandardMaterial({color:0xe37828,emissive:0xfe6d21,emissiveIntensity:2.4,transparent:true,opacity:.67,depthWrite:false});
        put(flames,ball(.034+rng()*.024,ember,.62,1.81,.59),r*Math.cos(a),rng()*.37,r*Math.sin(a));
      }
      flames.visible=false;g.userData.flames=flames;
    });
  }
  sampling(){
    return this.asset('Thief and funnel',g=>{
      const copper=this.materials.get('copper');
      const funnel=lathe([[.006,0],[.007,.055],[.019,.068],[.064,.106],[.067,.111],[.063,.113],[.061,.107],[.016,.071],[.004,.057],[.004,0]],copper);
      funnel.rotation.z=-1.22;put(g,funnel,0,.025,0);
      tubing(g,[[-.036,.021,.097],[.01,.021,.097],[.096,.021,.097],[.23,.019,.08]],.007,copper);
      const bowl=lathe([[0,0],[.049,0],[.053,.004],[.057,.010]],copper);
      put(g,bowl,-.042,0,-.08);g.userData.plate=bowl;
    });
  }
  cork(){
    return this.asset('Wax sealed cork',g=>{
      put(g,lathe([[0,0],[.010,0],[.011,.02],[.010,.029]],this.materials.get('cork')));
      put(g,lathe([[.01,.024],[.015,.026],[.019,.03],[.020,.04],[.017,.044],[0,.044]],this.materials.get('wax')));
    });
  }
  label(bottle,data){
    const old=bottle.getObjectByName('Paper label');
    if(old){bottle.remove(old);old.material.map.dispose();old.material.dispose();old.geometry.dispose();}
    const paper=paintedTexture((ctx,s)=>{
      const rng=random(131);ctx.fillStyle='#e2ceaa';ctx.fillRect(0,0,s,s);
      for(let i=0;i<11000;i++){ctx.fillStyle=rng()>.5?'#674b2812':'#fcf0cf2b';ctx.fillRect(rng()*s,rng()*s,1+rng()*6,1);}
      ctx.strokeStyle='#81603a';ctx.lineWidth=9;ctx.strokeRect(27,27,s-54,s-54);
      ctx.lineWidth=2;ctx.strokeRect(42,42,s-84,s-84);
      ctx.fillStyle='#3e2a1a';ctx.textAlign='center';ctx.font='35px Georgia';ctx.fillText('GLENBRAE DISTILLERY',s/2,132);
      ctx.fillStyle='#997345';ctx.fillRect(225,214,s-450,3);
      ctx.fillStyle='#342313';ctx.font={Sans:'82px system-ui',Mono:'72px monospace',Serif:'italic 89px Georgia'}[data.typeface]??'italic 89px Georgia';ctx.fillText(data.name,s/2,419,s*.86);
      ctx.font='42px Georgia';ctx.fillText('SINGLE MALT SCOTCH WHISKY',s/2,573,s*.88);
      ctx.font='35px Georgia';ctx.fillText(`${Math.floor(data.age)} YEARS  ·  ${data.abv.toFixed(1)}% ABV`,s/2,703);
      ctx.font='italic 31px Georgia';ctx.fillText(data.notes,s/2,824,s*.85);
    });
    const label=mesh(new T.CylinderGeometry(.040,.040,.079,80,1,true,-1.24,2.48),new T.MeshPhysicalMaterial({map:paper,roughness:.87,sheen:.13}));
    label.name='Paper label';put(bottle,label,0,.097,0);
  }
}
