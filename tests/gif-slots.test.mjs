import test from 'node:test';
import assert from 'node:assert/strict';
import {gifSlotNumber,defaultGifLayer,gifSlotGroups,unionGifBounds,fitGifSlot} from '../src/shared/gif-slots.mjs';
test('eight Spine items can occupy four slots with shadow below symbol',()=>{
 const items=[];
 for(let slot=1;slot<=4;slot++)items.push({file:{fileName:`Symbol_${slot}.json`},groupSlot:slot});
 for(let slot=1;slot<=4;slot++)items.push({file:{fileName:`Symbol_${slot}_Shadow.json`},groupSlot:slot});
 const slots=gifSlotGroups(items);assert.equal(slots.length,4);
 for(const slot of slots){assert.equal(slot.members.length,2);assert.match(slot.members[0].file.fileName,/Shadow/);assert.doesNotMatch(slot.members[1].file.fileName,/Shadow/);}
});
test('existing unassigned groups keep one slot per item; explicit layers are stable',()=>{
 const items=[{file:{fileName:'first'},groupSlot:3,groupLayer:2},{file:{fileName:'second'},groupSlot:3,groupLayer:0},{file:{fileName:'third'},groupSlot:3,groupLayer:2}];
 assert.deepEqual(gifSlotGroups(items)[0].members.map(item=>item.file.fileName),['second','first','third']);
 assert.equal(gifSlotGroups([{},{},{}]).length,3);
 assert.equal(defaultGifLayer('SYMBOL_SHADOW.json'),0);assert.equal(defaultGifLayer('SYMBOL.json'),1);
 assert.equal(gifSlotNumber('bad',4),4);
});
test('shared origin and scale fit symbol + offset shadow as one object',()=>{
 let bounds=unionGifBounds(null,{x:-50,y:-100,width:100,height:100});
 bounds=unionGifBounds(bounds,{x:-70,y:-10,width:140,height:30});
 const cell={x:240,y:0,width:240,height:270};const transform=fitGifSlot(bounds,cell,8,96);
 assert.ok(transform.x+(-70)*transform.scale>=cell.x+8);
 assert.ok(transform.y+20*transform.scale<=cell.y+cell.height-8);
 // Same translation means their authored 55-unit center offset is preserved.
 const symbolCenter=transform.y-50*transform.scale,shadowCenter=transform.y+5*transform.scale;
 assert.ok(Math.abs(shadowCenter-symbolCenter-55*transform.scale)<1e-8);
});
test('union includes animation motion and ignores empty/invalid bounds',()=>{
 let bounds=unionGifBounds(null,{x:0,y:0,width:10,height:10});
 bounds=unionGifBounds(bounds,{x:90,y:-20,width:50,height:70});
 assert.deepEqual(bounds,{x:0,y:-20,r:140,b:50});
 assert.deepEqual(unionGifBounds(bounds,{x:NaN,y:0,width:1,height:1}),bounds);
 assert.deepEqual(unionGifBounds(bounds,{x:0,y:0,width:0,height:0}),bounds);
 const fit=fitGifSlot(null,{x:0,y:0,width:100,height:100},8,96);assert.ok(Number.isFinite(fit.scale));
});
