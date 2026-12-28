import {map,isMain,read,resolveGroups} from './context.mjs'
import {readdirSync,realpathSync,readFileSync,existsSync,statSync} from 'node:fs'
import {fileURLToPath,pathToFileURL} from 'node:url'
import {resolve,dirname,sep} from 'node:path'
import assert from 'node:assert/strict'
const root=fileURLToPath(new URL('../',import.meta.url))
import {measure} from './contrast.mjs'
import {createHash} from 'node:crypto'
export const portable=p=>p.replaceAll('\\','/')
export function shortcuts(s){
 const ids=new Set(),seq=[]
 for(const x of s.commands){
  assert(!ids.has(x.id)&&x.en&&x.ar&&x.when&&x.repeat===false,x.id)
  ids.add(x.id)
  assert(['global','editor',...map.portals,...s.exclusive].includes(x.scope))
  if(x.keys===null){assert(!x.aliases?.length);continue}
  assert(typeof x.keys==='string'&&x.keys.trim())
  for(const mod of ['CTRL','META'])for(const key of [x.keys,...(x.aliases||[])]){
   const aliases={MOD:mod,CMD:'META',CONTROL:'CTRL',ESC:'ESCAPE',DEL:'DELETE','؟':'?'}
   const k=key.toUpperCase().trim().split(/\s+/).map(t=>t.split('+').map(p=>aliases[p]||p).sort().join('+')).join(' ')
   assert(x.effect!=='final','Final actions must be unbound')
   for(const [a,scope,os,id] of seq){
    if(os!==mod||id===x.id)continue
    if(scope!==x.scope&&[s.exclusive,map.portals].some(g=>g.includes(scope)&&g.includes(x.scope)))continue
    assert(a!==k&&!k.startsWith(a+' ')&&!a.startsWith(k+' '),'Shortcut collision '+k)
   }
   seq.push([k,x.scope,mod,x.id])
  }
 }
}
export function typecheck(t){
 for(const n of ['body','input','qOutline','tableHeaderSortable','link','instruction'])assert(t.roles[n],n)
 assert(t.roles.tableHeaderSortable.interactive)
 for(const [id,r] of Object.entries(t.roles))for(const p of ['desktop','mobile'])for(const l of ['en','ar']){
  const v=r[p][l],ar=l==='ar'
  assert([v.size,v.leading,v.weight,v.tracking].every(Number.isFinite)&&v.leading>=v.size&&v.size>=(r.interactive?(ar?16:14):(ar?14:13))&&v.weight>=100&&v.weight<=900,id)
  if(ar)assert.equal(v.tracking,0,id)
  if(id==='input')assert(v.size>=16)
 }
}
export function tokens(t){
 for(const m of ['light','dark'])for(const n of Object.keys(t.snapshot[m]))assert(t.sourceVariables.includes(n),n)
 for(const n of Object.values(t.candidateIntent))assert(t.sourceVariables.includes(n)&&t.snapshot.light[n]&&t.snapshot.dark[n],n)
 for(const r of measure(t))if(r.bg!=='tint')assert.equal(r.normalText,'pass',JSON.stringify(r))
}
export function validate(){
 const files=readdirSync(root,{recursive:true}).map(portable).filter(p=>!p.includes('node_modules')&&statSync(resolve(root,p)).isFile())
 for(const row of readFileSync(resolve(root,'SHA256SUMS'),'utf8').trim().split(/\r?\n/)){
  const [sum,f]=row.split('  ')
  assert(f&&files.includes(f)&&realpathSync(resolve(root,f)).startsWith(root),'Missing or outside root '+f)
  assert.equal(createHash('sha256').update(readFileSync(resolve(root,f))).digest('hex'),sum,'Changed file '+f)
 }
 const present=p=>assert(files.includes(p),'Missing '+p)
 for(const ids of Object.values(map.roles))resolveGroups(map,ids)
 const res=resolveGroups(map,Object.keys(map.groups))
 res.files.forEach(present)
 for(const m of map.modes)assert(Object.hasOwn(map.groups,m))
 for(const [re,g] of map.patterns){new RegExp(re);assert(Object.hasOwn(map.groups,g),g)}
 map.portals.forEach(p=>present('portals/'+p+'.md'))
 for(const f of files){
  if(f.endsWith('.json'))read(f)
  if(!f.endsWith('.md'))continue
  const path=resolve(root,f),body=readFileSync(path,'utf8')
  for(const [,link] of body.matchAll(/\[[^\]]*\]\(([^)]+)\)/g)){
   if(/^https?:/.test(link)){new URL(link);continue}
   const d=resolve(dirname(path),link.split('#')[0])
   assert(d.startsWith(root)&&existsSync(d),f+' → '+link)
   const anchor=link.split('#')[1]
   if(anchor)assert(readFileSync(d,'utf8').split('\n').some(line=>/^#+ /.test(line)&&line.replace(/^#+ /,'').trim().toLowerCase().replace(/[^\p{L}\p{N} _-]/gu,'').replaceAll(' ','-')===anchor),link)
  }
 }
 typecheck(read('foundations/typography.json'));tokens(read('foundations/token-reference.json'));shortcuts(read('experience/shortcuts.json'))
 const states=read('experience/ux-state-matrix.json')
 assert.equal(new Set(states.map(x=>x.id)).size,states.length)
 for(const id of ['ready','network-error','save-failed','bulk','conflict','reduced-motion','long-text'])assert(states.some(x=>x.id===id))
 const m=read('foundations/motion.json')
 for(const t of Object.values(m.timing))assert(t.enter>0&&t.exit>0&&t.enter>=t.exit)
 for(const t of Object.values(m.springs))assert(t.duration>0&&t.bounce>=0&&t.bounce<=1)
 for(const f of ['resources/skills-registry.json','patterns/component-registry.json','resources/sources.json']){
  const a=read(f)
  for(const x of Array.isArray(a)?a:a.entries)assert.equal(new URL(x.url).protocol,'https:')
 }
 const rubric=readFileSync(resolve(root,'quality/review-rubric.md'),'utf8')
 for(const title of ['Page','Journey']){
  const section=rubric.split('## '+title)[1].split('## ')[0]
  const weights=Object.fromEntries([...section.matchAll(/^\| ([^|]+) \| (\d+) \|/gm)].map(x=>[x[1],Number(x[2])]))
  assert.deepEqual(weights,read('quality/weights.json')[title])
  assert.equal(Object.values(weights).reduce((n,v)=>n+v,0),100)
 }
 console.log('PASS • package paths, local links, JSON, dependency graph, type, motion, token references, shortcuts, states, rubrics. No remote probes or product tests.')
}
if(isMain(import.meta.url))validate()
