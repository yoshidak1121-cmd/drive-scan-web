import {homography,mapPoint,validateCorners} from './core.mjs';
import {validateCorrectionPlan} from './correction-plan.mjs';

export function canvas(width,height) {
  const c=document.createElement('canvas'); c.width=Math.round(width); c.height=Math.round(height); return c;
}
export const toBlob=(c,quality=.9)=>new Promise((resolve,reject)=>c.toBlob(b=>b?resolve(b):reject(Error('画像を書き出せません。')),'image/jpeg',quality));

export async function decode(blob) {
  // HTMLImageElement also handles orientation consistently on Safari.
  const url=URL.createObjectURL(blob), image=new Image();
  try { image.src=url; await image.decode(); return image; }
  catch { throw Error('画像を読み込めません。JPEG・PNG・WebP形式で再度選択してください。'); }
  finally { URL.revokeObjectURL(url); }
}

export async function normalize(blob,maxEdge=1800) {
  const image=await decode(blob), factor=Math.min(1,maxEdge/Math.max(image.naturalWidth,image.naturalHeight));
  const c=canvas(image.naturalWidth*factor,image.naturalHeight*factor),ctx=c.getContext('2d');
  ctx.fillStyle='white';ctx.fillRect(0,0,c.width,c.height);ctx.drawImage(image,0,0,c.width,c.height);
  const result=await toBlob(c,.94); c.width=c.height=0; return result;
}

export async function rotate(blob,degrees=90) {
  if(!Number.isFinite(degrees))throw Error('回転角度が不正です。');
  const angle=degrees*Math.PI/180,image=await decode(blob),cos=Math.abs(Math.cos(angle)),sin=Math.abs(Math.sin(angle));
  const width=Math.ceil(image.naturalWidth*cos+image.naturalHeight*sin-1e-8),height=Math.ceil(image.naturalWidth*sin+image.naturalHeight*cos-1e-8);
  const c=canvas(width,height),ctx=c.getContext('2d');
  ctx.fillStyle='white';ctx.fillRect(0,0,c.width,c.height);
  ctx.translate(c.width/2,c.height/2);ctx.rotate(angle);ctx.drawImage(image,-image.naturalWidth/2,-image.naturalHeight/2);
  const result=await toBlob(c,.94);c.width=c.height=0;return result;
}

export async function applyCorrectionPlan(blob,input){
  const plan=validateCorrectionPlan(input);
  if(plan.needsReview)return {blob,applied:false,needsReview:true};
  const corrected=await crop(blob,plan.safeCorners,plan.brightness,plan.contrast,false);
  const degrees=plan.rotation_clockwise+plan.deskew_degrees;
  return {blob:Math.abs(degrees)>.1?await rotate(corrected,degrees):corrected,applied:true,needsReview:false};
}

export async function crop(blob,normalizedPoints,brightness=0,contrast=0,grayscale=false) {
  const image=await decode(blob),src=canvas(image.naturalWidth,image.naturalHeight),ctx=src.getContext('2d',{willReadFrequently:true});
  ctx.drawImage(image,0,0);
  const points=normalizedPoints.map(([x,y])=>[x*src.width,y*src.height]);
  validateCorners(points);
  const distance=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
  const w=Math.max(distance(points[0],points[1]),distance(points[3],points[2]));
  const h=Math.max(distance(points[0],points[3]),distance(points[1],points[2]));
  if(w<50||h<50) throw Error('切り抜く範囲を大きくしてください。');
  const ratio=Math.min(1,1800/Math.max(w,h)),out=canvas(w*ratio,h*ratio),octx=out.getContext('2d');
  const mapping=homography(out.width,out.height,points),source=ctx.getImageData(0,0,src.width,src.height),target=octx.createImageData(out.width,out.height);
  const factor=(259*(contrast+255))/(255*(259-contrast));
  for(let y=0;y<out.height;y++) for(let x=0;x<out.width;x++) {
    const [sx,sy]=mapPoint(mapping,x,y), ix=Math.min(src.width-2,Math.max(0,Math.floor(sx))),iy=Math.min(src.height-2,Math.max(0,Math.floor(sy)));
    const dx=Math.min(1,Math.max(0,sx-ix)),dy=Math.min(1,Math.max(0,sy-iy)),offset=(y*out.width+x)*4;
    const values=[];
    for(let channel=0;channel<3;channel++) {
      const p=(px,py)=>source.data[(py*src.width+px)*4+channel];
      const sample=p(ix,iy)*(1-dx)*(1-dy)+p(ix+1,iy)*dx*(1-dy)+p(ix,iy+1)*(1-dx)*dy+p(ix+1,iy+1)*dx*dy;
      values.push(Math.min(255,Math.max(0,factor*(sample-128)+128+brightness)));
    }
    const gray=.299*values[0]+.587*values[1]+.114*values[2];
    for(let channel=0;channel<3;channel++) target.data[offset+channel]=grayscale?gray:values[channel];
    target.data[offset+3]=255;
  }
  octx.putImageData(target,0,0);const result=await toBlob(out,.94);src.width=src.height=out.width=out.height=0;return result;
}
