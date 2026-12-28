import {read,isMain} from './context.mjs'
import {pathToFileURL} from 'node:url'
export function ratio(a,b){
 function y(hex){
  if(!/^#[0-9a-f]{6}$/i.test(hex))throw Error('Require opaque #RRGGBB')
  return hex.slice(1).match(/../g).reduce((sum,v,i)=>{
   let s=parseInt(v,16)/255
   return sum+[.2126,.7152,.0722][i]*(s<=.04045?s/12.92:((s+.055)/1.055)**2.4)
  },.05)
 }
 return Math.max(y(a),y(b))/Math.min(y(a),y(b))
}
export function measure(t){
 const rows=[]
 for(const [theme,m] of Object.entries(t.snapshot)){
  for(const [fg,bg] of [['label','bg'],['label-2-solid','bg'],['label-2-solid','bg-secondary'],['tint-text','bg'],['tint-text','bg-secondary'],['on-tint','tint-fill'],['on-tint','tint'],['on-tint','destructive-fill'],...Array.from(new Set(Object.values(t.candidateIntent))).flatMap(n=>[[n,'bg'],[n,'bg-secondary']])]){
   const r=ratio(m[fg],m[bg])
   rows.push({theme,fg,bg,ratio:r.toFixed(3),normalText:r>=4.5?'pass':'avoid'})
  }
 }
 return rows
}
if(isMain(import.meta.url))console.table(measure(read('foundations/token-reference.json')))
