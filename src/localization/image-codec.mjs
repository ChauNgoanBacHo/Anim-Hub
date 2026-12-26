import {PNG} from 'pngjs';
import jpeg from 'jpeg-js';
import {MAX_PIXELS,MAX_REGIONS} from './model.mjs';
export function imageHeader(bytes) {
  const buffer=Buffer.from(bytes);
  if(buffer.length>=33 && buffer.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))) {
    const width=buffer.readUInt32BE(16),height=buffer.readUInt32BE(20);
    if(buffer[24]===16)throw new Error('PNG 16-bit chưa được hỗ trợ. Hãy dùng PNG 8-bit.');
    return checked({width,height,mime:'image/png',hasAlpha:[3,4,6].includes(buffer[25])});
  }
  if(buffer[0]===255&&buffer[1]===216){
    let offset=2;
    while(offset+8<buffer.length){
      if(buffer[offset]!==255){offset++;continue;}const marker=buffer[offset+1];offset+=2;
      if(marker===255){offset--;continue;}if(marker===217||marker===218)break;if(marker===216||marker>=208&&marker<=215)continue;
      const length=buffer.readUInt16BE(offset);if(length<2||offset+length>buffer.length)break;
      if([192,193,194,195,197,198,199,201,202,203,205,206,207].includes(marker))return checked({width:buffer.readUInt16BE(offset+5),height:buffer.readUInt16BE(offset+3),mime:'image/jpeg',hasAlpha:false});
      offset+=length;
    }
  }
  throw new Error('File không phải PNG/JPG hợp lệ.');
}
function checked(info){if(!info.width||!info.height||info.width*info.height>MAX_PIXELS)throw new Error('Ảnh quá lớn (tối đa 25 megapixel).');return info;}
export function decodeImage(bytes) {
  const info=imageHeader(bytes);
  const decoded=info.mime==='image/png'?PNG.sync.read(Buffer.from(bytes)):jpeg.decode(Buffer.from(bytes),{useTArray:true,maxResolutionInMP:25,maxMemoryUsageInMB:512});
  return {...info,data:Buffer.from(decoded.data),gamma:decoded.gamma};
}
export function previewImage(bytes) {
  const image=decodeImage(bytes);
  let hasAlpha=false;for(let i=3;i<image.data.length;i+=4)if(image.data[i]!==255){hasAlpha=true;break;}
  return {width:image.width,height:image.height,hasAlpha,png:PNG.sync.write({width:image.width,height:image.height,data:image.data})};
}
export function processImage(bytes,patches) {
  if(!Array.isArray(patches)||patches.length>MAX_REGIONS)throw new Error('Quá nhiều vùng chữ (tối đa 200).');
  const info=imageHeader(bytes);
  if(!patches.length)return {bytes:Buffer.from(bytes),width:info.width,height:info.height};
  const image=decodeImage(bytes);
  let total=0;
  for(const patch of patches){
    const {x,y,width,height}=patch;
    if(![x,y,width,height].every(Number.isInteger)||x<0||y<0||width<1||height<1||x+width>image.width||y+height>image.height)throw new Error('Vùng chỉnh sửa vượt kích thước ảnh gốc.');
    if(typeof patch.png!=='string'||patch.png.length>48*1024*1024||(total+=patch.png.length)>96*1024*1024)throw new Error('Dữ liệu vùng chỉnh sửa quá lớn.');
    const patchBytes=Buffer.from(patch.png,'base64'),header=imageHeader(patchBytes);
    if(header.mime!=='image/png'||header.width!==width||header.height!==height)throw new Error('Kích thước vùng chỉnh sửa không khớp.');
    const rgba=PNG.sync.read(patchBytes).data;
    for(let row=0;row<height;row++)rgba.copy(image.data,((y+row)*image.width+x)*4,row*width*4,(row+1)*width*4);
  }
  const output=image.mime==='image/png'?PNG.sync.write({width:image.width,height:image.height,data:image.data,gamma:image.gamma||0}):jpeg.encode({width:image.width,height:image.height,data:image.data},100).data;
  return {bytes:output,width:image.width,height:image.height};
}
