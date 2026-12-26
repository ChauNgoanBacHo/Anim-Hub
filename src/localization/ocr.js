import {createWorker,PSM} from 'tesseract.js';
import {ocrRegions} from './model.mjs';
export function createOcrService(runtime) {
  let worker,initializing,activeTask,abort,generation=0,progress=()=>{},retiring=Promise.resolve();
  const check=current=>{if(current!==generation)throw new Error('Đã huỷ OCR.');};
  async function ready(current) {
    await retiring;check(current);
    if(worker)return worker;
    if(!initializing){initializing=(async()=>{
      const base=await runtime();check(current);
      let fail;
      const failure=new Promise((resolve,reject)=>{fail=reject;});
      const created=await Promise.race([createWorker(['vie','eng'],1,{workerPath:base+'/worker.min.js',corePath:base,langPath:base,workerBlobURL:true,logger:message=>progress(message),errorHandler:error=>fail(new Error(String(error)))}),failure]);
      if(current!==generation){await created.terminate();check(current);}
      worker=created;return created;
    })().finally(()=>{initializing=null;});}
    return initializing;
  }
  async function run(image,info,onProgress,current) {
    const active=await ready(current);check(current);progress=onProgress;
    const scale=Math.min(3,2000/Math.max(info.width,info.height));
    const canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.round(info.width*scale));canvas.height=Math.max(1,Math.round(info.height*scale));const context=canvas.getContext('2d');
    if(info.hasAlpha){
      const sample=document.createElement('canvas');sample.width=64;sample.height=64;const sc=sample.getContext('2d');sc.drawImage(image,0,0,64,64);const pixels=sc.getImageData(0,0,64,64).data;let light=0,weight=0;
      for(let i=0;i<pixels.length;i+=4){light+=(pixels[i]+pixels[i+1]+pixels[i+2])/3*pixels[i+3];weight+=pixels[i+3];}
      context.fillStyle=light/Math.max(1,weight)>128?'#202020':'#ffffff';context.fillRect(0,0,canvas.width,canvas.height);
    }
    context.drawImage(image,0,0,canvas.width,canvas.height);
    await active.setParameters({tessedit_pageseg_mode:PSM.AUTO,preserve_interword_spaces:'1'});check(current);
    let result=await active.recognize(canvas,{}, {text:true,blocks:true});check(current);
    let regions=ocrRegions(result.data,info,scale);
    if(!regions.length){
      await active.setParameters({tessedit_pageseg_mode:PSM.SPARSE_TEXT});check(current);
      result=await active.recognize(canvas,{}, {text:true,blocks:true});check(current);regions=ocrRegions(result.data,info,scale);
    }
    return regions;
  }
  return {
    recognize(image,info,onProgress){
      const task=run(image,info,onProgress,generation);activeTask=task;
      const cancellation=new Promise((resolve,reject)=>{abort=()=>reject(new Error('Đã huỷ OCR.'));});
      return Promise.race([task,cancellation]).finally(()=>{if(activeTask===task){activeTask=null;abort=null;}});
    },
    cancel(){
      const previous=worker,task=activeTask||initializing;
      generation++;progress=()=>{};worker=null;abort?.();
      // Finish the outstanding message before terminating: Tesseract may still
      // be encoding the input and otherwise try to post to a terminated worker.
      retiring=Promise.resolve(task).catch(()=>{}).then(()=>previous?.terminate()).catch(()=>{});
    },
  };
}
