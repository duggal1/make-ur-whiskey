import { clamp, lerp } from './math.js';

const densityTable=[998.2,984.7,973.6,962.2,948.0,930.1,909.1,885.1,859.3,829.2,789.2];

export function density(abv){
  // Interpolate the rounded ethanol–water density curve at 20 °C, in kg/m³.
  const point=clamp(abv,0,99.999)*.1, i=Math.floor(point);
  return lerp(densityTable[i],densityTable[i+1],point-i);
}
export function waterFor(amount,from,to){
  if(to<=0||from<=to)return 0;
  // Ethanol volume sets the final blend volume. The mass difference includes contraction.
  const finalVolume=amount*from/to;
  return (finalVolume*density(to)-amount*density(from))/density(0);
}
