export const TRANSLATION_MODEL='Xenova/opus-mt-vi-en';
export const TRANSLATION_REVISION='541dfd72ec07e8f1563795e0224408ad8d729e80';
export const TRANSLATION_FILES=['config.json','generation_config.json','tokenizer_config.json','special_tokens_map.json','tokenizer.json','onnx/encoder_model_quantized.onnx','onnx/decoder_model_merged_quantized.onnx'];
export const translationModelPath=()=>`${TRANSLATION_MODEL}/${TRANSLATION_REVISION}`;
