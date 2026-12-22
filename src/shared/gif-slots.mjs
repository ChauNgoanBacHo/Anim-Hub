export function gifSlotNumber(value, fallback = 1) {
  const number = Number(value);
  return Number.isInteger(number) && number >= 1 && number <= 1000 ? number : fallback;
}
export function defaultGifLayer(name = '') { return /shadow/i.test(name) ? 0 : 1; }
export function gifSlotGroups(items) {
  const groups = new Map();
  items.forEach((item,index) => {
    const slot = gifSlotNumber(item.groupSlot,index+1);
    if (!groups.has(slot)) groups.set(slot,[]);
    groups.get(slot).push({item,index,layer:Number.isFinite(Number(item.groupLayer)) ? Number(item.groupLayer) : defaultGifLayer(item.file?.fileName)});
  });
  return [...groups].sort(([a],[b])=>a-b).map(([slot,members])=>({slot,members:members.sort((a,b)=>a.layer-b.layer||a.index-b.index).map(member=>member.item)}));
}
export function unionGifBounds(previous, bounds) {
  if (!bounds || ![bounds.x,bounds.y,bounds.width,bounds.height].every(Number.isFinite) || bounds.width <= 0 || bounds.height <= 0) return previous;
  const next={x:bounds.x,y:bounds.y,r:bounds.x+bounds.width,b:bounds.y+bounds.height};
  return previous ? {x:Math.min(previous.x,next.x),y:Math.min(previous.y,next.y),r:Math.max(previous.r,next.r),b:Math.max(previous.b,next.b)} : next;
}
export function fitGifSlot(bounds, cell, padding, objectSize) {
  const area=bounds||{x:0,y:0,r:1,b:1};
  const width=Math.max(1,area.r-area.x),height=Math.max(1,area.b-area.y);
  const scale=Math.min(8,Math.max(0.0001,Math.min(Math.max(1,cell.width-padding*2)*(objectSize/100)/width,Math.max(1,cell.height-padding*2)*(objectSize/100)/height)));
  return {scale,x:cell.x+cell.width/2-(area.x+width/2)*scale,y:cell.y+cell.height/2-(area.y+height/2)*scale};
}
