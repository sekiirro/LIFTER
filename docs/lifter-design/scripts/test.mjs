import test from 'node:test'
import assert from 'node:assert/strict'
import {read,map,route,resolveGroups} from './context.mjs'
import {shortcuts,typecheck,tokens,validate} from './validate.mjs'
import {css} from './type.mjs'
test('validate package',validate)
function includes(a,expected){for(const k of expected)assert(a.includes(k),k)}
test('full trainer editor',()=>includes(route(['full','tp','editor','drag','prototype']).groups,['type','research','shared','commands','states','review','motion','prototype','permissions','handoff']))
test('bulk expands beyond table',()=>includes(route(['targeted','wo','bulk']).groups,['table','permissions','confirmation','commands','states']))
test('same variant exposes siblings',()=>includes(route(['targeted','po','components/ui/Select.tsx']).portals,map.portals))
test('Windows path and route inference',()=>includes(route(['polish','cp','components\\tp\\forms-studio\\forms-studio-tp.css']).portals,['cp','tp']))
test('login crosses into public',()=>includes(route(['polish','cp','login']).portals,['public']))
test('unknown task broadens without silently changing mode',()=>{
 const x=route(['polish','cp','novel-workflow'])
 assert.equal(x.mode,'polish');includes(x.groups,['commands','shared','layout','research']);includes(x.uncertain,['novel-workflow'])
})
test('invalid portal rejected',()=>assert.throws(()=>route(['full','bad'])))
test('cycle rejected',()=>{
 const d=structuredClone(map);d.groups.type.requires=['layout']
 assert.throws(()=>resolveGroups(d,['layout']),/Cycle/)
})
test('missing dependency rejected',()=>assert.throws(()=>resolveGroups(map,['missing'])))
test('same A allowed in distinct active canvases',()=>shortcuts(read('experience/shortcuts.json')))
test('same key in ancestor rejected',()=>{
 const s=read('experience/shortcuts.json')
 s.commands.push({...s.commands.find(c=>c.keys==='A'),id:'editor.add',scope:'editor'})
 assert.throws(()=>shortcuts(s),/collision/)
})
test('G prefix ambiguity caught',()=>{
 const s=read('experience/shortcuts.json')
 s.commands.push({...s.commands[0],id:'global.go',keys:'g'})
 assert.throws(()=>shortcuts(s),/collision/)
})
test('Arabic tracking rejected',()=>{
 const t=read('foundations/typography.json'); t.roles.input.mobile.ar.tracking=-.1
 assert.throws(()=>typecheck(t))
})
test('tiny interactive outline rejected',()=>{
 const t=read('foundations/typography.json');t.roles.qOutline.desktop.ar.size=12
 assert.throws(()=>typecheck(t))
})
test('missing semantic token rejected',()=>{
 const t=read('foundations/token-reference.json');t.candidateIntent.waiting='invented'
 assert.throws(()=>tokens(t))
})
test('dynamic role/profile/language rules and no root overflow workaround',()=>{
 const text=css(read('foundations/typography.json'))
 assert.equal(text.match(/font-size:/g).length,Object.keys(read('foundations/typography.json').roles).length*4+1)
 assert(!text.includes('overflow'))
})
import {measure,ratio} from './contrast.mjs'
test('contrast endpoints and brand misuse',()=>{
 assert.equal(ratio('#000000','#FFFFFF'),21)
 const r=measure(read('foundations/token-reference.json'))
 assert(r.filter(x=>x.bg==='tint-fill').every(x=>x.normalText==='pass'))
 assert(r.filter(x=>x.bg==='tint').every(x=>x.ratio>0))
})
test('bindings and localized action names',()=>{
 const s=read('experience/shortcuts.json');assert(s.commands.some(c=>c.id==='global.commands'))
 assert(s.commands.every(c=>/[\u0600-\u06ff]/.test(c.ar)&&c.en))
})
test('role intent and sources',()=>{
 const t=read('foundations/typography.json')
 assert.equal(t.roles.qOutline.desktop.ar.leading,26)
 assert.equal(t.roles.body.mobile.en.size,16)
 assert.equal(t.roles.input.desktop.ar.size,18)
 assert(read('resources/mcp-registry.json').connections.some(c=>c.id==='screenrove'))
})
test('specific actor constraints',()=>{
 const result=route(['targeted','wo','role=owner','layout'])
 includes(result.groups,['confirmation','permissions'])
 assert.deepEqual(result.actors,['owner'])
})
import {portable} from './validate.mjs'
import {decide} from './availability.mjs'
import {score} from './rules.mjs'
const plan=s=>route(s.split(' '))
for(const [s,file] of [
 ['targeted cp components/cp/questionnaire/CpClientForm.tsx','portals/public.md'],
 ['targeted cp components/cp/kitchen/IntakeIntro.tsx','portals/public.md'],
 ['targeted wo components/shell/AppShell.module.css','portals/po.md'],
 ['targeted wo lib/client-portal/shortcuts.ts','portals/cp.md'],
 ['targeted wo lib/trainer-portal/shortcuts.ts','portals/tp.md'],
 ['targeted cp carousel','patterns/variants.md'],
 ['targeted wo directory bulk','experience/bulk.md'],
 ['full tp editor','templates/BACKEND-GAP.md'],
 ['polish cp type','foundations/layout.md'],
 ['targeted ALL menu','portals/cp.md']
])test(s,()=>includes(plan(s).files,[file]))
test('bulk adds material',()=>assert(!plan('targeted wo directory').files.includes('experience/bulk.md')))
test('examples delayed',()=>includes(plan('full tp editor').afterConcept,['patterns/workflows.md']))
test('repair scope',()=>{assert.equal(plan('repair cp type').mode,'repair');assert.equal(plan('repair cp shared').mode,'targeted')})
test('mode conflicts',()=>assert(plan('targeted wo full').conflicts.length&&plan('polish cp payment').conflicts.length))
test('no substring routing',()=>{const e=plan('targeted cp editable');assert(e.groups.includes('editor')&&!e.groups.includes('table'));assert.deepEqual(plan('targeted cp author').uncertain,['author'])})
test('Windows normalization',()=>assert.equal(portable('quality\\frontend-gate.md'),'quality/frontend-gate.md'))
function extra(keys,scope='global',effect='open'){
 const d=read('experience/shortcuts.json')
 d.commands.push({...d.commands[0],id:'new',keys,scope,effect})
 shortcuts(d)
}
for(const k of ['Ctrl+K','Cmd+K','Esc','؟'])test(k+' collision',()=>assert.throws(()=>extra(k),/collision/))
test('unbound and portal commands',()=>{extra(null,'cp');extra('Mod+Enter','wo')})
test('final actions not bound',()=>assert.throws(()=>extra('P','global','final')))
test('white on white rejected',()=>{let a=read('foundations/token-reference.json');a.snapshot.light.label='#FFFFFF';assert.throws(()=>tokens(a))})
test('new role allowed',()=>{let a=read('foundations/typography.json');a.roles.other=a.roles.body;typecheck(a)})
test('missing skill causes install',()=>assert.equal(decide({kind:'skill',state:'missing',needed:true}),'INSTALL_ONE_IN_PROJECT'))
test('failed installation pauses',()=>assert.equal(decide({kind:'skill',state:'missing',needed:true,attempted:true}).status,'PAUSE_DEPENDENT_WORK'))
test('only verified skill ready',()=>{assert.equal(decide({kind:'skill',needed:true,state:'installed'}),'PROBE_PROVIDER');assert.equal(decide({kind:'skill',needed:true,state:'verified'}),'USE')})
test('quota offers wait',()=>assert(decide({kind:'mcp',needed:true,reason:'quota'}).choices[1].includes('انتظر')))
const point=read('quality/weights.json').Page
const pass={verified:true,independent:true}
test('blocking 89',()=>assert.equal(score('Page',{...point,Task:9},{...pass,blocked:true}).verdict,'BLOCKED'))
test('weak dimension overrides 96',()=>assert.equal(score('Page',{...point,Mobile:6},pass).verdict,'REVISE'))
test('provisional only',()=>assert.equal(score('Page',point,{verified:true,freshSameFamily:true,ownerWalk:true}).verdict,'PROVISIONAL'))
test('unverified pending',()=>assert.equal(score('Page',point).verdict,'PENDING'))
test('independent verified',()=>assert.equal(score('Page',point,pass).verdict,'PASS'))
test('MCP unavailable pauses without install',()=>assert.equal(decide({kind:'mcp',state:'missing',needed:true}).status,'PAUSE_DEPENDENT_WORK'))
test('installed but undiscoverable blocks dependent work',()=>assert.equal(decide({kind:'skill',state:'installed',needed:true,attempted:true}).status,'PAUSE_DEPENDENT_WORK'))
test('optional skill is not installed',()=>assert.equal(decide({kind:'skill',state:'missing',needed:false}),'OPTIONAL'))
test('role changes cannot take quick path',()=>assert.equal(plan('repair wo permissions').mode,'targeted'))
