import { random, lerp } from './math.js';

const palettes = {
  oak: [[55,29,14],[151,105,62]], end: [[60,31,18],[134,84,46]], pine: [[71,43,24],[171,126,78]],
  copper: [[120,105,83],[232,161,125]], brass: [[132,96,49],[238,202,127]],
  iron: [[29,25,23],[91,78,65]], steel: [[44,42,38],[151,149,137]],
  burlap: [[76,55,35],[166,139,98]], linen: [[108,94,76],[220,203,167]],
  cork: [[75,45,23],[178,131,76]], paper: [[168,143,104],[240,219,177]], wax: [[48,14,10],[115,40,23]],
  char: [[14,11,9],[52,38,29]], rope: [[68,49,27],[153,126,81]], leather: [[35,20,15],[94,57,33]]
};
function noiseField(seed) {
  const rng = random(seed);
  const grid = Float32Array.from({length: 128 * 128}, rng);
  return (x, y) => {
    const ix = Math.floor(x), iy = Math.floor(y);
    const u = x - ix, v = y - iy;
    const s = u * u * (3 - 2 * u), t = v * v * (3 - 2 * v);
    const x0=ix&127,x1=(ix+1)&127,y0=(iy&127)<<7,y1=((iy+1)&127)<<7;
    return lerp(lerp(grid[y0+x0],grid[y0+x1],s),lerp(grid[y1+x0],grid[y1+x1],s),t);
  };
}
export function bakeMaterial(kind, variant, size) {
  const palette = palettes[kind], rng = random(94 + variant * 171);
  const noise = noiseField(194 + variant * 113);
  const wood = ['oak','end','pine'].includes(kind);
  const weave = ['burlap','linen','rope'].includes(kind);
  const height = new Float32Array(size * size);
  const color=new Uint8ClampedArray(height.length*4);
  const normal=new Uint8ClampedArray(color.length);
  const surface=new Uint8ClampedArray(color.length);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const i = y * size + x, u = x / size, v = y / size;
    const coarse = noise(u * 7 + 8, v * 8 + 6);
    const fine = rng() - .5;
    let shade, relief;
    if (wood) {
      const knotX=.20+variant*.181,knotY=.61-variant*.164;
      const knotDistance=Math.hypot((u-knotX)*1.1,(v-knotY)*3.1);
      const knot=.071*Math.exp(-knotDistance*11)*Math.atan2(u-knotX,(v-knotY)*2.4);
      const warp = noise(u * 7, v * 3) * .071 + noise(u * 17,v * 7) * .020 + knot;
      const across = kind === 'end' ? Math.hypot((u+.3)*.73,(v+.58)*.48) : u + warp + .017*Math.sin(v*9 + u*2);
      const growth = across * (kind === 'end' ? 151 : 47);
      const ring = Math.pow(.5 + .5*Math.sin(growth*6.283 + noise(across*59,v*2)*4),9);
      const pores = Math.pow(noise((u+warp)*120, v*38),9);
      const rays = Math.pow(noise(u*96, v*11 + u*15),12);
      const stain = Math.hypot((u-.62)*.88,(v-.65)*2.8);
      const ringStain = kind === 'oak' && variant === 2 ? .19 * Math.exp(-Math.pow((stain-.21)*72,2)) : 0;
      const weathering=.16*(noise(u*27,v*25)-.5)+.39*(noise(u*3+variant,v*9)-.5);
      const knotCore=.35*Math.exp(-knotDistance*66);
      shade = .62 + .28*(coarse-.5) + .23*(noise(across*97,v*4)-.5) - .28*ring - .39*pores + .32*rays - ringStain - knotCore + weathering + fine*.10;
      relief = .28*ring + .4*pores + .1*rays + fine*.055;
    } else if (weave) {
      const thread = .5 + .26*Math.sin(u*942)*Math.cos(v*471)+.24*Math.sin(v*942)*Math.cos(u*471);
      shade = .32 + thread*.48 + coarse*.17 + fine*.2;
      relief = thread*.58 + fine*.09;
    } else {
      const hammered = noise(u*103,v*97);
      const crevice = Math.min(Math.abs(Math.sin((u+coarse*.034)*139)),Math.abs(Math.sin((v+coarse*.039)*173)));
      shade = kind === 'copper' ? .86 - Math.pow(coarse,5)*1.6 + fine*.07 : .46 + coarse*.27 + hammered*.13 + fine*.2;
      if (kind === 'char') shade *= Math.min(1,crevice*5);
      relief = kind === 'char' ? Math.min(.8,crevice*4)*.5 : hammered*.26 + fine*.045;
    }
    height[i] = relief;
    const p=i*4;
    for(let c=0;c<3;c++)color[p+c]=lerp(palette[0][c],palette[1][c],shade);
    color[p+3]=255;
  }
  const mask=size-1;
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){
    const i=y*size+x,p=i*4;
    const dx=height[y*size+((x+1)&mask)]-height[y*size+((x-1)&mask)];
    const dy=height[((y+1)&mask)*size+x]-height[((y-1)&mask)*size+x];
    normal[p]=128+dx*102;normal[p+1]=128-dy*102;normal[p+2]=246;normal[p+3]=255;
    surface[p]=250-height[i]*105;surface[p+1]=201+height[i]*48+(rng()-.5)*13;
    surface[p+2]=255;surface[p+3]=255;
  }
  return {color,normal,surface,size};
}
