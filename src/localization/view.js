import {newRegion,regionBox,transformRegion,mergeOcrRegions,MAX_REGIONS,visibleAssets} from './model.mjs';
import {paintLocalized,exportPatches,suggestBackground,suggestRemoval} from './render.js';
import {autoIncludeVietnamese,selectedAssets,isVietnameseText} from './language.mjs';
import {createTranslationService} from './translation.js';
import {createOcrService} from './ocr.js';
const fonts=['Arial','Verdana','Georgia','Tahoma','Trebuchet MS','Courier New'];
export function createLocalization({app,nav,esc,isActive}) {
  const api=window.spinePreview,ocr=createOcrService(()=>api.localizationRuntime()),translator=createTranslationService(api);
  const state={assets:[],selected:null,region:null,image:null,loaded:null,output:'',busy:null,done:0,total:0,label:'',cancel:false,message:'',error:'',draw:false,zoom:100};
  let loadGeneration=0,drag=null,frame=0;
  const asset=()=>state.assets.find(item=>item.id===state.selected);
  const selectedRegion=()=>asset()?.regions.find(region=>region.id===state.region);
  const disabled=()=>state.busy?'disabled':'';
  const options=(values,current)=>values.map(value=>{const [id,label]=Array.isArray(value)?value:[value,value];return `<option value="${esc(id)}" ${id===current?'selected':''}>${esc(label)}</option>`;}).join('');
  const button=(action,label,extra='')=>`<button data-loc="${action}" ${extra}>${label}</button>`;
  function notifyError(error){state.error=error.message||String(error);render();}
  async function imageFor(item) {
    const result=await api.localizationLoad(item.id);const image=new Image();image.src=result.png;await image.decode();item.hasAlpha=result.hasAlpha;return image;
  }
  async function select(id) {
    state.selected=id;state.region=null;state.image=null;state.loaded=null;const generation=++loadGeneration;render();
    try {const item=asset(),image=await imageFor(item);if(generation!==loadGeneration)return;state.image=image;state.loaded=id;render();}
    catch(error){if(generation===loadGeneration)notifyError(error);}
  }
  function render() {
    if(!isActive())return;
    const visible=visibleAssets(state.assets),rejected=state.assets.filter(item=>item.status==='done'&&!visible.includes(item)).length,selected=selectedAssets(state.assets);
    if(state.selected&&!visible.some(item=>item.id===state.selected)){loadGeneration++;state.selected=null;state.region=null;state.image=null;state.loaded=null;}
    const current=asset();
    app.innerHTML=`${nav()}<main class="localization-page"><header class="localization-heading"><div><h1>Asset Localization</h1><p>Thay chữ trên asset để test port game trong lúc chờ Art cập nhật.</p></div><span class="localization-badge">LOCAL · PNG / JPG</span></header>
    <div class="localization-toolbar"><div>${button('import-files','Import ảnh',disabled())}${button('import-folder','Import folder',disabled())}<span class="localization-divider"></span>${button('scan-one','Scan ảnh',`${disabled()} ${!current?'disabled':''}`)}${button('scan-all','Scan tất cả',`${disabled()} ${!state.assets.length?'disabled':''}`)}</div><div>${state.busy&&state.busy!=='import'?button('cancel',state.cancel?'Đang huỷ…':'Huỷ',state.cancel?'disabled':''):''}${button('export-one','Render ảnh',`${disabled()} ${!current?.included?'disabled':''}`)}${button('export-all',`Dịch & render đã chọn (${selected.length})`,`class="primary" ${disabled()} ${!selected.length?'disabled':''}`)}</div></div>
    <p class="localization-hint">Tự chọn ảnh có tiếng Việt. Bỏ tick ảnh không phù hợp; dịch local. Model tải lần đầu khi cần (~103 MB), sau đó dùng offline.</p>
    <div class="localization-output"><label>Folder xuất</label><input data-loc-output value="${esc(state.output)}" placeholder="Folder riêng, giữ nguyên cấu trúc thư mục" ${disabled()}>${button('output','Browse',disabled())}</div>
    ${state.busy?`<div class="localization-progress"><progress max="${state.total||1}" value="${state.done}"></progress><span>${esc(state.label)} · ${state.done}/${state.total}</span></div>`:''}
    ${state.error?`<div class="notice error">${esc(state.error)}</div>`:''}${state.message?`<div class="notice">${esc(state.message)}</div>`:''}
    <div class="localization-layout"><aside class="localization-assets"><div class="localization-panel-title">TIẾNG VIỆT <span>${visible.length} / ${state.assets.length}</span></div>${state.assets.length?`<div class="localization-asset-filter"><div>${button('select-all','Chọn hết',disabled())}${button('select-none','Bỏ chọn',disabled())}</div><small>${selected.length} ảnh đã chọn · ${rejected} ảnh đã loại</small></div>`:''}<div class="localization-asset-list">${visible.length?visible.map(item=>`<div class="localization-asset-row"><input type="checkbox" data-loc-include="${item.id}" aria-label="Render ${esc(item.name)}" ${item.included?'checked':''} ${state.busy&&state.busy!=='ocr'?'disabled':''}><button data-loc="asset" data-id="${item.id}" class="${item.id===state.selected?'selected':''}" title="${esc(item.relativePath)}"><strong>${esc(item.name)}</strong><small>${esc(item.relativePath)}</small><span class="${item.status==='error'?'localization-failed':''}">${esc(item.status==='scanning'?'Đang OCR…':item.regions.filter(region=>region.vietnamese||isVietnameseText(region.text)).length+' vùng tiếng Việt')}${item.rendered?' · Đã render':item.regions.some(region=>region.enabled)?' · Có bản dịch':''}</span></button></div>`).join(''):`<p class="localization-empty">${state.busy==='ocr'?'Đang tìm ảnh có tiếng Việt…':state.assets.length?'Không phát hiện ảnh có chữ tiếng Việt. Ảnh chỉ có tiếng Anh hoặc số đã được loại.':'Import ảnh hoặc folder để bắt đầu. Không cần đăng nhập.'}</p>`}</div></aside>
    <section class="localization-center"><div class="localization-preview-toolbar"><span>${current?`${esc(current.name)} · ${current.width} × ${current.height}`:'Original / Preview'}</span><div>${button('draw',state.draw?'Đang vẽ vùng…':'＋ Vẽ vùng',`${disabled()} ${!state.image?'disabled':''} class="${state.draw?'primary':''}"`)}<label>Zoom <select data-loc-zoom>${options(['100','150','200','300'],String(state.zoom))}</select>%</label></div></div><div class="localization-previews">${previewMarkup(current)}</div><p class="localization-hint">Kéo để tạo vùng; chọn vùng để di chuyển, kéo góc để đổi kích thước. Delete để xoá vùng. Esc để huỷ thao tác.</p>${current?.mime==='image/jpeg'?'<p class="localization-hint">JPG được mã hoá lại khi chỉnh sửa. Dùng PNG nếu cần giữ chính xác từng pixel ngoài vùng chữ.</p>':''}</section>
    <aside class="localization-settings"><div class="localization-panel-title">TEXT REGIONS <span>${current?.regions.length||0}</span></div><div class="localization-region-list">${current?.regions.map((region,index)=>`<button data-loc="region" data-id="${region.id}" class="${region.id===state.region?'selected':''}"><span>${String(index+1).padStart(2,'0')} · ${esc(region.replacement||region.text||'Vùng thủ công')}</span><small>${region.enabled?'Áp dụng':'Chưa áp dụng'}${region.confidence!==null?' · OCR '+region.confidence+'%':''}</small></button>`).join('')||'<p class="localization-empty">Scan Text hoặc vẽ vùng chữ trực tiếp trên ảnh gốc.</p>'}</div><div class="localization-editor">${editorMarkup()}</div></aside></div></main>`;
    refreshCanvas();
  }
  function previewMarkup(current) {
    if(!current||!state.image)return `<div class="localization-preview-empty">${current?'Đang tải ảnh…':'Ảnh gốc và ảnh đã xử lý sẽ hiển thị ở đây.'}</div>`;
    return ['Original','Preview'].map((title,index)=>`<div class="localization-preview-card"><h3>${title}</h3><div class="localization-image-scroll"><div class="localization-image-stage" style="width:${state.zoom}% ;aspect-ratio:${current.width}/${current.height}">${index===0?`<img src="${state.image.src}" alt="Ảnh gốc"><svg data-loc-overlay viewBox="0 0 ${current.width} ${current.height}" preserveAspectRatio="none" class="${state.draw?'drawing':''}"></svg>`:'<canvas data-loc-preview></canvas>'}</div></div></div>`).join('');
  }
  function editorMarkup() {
    const region=selectedRegion();if(!region)return '<p class="localization-empty">Chọn một vùng để nhập chữ tiếng Anh và chỉnh style. Vùng OCR chưa được áp dụng sẽ giữ nguyên ảnh.</p>';
    const field=(key,label,type='text',extra='')=>`<label>${label}<input data-loc-field="${key}" type="${type}" ${type==='checkbox'?(region[key]?'checked':''):`value="${esc(region[key])}"`} ${extra} ${disabled()}></label>`;
    const selectField=(key,label,values)=>`<label>${label}<select data-loc-field="${key}" ${disabled()}>${options(values,region[key])}</select></label>`;
    return `<div class="localization-form">${field('enabled','Áp dụng vùng này','checkbox')}<label>Text nhận diện<textarea maxlength="10000" data-loc-field="text" ${disabled()}>${esc(region.text)}</textarea></label><label>English replacement<textarea maxlength="10000" data-loc-field="replacement" placeholder="Nhập text thay thế" ${disabled()}>${esc(region.replacement)}</textarea></label><div class="localization-geometry">${['x','y','width','height'].map(key=>field(key,key==='width'?'W':key==='height'?'H':key.toUpperCase(),'number','min="0"')).join('')}</div>${selectField('method','Xoá chữ gốc',asset().mime==='image/jpeg'?[['fill','Phủ màu nền']]:[['transparent','Trong suốt'],['fill','Phủ màu nền']])}<div class="localization-field-pair">${field('fill','Màu nền','color')}${button('sample','Lấy màu cạnh vùng',disabled())}</div>${selectField('font','Font',fonts)}<div class="localization-field-pair">${field('autoSize','Auto fit','checkbox')}${field('fontSize','Cỡ chữ','number',`min="1" max="500" ${region.autoSize?'disabled':''}`)}</div><div class="localization-field-pair">${field('color','Màu chữ','color')}${field('bold','Đậm','checkbox')}${field('italic','Nghiêng','checkbox')}</div>${selectField('align','Căn ngang',[['left','Trái'],['center','Giữa'],['right','Phải']])}${selectField('vertical','Căn dọc',[['top','Trên'],['middle','Giữa'],['bottom','Dưới']])}<div class="localization-field-pair">${field('padding','Padding','number','min="0" max="40"')}${field('strokeWidth','Viền chữ','number','min="0" max="12"')}</div>${field('strokeColor','Màu viền','color')}${button('delete','Xoá vùng',`class="localization-delete" ${disabled()}`)}</div>`;
  }
  function refreshCanvas() {
    if(!isActive()||!state.image||state.loaded!==state.selected)return;
    const preview=app.querySelector('[data-loc-preview]');if(preview)paintLocalized(preview,state.image,asset().regions);
    refreshOverlay();
  }
  function schedulePreview(){cancelAnimationFrame(frame);frame=requestAnimationFrame(refreshCanvas);}
  function refreshOverlay() {
    const svg=app.querySelector('[data-loc-overlay]'),current=asset();if(!svg||!current)return;
    const stroke=Math.max(current.width/450,1),handle=Math.max(current.width/65,4);
    svg.innerHTML=current.regions.map(region=>{const selected=state.region===region.id;return `<g data-region="${region.id}"><rect data-handle="move" x="${region.x}" y="${region.y}" width="${region.width}" height="${region.height}" fill="${selected?'#88dbc133':'#88dbc10a'}" stroke="${selected?'#e9ff99':'#7ce4bf'}" stroke-width="${stroke}" ${region.enabled?'':'stroke-dasharray="'+stroke*4+' '+stroke*2+'"'}/>${selected?['nw','ne','sw','se'].map(mode=>`<rect data-handle="${mode}" x="${region.x+(mode.includes('e')?region.width:0)-handle/2}" y="${region.y+(mode.includes('s')?region.height:0)-handle/2}" width="${handle}" height="${handle}" fill="#e9ff99" stroke="#202226" stroke-width="${stroke/2}"/>`).join(''):''}</g>`;}).join('');
  }
  function updateEditor(){const editor=app.querySelector('.localization-editor');if(editor)editor.innerHTML=editorMarkup();const list=app.querySelector('.localization-region-list');if(list){list.querySelectorAll('[data-id]').forEach(button=>button.classList.toggle('selected',button.dataset.id===state.region));}}
  function point(event,svg){const rect=svg.getBoundingClientRect(),current=asset();return {x:Math.max(0,Math.min(current.width,(event.clientX-rect.left)/rect.width*current.width)),y:Math.max(0,Math.min(current.height,(event.clientY-rect.top)/rect.height*current.height))};}
  app.addEventListener('pointerdown',event=>{
    if(!isActive()||state.busy||event.button!==0)return;const svg=event.target.closest('[data-loc-overlay]');if(!svg)return;event.preventDefault();const start=point(event,svg),id=event.target.closest('[data-region]')?.dataset.region;
    if(state.draw){if(asset().regions.length>=MAX_REGIONS){notifyError(new Error('Tối đa 200 vùng chữ mỗi ảnh.'));return;}const region=newRegion({x:start.x,y:start.y,width:1,height:1},asset());region.fill=suggestBackground(state.image,region);asset().regions.push(region);state.region=region.id;drag={start,original:{...region},mode:'draw',svg};}
    else if(id){state.region=id;drag={start,original:{...selectedRegion()},mode:event.target.dataset.handle||'move',svg};}
    else {state.region=null;render();return;}
    svg.setPointerCapture(event.pointerId);refreshOverlay();updateEditor();
  });
  app.addEventListener('pointermove',event=>{
    if(!drag)return;const position=point(event,drag.svg),current=asset(),region=selectedRegion();if(!region)return;
    const box=drag.mode==='draw'?regionBox({x:Math.min(position.x,drag.start.x),y:Math.min(position.y,drag.start.y),width:Math.abs(position.x-drag.start.x),height:Math.abs(position.y-drag.start.y)},current.width,current.height):transformRegion(drag.original,drag.mode,position.x-drag.start.x,position.y-drag.start.y,current.width,current.height);
    Object.assign(region,box,{confidence:null});refreshOverlay();schedulePreview();
  });
  function finishDrag(cancel=false){if(!drag)return;const region=selectedRegion();if(drag.mode==='draw'&&(cancel||region.width<3||region.height<3))asset().regions=asset().regions.filter(item=>item.id!==region.id);else if(cancel)Object.assign(region,drag.original);drag=null;state.draw=false;render();}
  app.addEventListener('pointerup',()=>finishDrag());app.addEventListener('pointercancel',()=>finishDrag(true));
  document.addEventListener('keydown',event=>{if(!isActive()||state.busy)return;if(event.key==='Escape'){if(drag)finishDrag(true);else {state.draw=false;render();}}if(event.key==='Delete'&&!/INPUT|TEXTAREA|SELECT/.test(event.target.tagName)&&selectedRegion()){removeRegion();event.preventDefault();}});
  function removeRegion(){asset().regions=asset().regions.filter(region=>region.id!==state.region);state.region=null;render();}
  app.addEventListener('input',event=>{
    if(!isActive())return;
    if(event.target.hasAttribute('data-loc-include')){
      if(state.busy&&state.busy!=='ocr')return;
      const item=state.assets.find(item=>item.id===event.target.dataset.locInclude);if(item){item.included=event.target.checked;item.inclusionTouched=true;render();}return;
    }
    if(state.busy)return;
    if(event.target.hasAttribute('data-loc-output')){state.output=event.target.value;return;}
    const key=event.target.dataset.locField,region=selectedRegion();if(!key||!region)return;
    region[key]=event.target.type==='checkbox'?event.target.checked:event.target.type==='number'?Number(event.target.value):event.target.value;
    if(['x','y','width','height'].includes(key))Object.assign(region,regionBox(region,asset().width,asset().height));
    if(key==='replacement'&&region.replacement){region.enabled=true;const checkbox=app.querySelector('[data-loc-field="enabled"]');if(checkbox)checkbox.checked=true;}
    if(key==='enabled')region.userDisabled=!region.enabled;
    if(key==='replacement'&&region.replacement)region.userDisabled=false;
    region.confidence=null;if(key==='autoSize'){const size=app.querySelector('[data-loc-field="fontSize"]');if(size)size.disabled=region.autoSize;}
    const currentButton=app.querySelector(`.localization-region-list [data-id="${region.id}"]`);
    if(currentButton){const index=asset().regions.indexOf(region);currentButton.querySelector('span').textContent=`${String(index+1).padStart(2,'0')} · ${region.replacement||region.text||'Vùng thủ công'}`;currentButton.querySelector('small').textContent=region.enabled?'Áp dụng':'Chưa áp dụng';}
    schedulePreview();
  });
  app.addEventListener('change',event=>{if(!isActive())return;if(event.target.hasAttribute('data-loc-zoom')){state.zoom=Number(event.target.value);render();}});
  async function importAssets(mode) {
    if(state.assets.some(item=>item.regions.some(region=>region.enabled||region.replacement))&&!window.confirm('Import mới sẽ thay danh sách ảnh và các chỉnh sửa chưa export. Tiếp tục?'))return;
    state.busy='import';state.total=1;state.done=0;state.label='Đang import ảnh';state.error='';state.message='';render();
    let imported=false,importNotice='';
    try {const result=await api.localizationImport(mode);if(result){imported=true;loadGeneration++;state.assets=result.assets.map(item=>({...item,regions:[],status:'pending',included:false,inclusionTouched:false}));state.output=result.suggestedOutput;state.selected=null;state.image=null;state.message=result.errors.length?`Import ${result.assets.length} ảnh. Bỏ qua: ${result.errors.join('; ')}`:`Đã import ${result.assets.length} ảnh.`;importNotice=state.message;}}
    finally {state.busy=null;render();}
    if(imported&&state.assets.length){await scan(true);if(importNotice){state.message=importNotice+' '+state.message;render();}}
  }
  async function scan(all) {
    const items=all?state.assets:[asset()];state.busy='ocr';state.done=0;state.total=items.length;state.cancel=false;state.error='';state.message='';render();let failures=0;
    try {for(const item of items){if(state.cancel)break;item.status='scanning';state.label=item.name;render();try{
      const image=state.loaded===item.id&&state.image?state.image:await imageFor(item);
      const found=await ocr.recognize(image,item,progress=>{state.label=`${item.name} · ${Math.round((progress.progress||0)*100)}%`;const label=app.querySelector('.localization-progress span');if(isActive()&&label)label.textContent=`${state.label} · ${state.done}/${state.total}`;});
      if(state.cancel){item.status='pending';break;}found.forEach(region=>{Object.assign(region,suggestRemoval(image,region));});item.regions=mergeOcrRegions(item.regions,found);item.status='done';autoIncludeVietnamese(item);
      if(!state.selected&&item.vietnamese){state.selected=item.id;state.region=null;state.image=image;state.loaded=item.id;loadGeneration++;}
    }catch(error){item.status=state.cancel?'pending':'error';if(!state.cancel){failures++;state.error=`${item.name}: ${error.message||String(error)}`;}}
      if(!state.cancel)state.done++;render();}
    }finally {state.message=state.cancel?`Đã huỷ OCR · ${state.done}/${state.total} ảnh hoàn tất.`:`OCR hoàn tất · ${state.done-failures}/${state.total} ảnh${failures?' · '+failures+' lỗi':''}. ${selectedAssets(state.assets).length} ảnh tiếng Việt đã chọn để dịch & render.`;state.busy=null;render();const first=visibleAssets(state.assets)[0];if(!state.selected&&first)await select(first.id);}
  }
  async function exportAssets(all) {
    const items=all?selectedAssets(state.assets):[asset()].filter(item=>item?.included);
    if(!items.length)return;
    state.busy='export';state.done=0;state.total=items.length;state.cancel=false;state.error='';state.message='';state.label='Chuẩn bị dịch & render';render();let plan,failures=0;
    const errors=[];
    const progress=value=>{
      if(value.file){const mb=value.received?` · ${(value.received/1048576).toFixed(1)}${value.expected?'/'+(value.expected/1048576).toFixed(1):''} MB`:'';state.label=`Tải model local ${value.completed}/${value.total}${mb}`;}
      else state.label=value.status==='preparing'?'Chuẩn bị model dịch local':value.status==='translating'?`Đang dịch ${value.completed}/${value.total} đoạn`:'Đang khởi động model dịch local';
      const label=app.querySelector('.localization-progress span');if(isActive()&&label)label.textContent=`${state.label} · ${state.done}/${state.total} ảnh`;
    };
    try {
      if(!state.output)throw new Error('Chọn folder xuất trước khi render.');
      plan=await api.localizationExportBegin({ids:items.map(item=>item.id),outputDir:state.output});if(!plan)return;state.output=plan.outputDir;state.planId=plan.id;
      for(const item of items){
        if(state.cancel)break;
        try {
          state.label=`Dịch ${item.relativePath}`;render();
          const regions=item.regions.filter(region=>(region.vietnamese||isVietnameseText(region.text))&&!region.userDisabled);
          if(!regions.length)throw new Error('Không có vùng tiếng Việt được áp dụng.');
          const pending=regions.filter(region=>!region.replacement.trim());
          if(pending.length){const translations=await translator.translate(pending.map(region=>region.text),progress);if(state.cancel)break;translations.forEach((text,index)=>{if(text){pending[index].replacement=text;pending[index].enabled=true;pending[index].autoTranslated=true;}});}
          if(regions.some(region=>!region.replacement.trim()))throw new Error('Có vùng chưa dịch được; giữ nguyên ảnh gốc và bỏ qua ảnh này.');
          regions.forEach(region=>{region.enabled=true;});
          if(state.cancel)break;
          state.label=`Render ${item.relativePath}`;render();
          const image=state.loaded===item.id&&state.image?state.image:await imageFor(item);if(state.cancel)break;
          await api.localizationExportAsset({planId:plan.id,id:item.id,patches:exportPatches(image,item.regions)});item.rendered=true;state.done++;
        }catch(error){if(state.cancel)break;failures++;errors.push(`${item.name}: ${error.message||String(error)}`);}
      }
      state.message=`${state.cancel?'Đã huỷ':'Đã render'} · ${state.done}/${state.total} ảnh${failures?' · '+failures+' ảnh lỗi, không xuất':''} → ${state.output}`;
      if(errors.length)state.error=errors.join('; ');
    }catch(error){if(!state.cancel)state.error=`${error.message} · Đã render ${state.done}/${state.total} ảnh.`;}
    finally {if(plan)await api.localizationExportEnd(plan.id);state.planId=null;state.busy=null;render();}
  }
  app.addEventListener('click',async event=>{
    if(!isActive())return;const target=event.target.closest('[data-loc]');if(!target||target.disabled)return;const action=target.dataset.loc;
    if(state.busy&&!['cancel','asset','region'].includes(action))return;
    try {
      if(action==='import-files'||action==='import-folder')await importAssets(action==='import-folder'?'folder':'files');
      else if(action==='select-all'||action==='select-none'){for(const item of visibleAssets(state.assets)){item.included=action==='select-all';item.inclusionTouched=true;}render();}
      else if(action==='asset')await select(target.dataset.id);
      else if(action==='region'){state.region=target.dataset.id;render();}
      else if(action==='draw'){state.draw=!state.draw;render();}
      else if(action==='delete')removeRegion();
      else if(action==='sample'){selectedRegion().fill=suggestBackground(state.image,selectedRegion());updateEditor();schedulePreview();}
      else if(action==='output'){const result=await api.localizationOutput(state.output);if(result){state.output=result;render();}}
      else if(action==='scan-one'||action==='scan-all')await scan(action==='scan-all');
      else if(action==='export-one'||action==='export-all')await exportAssets(action==='export-all');
      else if(action==='cancel'){state.cancel=true;if(state.busy==='ocr')await ocr.cancel();if(state.planId)await api.localizationExportCancel(state.planId);await translator.cancel();render();}
    }catch(error){notifyError(error);}
  });
  return {render};
}
