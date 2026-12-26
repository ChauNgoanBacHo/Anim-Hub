import {app,ipcMain,dialog,BrowserWindow} from 'electron';
import fs from 'node:fs/promises';
import {constants} from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {prepareTranslationModel} from './model-cache.mjs';
import {translationModelPath} from './translation-model.mjs';
import {Worker} from 'node:worker_threads';
import {imageHeader} from './image-codec.mjs';
import {discoverImages,commonDirectory,fingerprint,safeTarget} from './files.mjs';
export const localizationResourcePath=()=>app.isPackaged?path.join(process.resourcesPath,'localization'):path.join(app.getAppPath(),'assets/localization');
export const translationCachePath=()=>path.join(app.getPath('userData'),'localization-models',translationModelPath());
export function registerLocalization(getRuntimeUrl) {
  const sessions=new Map(),pending=new Map();let worker,sequence=0,modelDownload;
  function work(task,bytes,patches) {
    if(!worker){
      worker=new Worker(path.join(localizationResourcePath(),'image-worker.cjs'));
      worker.on('message',message=>{const job=pending.get(message.id);if(!job)return;pending.delete(message.id);message.ok?job.resolve(message.result):job.reject(new Error(message.error));if(!pending.size)worker?.unref();});
      const fail=error=>{for(const job of pending.values())job.reject(error);pending.clear();worker=undefined;};
      worker.on('error',fail);worker.on('exit',code=>{if(code&&pending.size)fail(new Error('Image worker đã dừng. Hãy thử lại.'));});worker.unref();
    }
    worker.ref();return new Promise((resolve,reject)=>{const id=++sequence;pending.set(id,{resolve,reject});worker.postMessage({id,task,bytes,patches});});
  }
  app.on('before-quit',()=>worker?.terminate());
  function session(event) {
    if(!sessions.has(event.sender.id)){sessions.set(event.sender.id,{assets:new Map(),plans:new Map()});event.sender.once('destroyed',()=>sessions.delete(event.sender.id));}
    return sessions.get(event.sender.id);
  }
  function assetFor(event,id){const asset=session(event).assets.get(id);if(!asset)throw new Error('Asset không còn trong lần import hiện tại.');return asset;}
  async function original(asset){if(await fingerprint(asset.path)!==asset.fingerprint)throw new Error(`Ảnh gốc đã thay đổi: ${asset.relativePath}. Hãy import lại.`);return fs.readFile(asset.path);}
  ipcMain.handle('localization-runtime',()=>getRuntimeUrl());
  ipcMain.handle('localization-translation-prepare',async event=>{
    if(modelDownload)throw new Error('Model đang được tải, hãy đợi hoặc huỷ lượt trước.');
    const controller=new AbortController();modelDownload=controller;
    try {return await prepareTranslationModel(translationCachePath(),{signal:controller.signal,onProgress:progress=>{if(!event.sender.isDestroyed())event.sender.send('localization-model-progress',progress);}});}
    finally {if(modelDownload===controller)modelDownload=null;}
  });
  ipcMain.handle('localization-translation-cancel',()=>modelDownload?.abort());
  ipcMain.handle('localization-import',async(event,mode)=>{
    const result=await dialog.showOpenDialog(BrowserWindow.fromWebContents(event.sender),{title:mode==='folder'?'Import folder ảnh':'Import PNG/JPG',properties:mode==='folder'?['openDirectory']:['openFile','multiSelections'],filters:[{name:'Images',extensions:['png','jpg','jpeg']}]});
    if(result.canceled)return null;
    const selected=await Promise.all(result.filePaths.map(file=>fs.realpath(file)));
    const root=mode==='folder'?selected[0]:commonDirectory(selected);
    const files=mode==='folder'?await discoverImages(root):selected;
    if(files.length>500)throw new Error('Mỗi lần import tối đa 500 ảnh.');
    const assets=new Map(),errors=[];let total=0;
    for(const file of files){try{
      const stat=await fs.stat(file);if(stat.size>32*1024*1024)throw new Error('File vượt 32 MB.');total+=stat.size;if(total>512*1024*1024)throw new Error('Tổng ảnh vượt 512 MB.');
      const bytes=await fs.readFile(file),info=imageHeader(bytes),id=crypto.randomUUID();
      assets.set(id,{id,path:file,relativePath:path.relative(root,file),name:path.basename(file),...info,fingerprint:await fingerprint(file)});
    }catch(error){errors.push(`${path.basename(file)}: ${error.message}`);if(total>512*1024*1024)break;}}
    const current=session(event);current.assets=assets;current.plans.clear();
    return {assets:[...assets.values()].map(({path:ignored,fingerprint:stamp,...asset})=>asset),errors,inputRoot:root,suggestedOutput:path.join(path.dirname(root),path.basename(root)+'_localized')};
  });
  ipcMain.handle('localization-load',async(event,id)=>{const asset=assetFor(event,id),result=await work('preview',await original(asset));return {...result,png:'data:image/png;base64,'+Buffer.from(result.png).toString('base64')};});
  ipcMain.handle('localization-output',async(event,defaultPath)=>{const result=await dialog.showOpenDialog(BrowserWindow.fromWebContents(event.sender),{title:'Chọn folder xuất riêng',defaultPath,properties:['openDirectory','createDirectory']});return result.canceled?null:result.filePaths[0];});
  ipcMain.handle('localization-export-begin',async(event,{ids,outputDir})=>{
    if(!Array.isArray(ids)||!ids.length||ids.length>500||typeof outputDir!=='string'||!path.isAbsolute(outputDir))throw new Error('Folder xuất hoặc danh sách ảnh không hợp lệ.');
    await fs.mkdir(outputDir,{recursive:true});const root=await fs.realpath(outputDir),items=new Map(),targets=new Set();let existing=0,originals=0;
    const sourcePaths=new Set([...session(event).assets.values()].map(asset=>process.platform==='win32'?asset.path.toLowerCase():asset.path));
    for(const id of ids){const asset=assetFor(event,id),target=await safeTarget(root,asset.relativePath),key=process.platform==='win32'?target.toLowerCase():target;if(targets.has(key))throw new Error('Hai ảnh có cùng đường dẫn xuất.');targets.add(key);const stamp=await fingerprint(target);if(stamp)existing++;if(sourcePaths.has(key))originals++;items.set(id,{target,stamp});}
    if(existing||originals){const answer=await dialog.showMessageBox(BrowserWindow.fromWebContents(event.sender),{type:'warning',buttons:['Huỷ','Ghi đè'],defaultId:0,cancelId:0,title:'Xác nhận ghi đè ảnh',message:originals?`Bạn đang xuất đè ${originals} ảnh gốc.`:`Folder xuất đã có ${existing} file trùng tên.`,detail:`${root}\n${originals?'Ảnh gốc sẽ bị thay đổi. ':''}Chỉ tiếp tục nếu bạn muốn ghi đè các file này.`});if(answer.response!==1)return null;}
    const id=crypto.randomUUID();session(event).plans.set(id,{root,items,cancelled:false});return {id,count:items.size,outputDir:root};
  });
  ipcMain.handle('localization-export-asset',async(event,{planId,id,patches})=>{
    const plan=session(event).plans.get(planId),item=plan?.items.get(id);if(!item||plan.cancelled)throw new Error('Đã huỷ xuất ảnh.');
    const asset=assetFor(event,id),result=await work('export',await original(asset),patches);
    if(plan.cancelled)throw new Error('Đã huỷ xuất ảnh.');
    await safeTarget(plan.root,asset.relativePath);await fs.mkdir(path.dirname(item.target),{recursive:true});await safeTarget(plan.root,asset.relativePath);
    if(await fingerprint(item.target)!==item.stamp)throw new Error('File đích vừa thay đổi. Hãy export lại để xác nhận.');
    const temporary=item.target+'.localization-'+crypto.randomUUID()+'.tmp';
    try {await fs.writeFile(temporary,result.bytes,{flag:'wx'});if(plan.cancelled)throw new Error('Đã huỷ xuất ảnh.');if(item.stamp===null)await fs.copyFile(temporary,item.target,constants.COPYFILE_EXCL);else await fs.rename(temporary,item.target);}
    finally {await fs.rm(temporary,{force:true}).catch(()=>{});}
    plan.items.delete(id);return {path:item.target};
  });
  ipcMain.handle('localization-export-cancel',(event,id)=>{const plan=session(event).plans.get(id);if(plan)plan.cancelled=true;});
  ipcMain.handle('localization-export-end',(event,id)=>session(event).plans.delete(id));
}
