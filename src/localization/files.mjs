import fs from 'node:fs/promises';
import path from 'node:path';
export const inside=(root,file)=>{const relative=path.relative(root,file);return relative===''||(!relative.startsWith('..'+path.sep)&&relative!=='..'&&!path.isAbsolute(relative));};
export async function fingerprint(file) {
  try {const stat=await fs.lstat(file);if(!stat.isFile()||stat.isSymbolicLink())throw new Error('Đích xuất không phải file thông thường.');return `${stat.size}:${stat.mtimeMs}:${stat.ino}`;}
  catch(error){if(error.code==='ENOENT')return null;throw error;}
}
export async function safeTarget(root,relative) {
  const target=path.resolve(root,relative);
  if(!inside(root,target)||target===root)throw new Error('Đường dẫn xuất không hợp lệ.');
  let current=root;
  for(const part of path.relative(root,path.dirname(target)).split(path.sep).filter(Boolean)) {
    current=path.join(current,part);
    try {const stat=await fs.lstat(current);if(!stat.isDirectory()||stat.isSymbolicLink())throw new Error('Folder xuất chứa symlink hoặc không phải thư mục.');}
    catch(error){if(error.code!=='ENOENT')throw error;}
  }
  const real=await fs.realpath(root);
  if(real!==root)throw new Error('Folder xuất đã thay đổi. Hãy chọn lại folder.');
  return target;
}
export async function discoverImages(root) {
  const result=[];
  async function walk(directory,depth) {
    if(depth>24)throw new Error('Cấu trúc folder quá sâu (tối đa 24 cấp).');
    for(const entry of await fs.readdir(directory,{withFileTypes:true})) {
      if(entry.isSymbolicLink())continue;
      const file=path.join(directory,entry.name);
      if(entry.isDirectory())await walk(file,depth+1);
      else if(entry.isFile()&&/\.(png|jpe?g)$/i.test(entry.name)){result.push(file);if(result.length>500)throw new Error('Mỗi lần import tối đa 500 ảnh.');}
    }
  }
  await walk(root,0);return result.sort((a,b)=>a.localeCompare(b));
}
export function commonDirectory(files) {
  let root=path.dirname(files[0]);
  while(files.some(file=>!inside(root,file))) {const parent=path.dirname(root);if(parent===root)break;root=parent;}
  return root;
}
