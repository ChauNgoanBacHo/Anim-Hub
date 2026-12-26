import fs from 'node:fs/promises';
import path from 'node:path';
import {TRANSLATION_MODEL,TRANSLATION_REVISION,TRANSLATION_FILES} from './translation-model.mjs';
export async function prepareTranslationModel(directory,{signal,onProgress=()=>{},fetchFile=fetch}={}) {
  let completed=0;
  for(const name of TRANSLATION_FILES) {
    signal?.throwIfAborted();
    const target=path.join(directory,name);
    try {const stat=await fs.stat(target);if(stat.size>0){completed++;onProgress({file:name,completed,total:TRANSLATION_FILES.length,cached:true});continue;}}
    catch(error){if(error.code!=='ENOENT')throw error;}
    await fs.mkdir(path.dirname(target),{recursive:true});
    const temporary=target+'.part';
    try {
      const response=await fetchFile(`https://huggingface.co/${TRANSLATION_MODEL}/resolve/${TRANSLATION_REVISION}/${name}`,{signal});
      if(!response.ok||!response.body)throw new Error(`Không tải được model dịch (${response.status}): ${name}`);
      const expected=response.headers.get('content-encoding')?0:Number(response.headers.get('content-length'))||0;let received=0,last=0;
      const handle=await fs.open(temporary,'w');
      try {for await(const chunk of response.body){signal?.throwIfAborted();received+=chunk.byteLength;if(received>180*1024*1024)throw new Error('File model vượt dung lượng cho phép.');await handle.writeFile(chunk);if(Date.now()-last>150){last=Date.now();onProgress({file:name,received,expected,completed,total:TRANSLATION_FILES.length});}}}
      finally {await handle.close();}
      if(!received||expected&&expected!==received)throw new Error('Model tải chưa đầy đủ, hãy thử lại.');
      signal?.throwIfAborted();await fs.rename(temporary,target);completed++;onProgress({file:name,received,expected,completed,total:TRANSLATION_FILES.length});
    }finally {await fs.rm(temporary,{force:true}).catch(()=>{});}
  }
  return {ready:true};
}
