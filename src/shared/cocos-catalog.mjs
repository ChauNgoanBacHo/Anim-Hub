import fs from 'node:fs';
import path from 'node:path';
const imageFolder = name => /(?:^|_)images$/i.test(name);
const prefabFolder = name => /(?:^|_)prefabs$/i.test(name);
const imageFile = name => /\.(png|jpe?g|webp|gif|bmp)$/i.test(name);
const entries = folder => fs.readdirSync(folder,{withFileTypes:true})
  .filter(entry=>!entry.name.startsWith('.'))
  .sort((a,b)=>a.name.localeCompare(b.name,undefined,{numeric:true,sensitivity:'base'}));

export function scanCocosCategory(categoryPath) {
  const children=entries(categoryPath);
  const projectAtRoot=children.some(entry=>entry.isDirectory() && (imageFolder(entry.name)||prefabFolder(entry.name)) || entry.isFile() && /\.prefab$/i.test(entry.name));
  const groups=projectAtRoot ? [{name:path.basename(categoryPath),folder:categoryPath,group:''}] : children.filter(entry=>entry.isDirectory()).map(entry=>({name:entry.name,folder:path.join(categoryPath,entry.name),group:entry.name}));
  let visited=0;
  return groups.flatMap(group=>{
    const images=[],prefabs=[];
    function visit(folder,inImages=false,depth=0) {
      if(depth>24)throw new Error(`Cocos có quá nhiều thư mục lồng nhau: ${group.name}`);
      for(const entry of entries(folder)) {
        if(++visited>8000)throw new Error('Folder Cocos quá lớn. Hãy chọn nguồn asset nhỏ hơn.');
        const full=path.join(folder,entry.name);
        if(entry.isDirectory()) {
          if(/^(library|temp|build|node_modules)$/i.test(entry.name))continue;
          visit(full,inImages||imageFolder(entry.name),depth+1);
        } else if(entry.isFile()) {
          if(inImages && imageFile(entry.name))images.push(full);
          if(/\.prefab$/i.test(entry.name))prefabs.push(full);
        }
        // Never follow symlinks or read Cocos .meta/cache files as assets.
      }
    }
    visit(group.folder);
    if(!images.length&&!prefabs.length)return [];
    const names=prefabs.map(file=>path.basename(file).replace(/\.prefab$/i,''));
    const description=prefabs.length ? `File ${group.name} có ${prefabs.length} prefabs:\n${names.map(name=>`- ${name}`).join('\n')}` : '';
    return [{name:group.name,kind:'cocos',type:'Cocos',group:group.group,localPath:group.folder,pngPaths:images,
      fileNames:names.length?names:images.map(file=>path.relative(group.folder,file)),description}];
  });
}
