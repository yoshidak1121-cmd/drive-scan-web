import {PDFDocument, PDFName, PDFNumber, pushGraphicsState, popGraphicsState, setTextRenderingMode, TextRenderingMode} from 'pdf-lib';
import fontkit from '@pdf-lib/fontkit';
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import {canvas,decode,toBlob} from './image.mjs';
import {assertCapacity} from './core.mjs';
pdfjs.GlobalWorkerOptions.workerSrc = new URL('./assets/pdf.worker.mjs',document.baseURI).href;

let fontBytes;
export async function createPDF(pages,quality,progress) {
  if(!pages.length) throw Error('ページを追加してください。');
  const pdf=await PDFDocument.create();
  pdf.setCreator('DriveScan Web');pdf.setProducer('DriveScan Web');
  let font;
  if(pages.some(page=>page.ocr?.lines?.length)) {
    fontBytes ??= fetch(new URL('./assets/NotoSansJP.ttf',document.baseURI)).then(async r=> {
      if(!r.ok) throw Error('日本語フォントを読み込めません。通信を確認してください。');return r.arrayBuffer();
    }).catch(error=>{fontBytes=undefined;throw error;});
    pdf.registerFontkit(fontkit);font=await pdf.embedFont(await fontBytes,{subset:true});
  }
  for(let index=0;index<pages.length;index++) {
    progress(`PDF作成中 ${index+1} / ${pages.length}`);
    const source=pages[index],image=await decode(source.blob),scale=Math.min(1,(quality==='small'?1200:1800)/Math.max(image.naturalWidth,image.naturalHeight));
    const c=canvas(image.naturalWidth*scale,image.naturalHeight*scale);
    c.getContext('2d').drawImage(image,0,0,c.width,c.height);
    const blob=await toBlob(c,quality==='high'?.94:quality==='small'?.5:.8);
    const embedded=await pdf.embedJpg(await blob.arrayBuffer());
    const width=image.naturalWidth>image.naturalHeight?842:595,height=width*image.naturalHeight/image.naturalWidth;
    const page=pdf.addPage([width,height]);page.drawImage(embedded,{x:0,y:0,width,height});
    if(font) for(const line of source.ocr?.lines || []) {
      if(!line.text.trim()) continue;
      const b=line.bbox,x=b.x0/image.naturalWidth*width,y=height-b.y1/image.naturalHeight*height;
      const w=(b.x1-b.x0)/image.naturalWidth*width,h=(b.y1-b.y0)/image.naturalHeight*height;
      const size=Math.max(3,Math.min(h*.85,w/Math.max(.01,font.widthOfTextAtSize(line.text,1))));
      page.pushOperators(pushGraphicsState(),setTextRenderingMode(TextRenderingMode.Invisible));
      page.drawText(line.text,{x,y,size,font});
      page.pushOperators(popGraphicsState());
    }
    c.width=c.height=0;
    await new Promise(resolve=>setTimeout(resolve,0));
  }
  return pdf.save();
}

export async function importPDF(file,currentCount,progress) {
  const document=await pdfjs.getDocument({data:await file.arrayBuffer(),isEvalSupported:false,
    cMapUrl:new URL('./assets/cmaps/',window.location.href).href,cMapPacked:true,
    standardFontDataUrl:new URL('./assets/standard_fonts/',window.location.href).href,
    wasmUrl:new URL('./assets/pdfjs-wasm/',window.location.href).href}).promise;
  try {
    assertCapacity(currentCount,document.numPages);
    const result=[];
    for(let index=1;index<=document.numPages;index++) {
      progress(`PDF取り込み中 ${index} / ${document.numPages}`);
      const page=await document.getPage(index),base=page.getViewport({scale:1});
      const viewport=page.getViewport({scale:Math.min(2,1800/Math.max(base.width,base.height))});
      const c=canvas(viewport.width,viewport.height);
      await page.render({canvasContext:c.getContext('2d'),canvas:c,viewport}).promise;
      result.push({id:crypto.randomUUID(),blob:await toBlob(c,.94),ocr:null});
      c.width=c.height=0;page.cleanup();
    }
    return result;
  } finally { await document.destroy(); }
}

export function protectPDF(bytes,password) {
  if(!/^[\x20-\x7e]{12,128}$/.test(password)) throw Error('PDFパスワードは半角英数字・記号12〜128文字で指定してください。');
  return new Promise((resolve,reject)=> {
    const worker=new Worker(new URL('./assets/protect-worker.js',document.baseURI),{type:'module'});
    const timer=setTimeout(()=>{worker.terminate();reject(Error('PDF保護処理が時間内に終わりませんでした。ページ数を減らしてください。'));},90000);
    const finish=()=>{clearTimeout(timer);worker.terminate();};
    worker.onmessage=event=> {finish();event.data.error?reject(Error(event.data.error)):resolve(new Uint8Array(event.data.bytes));};
    worker.onerror=()=>{finish();reject(Error('PDF保護機能を読み込めません。通信状況を確認してください。'));};
    worker.postMessage({bytes,password});
  });
}
