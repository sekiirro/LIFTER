// Optional Lab-only Playwright evaluation. Signals to review, never automatic acceptance.
export function inspectType(){
 const selectors='button,a[href],input,textarea,select,summary,label,[role="button"],[role="option"],[role="menuitem"],[role="menuitemradio"],[role="menuitemcheckbox"],[role="switch"],[role="combobox"],[role="tab"],[role="link"]'
 const findings=[]
 let checkedDOMNodes=0
 for(const el of document.querySelectorAll('body *')){
  const index=checkedDOMNodes++
  const text=[...el.childNodes].filter(x=>x.nodeType===3).map(x=>x.textContent).join('').trim()
  if(!el.matches(selectors)&&!text)continue
  const s=getComputedStyle(el)
  if(!el.getClientRects().length||s.visibility!=='visible'||el.closest('[hidden],[inert]'))continue
  const declared=el.matches(':lang(ar)'),ar=declared||/\p{Script=Arabic}/u.test(text)
  const interactive=!!el.closest(selectors),size=parseFloat(s.fontSize),issues=[]
  if(ar&&!declared)issues.push('check language')
  if(size<(interactive?(ar?16:14):(ar?14:13)))issues.push('below floor')
  if(ar&&parseFloat(s.letterSpacing))issues.push('Arabic tracking')
  if(el.matches('input,textarea,select')&&size<16)issues.push('small input')
  const clip=x=>x==='hidden'||x==='clip'
  const r=el.getBoundingClientRect()
  if((clip(s.overflowX)&&el.scrollWidth>el.clientWidth+1)||(clip(s.overflowY)&&el.scrollHeight>el.clientHeight+1))issues.push('self clipping')
  if(r.right>innerWidth+1||r.left< -1||(s.position==='fixed'&&(r.bottom>innerHeight+1||r.top< -1)))issues.push('viewport')
  for(let p=el.parentElement;p;p=p.parentElement){
   const a=getComputedStyle(p),b=p.getBoundingClientRect()
   if((clip(a.overflowX)&&(r.left<b.left-1||r.right>b.right+1))||(clip(a.overflowY)&&(r.top<b.top-1||r.bottom>b.bottom+1))){issues.push('ancestor clipping');break}
  }
  if(issues.length)findings.push({index,tag:el.localName,ar,interactive,size,issues})
 }
 return {checkedDOMNodes,findings}
}
