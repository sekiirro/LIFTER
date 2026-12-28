// Decision logic only. The authorized T3 session performs installation and the live probe.
export function decide({kind,needed,state,attempted=false,reason='',reset=''}) {
 if(!needed)return 'OPTIONAL'
 if(state==='verified')return 'USE'
 if(kind==='skill'&&state==='missing'&&!attempted)return 'INSTALL_ONE_IN_PROJECT'
 if(kind==='skill'&&state==='installed'&&!attempted)return 'PROBE_PROVIDER'
 return {status:'PAUSE_DEPENDENT_WORK',reason,choices:[
  'هصلح الربط أو التثبيت وأبلغك',
  reason==='quota'?'انتظر تجديد الحصة '+(reset||'في موعد غير معروف'):'أعد المحاولة بعد معالجة السبب',
  'استخدم البديل الموضح في السؤال',
  'تخطّ وسجّل الفجوة'
 ]}
}
