import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
const source=fs.readFileSync(new URL('../src/main.js',import.meta.url),'utf8');
const start=source.indexOf('function scanLocalCatalog(');
const code=source.slice(start,source.indexOf('\nfunction ',start+1));
const scan=new Function('fs','path','directoryEntries','stripProjectPrefix','isCatalogImage',`${code};return scanLocalCatalog;`)(fs,path,folder=>fs.readdirSync(folder,{withFileTypes:true}),name=>name.replace(/^\d+_/,''),entry=>entry.isFile()&&/\.(png|jpe?g)$/i.test(entry.name));
function withFiles(names,check) {
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'button-preview-'));
 try{for(const name of names){const file=path.join(root,'9676_UI_EN','9676_Loading',name);fs.mkdirSync(path.dirname(file),{recursive:true});fs.writeFileSync(file,'fixture');}check(scan(root,{animationFolder:'__disabled__'}).tabs[0].items);}finally{fs.rmSync(root,{recursive:true,force:true});}
}
test('four button states retain filenames in one row but use only Normal as preview',()=>{
 withFiles(['9676_Home_Hover.png','9676_Home_Disable.png','9676_Home_Pressed.png','9676_Home_Normal.png'],items=>{
 assert.equal(items.length,1);assert.equal(items[0].fileNames.length,4);assert.match(items[0].localPath,/_Normal.png$/);assert.equal(items[0].previewPaths,undefined);
 assert.deepEqual(items[0].fileNames.map(name=>name.match(/_([^_]+)\.png$/)[1]),['Normal','Pressed','Hover','Disable']);
 });
});
test('explicit Active is preferred and other groups remain separate',()=>{
 withFiles(['A_Normal.png','A_Active.png','A_Hover.png','other/A_Normal.png','other/A_Disable.png'],items=>{
 assert.equal(items.length,2);assert.match(items.find(item=>!item.group).localPath,/_Active.png$/);assert.match(items.find(item=>item.group==='other').localPath,/_Normal.png$/);
 });
});
test('missing active/normal falls back to the next available state',()=>{
 withFiles(['A_Disable.png','A_Hover.png','A_Pressed.png'],items=>assert.match(items[0].localPath,/_Pressed.png$/));
});
