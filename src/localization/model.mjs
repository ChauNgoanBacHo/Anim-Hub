import {hasVietnameseRegions,isVietnameseText} from './language.mjs';
export const MAX_PIXELS = 25_000_000;
export const MAX_REGIONS = 200;
export const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
export function regionBox(box, width, height) {
  const x = clamp(Math.round(Number(box.x) || 0), 0, Math.max(0, width - 1));
  const y = clamp(Math.round(Number(box.y) || 0), 0, Math.max(0, height - 1));
  return {x, y, width:clamp(Math.round(Number(box.width)||1),1,width-x),height:clamp(Math.round(Number(box.height)||1),1,height-y)};
}
export function newRegion(box, image, text = '', confidence = null) {
  return {id:crypto.randomUUID(),...regionBox(box,image.width,image.height),text,replacement:'',confidence,vietnamese:isVietnameseText(text),
    enabled:false,method:image.hasAlpha?'transparent':'fill',fill:'#202226',color:'#ffffff',font:'Arial',fontSize:32,autoSize:true,bold:true,italic:false,align:'center',vertical:'middle',padding:2,strokeWidth:0,strokeColor:'#000000'};
}
export function transformRegion(original, mode, dx, dy, width, height) {
  if(mode==='move') return {...original,x:clamp(Math.round(original.x+dx),0,width-original.width),y:clamp(Math.round(original.y+dy),0,height-original.height)};
  let left=original.x,top=original.y,right=left+original.width,bottom=top+original.height;
  if(mode.includes('w'))left=clamp(Math.round(left+dx),0,right-1);
  if(mode.includes('e'))right=clamp(Math.round(right+dx),left+1,width);
  if(mode.includes('n'))top=clamp(Math.round(top+dy),0,bottom-1);
  if(mode.includes('s'))bottom=clamp(Math.round(bottom+dy),top+1,height);
  return {...original,x:left,y:top,width:right-left,height:bottom-top};
}
export function ocrRegions(data, image, scale = 1) {
  const lines=[];
  for(const block of data.blocks||[])for(const paragraph of block.paragraphs||[])for(const line of paragraph.lines||[])lines.push(line);
  return lines.filter(line=>line.bbox && String(line.text||'').trim() && /\p{L}|\p{N}/u.test(line.text) && Number(line.confidence??100)>=25).slice(0,MAX_REGIONS).map(line=>newRegion({x:line.bbox.x0/scale,y:line.bbox.y0/scale,width:(line.bbox.x1-line.bbox.x0)/scale,height:(line.bbox.y1-line.bbox.y0)/scale},image,String(line.text).trim(),Math.round(line.confidence||0)));
}
export function overlapRatio(a,b) {
  const w=Math.max(0,Math.min(a.x+a.width,b.x+b.width)-Math.max(a.x,b.x));
  const h=Math.max(0,Math.min(a.y+a.height,b.y+b.height)-Math.max(a.y,b.y));
  return w*h/Math.max(1,Math.min(a.width*a.height,b.width*b.height));
}
export function mergeOcrRegions(previous, detected) {
  const retained=previous.filter(region=>region.enabled||region.replacement||region.confidence===null);
  return [...retained,...detected.filter(region=>!retained.some(old=>overlapRatio(old,region)>.5))].slice(0,MAX_REGIONS);
}
export function wrapText(text, measure, width) {
  const lines=[];
  for(const paragraph of String(text).split('\n')) {
    if(!paragraph){lines.push('');continue;}
    let line='';
    for(const word of paragraph.split(/\s+/)) {
      const trial=line?`${line} ${word}`:word;
      if(line && measure(trial)>width){lines.push(line);line='';}
      if(measure(word)>width){
        for(const letter of Array.from(word)){if(line&&measure(line+letter)>width){lines.push(line);line='';}line+=letter;}
      }else line=line?`${line} ${word}`:word;
    }
    lines.push(line);
  }
  return lines;
}
export function fitText(text, width, height, requested, auto, measureAt) {
  const layout = size => {
    const measure=value=>measureAt(value,size);
    const lines=wrapText(text,measure,width);
    return {size,lines,lineHeight:size*1.15,fits:lines.length*size*1.15<=height&&lines.every(line=>measure(line)<=width)};
  };
  if(!auto)return layout(clamp(Number(requested)||32,1,500));
  let lo=1,hi=Math.min(500,Math.max(1,Math.floor(height))),best=layout(1);
  while(lo<=hi){const mid=Math.floor((lo+hi)/2),candidate=layout(mid);if(candidate.fits){best=candidate;lo=mid+1;}else hi=mid-1;}
  return best;
}
// The localization work list only contains assets with Vietnamese text.
export function visibleAssets(assets) {return assets.filter(hasVietnameseRegions);}
