import {read,isMain} from './context.mjs'
export function css(data){
 let out='/* Trial only. Opt in on a role node. */\n'
 for (const profile of ['mobile','desktop']){
  if(profile==='desktop')out+='@media (min-width:1024px) and (pointer:fine) {\n'
  for (const [id,r] of Object.entries(data.roles))for(const l of ['en','ar']){
   const v=r[profile][l]
   out+='[data-lifter-type="'+id+'"]:lang('+l+') { font-size: '+v.size/16+'rem; line-height: '+(v.leading/v.size).toFixed(5)+'; font-weight: '+v.weight+'; letter-spacing: '+v.tracking/16+'rem;'+(r.tabular?' font-variant-numeric: tabular-nums;':'')+' }\n'
  }
  if(profile==='desktop')out+='}\n'
 }
 return out+'[data-lifter-type="link"][data-inline] { font-size:inherit; line-height:inherit; }\n'
}
if(isMain(import.meta.url))process.stdout.write(css(read('foundations/typography.json')))
