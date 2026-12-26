import {fitText, clamp} from './model.mjs';
function canvas(width,height){const result=document.createElement('canvas');result.width=width;result.height=height;return result;}
const font = (region,size) => `${region.italic?'italic ':''}${region.bold?'700':'400'} ${size}px "${['Arial','Verdana','Georgia','Tahoma','Trebuchet MS','Courier New'].includes(region.font)?region.font:'Arial'}"`;
export function regionPatch(image,region) {
  const patch=canvas(region.width,region.height),ctx=patch.getContext('2d');
  ctx.drawImage(image,region.x,region.y,region.width,region.height,0,0,region.width,region.height);
  ctx.clearRect(0,0,patch.width,patch.height);
  if(region.method==='fill'){ctx.fillStyle=region.fill;ctx.fillRect(0,0,patch.width,patch.height);}
  if(!region.replacement)return patch;
  const pad=Math.min(clamp(Number(region.padding)||0,0,40),Math.max(0,(Math.min(patch.width,patch.height)-1)/2));
  const width=Math.max(1,patch.width-pad*2),height=Math.max(1,patch.height-pad*2);
  const layout=fitText(region.replacement,width,height,region.fontSize,region.autoSize,(value,size)=>{ctx.font=font(region,size);return ctx.measureText(value).width;});
  ctx.save();ctx.beginPath();ctx.rect(0,0,patch.width,patch.height);ctx.clip();
  ctx.font=font(region,layout.size);ctx.fillStyle=region.color;ctx.textBaseline='middle';ctx.textAlign=region.align;
  const x=region.align==='left'?pad:region.align==='right'?patch.width-pad:patch.width/2;
  const blockHeight=layout.lines.length*layout.lineHeight;
  const top=region.vertical==='top'?pad:region.vertical==='bottom'?patch.height-pad-blockHeight:(patch.height-blockHeight)/2;
  ctx.lineJoin='round';ctx.strokeStyle=region.strokeColor;ctx.lineWidth=clamp(Number(region.strokeWidth)||0,0,12)*2;
  layout.lines.forEach((line,index)=>{const y=top+(index+.5)*layout.lineHeight;if(ctx.lineWidth&&Number(region.strokeWidth)>0)ctx.strokeText(line,x,y);ctx.fillText(line,x,y);});
  ctx.restore();return patch;
}
export function paintLocalized(target,image,regions) {
  if(target.width!==image.naturalWidth)target.width=image.naturalWidth;
  if(target.height!==image.naturalHeight)target.height=image.naturalHeight;
  const ctx=target.getContext('2d');ctx.clearRect(0,0,target.width,target.height);ctx.drawImage(image,0,0);
  for(const region of regions.filter(region=>region.enabled)){ctx.clearRect(region.x,region.y,region.width,region.height);ctx.drawImage(regionPatch(image,region),region.x,region.y);}
}
export function exportPatches(image,regions) {
  return regions.filter(region=>region.enabled).map(region=>({x:region.x,y:region.y,width:region.width,height:region.height,png:regionPatch(image,region).toDataURL('image/png').split(',')[1]}));
}
export function suggestBackground(image,region) {
  const c=canvas(1,1),ctx=c.getContext('2d');
  ctx.drawImage(image,Math.max(0,region.x-2),Math.max(0,region.y-2),1,1,0,0,1,1);
  const data=ctx.getImageData(0,0,1,1).data;
  return '#'+[...data.subarray(0,3)].map(value=>value.toString(16).padStart(2,'0')).join('');
}
export function suggestRemoval(image,region) {
  const x0=Math.max(0,region.x-2),y0=Math.max(0,region.y-2),x1=Math.min(image.naturalWidth-1,region.x+region.width+1),y1=Math.min(image.naturalHeight-1,region.y+region.height+1);
  const points=[[x0,y0],[x1,y0],[x0,y1],[x1,y1],[(x0+x1)/2,y0],[(x0+x1)/2,y1],[x0,(y0+y1)/2],[x1,(y0+y1)/2]];
  const c=canvas(1,1),ctx=c.getContext('2d'),samples=points.map(([x,y])=>{ctx.clearRect(0,0,1,1);ctx.drawImage(image,Math.round(x),Math.round(y),1,1,0,0,1,1);return [...ctx.getImageData(0,0,1,1).data];});
  const opaque=samples.filter(pixel=>pixel[3]>200);
  const color=opaque.length?[0,1,2].map(channel=>opaque.map(pixel=>pixel[channel]).sort((a,b)=>a-b)[Math.floor(opaque.length/2)]):[32,34,38];
  return {method:samples.filter(pixel=>pixel[3]<32).length>=6?'transparent':'fill',fill:'#'+color.map(value=>value.toString(16).padStart(2,'0')).join('')};
}
