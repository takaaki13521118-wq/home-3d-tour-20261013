// Short lived classic worker. Only public, versioned libraries and model weights are fetched.
// No DOM or storage access is needed. Transfer pixel buffers, never filenames or movie URLs.
let model;
self.onmessage=async({data})=>{
  try{
    if(!model){
      importScripts('https://cdn.jsdelivr.net/npm/@tensorflow/tfjs@4.22.0/dist/tf.min.js',
        'https://cdn.jsdelivr.net/npm/@tensorflow-models/coco-ssd@2.2.3/dist/coco-ssd.min.js');
      await tf.setBackend('cpu');
      await tf.ready();
      model=await cocoSsd.load({base:'lite_mobilenet_v2'});
    }
    const {pixels,w,h}=data;
    const input=tf.tensor3d(pixels,[h,w,3],'int32');
    try{postMessage({items:await model.detect(input,20,.5)})}
    finally{input.dispose()}
  }catch(e){postMessage({error:model?'infer':'load'})}
};
