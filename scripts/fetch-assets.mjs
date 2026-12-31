import fs from 'node:fs/promises';
import path from 'node:path';
import {createHash} from 'node:crypto';
const root=path.resolve(import.meta.dirname,'..'),vendor=path.join(root,'vendor');
await fs.mkdir(vendor,{recursive:true});
const sources={
  'NotoSansJP.ttf':'https://raw.githubusercontent.com/google/fonts/main/ofl/notosansjp/NotoSansJP%5Bwght%5D.ttf',
  'NotoSansJP-OFL.txt':'https://raw.githubusercontent.com/google/fonts/main/ofl/notosansjp/OFL.txt',
  'jpn.traineddata':'https://raw.githubusercontent.com/tesseract-ocr/tessdata_fast/main/jpn.traineddata',
  'eng.traineddata':'https://raw.githubusercontent.com/tesseract-ocr/tessdata_fast/main/eng.traineddata',
  'qpdf-NOTICE.txt':'https://raw.githubusercontent.com/qpdf/qpdf/v12.2.0/NOTICE.md',
  'qpdf-LICENSE.txt':'https://raw.githubusercontent.com/qpdf/qpdf/v12.2.0/LICENSE.txt'
  ,'fontkit-LICENSE.txt':'https://raw.githubusercontent.com/foliojs/fontkit/master/LICENSE'
};
const lockPath=path.join(root,'asset-lock.json');
let lock={};try{lock=JSON.parse(await fs.readFile(lockPath,'utf8'));}catch{}
lock=Object.fromEntries(Object.entries(lock).filter(([name])=>name in sources));
for(const [name,url]of Object.entries(sources)) {
  const target=path.join(vendor,name);
  let bytes;try{bytes=await fs.readFile(target);}catch{}
  if(!bytes){const response=await fetch(url);if(!response.ok)throw Error(`${name}: HTTP ${response.status}`);bytes=Buffer.from(await response.arrayBuffer());await fs.writeFile(target,bytes);}
  const sha256=createHash('sha256').update(bytes).digest('hex');
  if(lock[name]&&lock[name].sha256!==sha256)throw Error(`Asset integrity mismatch: ${name}`);
  lock[name]={url,sha256,bytes:bytes.length};console.log(`Verified ${name}: ${bytes.length} bytes`);
}
await fs.writeFile(lockPath,JSON.stringify(lock,null,2)+'\n');
