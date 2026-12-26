import {pipeline,env} from '@huggingface/transformers';
let translator,loading;
self.onmessage=async({data:{id,type,base,texts}})=>{
  try {
    if(!translator){
      if(!loading){
        env.allowRemoteModels=false;env.allowLocalModels=true;env.useBrowserCache=false;
        env.localModelPath=base+'/models/';
        env.backends.onnx.wasm.wasmPaths=base+'/';env.backends.onnx.wasm.numThreads=1;env.backends.onnx.wasm.proxy=false;
        loading=pipeline('translation','vi-en',{device:'wasm',dtype:'q8',local_files_only:true,progress_callback:progress=>self.postMessage({id,progress})}).then(value=>{translator=value;return value;}).finally(()=>{loading=null;});
      }
      await loading;
    }
    const results=[];
    for(let index=0;index<texts.length;index++){
      const source=texts[index],letters=source.replace(/[^\p{L}]/gu,'');
      const input=letters&&letters===letters.toLocaleUpperCase('vi')?source.toLocaleLowerCase('vi'):source;
      const result=await translator(input,{max_new_tokens:192,num_beams:2});
      const text=result[0]?.translation_text?.trim();if(!text)throw new Error('Model không trả về bản dịch.');
      results.push(text);self.postMessage({id,progress:{status:'translating',completed:index+1,total:texts.length}});
    }
    self.postMessage({id,results});
  }catch(error){self.postMessage({id,error:error.message||String(error)});}
};
