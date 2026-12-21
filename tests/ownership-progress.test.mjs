import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const source=fs.readFileSync(new URL('../src/googleWorkspace.js',import.meta.url),'utf8');
const start=source.indexOf('async function transferOwnership(');
const code=source.slice(start,source.indexOf('\nasync function animationNotes(',start));
function setup(onProgress=()=>{}) {
 const events=[],writes=[];
 const folder='application/vnd.google-apps.folder';
 const root={id:'root',name:'Root',mimeType:folder,ownedByMe:true};
 const children={root:[{id:'sub',name:'Sub',mimeType:folder,ownedByMe:false},{id:'asset',name:'Asset',mimeType:'image/png',ownedByMe:true}],sub:[{id:'skip',name:'Other owner',mimeType:'image/png',ownedByMe:false}]};
 const control={cancelled:false,onProgress:p=>{events.push({...p});onProgress(p,control);}};
 const json=async(url,options={})=>{
  if(options.method){writes.push(url);return {};}
  if(url.includes('/permissions'))return {permissions:[]};
  const parsed=new URL(url);
  if(parsed.searchParams.has('q'))return {files:children[parsed.searchParams.get('q').match(/'([^']+)'/)[1]]||[]};
  return root;
 };
 const transfer=new Function('idFrom','accessToken','userInfo','ownershipDomainsAllowed','json',`${code};return transferOwnership;`)(value=>value,async()=> 'token',async()=>({email:'artist@tekgon.com'}),()=>true,json);
 return {events,writes,run:()=>transfer({kind:'folder',driveUrl:'root',email:'owner@enotion.io'},control)};
}
test('owner progress counts discovered folders/files and all processed items, without writing skipped items',async()=>{
 const {events,writes,run}=setup();const result=await run();const end=events.at(-1);
 assert.equal(end.phase,'completed');assert.equal(end.total,4);assert.equal(end.processed,4);
 assert.equal(end.folders,2);assert.equal(end.files,2);assert.equal(end.transferredFolders,1);assert.equal(end.transferredFiles,1);
 assert.equal(result.done,2);assert.equal(writes.length,2);assert.ok(events.some(p=>p.phase==='scanning'&&p.current==='Root/Sub'));
 const counts=events.filter(p=>p.phase==='transferring').map(p=>p.processed);assert.deepEqual(counts,[...counts].sort((a,b)=>a-b));
});
test('cancel during discovery emits cancelled and performs no ownership writes',async()=>{
 const {events,writes,run}=setup((p,c)=>{if(p.phase==='scanning'&&p.total>=2)c.cancelled=true;});
 const result=await run();assert.equal(result.cancelled,true);assert.equal(events.at(-1).phase,'cancelled');assert.equal(writes.length,0);
});
test('cancel during transfer leaves progress below total and stops further writes',async()=>{
 const {events,writes,run}=setup((p,c)=>{if(p.phase==='transferring'&&p.transferredFiles===1)c.cancelled=true;});
 const result=await run();assert.equal(result.cancelled,true);assert.equal(writes.length,1);assert.ok(events.at(-1).processed<events.at(-1).total);
});
