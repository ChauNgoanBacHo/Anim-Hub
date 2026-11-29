import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const code = fs.readFileSync(new URL('../apps-script/Code.gs', import.meta.url), 'utf8');
function runtime() {
  const calls=[];
  const lock={tryLock:()=>true,releaseLock:()=>calls.push('released')};
  const context=vm.createContext({
    LockService:{getUserLock:()=>lock,getScriptLock:()=>lock},
    PropertiesService:{getScriptProperties:()=>({getProperty:()=> 'original-sheet'})},
    SpreadsheetApp:{openById:id=>{calls.push(id);return {id};}},
  });
  vm.runInContext(code,context);
  return {context,calls};
}
test('personal API opens the caller-selected sheet and job; original trigger retains template',()=>{
  const {context,calls}=runtime();
  context.processClosureQueue_=(sheet,job,_start,limit)=>({sheet:sheet.id,job,limit});
  const result=context.processPersonalClosureQueue('personal-sheet','job-123');
  assert.equal(result.sheet,'personal-sheet');assert.equal(result.job,'job-123');assert.equal(result.limit,25000);
  assert.equal(context.processClosureStudioQueue().sheet,'original-sheet');
  assert.deepEqual(calls,['personal-sheet','released','original-sheet','released']);
});
test('personal API validates IDs and releases user lock when permission fails',()=>{
  const {context,calls}=runtime();
  assert.throws(()=>context.processPersonalClosureQueue('../invalid','job'),/Invalid/);
  context.SpreadsheetApp.openById=()=>{throw new Error('No permission');};
  assert.throws(()=>context.processPersonalClosureQueue('private','job'),/No permission/);
  assert.deepEqual(calls,['released']);
});
test('personal worker skips other jobs and rechecks cancellation before image insertion',()=>{
  const {context}=runtime();const touched=[];
  const rows=[['another-job','queued'],['selected-job','queued']];
  const queue={getLastRow:()=>3,getLastColumn:()=>40,getRange:(row,col)=>({getValues:()=>rows,getValue:()=>{touched.push([row,col]);return 'cancelled';}})};
  context.processClosureQueue_({getSheetByName:()=>queue},'selected-job',Date.now(),25000);
  assert.deepEqual(touched,[[3,2]]);
});
