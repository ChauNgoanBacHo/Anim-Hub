const fs = require('node:fs');
const path = require('node:path');
const {buildSync} = require('esbuild');
function prepareLocalization() {
  const root=path.resolve(__dirname,'..'),out=path.join(root,'assets/localization'),ocr=path.join(out,'ocr');
  fs.mkdirSync(ocr,{recursive:true});
  const copy=(source,name)=>fs.copyFileSync(path.join(root,'node_modules',source),path.join(ocr,name||path.basename(source)));
  for(const file of fs.readdirSync(path.join(root,'node_modules/onnxruntime-web/dist')))if(/^ort-wasm-simd-threaded(?:\.jsep)?\.(?:mjs|wasm)$/.test(file))copy('onnxruntime-web/dist/'+file);
  fs.copyFileSync(path.join(root,'assets/licenses/onnxruntime-LICENSE'),path.join(ocr,'onnx-LICENSE'));
  copy('@huggingface/transformers/LICENSE','transformers-LICENSE');
  copy('tesseract.js/dist/worker.min.js');
  copy('tesseract.js/dist/worker.min.js.LICENSE.txt');
  for(const file of fs.readdirSync(path.join(root,'node_modules/tesseract.js-core')))if(/\.wasm(?:\.js)?$/.test(file)||file==='LICENSE')copy('tesseract.js-core/'+file,file==='LICENSE'?'core-LICENSE':file);
  for(const lang of ['vie','eng'])copy(`@tesseract.js-data/${lang}/4.0.0/${lang}.traineddata.gz`);
  buildSync({entryPoints:[path.join(root,'src/localization/image-worker.mjs')],outfile:path.join(out,'image-worker.cjs'),platform:'node',format:'cjs',bundle:true,target:'node22'});
}
module.exports={prepareLocalization};
if(require.main===module)prepareLocalization();
