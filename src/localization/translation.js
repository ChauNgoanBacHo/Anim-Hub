import {glossaryTranslation} from './glossary.mjs';
import {preserveLetterCase,isVietnameseText} from './language.mjs';
export function createTranslationService(api) {
  let worker,sequence=0,generation=0,activeReject,ready=false;
  const cache=new Map();
  function getWorker(){if(!worker)worker=new Worker(new URL('./translation-worker.js',import.meta.url),{type:'module'});return worker;}
  return {
    async translate(texts,onProgress=()=>{}){
      const current=generation;
      const normalized=texts.map(text=>String(text).trim());
      for(const text of normalized){const term=glossaryTranslation(text);if(term&&!cache.has(text))cache.set(text,preserveLetterCase(text,term));}
      const missing=[...new Set(normalized.filter(text=>!cache.has(text)))];
      if(missing.length){
        if(missing.some(text=>text.length>1500))throw new Error('Vùng chữ quá dài để dịch tự động (tối đa 1.500 ký tự/vùng).');
        if(!ready){const off=api.onLocalizationModelProgress(onProgress);try{onProgress({status:'preparing'});await api.localizationPrepareTranslation();if(current!==generation)throw new Error('Đã huỷ dịch.');ready=true;}finally{off();}}
        const base=await api.localizationRuntime();if(current!==generation)throw new Error('Đã huỷ dịch.');
        const instance=getWorker(),id=++sequence;
        const result=await new Promise((resolve,reject)=>{
          const clean=()=>{instance.removeEventListener('message',message);instance.removeEventListener('error',error);if(activeReject===cancel)activeReject=null;};
          const cancel=()=>{clean();reject(new Error('Đã huỷ dịch.'));};activeReject=cancel;
          const error=event=>{clean();reject(new Error(event.message||'Không khởi động được model dịch.'));};
          const message=({data})=>{if(data.id!==id)return;if(data.progress){onProgress(data.progress);return;}clean();data.error?reject(new Error(data.error)):resolve(data.results);};
          instance.addEventListener('message',message);instance.addEventListener('error',error);instance.postMessage({id,base,texts:missing});
        });
        if(current!==generation)throw new Error('Đã huỷ dịch.');
        missing.forEach((text,index)=>{const translated=result[index];if(translated&&!(translated.trim()===text&&isVietnameseText(text)))cache.set(text,preserveLetterCase(text,translated));});
      }
      return normalized.map(text=>cache.get(text)||null);
    },
    async cancel(){generation++;activeReject?.();if(worker){worker.terminate();worker=null;}await api.localizationCancelTranslation();},
  };
}
