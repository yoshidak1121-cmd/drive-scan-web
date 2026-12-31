import test from 'node:test';
import assert from 'node:assert/strict';
import {filename,assertCapacity,homography,mapPoint,validateCorners,moveItem,validClientId} from '../src/core.mjs';
test('PDF filenames remove path separators and preserve Japanese',()=>{
  assert.equal(filename('../領収書/2026.pdf'),'.. 領収書 2026.pdf');
  assert.equal(filename(''),'スキャン.pdf');
  assert(!filename('a\nb').includes('\n'));
});
test('page limits reject additions before changing the draft',()=>{assertCapacity(20,10);assert.throws(()=>assertCapacity(30,1));});
test('page reordering preserves each item and rejects out-of-range moves',()=>{
  assert.deepEqual(moveItem(['a','b','c'],1,-1),['b','a','c']);assert.deepEqual(moveItem(['a','b'],0,-1),['a','b']);
});
test('OAuth config accepts client IDs but not secrets or URLs',()=>{
  assert(validClientId('123456789-abcdef.apps.googleusercontent.com'));assert(!validClientId('https://accounts.google.com'));assert(!validClientId('GOCSPX-secret'));
});
test('perspective mapping maps all four destination corners accurately',()=>{
  const corners=[[20,30],[950,70],[800,1400],[60,1300]],h=homography(600,900,corners);
  [[0,0],[600,0],[600,900],[0,900]].forEach(([x,y],index)=>{
    const actual=mapPoint(h,x,y);actual.forEach((value,j)=>assert(Math.abs(value-corners[index][j])<1e-7));
  });
});
test('identity mapping preserves interior coordinates',()=>{
  const h=homography(100,200,[[0,0],[100,0],[100,200],[0,200]]);assert.deepEqual(mapPoint(h,45,70),[45,70]);
});
test('crossed or collapsed crop corners are rejected',()=>{
  validateCorners([[0,0],[100,0],[100,100],[0,100]]);
  assert.throws(()=>validateCorners([[0,0],[100,100],[100,0],[0,100]]));
  assert.throws(()=>homography(100,100,[[0,0],[0,0],[0,0],[0,0]]));
});
