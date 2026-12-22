import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {scanCocosCategory} from '../src/shared/cocos-catalog.mjs';
function fixture(files) {
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'cocos-catalog-'));
 for(const file of files){const target=path.join(root,file);fs.mkdirSync(path.dirname(target),{recursive:true});fs.writeFileSync(target,'fixture');}
 return {root,cleanup:()=>fs.rmSync(root,{recursive:true,force:true})};
}
test('Cocos groups nested Images only, lists real prefabs and excludes cache/meta/unrelated images',()=>{
 const {root,cleanup}=fixture(['FX/9676_Images/Coin/coin_2.png','FX/9676_Images/Coin/coin_10.png','FX/IMAGES/spark.jpg','FX/9676_Prefabs/Win.prefab','FX/9676_Prefabs/Idle.PREFAB','FX/9676_Images/Coin/coin.png.meta','FX/Scenes/thumbnail.png','FX/Library/Images/cached.png','Empty/readme.txt']);
 try{
  const items=scanCocosCategory(root);assert.equal(items.length,1);
  const [item]=items;assert.equal(item.type,'Cocos');assert.equal(item.kind,'cocos');assert.equal(item.group,'FX');
  assert.equal(item.pngPaths.length,3);assert.deepEqual(item.fileNames,['Idle','Win']);
  assert.match(item.description,/có 2 prefabs/);assert.ok(!item.pngPaths.some(file=>/thumbnail|cached|meta/.test(file)));
 }finally{cleanup();}
});
test('direct Cocos project is one row linked to the category, even with empty prefab folder',()=>{
 const {root,cleanup}=fixture(['images/frames/a.png']);
 try{const [item]=scanCocosCategory(root);assert.equal(item.group,'');assert.equal(item.pngPaths.length,1);assert.equal(item.description,'');assert.deepEqual(item.fileNames,[path.join('images','frames','a.png')]);}finally{cleanup();}
});
test('Cocos scanner skips symlinks and keeps image-less prefab projects in catalog',()=>{
 const {root,cleanup}=fixture(['OnlyPrefabs/Prefabs/Demo.prefab','FX/images/one.png']);
 try{fs.symlinkSync(root,path.join(root,'FX','images','loop'),'dir');const items=scanCocosCategory(root);assert.equal(items.length,2);assert.equal(items.find(item=>item.name==='OnlyPrefabs').pngPaths.length,0);assert.equal(items.find(item=>item.name==='FX').pngPaths.length,1);}finally{cleanup();}
});

test('animation catalog includes Cocos alongside existing Spine categories',()=>{
 const {root,cleanup}=fixture(['9676_Animation/9676_Cocos/Coins/Images/frame.png','9676_Animation/9676_Cocos/Coins/Prefabs/Win.prefab']);
 try{
  const spine=path.join(root,'9676_Animation','9676_Spine','Board');fs.mkdirSync(spine,{recursive:true});fs.writeFileSync(path.join(spine,'Board.json'),JSON.stringify({skeleton:{},animations:{idle:{}},skins:[]}));
  const source=fs.readFileSync(new URL('../src/main.js',import.meta.url),'utf8');const start=source.indexOf('function scanLocalCatalog(');const end=source.indexOf('\nfunction ',start+1);
  const scan=new Function('fs','path','directoryEntries','stripProjectPrefix','scanCocosCategory','readSkinNames',`${source.slice(start,end)};return scanLocalCatalog;`)(fs,path,folder=>fs.readdirSync(folder,{withFileTypes:true}),name=>name.replace(/^\d+_/,''),scanCocosCategory,()=>[]);
  const result=scan(root,{uiFolder:'__disabled__'});const cocos=result.tabs.find(tab=>tab.title==='Cocos');const existing=result.tabs.find(tab=>tab.title==='Spine');
  assert.equal(cocos.items[0].type,'Cocos');assert.equal(cocos.items[0].pngPaths.length,1);assert.equal(existing.items[0].kind,'spine');assert.match(existing.items[0].description,/idle/);
 }finally{cleanup();}
});
