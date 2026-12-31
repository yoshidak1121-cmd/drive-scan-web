import {validateCorners} from './core.mjs';

export const correctionSchema={
  type:'object',additionalProperties:false,
  properties:{
    document_detected:{type:'boolean'},
    confidence:{type:'number',minimum:0,maximum:1},
    corners:{type:'array',minItems:4,maxItems:4,items:{type:'object',additionalProperties:false,
      properties:{x:{type:'number',minimum:0,maximum:1},y:{type:'number',minimum:0,maximum:1}},required:['x','y']}},
    rotation_clockwise:{type:'integer',enum:[0,90,180,270]},
    deskew_degrees:{type:'number',minimum:-15,maximum:15},
    brightness:{type:'integer',minimum:-30,maximum:50},
    contrast:{type:'integer',minimum:-10,maximum:50}
  },
  required:['document_detected','confidence','corners','rotation_clockwise','deskew_degrees','brightness','contrast']
};

export function validateCorrectionPlan(input){
  const fail=()=>{throw Error('AIの補正指示を確認できません。元画像を維持します。');};
  if(!input||typeof input!=='object'||Array.isArray(input))fail();
  if(Object.keys(input).some(key=>!correctionSchema.required.includes(key)))fail();
  if(typeof input.document_detected!=='boolean'||!Number.isFinite(input.confidence)||input.confidence<0||input.confidence>1)fail();
  if(![0,90,180,270].includes(input.rotation_clockwise))fail();
  if(!Number.isFinite(input.deskew_degrees)||Math.abs(input.deskew_degrees)>15)fail();
  if(!Number.isInteger(input.brightness)||input.brightness< -30||input.brightness>50)fail();
  if(!Number.isInteger(input.contrast)||input.contrast< -10||input.contrast>50)fail();
  if(!Array.isArray(input.corners)||input.corners.length!==4)fail();
  const corners=input.corners.map(point=>{
    if(!point||Object.keys(point).length!==2||![point.x,point.y].every(v=>Number.isFinite(v)&&v>=0&&v<=1))fail();
    return [point.x,point.y];
  });
  try{validateCorners(corners.map(p=>p.map(v=>v*1000)));}catch{fail();}
  const area=Math.abs(corners.reduce((sum,[x,y],i)=>{
    const [nextX,nextY]=corners[(i+1)%4];return sum+x*nextY-nextX*y;
  },0))/2;
  const needsReview=!input.document_detected||input.confidence<.85||area<.5;
  return {
    ...input,corners:corners.map(([x,y])=>({x,y})),needsReview,
    // Expand crop slightly to reduce the chance of trimming characters at a page edge.
    safeCorners:corners.map(([x,y])=>{
      const center=corners.reduce((acc,p)=>[acc[0]+p[0]/4,acc[1]+p[1]/4],[0,0]);
      return [Math.max(0,Math.min(1,center[0]+(x-center[0])*1.015)),Math.max(0,Math.min(1,center[1]+(y-center[1])*1.015))];
    })
  };
}
