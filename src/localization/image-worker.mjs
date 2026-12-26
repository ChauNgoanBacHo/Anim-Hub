import {parentPort} from 'node:worker_threads';
import {previewImage,processImage} from './image-codec.mjs';
parentPort.on('message',({id,task,bytes,patches})=>{
  try {
    const result=task==='preview'?previewImage(bytes):processImage(bytes,patches);
    const key=task==='preview'?'png':'bytes';const output=Uint8Array.from(result[key]);result[key]=output;
    parentPort.postMessage({id,ok:true,result},[output.buffer]);
  }catch(error){parentPort.postMessage({id,ok:false,error:error.message});}
});
