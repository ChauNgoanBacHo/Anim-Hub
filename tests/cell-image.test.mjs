import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const code=fs.readFileSync(new URL('../apps-script/Code.gs',import.meta.url),'utf8');
function setup({column=3,mime='image/png',fail=false,sheetName='Spine',previousColumn=null}={}) {
 const calls=[];
 const range={getRow:()=>2,getColumn:()=>column,setValue:value=>calls.push(['value',value]),setHorizontalAlignment:()=>range,setVerticalAlignment:()=>range};
 const image={setAltTextTitle:()=>{},getWidth:()=>100,getHeight:()=>80,setWidth:()=>image,setHeight:()=>image,setAnchorCellXOffset:()=>{},setAnchorCellYOffset:()=>{}};
 const sheet={getRange:()=>range,getName:()=> sheetName,getRowHeight:()=>220,setRowHeight:()=>{},setColumnWidth:()=>{},insertImage:()=>{calls.push(['floating']);return image;}};
 const old={remove:()=>calls.push(['remove-old'])};
 const context={sheet,images:{[`2:${column}`]:[old]},formattedColumns:{}};
 if(previousColumn)context.images[`2:${previousColumn}`]=[{remove:()=>calls.push(['remove-previous-column'])}];
 const runtime=vm.createContext({Utilities:{base64Encode:bytes=>Buffer.from(bytes).toString('base64')},SpreadsheetApp:{newCellImage:()=>{
  const result={};const builder={setSourceUrl:url=>{result.url=url;return builder;},setAltTextTitle:title=>{result.title=title;return builder;},build:()=>{if(fail)throw new Error('Invalid image');return result;}};return builder;
 }}});vm.runInContext(code,runtime);
 return {calls,run:()=>runtime.replaceImageAtCell(context,'C2',{getContentType:()=>mime,getBytes:()=>[1,2,3]},'preview.png')};
}
test('static Output Images becomes a true cell image from queued bytes, then removes old floating preview',()=>{
 const {calls,run}=setup();run();assert.equal(calls[0][0],'value');assert.equal(calls[0][1].url,'data:image/png;base64,AQID');assert.equal(calls[0][1].title,'preview.png');assert.equal(calls[1][0],'remove-old');assert.ok(!calls.some(call=>call[0]==='floating'));
});
test('failed cell-image creation preserves the existing floating image',()=>{
 const {calls,run}=setup({fail:true});assert.throws(run,/Invalid image/);assert.equal(calls.length,0);
});
test('GIF Demo keeps its animated floating insertion, including legacy column C',()=>{
 for(const column of [3,8,9]){
  const {calls,run}=setup({column,mime:'image/gif'});run();assert.ok(calls.some(call=>call[0]==='floating'));assert.ok(!calls.some(call=>call[0]==='value'));
 }
});
test('static images outside Output Images keep the existing Demo/Note layout',()=>{
 const {calls,run}=setup({column:9});run();assert.ok(calls.some(call=>call[0]==='floating'));assert.ok(!calls.some(call=>call[0]==='value'));
});

test('special win previews clean up the previous column when moving between Output and Note',()=>{
 for(const column of [3,8]){
  const {calls,run}=setup({column,sheetName:'BigWin-JPWin-TotalWin',previousColumn:column===3?8:3});run();
  const written=calls.findIndex(call=>call[0]===(column===3?'value':'floating'));
  const removed=calls.findIndex(call=>call[0]==='remove-previous-column');assert.ok(removed>written);
 }
 const {calls,run}=setup({column:3,sheetName:'BigWin-JPWin-TotalWin',previousColumn:8,fail:true});assert.throws(run);assert.equal(calls.length,0);
});
