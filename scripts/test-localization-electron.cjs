/* Integration test for the built app. Uses an isolated profile and temporary fixtures. */
const fs=require('node:fs/promises');
const path=require('node:path');
const os=require('node:os');
const assert=require('node:assert/strict');
if(!process.versions.electron){
  const {spawnSync}=require('node:child_process');
  const result=spawnSync(require('electron'),[__filename],{stdio:'inherit',env:{...process.env,ELECTRON_RUN_AS_NODE:''}});process.exit(result.status??1);
}
const {app,BrowserWindow,dialog}=require('electron');
const root=path.resolve(__dirname,'..');
let temporary,window,evalJs;
const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function until(expression,timeout=30000){const started=Date.now();while(Date.now()-started<timeout){const result=await evalJs(expression);if(result)return result;await delay(100);}throw new Error('Timed out: '+expression);}
(async()=>{
  temporary=await fs.mkdtemp(path.join(os.tmpdir(),'xom-localization-e2e-'));
  app.setPath('userData',path.join(temporary,'profile'));app.getAppPath=()=>root;
  let overwriteResponse=0,confirmations=[];
  dialog.showOpenDialog=async(_owner,options)=>({canceled:false,filePaths:[options.title==='Import folder ảnh'?path.join(temporary,'input'):path.join(temporary,'output')]});
  dialog.showMessageBox=async(_owner,options)=>{confirmations.push(options);return {response:overwriteResponse};};
  require(path.join(root,'.vite/build/main.js'));
  await app.whenReady();
  for(let i=0;i<100;i++){window=BrowserWindow.getAllWindows()[0];if(window&&!window.webContents.isLoading())break;await delay(100);}
  if(!window)throw new Error('App window not created');
  evalJs=async code=>{try{return await window.webContents.executeJavaScript(code,true);}catch(error){throw new Error(error.message+'\nScript: '+code.slice(0,500));}};
  window.webContents.on('console-message',event=>{if(event.level==='error')console.error('Renderer:',event.message);});
  await until('!!document.querySelector(`[data-module="localization"]`)');
  const fixture=await evalJs(`(()=>{const canvas=document.createElement('canvas');canvas.width=800;canvas.height=260;const ctx=canvas.getContext('2d');ctx.fillStyle='#7b2631';ctx.fillRect(0,0,800,260);ctx.strokeStyle='#dfbc68';ctx.lineWidth=12;ctx.strokeRect(14,14,772,232);ctx.fillStyle='#fff3bf';ctx.font='bold 64px Arial';ctx.textAlign='center';ctx.fillText('LƯỢT QUAY',400,150);return canvas.toDataURL('image/png').split(',')[1];})()`);
  await fs.mkdir(path.join(temporary,'input','nested'),{recursive:true});
  const png=Buffer.from(fixture,'base64');await fs.writeFile(path.join(temporary,'input','free_spin.png'),png);
  const {PNG}=require('pngjs'),jpeg=require('jpeg-js');const decoded=PNG.sync.read(png);
  const sentence=await evalJs(`(()=>{const c=document.createElement('canvas');c.width=800;c.height=260;const x=c.getContext('2d');x.fillStyle='white';x.fillRect(0,0,800,260);x.fillStyle='black';x.font='bold 40px Arial';x.textAlign='center';x.fillText('Bạn đã nhận được phần thưởng',400,150);return c.toDataURL('image/png').split(',')[1];})()`);
  await fs.writeFile(path.join(temporary,'input','nested','same.jpg'),jpeg.encode(PNG.sync.read(Buffer.from(sentence,'base64')),95).data);
  const english=await evalJs(`(()=>{const c=document.createElement('canvas');c.width=800;c.height=260;const x=c.getContext('2d');x.fillStyle='white';x.fillRect(0,0,800,260);x.fillStyle='black';x.font='bold 64px Arial';x.fillText('FREE SPINS',180,150);return c.toDataURL('image/png').split(',')[1];})()`);
  await fs.writeFile(path.join(temporary,'input','english.png'),Buffer.from(english,'base64'));
  await fs.writeFile(path.join(temporary,'input','zzz_no_text.png'),PNG.sync.write({width:300,height:120,data:Buffer.alloc(300*120*4,255)}));
  await evalJs('document.querySelector(`[data-module="localization"]`).click()');
  await evalJs('document.querySelector(`[data-loc="import-folder"]`).click()');
  await until('!document.querySelector(`.localization-progress`) && document.querySelectorAll(`.localization-asset-list button`).length===2 && !!document.querySelector(`[data-loc-overlay]`)',60000);
  assert.match(await evalJs('document.querySelector(`.localization-asset-filter`).textContent'),/2 ảnh đã loại/);
  assert.equal(await evalJs('!!document.querySelector(`[data-loc="filter"]`)'),false);
  assert.equal(await evalJs('document.querySelectorAll(`[data-loc-include]:checked`).length'),2);
  await evalJs(`(()=>{const input=document.querySelectorAll('[data-loc-include]')[1];input.checked=false;input.dispatchEvent(new Event('input',{bubbles:true}));})()`);
  assert.equal(await evalJs('document.querySelectorAll(`[data-loc-include]:checked`).length'),1);
  console.log('PASS: OCR filters English/empty assets, auto-selects Vietnamese assets and permits per-image deselection.');
  await evalJs('document.querySelector(`[data-loc="scan-one"]`).click()');
  await until('!document.querySelector(`.localization-progress`)',60000);
  const regions=await evalJs('[...document.querySelectorAll(`.localization-region-list button`)].map(button=>button.textContent)');
  assert.ok(regions.some(text=>/LƯỢT|QUAY/.test(text)),JSON.stringify(regions));
  console.log('PASS: bundled offline Vietnamese OCR detected:',regions.join(', '));
  await evalJs('document.querySelector(`.localization-region-list button`).click()');
  await evalJs(`(()=>{const field=document.querySelector('[data-loc-field="replacement"]');field.value='FREE SPINS';field.dispatchEvent(new Event('input',{bubbles:true}));})()`);
  assert.equal(await evalJs('document.querySelector(`[data-loc-field="enabled"]`).checked'),true);
  await delay(100);
  // Draw a second manual region, move and resize it in natural image coordinates.
  await evalJs(`(()=>{document.querySelector('[data-loc="draw"]').click();const svg=document.querySelector('[data-loc-overlay]'),rect=svg.getBoundingClientRect();const fire=(name,x,y)=>svg.dispatchEvent(new PointerEvent(name,{bubbles:true,pointerId:1,button:0,clientX:rect.left+x/800*rect.width,clientY:rect.top+y/260*rect.height}));svg.setPointerCapture=()=>{};fire('pointerdown',40,190);fire('pointermove',140,230);fire('pointerup',140,230);})()`);
  assert.equal(await evalJs('document.querySelectorAll(`.localization-region-list button`).length'),2);
  await evalJs(`(()=>{const svg=document.querySelector('[data-loc-overlay]'),target=svg.querySelector('[data-handle="se"]'),r=svg.getBoundingClientRect();svg.setPointerCapture=()=>{};target.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,pointerId:1,button:0,clientX:r.left+140/800*r.width,clientY:r.top+230/260*r.height}));svg.dispatchEvent(new PointerEvent('pointermove',{bubbles:true,pointerId:1,clientX:r.left+160/800*r.width,clientY:r.top+235/260*r.height}));svg.dispatchEvent(new PointerEvent('pointerup',{bubbles:true,pointerId:1}));})()`);
  assert.equal(await evalJs('Number(document.querySelector(`[data-loc-field="width"]`).value)'),120);
  await evalJs(`(()=>{const svg=document.querySelector('[data-loc-overlay]'),target=svg.querySelector('[data-region]:last-child [data-handle="move"]'),r=svg.getBoundingClientRect();svg.setPointerCapture=()=>{};target.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,pointerId:1,button:0,clientX:r.left+100/800*r.width,clientY:r.top+210/260*r.height}));svg.dispatchEvent(new PointerEvent('pointermove',{bubbles:true,pointerId:1,clientX:r.left+110/800*r.width,clientY:r.top+205/260*r.height}));svg.dispatchEvent(new PointerEvent('pointerup',{bubbles:true,pointerId:1}));})()`);
  assert.equal(await evalJs('Number(document.querySelector(`[data-loc-field="x"]`).value)'),50);
  await evalJs('document.querySelector(`[data-loc="delete"]`).click()');
  await evalJs('document.querySelector(`.localization-region-list button`).click()');
  const box=await evalJs(`Object.fromEntries(['x','y','width','height'].map(key=>[key,Number(document.querySelector('[data-loc-field="'+key+'"]').value)]))`);
  const output=path.join(temporary,'output');await fs.mkdir(output);
  await evalJs(`(()=>{const input=document.querySelector('[data-loc-output]');input.value=${JSON.stringify(output)};input.dispatchEvent(new Event('input',{bubbles:true}));document.querySelector('[data-loc="export-all"]').click();})()`);
  await until('!document.querySelector(`.localization-progress`)');
  const exported=PNG.sync.read(await fs.readFile(path.join(output,'free_spin.png')));
  assert.equal(exported.width,800);assert.equal(exported.height,260);let differences=0;
  for(let y=0;y<260;y++)for(let x=0;x<800;x++){const index=(y*800+x)*4,inside=x>=box.x&&x<box.x+box.width&&y>=box.y&&y<box.y+box.height;if(!exported.data.subarray(index,index+4).equals(decoded.data.subarray(index,index+4))){assert.ok(inside,`Changed outside region at ${x},${y}`);differences++;}}
  assert.ok(differences>100);assert.deepEqual(await fs.readFile(path.join(temporary,'input','free_spin.png')),png);
  await assert.rejects(fs.stat(path.join(output,'nested','same.jpg')));
  await assert.rejects(fs.stat(path.join(output,'english.png')));await assert.rejects(fs.stat(path.join(output,'zzz_no_text.png')));
  console.log('PASS: manual region draw/resize/delete; batch export paths, excluded JPG/English/blank omitted, exact PNG outside pixels, sources unchanged.');
  // Explicit overwrite confirmation is required, and Cancel keeps the previous export.
  const before=await fs.readFile(path.join(output,'free_spin.png'));
  await evalJs('document.querySelector(`[data-loc="export-all"]`).click()');await until('!document.querySelector(`.localization-progress`)');assert.deepEqual(await fs.readFile(path.join(output,'free_spin.png')),before);
  assert.ok(confirmations.length>0);
  const ids=await evalJs('[...document.querySelectorAll(`.localization-asset-list button`)].map(button=>button.dataset.id)');
  const originalPlan=await evalJs(`window.spinePreview.localizationExportBegin({ids:${JSON.stringify(ids)},outputDir:${JSON.stringify(path.join(temporary,'input'))}})`);
  assert.equal(originalPlan,null);assert.match(confirmations.at(-1).message,/ảnh gốc/);
  const cancelledDir=path.join(temporary,'cancelled');
  const cancelPlan=await evalJs(`window.spinePreview.localizationExportBegin({ids:${JSON.stringify(ids)},outputDir:${JSON.stringify(cancelledDir)}})`);
  await evalJs(`window.spinePreview.localizationExportCancel(${JSON.stringify(cancelPlan.id)})`);
  const cancelled=await evalJs(`window.spinePreview.localizationExportAsset({planId:${JSON.stringify(cancelPlan.id)},id:${JSON.stringify(ids[0])},patches:[]}).then(()=>false,()=>true)`);assert.equal(cancelled,true);assert.deepEqual(await fs.readdir(cancelledDir),[]);
  await evalJs(`window.spinePreview.localizationExportEnd(${JSON.stringify(cancelPlan.id)})`);
  console.log('PASS: original overwrite requires explicit confirmation; cancelled export plan writes no files.');
  await evalJs('document.querySelector(`[data-loc="scan-all"]`).click()');await until('!!document.querySelector(`[data-loc="cancel"]`)');await evalJs('document.querySelector(`[data-loc="cancel"]`).click()');await until('!document.querySelector(`.localization-progress`)');
  assert.equal(await evalJs('document.querySelector(`[data-loc="scan-one"]`).disabled'),false);
  await evalJs('document.querySelector(`[data-loc="scan-one"]`).click()');await until('!document.querySelector(`.localization-progress`)',60000);
  assert.ok(await evalJs('document.querySelectorAll(`.localization-region-list button`).length>0'));
  console.log('PASS: OCR cancellation and subsequent worker restart/rescan.');
  // Re-enable the second Vietnamese image: one click downloads the local model,
  // translates the untouched Vietnamese region and renders only this image.
  await evalJs(`(()=>{document.querySelector('[data-loc="select-none"]').click();const input=document.querySelectorAll('[data-loc-include]')[1];input.checked=true;input.dispatchEvent(new Event('input',{bubbles:true}));document.querySelectorAll('.localization-asset-list button')[1].click();})()`);
  await until('!!document.querySelector(`[data-loc-overlay]`) && !!document.querySelector(`.localization-region-list button`) && document.querySelector(`.localization-preview-toolbar`).textContent.includes("same.jpg")');
  await evalJs('document.querySelector(`[data-loc="export-all"]`).click()');
  await until('!document.querySelector(`.localization-progress`)',300000);
  const failure=await evalJs('document.querySelector(`.notice.error`)?.textContent');assert.ok(!failure,failure);
  await evalJs('document.querySelector(`.localization-region-list button`).click()');
  const translation=await evalJs('document.querySelector(`[data-loc-field="replacement"]`).value');assert.ok(translation);assert.ok(!/Ư|Ợ/.test(translation),translation);assert.match(translation,/reward|prize/i);
  const translatedJpeg=await fs.readFile(path.join(output,'nested','same.jpg'));assert.equal(jpeg.decode(translatedJpeg).width,800);assert.notDeepEqual(translatedJpeg,await fs.readFile(path.join(temporary,'input','nested','same.jpg')));
  const originalFetch=global.fetch;global.fetch=async()=>{throw new Error('Test network offline');};
  try {assert.equal((await evalJs('window.spinePreview.localizationPrepareTranslation()')).ready,true);}finally {global.fetch=originalFetch;}
  console.log('PASS: real local model download, Vietnamese → English translation, selected JPEG render and persistent offline model cache:',translation);
  // Responsive layout must fit the app minimum width without horizontal page overflow.
  window.setSize(1000,800);await delay(150);
  assert.ok(await evalJs('document.documentElement.scrollWidth<=window.innerWidth'), 'Responsive page overflow');
  await fs.writeFile(path.join(temporary,'preview.png'),(await window.webContents.capturePage()).toPNG());
  console.log('PASS: overwrite cancellation. Screenshot:',path.join(temporary,'preview.png'));
  await fs.writeFile('/tmp/xom-localization-e2e-result.json',JSON.stringify({temporary,passed:true}));
  app.exit(0);
})().catch(async error=>{console.error(error);if(window&&!window.isDestroyed()){await fs.writeFile(path.join(temporary,'failure.png'),(await window.webContents.capturePage()).toPNG()).catch(()=>{});console.error('Screenshot:',path.join(temporary,'failure.png'));}app.exit(1);});
