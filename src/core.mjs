export const MAX_PAGES = 30;
export const MAX_FILE_BYTES = 25 * 1024 * 1024;
export const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.file';

export function filename(title) {
  const cleaned = String(title || '').replace(/[\\/:*?"<>|\u0000-\u001f]/g, ' ').trim().replace(/\.pdf$/i, '').slice(0, 100);
  return (cleaned || 'スキャン') + '.pdf';
}

export function assertCapacity(current, added) {
  if (current + added > MAX_PAGES) throw Error(`1文書は${MAX_PAGES}ページまでです。文書を分けて保存してください。`);
}

export function validClientId(value) {
  return /^[0-9]+-[a-z0-9]+\.apps\.googleusercontent\.com$/.test(value);
}

export function moveItem(items, from, delta) {
  const to = from + delta;
  if (from < 0 || from >= items.length || to < 0 || to >= items.length) return items;
  const next = [...items];
  [next[from], next[to]] = [next[to], next[from]];
  return next;
}

// Maps destination rectangle coordinates to the four user-selected source corners.
export function homography(width, height, points) {
  const destination = [[0, 0], [width, 0], [width, height], [0, height]];
  const matrix = [];
  destination.forEach(([x, y], i) => {
    const [u, v] = points[i];
    matrix.push([x,y,1,0,0,0,-u*x,-u*y,u]);
    matrix.push([0,0,0,x,y,1,-v*x,-v*y,v]);
  });
  for (let k=0;k<8;k++) {
    let pivot=k;
    for(let j=k+1;j<8;j++) if(Math.abs(matrix[j][k])>Math.abs(matrix[pivot][k])) pivot=j;
    [matrix[k],matrix[pivot]]=[matrix[pivot],matrix[k]];
    const divisor=matrix[k][k];
    if(Math.abs(divisor)<1e-10) throw Error('四隅を広げて指定してください。');
    for(let j=k;j<9;j++) matrix[k][j]/=divisor;
    for(let i=0;i<8;i++) if(i!==k) {
      const ratio=matrix[i][k];
      for(let j=k;j<9;j++) matrix[i][j]-=ratio*matrix[k][j];
    }
  }
  return [...matrix.map(row=>row[8]),1];
}

export function mapPoint(h,x,y) {
  const d=h[6]*x+h[7]*y+1;
  return [(h[0]*x+h[1]*y+h[2])/d,(h[3]*x+h[4]*y+h[5])/d];
}

export function validateCorners(points) {
  if(points.length!==4 || points.some(p=>p.some(v=>!Number.isFinite(v)))) throw Error('四隅の位置が不正です。');
  const crosses=points.map((p,i)=> {
    const q=points[(i+1)%4],r=points[(i+2)%4];
    return (q[0]-p[0])*(r[1]-q[1])-(q[1]-p[1])*(r[0]-q[0]);
  });
  if(crosses.some(v=>v<=1)) throw Error('四隅が交差しています。左上・右上・右下・左下の順に指定してください。');
}
