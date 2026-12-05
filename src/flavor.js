import { clamp, lerp } from './math.js';
export const yeastProfiles={
  'Clean distiller':{fruit:.32,floral:.22,spice:.10},
  'Fruit-forward':{fruit:.72,floral:.30,spice:.09},
  'Spicy heritage':{fruit:.38,floral:.26,spice:.46}
};
const names={vanilla:'vanilla bean',caramel:'burnt sugar',oak:'dry oak',spice:'cracked pepper',fruit:'orchard fruit',smoke:'toasted oak',corn:'sweet corn',floral:'honeysuckle',coconut:'coconut',clove:'clove'};
export function verdict(batch){
  const maturity=batch.age*({Lower:.79,Middle:1,Upper:1.28}[batch.floor]);
  const extraction=1-Math.exp(-maturity*.25), yeast=yeastProfiles[batch.yeast];
  const char=(batch.char-1)/3;
  const notes={
    vanilla:extraction*(.62+char*.27),
    caramel:extraction*(.52+char*.37),
    oak:clamp(maturity*.082,0,1.4),
    spice:batch.style==='Wheated' ? .10+yeast.spice*.36 : batch.rye*.018+yeast.spice*.47,
    fruit:yeast.fruit*(1-extraction*.42)+batch.backset*.10,
    smoke:char*extraction*.85,
    corn:batch.corn*.0085*(1-extraction*.32),
    floral:yeast.floral+(batch.style==='Wheated'?.16:0),
    coconut:extraction*.49*(1-char*.28),
    clove:extraction*.28+yeast.spice*.21,
    sulfur:clamp((1-batch.cleanStill)*.39+batch.infection*.49),
    harshness:clamp(batch.fusel*.44+batch.heads*.51+batch.tails*.48+(batch.abv-40)*.008)
  };
  const defects=[];
  if(notes.sulfur>.23)defects.push('struck match');
  if(notes.harshness>.30)defects.push('hot finish');
  if(batch.tails>.24)defects.push('wet cardboard');
  if(batch.infection>.34)defects.push('sour edge');
  const top=Object.keys(names).sort((a,b)=>notes[b]-notes[a]).slice(0,4).map(key=>names[key]);
  const score=Math.round(clamp(70+Math.min(1,extraction*1.45)*20+Math.min(8,notes.corn*12)-Math.max(0,notes.oak-.62)*24-notes.harshness*25-notes.sulfur*16-(1-batch.grist)*7-batch.scorch*7,0,100));
  const shade=1-Math.exp(-maturity*(.16+char*.085));
  const color=shade>.78?'Deep copper':shade>.48?'Amber':shade>.21?'Gold':'Pale straw';
  const evaporation=1-((1-lerp(.023,.048,({Lower:0,Middle:.44,Upper:1}[batch.floor])))**batch.age);
  return {notes:top,defects,vector:notes,score,color,evaporation,proof:batch.abv*2};
}
