import {read} from './context.mjs'
const critical=new Set(['Task','Completion','Typography','Mobile','Access'])
export function score(stage,points,{blocked=false,verified=false,independent=false,ownerWalk=false,freshSameFamily=false}={}){
 const ref=read('quality/weights.json')[stage]
 if(!ref)throw Error('unknown stage')
 let total=0,weak=[],missing=[]
 for(const [key,max] of Object.entries(ref)){
  const v=points[key]
  if(!Number.isInteger(v)||v<0||v>max){missing.push(key);continue}
  total+=v
  if(v<max*(critical.has(key)?.7:.5))weak.push(key)
 }
 const verdict=blocked?'BLOCKED':missing.length||!verified?'PENDING':weak.length||total<85?'REVISE':independent?'PASS':ownerWalk&&freshSameFamily?'PROVISIONAL':'PENDING'
 return {verdict,total:missing.length?null:total,weak,missing}
}
