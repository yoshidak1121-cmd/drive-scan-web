import {filename,assertCapacity,validClientId,moveItem,MAX_FILE_BYTES} from './core.mjs';
import {loadDraft,saveDraft,deleteDraft} from './storage.mjs';
import {canvas,toBlob,normalize,rotate,crop} from './image.mjs';
import {recognize,releaseOCR} from './ocr.mjs';
import {createPDF,importPDF,protectPDF} from './pdf.mjs';
import * as drive from './drive.mjs';

const $=id=>document.getElementById(id);
const storageKey='drivescan-web-client-id';
let pages=[],busy=false,outputFile=null,outputId=null,outputURL=null,editingId=null,cropURL=null;
let thumbURLs=[],corners=[[0,0],[1,0],[1,1],[0,1]],saveQueue=Promise.resolve();
const defaultTitle=()=>`スキャン ${new Date().toLocaleDateString('ja-JP').replaceAll('/','-')}`;
$('document-title').value=defaultTitle();
try{$('client-id').value=localStorage.getItem(storageKey)||'';}catch{}

function status(text,percent=null) {
  $('status-text').textContent=text;
  $('progress').hidden=percent===null;
  if(percent!==null){$('progress').max=100;$('progress').value=percent;}
}
function fail(error) {
  $('error-box').textContent=error?.message || String(error);$('error-box').hidden=false;
  status('処理を完了できませんでした。下書きは残っています。');
}
function invalidate() {
  outputFile=null;outputId=null;
  if(outputURL)URL.revokeObjectURL(outputURL);outputURL=null;
  $('output').hidden=true;$('drive-result').hidden=true;syncControls();
}
function persist() {
  const snapshot=structuredClone({title:$('document-title').value,pages,savedAt:Date.now()});
  saveQueue=saveQueue.catch(()=>{}).then(()=>saveDraft(snapshot)).catch(()=>{
    $('error-box').textContent='端末の下書きを保存できません。容量またはブラウザーの設定を確認し、PDFをダウンロードして保管してください。';$('error-box').hidden=false;
  });
  return saveQueue;
}
function syncControls() {
  for(const element of document.querySelectorAll('button,input,select')) element.disabled=busy||element.dataset.edgeDisabled==='true';
  $('create-pdf').disabled=busy||!pages.length;
  $('drive-upload').disabled=busy||!outputFile||!drive.isConnected();
  $('clear-draft').disabled=busy||!pages.length;
  $('google-connect').textContent=drive.isConnected()?'Googleアカウントを切り替え':'Googleに接続';
  $('google-disconnect').hidden=!drive.isConnected();
  $('drive-account').textContent=drive.isConnected()?drive.account():'Googleアカウントは未接続です';
}
async function run(operation) {
  if(busy)return;busy=true;$('error-box').hidden=true;syncControls();
  try{await operation();}catch(error){fail(error);}
  finally{busy=false;syncControls();}
}

function renderPages() {
  for(const url of thumbURLs)URL.revokeObjectURL(url);thumbURLs=[];
  const container=$('pages');container.replaceChildren();
  pages.forEach((page,index)=>{
    const card=document.createElement('article');card.className='page-card';
    const image=document.createElement('img');image.className='page-thumb';image.alt=`ページ${index+1}`;image.loading='lazy';
    const url=URL.createObjectURL(page.blob);thumbURLs.push(url);image.src=url;
    const info=document.createElement('div');info.className='page-info';
    const heading=document.createElement('strong');heading.textContent=`ページ ${index+1}`;
    const state=document.createElement('p');state.className='page-state';state.textContent=page.ocr?'文字認識済み':'文字認識待ち';
    const actions=document.createElement('div');actions.className='page-actions';
    const button=(text,label,handler,disabled=false)=>{
      const b=document.createElement('button');b.textContent=text;b.setAttribute('aria-label',`ページ${index+1}：${label}`);b.disabled=disabled;b.onclick=handler;actions.append(b);return b;
    };
    button('補正','画像を補正',()=>openCrop(page));
    button('回転','90度回転',()=>run(async()=>{page.blob=await rotate(page.blob);page.ocr=null;invalidate();renderPages();await persist();status('ページを回転しました。');}));
    button('文字','文字認識・修正',()=>run(async()=>{await ocrPage(page,index);renderPages();openText(page);}));
    const up=button('前へ','前のページへ',()=>{pages=moveItem(pages,index,-1);invalidate();renderPages();persist();},index===0);up.dataset.edgeDisabled=index===0?'true':'false';
    const down=button('後へ','後ろのページへ',()=>{pages=moveItem(pages,index,1);invalidate();renderPages();persist();},index===pages.length-1);down.dataset.edgeDisabled=index===pages.length-1?'true':'false';
    if(page.original)button('元画像','元の画像へ戻す',()=>{page.blob=page.original;page.ocr=null;invalidate();renderPages();persist();});
    button('削除','削除',()=>{pages=pages.filter(p=>p.id!==page.id);invalidate();renderPages();persist();status('ページを削除しました。');}).className='danger';
    info.append(heading,state,actions);card.append(image,info);container.append(card);
  });
  $('page-count').textContent=`${pages.length}ページ`;
  $('capture-area').hidden=pages.length>0;$('add-more').hidden=pages.length===0;
  syncControls();
}

async function addFiles(files) {
  const added=[];
  for(const file of files) {
    if(file.size>MAX_FILE_BYTES)throw Error(`${file.name}は25MBを超えています。小さいファイルを選択してください。`);
    status(`${file.name}を取り込んでいます…`);
    if(file.type==='application/pdf'||/\.pdf$/i.test(file.name)) added.push(...await importPDF(file,pages.length+added.length,status));
    else if(file.type.startsWith('image/')||/\.(jpe?g|png|webp|heic|heif)$/i.test(file.name)) {
      assertCapacity(pages.length+added.length,1);
      added.push({id:crypto.randomUUID(),blob:await normalize(file),ocr:null});
    } else throw Error(`${file.name}は対応する画像・PDFではありません。`);
  }
  assertCapacity(pages.length,added.length);pages.push(...added);invalidate();renderPages();await persist();
  status(`${added.length}ページを追加しました。必要に応じて「補正」で四隅を調整してください。`);
}
$('camera-button').onclick=$('camera-more').onclick=()=>$('camera-input').click();
$('add-files').onclick=$('files-more').onclick=()=>$('files-input').click();
for(const id of ['camera-input','files-input']) $(id).onchange=event=>{
  const files=[...event.target.files];event.target.value='';if(files.length)run(()=>addFiles(files));
};
$('sample-button').onclick=()=>run(async()=>{
  const c=canvas(1200,1600),ctx=c.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,c.width,c.height);
  ctx.fillStyle='#17352f';ctx.font='bold 64px sans-serif';ctx.fillText('DriveScan SAMPLE',90,180);
  ctx.font='38px sans-serif';ctx.fillText('Document scanning test',90,300);ctx.fillText('Invoice No. TEST-12345',90,400);
  ctx.fillText('Total: 12,345 JPY',90,500);ctx.fillText('This is fictional sample data.',90,650);
  ctx.fillStyle='#17654e';ctx.fillRect(90,760,1020,5);ctx.fillStyle='#333';ctx.font='36px sans-serif';
  ctx.fillText('日本語の文字認識テスト',90,900);ctx.fillText('領収書・会議メモ・書類の整理',90,990);
  const blob=await toBlob(c);c.width=c.height=0;
  await addFiles([new File([blob],'sample.jpg',{type:'image/jpeg'})]);
});
$('document-title').oninput=()=>{invalidate();persist();};
for(const id of ['quality','ocr-enabled','pdf-password']) $(id).oninput=invalidate;

async function ocrPage(page,index) {
  if(page.ocr)return;
  status(`文字認識中 ${index+1} / ${pages.length}（初回はデータを読み込みます）`,0);
  page.ocr=await recognize(page.blob,percent=>status(`文字認識中 ${index+1} / ${pages.length}`,percent));
  invalidate();await persist();status(`ページ${index+1}の文字認識が完了しました。`);
}
$('create-pdf').onclick=()=>run(async()=>{
  invalidate();
  await saveQueue;
  const password=$('pdf-password').value;
  if(password&&!/^[\x20-\x7e]{12,128}$/.test(password))throw Error('PDFパスワードは半角英数字・記号12〜128文字で入力してください。');
  if($('ocr-enabled').checked)for(let index=0;index<pages.length;index++)await ocrPage(pages[index],index);
  await releaseOCR();
  let bytes=await createPDF($('ocr-enabled').checked?pages:pages.map(p=>({...p,ocr:null})),$('quality').value,status);
  if(password){status('PDFにパスワードを設定しています…');bytes=await protectPDF(bytes,password);}
  if(outputURL)URL.revokeObjectURL(outputURL);
  outputFile=new File([bytes],filename($('document-title').value),{type:'application/pdf'});outputId=crypto.randomUUID();
  outputURL=URL.createObjectURL(outputFile);$('download-pdf').href=outputURL;$('download-pdf').download=outputFile.name;
  $('output-size').textContent=`${pages.length}ページ / ${(outputFile.size/1024/1024).toFixed(2)} MB${password?' / パスワード付き':''}`;
  $('output').hidden=false;renderPages();status('PDFができました。「共有」または「Driveに保存」で保管してください。');
});
$('share-pdf').onclick=async()=>{
  if(!outputFile)return;
  if(navigator.canShare?.({files:[outputFile]})){
    try{await navigator.share({files:[outputFile],title:outputFile.name});status('共有メニューにPDFを渡しました。保存結果は選択先で確認してください。');}
    catch(error){if(error.name!=='AbortError')fail(error);}
  }else $('download-pdf').click();
};

function openCrop(page) {
  editingId=page.id;corners=[[0,0],[1,0],[1,1],[0,1]];
  $('brightness').value=$('contrast').value=0;$('grayscale').checked=false;
  if(cropURL)URL.revokeObjectURL(cropURL);cropURL=URL.createObjectURL(page.blob);$('crop-image').src=cropURL;
  updateCorners();filterPreview();$('edit-dialog').showModal();
}
function updateCorners() {
  $('crop-polygon').setAttribute('points',corners.map(([x,y])=>`${x*100},${y*100}`).join(' '));
  for(const handle of document.querySelectorAll('.corner')) {
    const [x,y]=corners[Number(handle.dataset.corner)];handle.style.left=`${x*100}%`;handle.style.top=`${y*100}%`;
  }
}
for(const handle of document.querySelectorAll('.corner')) {
  handle.onpointerdown=event=>{event.preventDefault();handle.setPointerCapture(event.pointerId);};
  handle.onpointermove=event=>{
    if(!handle.hasPointerCapture(event.pointerId))return;
    const r=$('crop-stage').getBoundingClientRect();corners[Number(handle.dataset.corner)]=[
      Math.min(1,Math.max(0,(event.clientX-r.left)/r.width)),Math.min(1,Math.max(0,(event.clientY-r.top)/r.height))];updateCorners();
  };
  handle.onpointerup=event=>{if(handle.hasPointerCapture(event.pointerId))handle.releasePointerCapture(event.pointerId);};
  handle.onkeydown=event=>{
    const delta={ArrowLeft:[-.01,0],ArrowRight:[.01,0],ArrowUp:[0,-.01],ArrowDown:[0,.01]}[event.key];
    if(delta){event.preventDefault();const i=Number(handle.dataset.corner);corners[i]=corners[i].map((v,j)=>Math.max(0,Math.min(1,v+delta[j])));updateCorners();}
  };
}
function filterPreview(){$('crop-image').style.filter=`brightness(${1+Number($('brightness').value)/100}) contrast(${1+Number($('contrast').value)/100}) grayscale(${$('grayscale').checked?1:0})`;}
for(const id of ['brightness','contrast','grayscale'])$(id).oninput=filterPreview;
$('crop-reset').onclick=()=>{corners=[[0,0],[1,0],[1,1],[0,1]];updateCorners();};
$('crop-apply').onclick=()=>run(async()=>{
  const page=pages.find(p=>p.id===editingId);if(!page)return;
  status('画像を補正しています…');await new Promise(resolve=>setTimeout(resolve,20));
  const blob=await crop(page.blob,corners,Number($('brightness').value),Number($('contrast').value),$('grayscale').checked);
  page.original ??= page.blob;page.blob=blob;page.ocr=null;$('edit-dialog').close();invalidate();renderPages();await persist();status('画像を補正しました。');
});
function openText(page) {
  $('ocr-lines').replaceChildren();
  if(!page.ocr.lines.length){const p=document.createElement('p');p.textContent='文字を認識できませんでした。明るさ・向きを補正して再度お試しください。';$('ocr-lines').append(p);}
  page.ocr.lines.forEach((line,index)=>{
    const input=document.createElement('textarea');input.className='ocr-line';input.value=line.text;input.setAttribute('aria-label',`認識した文字 ${index+1}`);
    input.oninput=()=>{page.ocr.lines[index].text=input.value;invalidate();persist();};
    $('ocr-lines').append(input);
  });$('text-dialog').showModal();
}

$('settings-open').onclick=$('oauth-help').onclick=()=>$('settings-dialog').showModal();
for(const button of document.querySelectorAll('[data-close]')) button.onclick=()=>$(button.dataset.close).close();
$('save-settings').onclick=()=>{
  const id=$('client-id').value.trim();if(!validClientId(id)){fail(Error('Google Cloudで発行した「ウェブアプリケーション」のクライアントIDを入力してください。'));return;}
  try{localStorage.setItem(storageKey,id);drive.disconnect();syncControls();$('settings-dialog').close();status('設定を保存しました。「Googleに接続」を押してください。');}catch{fail(Error('このブラウザーに設定を保存できません。'));}
};
$('google-connect').onclick=()=>{
  try {drive.connect($('client-id').value.trim(),(error)=>{if(error){fail(error);return;}status('Google Driveに接続しました。送信先アカウントを確認してください。');syncControls();});}
  catch(error){fail(error);if(!validClientId($('client-id').value.trim()))$('settings-dialog').showModal();}
};
$('google-disconnect').onclick=()=>{drive.disconnect();syncControls();status('このアプリからログアウトしました。Google側の許可はGoogleアカウント設定で管理できます。');};
$('drive-upload').onclick=()=>run(async()=>{
  if(!outputFile)throw Error('先にPDFを作成してください。');
  const url=await drive.upload(outputFile,outputId,status);$('drive-result').href=url;$('drive-result').hidden=false;status('Google Driveの「DriveScan」フォルダーに保存しました。');
});
$('clear-draft').onclick=()=>$('clear-dialog').showModal();
$('confirm-clear').onclick=()=>run(async()=>{
  await saveQueue;await deleteDraft();pages=[];invalidate();$('document-title').value=defaultTitle();$('pdf-password').value='';$('clear-dialog').close();renderPages();await persist();status('下書きを削除しました。新しい文書を作成できます。');
});
window.addEventListener('pagehide',()=>persist());
window.addEventListener('focus',syncControls);
window.addEventListener('unhandledrejection',event=>{fail(event.reason);});

async function start() {
  busy=true;syncControls();
  try{const saved=await loadDraft();if(saved?.pages?.length){pages=saved.pages;$('document-title').value=saved.title||defaultTitle();status('前回の下書きを復元しました。');}}
  catch{fail(Error('下書きを復元できません。このブラウザーの保存設定を確認してください。'));}
  finally{busy=false;renderPages();}
  if('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch(()=>{});
}
start();
