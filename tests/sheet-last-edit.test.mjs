import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const renderer = fs.readFileSync(new URL('../src/renderer.js', import.meta.url),'utf8');
const code = renderer.slice(renderer.indexOf('let sheetInfoTimer;'),renderer.indexOf('function setWorkspaceSheetTarget('));
function setup() {
 const state={workspace:{sheetUrl:'https://docs.google.com/spreadsheets/d/one/edit'},google:{signedIn:true,user:{email:'viewer@test'}}};
 const label={textContent:''};const name={textContent:''};let timer;
 const pending=[];
 const run=new Function('state','app','window','setTimeout','clearTimeout',`${code};return {refresh:refreshSheetLastEdit,label:sheetLastEditLabel};`)(state,{querySelector:selector=>selector==='[data-sheet-name]'?name:label},{addEventListener:()=>{},spinePreview:{sheetLastEdit:()=>new Promise(resolve=>pending.push(resolve))}},fn=>{timer=fn;return 1;},()=>{});
 return {state,label,name,pending,run,fire:()=>timer()};
}
test('last edit shows identity/time without changing sheet data',async()=>{
 const {state,label,name,pending,run,fire}=setup();run.refresh(true);const request=fire();pending.shift()({ok:true,name:'Closure 9676',lastEditor:{displayName:'Animator',emailAddress:'anim@test'},modifiedTime:'2026-11-29T01:00:00Z'});await request;
 assert.match(label.textContent,/Sửa gần nhất: Animator \(anim@test\)/);assert.match(label.textContent,/2026/);assert.equal(name.textContent,'Closure 9676');
 state.workspace.sheetLastEdit={modifiedTime:''};assert.match(run.label(),/Không rõ người sửa/);
});
test('late metadata from previous link cannot replace current sheet identity',async()=>{
 const {state,label,pending,run,fire}=setup();run.refresh(true);const first=fire();state.workspace.sheetUrl='https://docs.google.com/spreadsheets/d/two/edit';run.refresh(true);const second=fire();pending[1]({ok:true,lastEditor:{displayName:'New'}});await second;pending[0]({ok:true,lastEditor:{displayName:'Old'}});await first;assert.match(label.textContent,/New/);assert.doesNotMatch(label.textContent,/Old/);
});
test('sign-out clears metadata and ignores an in-flight result',async()=>{
 const {state,label,pending,run,fire}=setup();run.refresh(true);const request=fire();state.google.signedIn=false;run.refresh(true);pending[0]({ok:true,lastEditor:{displayName:'Private'}});await request;assert.equal(label.textContent,'');assert.equal(state.workspace.sheetLastEdit,null);
});
