import assert from 'node:assert/strict';
import fs from 'node:fs';
import {setupPlanGuide} from '../plan-guide.mjs?v=20261207-fixes';
const elements=new Map();let reduced=false;
class Element{constructor(){this.attrs={};this.classes=new Set();this.classList={add:c=>this.classes.add(c),remove:c=>this.classes.delete(c)};}setAttribute(k,v){this.attrs[k]=v;}focus(options){this.focusOptions=options;}scrollIntoView(options){this.scrollOptions=options;}}
globalThis.document={querySelector:s=>{if(!elements.has(s))elements.set(s,new Element());return elements.get(s);}};globalThis.matchMedia=()=>({matches:reduced});
setupPlanGuide();const $=s=>document.querySelector(s);
$('#guideRooms').onclick();assert.deepEqual($('#semanticReview').focusOptions,{preventScroll:true});assert.equal($('#semanticReview').scrollOptions.behavior,'smooth');assert.equal($('#guideRooms').attrs['aria-pressed'],'true');assert($('#semanticReview').classes.has('guideTarget'));
reduced=true;$('#guideReview').onclick();assert.equal($('#planFinalStep').scrollOptions.behavior,'auto');assert.equal($('#guideRooms').attrs['aria-pressed'],'false');assert(!$('#semanticReview').classes.has('guideTarget'));assert(!$('#planFinalStep').classes.has('guideTarget'));
delete globalThis.matchMedia;$('#guideExtent').onclick();assert.equal($('#planExtentStep').scrollOptions.behavior,'auto');
const html=fs.readFileSync(new URL('../index.html',import.meta.url),'utf8');for(const id of ['guideExtent','guideRooms','guideOpenings','guideReview','planExtentStep','planOpeningStep','planFinalStep','semanticSpotlight'])assert.equal(html.split('id="'+id+'"').length,2);
assert.match(html,/@media\(prefers-reduced-motion:reduce\)/);
console.log('PASS: guide destination/focus, optional smooth motion, reduced-motion fallback and markup controls');
