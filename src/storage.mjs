const DB = 'drivescan-v1';
async function open() {
  return new Promise((resolve,reject)=> {
    const request=indexedDB.open(DB,1);
    request.onupgradeneeded=()=>request.result.createObjectStore('drafts');
    request.onsuccess=()=>resolve(request.result);
    request.onerror=()=>reject(request.error);
  });
}
async function transaction(mode, action) {
  const db=await open();
  try {
    return await new Promise((resolve,reject)=> {
      const tx=db.transaction('drafts',mode);
      const request=action(tx.objectStore('drafts'));
      tx.oncomplete=()=>resolve(request.result);
      tx.onerror=()=>reject(tx.error);
      tx.onabort=()=>reject(tx.error || Error('下書きの保存が中断されました。'));
    });
  } finally { db.close(); }
}
export const loadDraft=()=>transaction('readonly',store=>store.get('current'));
export const saveDraft=draft=>transaction('readwrite',store=>store.put(draft,'current'));
export const deleteDraft=()=>transaction('readwrite',store=>store.delete('current'));
