import {DRIVE_SCOPE,validClientId} from './core.mjs';
let token=null, expires=0,folderId=null,identity='';
let client;
export const isConnected=()=>Boolean(token&&Date.now()<expires);
export const account=()=>identity;

export function disconnect() {token=null;expires=0;folderId=null;identity='';client=null;}

export function connect(clientId,callback) {
  if(!validClientId(clientId)) throw Error('設定画面にGoogle OAuthのクライアントIDを入力してください。');
  if(!window.google?.accounts?.oauth2) throw Error('Google認証を読み込み中です。数秒後に再度お試しください。');
  client=google.accounts.oauth2.initTokenClient({client_id:clientId,scope:DRIVE_SCOPE,
    include_granted_scopes:false,
    error_callback:()=>callback(Error('Googleのログイン画面を開けませんでした。Safariで開き、ポップアップの許可を確認してください。')),
    callback:async response=> {
      if(response.error) {callback(Error('Googleへの接続が許可されませんでした。'));return;}
      if(!google.accounts.oauth2.hasGrantedAllScopes(response,DRIVE_SCOPE)) {
        callback(Error('Driveへの保存権限を許可してください。'));return;
      }
      token=response.access_token;expires=Date.now()+(Number(response.expires_in)-60)*1000;folderId=null;
      identity='Google Driveに接続済み';
      try {
        const about=await api('https://www.googleapis.com/drive/v3/about?fields=user(displayName,emailAddress)');
        identity=about.user?.emailAddress || about.user?.displayName || identity;
      } catch { /* Drive write access still works if profile details are unavailable. */ }
      callback(null,identity);
    }});
  client.requestAccessToken({prompt:'select_account'});
}

async function api(url,options={}) {
  if(!isConnected()) throw Error('Googleに接続し直してから保存してください。');
  const headers=new Headers(options.headers);headers.set('Authorization',`Bearer ${token}`);
  const response=await fetch(url,{...options,headers});
  if(!response.ok) {
    if(response.status===401) disconnect();
    throw Error(`Google Driveの処理に失敗しました（${response.status}）。${response.status===403?'Drive API・権限・容量を確認してください。':'接続し直して再試行してください。'}`);
  }
  return response.status===204?null:response.json();
}

async function ensureFolder() {
  if(folderId) return folderId;
  const params=new URLSearchParams({q:"trashed=false and mimeType='application/vnd.google-apps.folder' and appProperties has { key='driveScanWeb' and value='v1' }",fields:'files(id)',spaces:'drive'});
  const found=await api(`https://www.googleapis.com/drive/v3/files?${params}`);
  if(found.files?.length) folderId=found.files[0].id;
  else {
    const created=await api('https://www.googleapis.com/drive/v3/files?fields=id',{method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({name:'DriveScan',mimeType:'application/vnd.google-apps.folder',appProperties:{driveScanWeb:'v1'}})});
    folderId=created.id;
  }
  return folderId;
}

// A file ID is reserved once per output/account. Retrying the same output updates that ID.
let pending=new Map();
export async function upload(file,outputId,progress) {
  if(!isConnected()) throw Error('先に「Googleに接続」を押してください。');
  const parent=await ensureFolder(),key=`${identity}:${outputId}`;
  let id=pending.get(key);
  if(!id) {
    const generated=await api('https://www.googleapis.com/drive/v3/files/generateIds?count=1&space=drive&type=files');
    id=generated.ids[0];pending.set(key,id);
  }
  // Check only the pre-generated ID belonging to this output, never other user files.
  let existing=false;
  const check=await fetch(`https://www.googleapis.com/drive/v3/files/${id}?fields=id`,{headers:{Authorization:`Bearer ${token}`}});
  if(check.ok) existing=true;
  else if(check.status!==404) throw Error(`Drive保存の状態を確認できません（${check.status}）。Googleに再接続してください。`);
  const metadata=existing?{name:file.name}:{id,name:file.name,parents:[parent]};
  progress('Google Driveに保存しています…');
  const url=`https://www.googleapis.com/upload/drive/v3/files${existing?'/'+id:''}?uploadType=resumable&fields=id,webViewLink`;
  const initiate=await fetch(url,{method:existing?'PATCH':'POST',headers:{Authorization:`Bearer ${token}`,
    'Content-Type':'application/json','X-Upload-Content-Type':'application/pdf','X-Upload-Content-Length':String(file.size)},body:JSON.stringify(metadata)});
  if(!initiate.ok)throw Error(`Driveへの送信を開始できません（${initiate.status}）。権限・容量を確認してください。`);
  const location=initiate.headers.get('Location');
  if(!location||new URL(location).origin!=='https://www.googleapis.com')throw Error('Driveのアップロード先を取得できません。');
  const result=await api(location,{method:'PUT',headers:{'Content-Type':'application/pdf'},body:file});
  return result.webViewLink || `https://drive.google.com/file/d/${result.id}/view`;
}
