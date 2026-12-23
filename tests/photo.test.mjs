import assert from 'node:assert/strict';
import {captureFrame} from '../photo-studio.mjs';
let ratio=1.65,renderFail=false,encodeFail=false,renders=0,captured;
const renderer={
 getPixelRatio:()=>ratio,setPixelRatio:v=>{ratio=v;},
 capabilities:{maxTextureSize:4096},getContext:()=>({getParameter:()=>4096}),
 shadowMap:{needsUpdate:false},
 render:()=>{renders++;captured=ratio;if(renderFail)throw Error('GPU allocation');},
 domElement:{toDataURL:()=>{if(encodeFail)throw Error('encoding');return 'data:image/png;base64,AA==';}}
};
assert.match(captureFrame(renderer,{}, {},{width:390,height:744}),/^data:image\/png/);
assert.equal(captured,2560/744);
assert.equal(ratio,1.65,'restore interactive resolution');
assert.ok(renderer.shadowMap.needsUpdate);
renderFail=true;
assert.throws(()=>captureFrame(renderer,{}, {},{width:390,height:744}));
assert.equal(ratio,1.65,'GPU failure restores resolution');
renderFail=false;encodeFail=true;
assert.throws(()=>captureFrame(renderer,{}, {},{width:390,height:744}));
assert.equal(ratio,1.65,'encoding failure restores resolution');
encodeFail=false;
captureFrame(renderer,{}, {},{width:8000,height:8000});
assert.ok(captured*captured*8000*8000<=5_000_001,'pixel budget');
renderer.capabilities.maxTextureSize=1024;
captureFrame(renderer,{}, {},{width:390,height:744});
assert.equal(captured,1024/744,'respect the GPU limit');
console.log('PASS: high resolution capture, GPU bounds, memory budget and failure restoration');
