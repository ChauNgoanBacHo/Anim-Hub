import test from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import vm from 'node:vm';
import {windowsManualUpdate,WINDOWS_DOWNLOAD_FOLDER} from '../src/shared/windows-update.mjs';
const url='https://github.com/ChauNgoanBacHo/Anim-Hub/releases/download/v1.0.22/Xom-Nha-La-portable-v1.0.22.zip';
const release={tag_name:'v1.0.22',assets:[{name:'Xom-Nha-La-portable-v1.0.22.zip',browser_download_url:url,size:123}]};
test('Windows picks latest stable portable without requiring an updater manifest; otherwise uses Drive',()=>{
  const result=windowsManualUpdate(release,'1.0.21');assert.equal(result.manualUpdate,true);assert.equal(result.available,true);assert.equal(result.manualDownloadUrl,url);
  for(const value of [null,{...release,assets:[]},{...release,prerelease:true},{...release,draft:true},{...release,assets:[{...release.assets[0],browser_download_url:'https://example.com/app.zip'}]}])assert.equal(windowsManualUpdate(value,'1.0.21').manualDownloadUrl,WINDOWS_DOWNLOAD_FOLDER);
  assert.equal(windowsManualUpdate(release,'1.0.23').manualDownloadUrl,WINDOWS_DOWNLOAD_FOLDER);
});
test('Windows IPC never downloads/stages/installs or starts an auto-update timer; opens browser link with fallback',async()=>{
  const compiled=await build({entryPoints:['src/appUpdater.js'],bundle:true,platform:'node',format:'cjs',write:false,packages:'external',external:['electron','original-fs']});
  const handlers=new Map(),opened=[],timers=[];let fetches=0,networkFails=false;
  const electron={app:{isPackaged:true,getVersion:()=> '1.0.21',getPath:()=>{throw new Error('Windows updater must not touch local update files');}},BrowserWindow:{getAllWindows:()=>[]},ipcMain:{handle:(name,handler)=>handlers.set(name,handler)},shell:{openExternal:async value=>opened.push(value)}};
  const exports={};
  const context={exports,module:{exports},require:name=>name==='electron'?electron:name==='original-fs'?{}:name==='node:child_process'?{spawn:()=>{throw new Error('Must not launch helper');},execFile:()=>{}}:requireNode(name),process:{platform:'win32',arch:'x64'},fetch:async()=>{fetches++;if(networkFails)throw new Error('offline');return new Response(JSON.stringify(release));},AbortSignal,Buffer,console,setTimeout:callback=>{timers.push(callback);return {unref(){}};}};
  vm.runInNewContext(compiled.outputFiles[0].text,context);context.module.exports.registerAppUpdater();
  assert.equal(timers.length,0);assert.equal(fetches,0);assert.equal(handlers.get('app-update-state')().manualUpdate,true);
  await handlers.get('check-app-update')();assert.equal(fetches,1);assert.equal(handlers.get('app-update-state')().manualDownloadUrl,url);
  assert.equal((await handlers.get('download-app-update')()).status,'manual');assert.equal((await handlers.get('install-app-update')()).status,'manual');assert.equal(fetches,1);
  await handlers.get('open-manual-update')();assert.deepEqual(opened,[url]);
  networkFails=true;await handlers.get('check-app-update')();await handlers.get('open-manual-update')();assert.equal(opened.at(-1),WINDOWS_DOWNLOAD_FOLDER);
});
import {createRequire} from 'node:module';
const requireNode=createRequire(import.meta.url);
