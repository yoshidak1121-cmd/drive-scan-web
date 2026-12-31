import createModule from '@neslinesli93/qpdf-wasm';
self.onmessage=async ({data:{bytes,password}})=> {
  let q;
  try {
    if(!/^[\x20-\x7e]{12,128}$/.test(password)) throw Error('パスワードの形式が不正です。');
    q=await createModule({locateFile:()=>new URL('./qpdf.wasm',self.location.href).href,
      noInitialRun:true,noExitRuntime:true,print:()=>{},printErr:()=>{}});
    const invoke=args=>{try{return q.callMain(args);}catch(error){if(typeof error.status==='number')return error.status;throw error;}};
    q.FS.writeFile('/input.pdf',new Uint8Array(bytes));
    const owner=Array.from(crypto.getRandomValues(new Uint8Array(32)),x=>x.toString(16).padStart(2,'0')).join('');
    const code=invoke(['--encrypt',password,owner,'256','--','/input.pdf','/output.pdf']);
    if(code!==0&&code!==3) throw Error('パスワード付きPDFの生成に失敗しました。');
    q.FS.writeFile('/password.txt',new TextEncoder().encode(password+'\n'));
    if(invoke(['--password-file=/password.txt','--is-encrypted','/output.pdf'])!==0) throw Error('PDFの保護状態を確認できません。');
    const check=invoke(['--password-file=/password.txt','--check','/output.pdf']);
    if(check!==0&&check!==3) throw Error('設定したパスワードでPDFを開けません。');
    self.postMessage({bytes:q.FS.readFile('/output.pdf')});
  } catch(error) { self.postMessage({error:error.message || 'PDFの保護処理に失敗しました。'}); }
  finally { if(q) for(const name of ['input.pdf','output.pdf','password.txt']) try{q.FS.unlink('/'+name);}catch{} }
};
