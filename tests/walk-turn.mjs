import {renderTurn} from '../walk-turn.mjs';
export function turnFrames(options){
 const scene=Array.from(renderTurn(options));
 return {frames:scene.map(s=>s.frame),truth:scene.map(s=>s.position),doors:[]};
}
