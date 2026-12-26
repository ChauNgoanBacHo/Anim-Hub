import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {PNG} from 'pngjs';
import jpeg from 'jpeg-js';
import {regionBox,transformRegion,ocrRegions,mergeOcrRegions,fitText} from '../src/localization/model.mjs';
import {imageHeader,decodeImage,processImage} from '../src/localization/image-codec.mjs';
import {safeTarget,fingerprint,discoverImages,commonDirectory} from '../src/localization/files.mjs';
const png=(width,height,data)=>PNG.sync.write({width,height,data:Buffer.from(data)});
test('regions stay inside natural image bounds when moved, resized or typed',()=>{
  assert.deepEqual(regionBox({x:-4,y:999,width:800,height:80},100,50),{x:0,y:49,width:100,height:1});
  const region={x:10,y:15,width:30,height:20};
  assert.deepEqual(transformRegion(region,'move',-30,100,100,80),{x:0,y:60,width:30,height:20});
  assert.deepEqual(transformRegion(region,'nw',100,-100,100,80),{x:39,y:0,width:1,height:35});
});
test('Vietnamese OCR lines scale back to image pixels; rescan retains edited/manual regions',()=>{
  const detected=ocrRegions({blocks:[{paragraphs:[{lines:[{text:' LƯỢT QUAY ',confidence:96,bbox:{x0:20,y0:30,x1:160,y1:70}},{text:'noise',confidence:10,bbox:{x0:0,y0:0,x1:5,y1:5}}]}]}]},{width:100,height:50,hasAlpha:true},2);
  assert.equal(detected.length,1);assert.equal(detected[0].text,'LƯỢT QUAY');assert.equal(detected[0].method,'transparent');assert.equal(detected[0].enabled,false);
  assert.equal(detected[0].x,10);assert.equal(detected[0].width,70);
  const edited={...detected[0],replacement:'FREE SPINS',enabled:true};assert.deepEqual(mergeOcrRegions([edited],detected),[edited]);
});
test('auto font fit wraps long words and fits inside both dimensions',()=>{
  const result=fitText('FREE SPINS\nCONGRATULATIONS',100,50,40,true,(text,size)=>text.length*size*.6);
  assert.ok(result.fits);assert.ok(result.lines.length*result.lineHeight<=50);assert.ok(result.lines.every(line=>line.length*result.size*.6<=100));
});
test('PNG edits preserve every outside pixel including hidden RGB and partial alpha',()=>{
  const data=Buffer.alloc(12*8*4);for(let i=0;i<data.length;i++)data[i]=i*13%256;
  const source=png(12,8,data),patch=png(3,2,Buffer.alloc(3*2*4));
  const output=processImage(source,[{x:4,y:3,width:3,height:2,png:patch.toString('base64')}]);const decoded=decodeImage(output.bytes);
  assert.equal(decoded.width,12);assert.equal(decoded.height,8);
  for(let y=0;y<8;y++)for(let x=0;x<12;x++){const offset=(y*12+x)*4;assert.deepEqual(decoded.data.subarray(offset,offset+4),x>=4&&x<7&&y>=3&&y<5?Buffer.alloc(4):data.subarray(offset,offset+4));}
  assert.deepEqual(processImage(source,[]).bytes,source);
  assert.throws(()=>processImage(source,[{x:11,y:7,width:3,height:2,png:patch.toString('base64')}]),/vượt/);
});
test('JPEG exports keep format/dimensions and untouched assets remain byte identical',()=>{
  const source=jpeg.encode({width:8,height:6,data:Buffer.alloc(8*6*4,255)},95).data;
  assert.deepEqual(processImage(source,[]).bytes,source);
  const patch=png(2,2,Buffer.alloc(16,255));const result=processImage(source,[{x:1,y:1,width:2,height:2,png:patch.toString('base64')}]);
  assert.deepEqual(imageHeader(result.bytes),{width:8,height:6,mime:'image/jpeg',hasAlpha:false});
});
test('recursive import preserves distinct paths, ignores symlinks; exports reject traversal/symlink folders',async()=>{
  const root=await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(),'localization-test-')));
  try {for(const name of ['one','two','output'])await fs.mkdir(path.join(root,name));for(const name of ['one','two'])await fs.writeFile(path.join(root,name,'same.png'),'test');await fs.writeFile(path.join(root,'one','skip.meta'),'test');
    if(process.platform!=='win32'){await fs.symlink(path.join(root,'one'),path.join(root,'link'),'dir');await assert.rejects(safeTarget(root,'link/same.png'),/symlink/);}
    const files=await discoverImages(root);assert.equal(files.length,2);assert.equal(commonDirectory(files),root);assert.equal(await safeTarget(root,'one/new.png'),path.join(root,'one/new.png'));
    await assert.rejects(safeTarget(root,'../outside.png'),/hợp lệ/);assert.equal(await fingerprint(path.join(root,'absent.png')),null);assert.ok(await fingerprint(files[0]));
  }finally {await fs.rm(root,{recursive:true,force:true,maxRetries:5,retryDelay:100});}
});

test('Vietnamese work list excludes English, numbers, pending and empty images',async()=>{
  const {visibleAssets}=await import('../src/localization/model.mjs');
  const items=[{id:'blank',status:'done',regions:[]},{id:'vi',status:'done',regions:[{text:'LƯỢT QUAY'}]},{id:'en',status:'done',regions:[{text:'FREE SPINS'}]},{id:'digits',status:'done',regions:[{text:'123,456.00'}]},{id:'pending',status:'pending',regions:[]}];
  assert.deepEqual(visibleAssets(items).map(item=>item.id),['vi']);
});
test('Vietnamese detection handles composed/decomposed accents and unaccented game phrases; unchecked assets stay unchecked on rescan',async()=>{
  const {isVietnameseText,autoIncludeVietnamese,selectedAssets,preserveLetterCase}=await import('../src/localization/language.mjs');
  for(const text of ['LƯỢT QUAY','Tiền cược','Miễn phí'.normalize('NFD'),'LICH SU','QUAY'])assert.ok(isVietnameseText(text),text);
  for(const text of ['FREE SPINS','TOTAL WIN','BUY BONUS','WIN TO PLAY','123,456.00','JACKPOT','SOUND ON','CONFIRM','FRÉE SPINS','TÓTAL WIN'])assert.equal(isVietnameseText(text),false,text);
  const item={regions:[{text:'BẮT ĐẦU'}]};autoIncludeVietnamese(item);assert.equal(item.included,true);assert.equal(selectedAssets([item]).length,1);
  item.included=false;item.inclusionTouched=true;autoIncludeVietnamese(item);assert.equal(item.included,false);assert.equal(selectedAssets([item]).length,0);
  assert.equal(preserveLetterCase('MIỄN PHÍ','Free'),'FREE');
});
test('translation model caches complete files, retries interrupted downloads and works with network unavailable',async()=>{
  const {prepareTranslationModel}=await import('../src/localization/model-cache.mjs');
  const {TRANSLATION_FILES}=await import('../src/localization/translation-model.mjs');
  const root=await fs.mkdtemp(path.join(os.tmpdir(),'local-model-test-'));let calls=0;
  try {
    await prepareTranslationModel(root,{fetchFile:async()=>{calls++;return new Response('model-content',{headers:{'content-length':'13'}});}});
    assert.equal(calls,TRANSLATION_FILES.length);
    await prepareTranslationModel(root,{fetchFile:async()=>{throw new Error('offline');}});
    await fs.rm(path.join(root,TRANSLATION_FILES[0]));
    const controller=new AbortController();
    await assert.rejects(prepareTranslationModel(root,{signal:controller.signal,fetchFile:async()=>{controller.abort();return new Response('model-content');}}));
    await assert.rejects(fs.stat(path.join(root,TRANSLATION_FILES[0])));await assert.rejects(fs.stat(path.join(root,TRANSLATION_FILES[0]+'.part')));
  }finally {await fs.rm(root,{recursive:true,force:true,maxRetries:5,retryDelay:100});}
});

test('game glossary translates whole labels consistently without changing existing English',async()=>{
  const {glossaryTranslation}=await import('../src/localization/glossary.mjs');
  assert.equal(glossaryTranslation('LƯỢT QUAY'),'SPINS');assert.equal(glossaryTranslation('TIỀN CƯỢC'),'BET');assert.equal(glossaryTranslation('LƯỢT QUAY MIỄN PHÍ'),'FREE SPINS');
  assert.equal(glossaryTranslation('FREE SPINS'),null);assert.equal(glossaryTranslation('Chúc mừng bạn vừa nhận được phần thưởng'),null);
});
