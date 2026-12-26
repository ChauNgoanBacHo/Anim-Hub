import test from 'node:test';
import assert from 'node:assert/strict';
import {catalogPreviewColumn} from '../src/shared/catalog-layout.mjs';
test('special win folder routes only gameid_View images to Description/Note',()=>{
 const tab={source:'ui',title:'BigWin-JPWin-TotalWin'};
 for(const name of ['9676_View_BigWin_1.jpg','9676_view_JPWin.png','9670_VIEW_TotalWin_1.jpg','9676_View.png'])assert.equal(catalogPreviewColumn(tab,{name}),'H');
 for(const name of ['9676_Background_Jackpot.png','9676_Overview.png','9676_Preview.png','Other_View.png','9676_Viewpoint.png'])assert.equal(catalogPreviewColumn(tab,{name}),'C');
 assert.equal(catalogPreviewColumn({source:'ui',title:'9676_BIGWIN-JPWIN-TOTALWIN'},{name:'9676_View_BigWin_1.jpg'}),'H');
});
test('other UI/animation categories keep their item previews in Output Images',()=>{
 for(const tab of [{source:'ui',title:'MainUI'},{source:'animation',title:'Spine'}])assert.equal(catalogPreviewColumn(tab,{name:'9676_View_Test.png'}),'C');
});
