import {readFileSync,realpathSync,existsSync} from 'node:fs'
import {pathToFileURL} from 'node:url'
export function isMain(url){return !!process.argv[1]&&existsSync(process.argv[1])&&url===pathToFileURL(realpathSync(process.argv[1])).href}
export const read=p=>JSON.parse(readFileSync(new URL('../'+p,import.meta.url),'utf8'))
export const map=read('context-map.json')
export function resolveGroups(spec,ids){
 const visiting=new Set(),done=new Set(),files=new Set(spec.base),checks=new Set()
 function visit(k){
  if(done.has(k))return
  if(visiting.has(k))throw Error('Cycle '+k)
  if(!Object.hasOwn(spec.groups,k))throw Error('Unknown group '+k)
  visiting.add(k)
  const g=spec.groups[k]
  for(const d of g.requires||[])visit(d)
  for(const f of g.files||[])files.add(f)
  for(const c of g.checks||[])checks.add(c)
  visiting.delete(k);done.add(k)
 }
 ids.forEach(visit)
 return {groups:[...done],files:[...files],checks:[...checks]}
}
export function route(args){
 const [mode,portal,...tags]=args
 if(!map.modes.includes(mode)||!portal)throw Error('Usage: full|targeted|polish po|wo|tp|cp|public|all [tags or paths]')
 const raw=tags.map(x=>x.replace(/([a-z])([A-Z])/g,'$1-$2').replaceAll('\\','/').toLowerCase())
 const roles=new Set(portal.toLowerCase()==='all'?map.portals:portal.toLowerCase().split(','))
 for(const p of roles)if(!map.portals.includes(p))throw Error('Unknown portal '+p)
 const groups=new Set([mode])
 const uncertain=[],actors=[],conflicts=[]
 for(const tag of raw){
  if(tag.startsWith('role=')){
   const r=tag.slice(5)
   if(Object.hasOwn(map.roles,r)){
    actors.push(r);map.roles[r].forEach(g=>groups.add(g))
   }else uncertain.push(tag)
   continue
  }
  if(map.modes.includes(tag)){if(tag!==mode)conflicts.push('Two modes: '+mode+' and '+tag);continue}
  if(tag.includes('client-portal'))roles.add('cp')
  if(tag.includes('trainer-portal'))roles.add('tp')
  if(/components\/shell\/[^/]+$/.test(tag)||/(^|\/)(globals|tokens)\./.test(tag))groups.add('shared')
  let match=false
  if(Object.hasOwn(map.groups,tag)){groups.add(tag);match=true}
  for(const [re,g] of map.patterns)if(new RegExp(re,'i').test(tag)){groups.add(g);match=true}
  for(const p of map.portals)if(tag.split('/').includes(p))roles.add(p)
  if(!match)uncertain.push(tag)
 }
 if(!raw.some(t=>!t.startsWith('role='))||uncertain.length)for(const g of Object.keys(map.groups))if(!map.modes.includes(g))groups.add(g)
 const r=resolveGroups(map,[...groups])
 if(uncertain.length||raw.some(x=>/components\/(ui|ds)\/|components\/shell\/[^/]+$|shared|variant|tokens?\.|globals?\./.test(x)))map.portals.forEach(p=>roles.add(p))
 if(r.groups.includes('auth'))roles.add('public')
 for(const p of roles)r.files.push('portals/'+p+'.md')
 const danger=raw.some(t=>/(^|[^a-z])(payment|bulk|delete|publish|refund|drag|money|permissions|auth|workspace|mutation|data|shared|variant|tokens?|save|submit|persist|autosave|security|role-change|sensitive)([^a-z]|$)/.test(t))
 if(mode==='polish'&&danger)conflicts.push('Clarify scope before changing behavior')
 if(mode==='repair'&&(danger||uncertain.length||roles.size>1||!raw.some(t=>!t.startsWith('role='))||['shared','editor','table','auth','prototype','commands','confirmation'].some(g=>groups.has(g)))) {
   const next=route(['targeted',portal,...tags.filter(t=>t!=='repair')])
   return {...next,requestedMode:mode,conflicts:[...next.conflicts,'Risk requires targeted scope and independent review']}
 }
 const afterConcept=mode==='full'?r.files.filter(f=>/workflows|component-registry|IMPACT/.test(f)):[]
 const additional=r.files.filter(f=>/resources\/(sources|evidence|skills-registry|mcp-registry)|templates\//.test(f)&&!afterConcept.includes(f))
 const required=r.files.filter(f=>!additional.includes(f)&&!afterConcept.includes(f))
 const skills=mode==='full'?['Anthropic frontend-design','Taste','Impeccable','Emil']:['Relevant specialist only']
 if(r.groups.includes('motion'))skills.push('Emil motion review')
 if(mode!=='repair')skills.push('Hallmark audit in independent review')
 return {mode,actors,portals:[...roles],uncertain,conflicts,required,additional,afterConcept,skills,expandIfScopeChanges:true,...r}
}
if(isMain(import.meta.url))console.log(JSON.stringify(route(process.argv.slice(2)),null,2))
