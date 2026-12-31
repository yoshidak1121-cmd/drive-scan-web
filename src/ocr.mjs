import {createWorker} from 'tesseract.js';
let worker;
let onProgress=()=>{};
export async function recognize(blob,progress) {
  onProgress=progress;
  worker ??= await createWorker('jpn+eng',1,{
    workerPath:new URL('./assets/tesseract/worker.min.js',document.baseURI).href,
    corePath:new URL('./assets/tesseract/core/',document.baseURI).href,
    langPath:new URL('./assets/tesseract/lang/',document.baseURI).href,
    gzip:false,
    logger:message=> { if(message.status==='recognizing text') onProgress(Math.round(message.progress*100)); }
  });
  const {data}=await worker.recognize(blob,{}, {text:true,blocks:true});
  const lines=(data.blocks || []).flatMap(block=>(block.paragraphs||[]).flatMap(paragraph=>(paragraph.lines||[]).map(line=>({text:line.text.trim(),bbox:line.bbox}))));
  return {text:data.text,lines};
}
export async function releaseOCR() { if(worker) { await worker.terminate(); worker=undefined; } }
