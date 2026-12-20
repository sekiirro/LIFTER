/* eslint-disable */
// Ported from lifter-exercise-lab-v4.html (approved reference): the V4 interaction engine, with demo
// data, storage, theming and the forms dialog replaced by the host adapter. Edit this file directly.
export const MARKUP = `<div class="stage" id="stage"><div class="xl-bar" id="topActions"></div><div class="rev-banner" id="revBanner" hidden></div><div class="ws" id="ws"><section class="panel side" id="p-plans" data-panel="plans"><div class="pbody"><div class="phead" id="planHead"></div><div class="plist" id="planList"></div><div class="pfoot" id="planFoot"></div></div><button class="rail" data-expand="plans"></button></section><div class="divider" data-div="0"><div class="hit" role="separator" aria-orientation="vertical" tabindex="0"></div></div><section class="panel side" id="p-days" data-panel="days"><div class="pbody"><div class="phead" id="dayHead"></div><div class="plist" id="dayList"></div><div class="pfoot" id="dayFoot"></div></div><button class="rail" data-expand="days"></button></section><div class="divider" data-div="1"><div class="hit" role="separator" aria-orientation="vertical" tabindex="0"></div></div><section class="panel" id="p-exercises" data-panel="exercises"><div class="pbody"><div class="exhead-wrap" id="exHead"></div><div class="plist" id="exScroll"><div class="exlist" id="exList"></div></div></div><button class="rail" data-expand="exercises"></button></section></div></div><nav class="mnav" id="mnav"></nav><div class="toast" id="toast" role="status" aria-live="polite"></div><div class="tip" id="tip"></div><div class="sr" id="live" aria-live="polite"></div><dialog class="dlg" id="pickerDlg"><div class="dh"><div class="dh-row"><div style="flex:1;min-width:0"><h3 id="pkTitle"></h3><p id="pkDesc"></p></div><button class="ib" data-close aria-label="Close" id="pkClose"></button></div><label class="dsearch"><span id="pkSearchIcon"></span><input id="pkSearch" autocomplete="off" spellcheck="false"></label><div class="fchips" id="pkFilters"></div></div><div class="dbody" id="pkList"></div><div class="assigned" id="pkAssigned" hidden></div><div class="df"><small id="pkCount"></small><span class="spacer"></span><button class="btn" data-close id="pkCancel"></button><button class="btn primary" id="pkConfirm"></button></div></dialog><dialog class="dlg" id="videoDlg"><div class="dh"><div class="dh-row"><div style="flex:1;min-width:0"><h3 id="vdTitle"></h3><p id="vdSub"></p></div><button class="ib" data-close id="vdClose" aria-label="Close"></button></div></div><div class="video" id="vdFrame"></div><div class="cues" id="vdCues"></div><div class="df"><span class="spacer"></span><button class="btn" id="vdReplace"></button><button class="btn primary" data-close id="vdDone"></button></div></dialog><dialog class="dlg" id="infoDlg"><div class="dh"><div class="dh-row"><div style="flex:1;min-width:0"><h3 id="ifTitle"></h3><p id="ifSub"></p></div><button class="ib" data-close id="ifClose" aria-label="Close"></button></div></div><div class="dbody" id="ifBody" style="padding:0"></div><div class="df" id="ifFoot"><span class="spacer"></span><button class="btn primary" data-close id="ifDone"></button></div></dialog>`;

export function mountExerciseLab(root, host) {
  root.innerHTML = MARKUP;
  // Template mode edits one saved template: no client plan list, no publishing.
  const TEMPLATE = !!host.template;
  root.toggleAttribute('data-template', TEMPLATE);

  /* ================= Utilities ================= */
  const $ = (s, r = root) => r.querySelector(s),
    $$ = (s, r = root) => [...r.querySelectorAll(s)];
  const topActions = $('#topActions');
  const toolbarLeading = document.createElement('div');
  const toolbarActions = document.createElement('div');
  toolbarLeading.className = TEMPLATE ? 'xl-template-leading' : 'xl-bar-title';
  toolbarActions.className = 'xl-bar-actions';
  topActions.append(toolbarLeading, toolbarActions);
  const toolbarTrailing = TEMPLATE ? document.createElement('div') : null;
  if (toolbarTrailing) {
    toolbarTrailing.className = 'xl-template-trailing';
    topActions.append(toolbarTrailing);
  }
  const aborter = new AbortController();
  const on = (target, type, fn, opts) =>
    target.addEventListener(type, fn, {
      ...(typeof opts === 'object' ? opts : { capture: !!opts }),
      signal: aborter.signal,
    });
  const RMQ = matchMedia('(prefers-reduced-motion: reduce)');
  const reduced = () => RMQ.matches;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const esc = (s) =>
    String(s ?? '').replace(
      /[&<>"']/g,
      (c) =>
        ({
          '&': '&amp;',
          '<': '&lt;',
          '>': '&gt;',
          '"': '&quot;',
          "'": '&#39;',
        })[c],
    );
  const clone = (o) => structuredClone(o);
  const MAC = /Mac|iPhone|iPad/.test(
    navigator.platform || navigator.userAgent || '',
  );
  const MOD = MAC ? '⌘' : 'Ctrl';
  const EASE = 'cubic-bezier(.32,.72,0,1)';
  const nid = () => crypto.randomUUID();
  const NOW = Date.now(),
    MIN_ = 60000,
    HR = 3600000,
    DAY = 86400000;

  /* ================= Icons ================= */
  const dots = (pts) =>
    pts
      .map(
        ([x, y]) =>
          `<circle cx="${x}" cy="${y}" r="1.35" fill="currentColor" stroke="none"/>`,
      )
      .join('');
  const IC = {
    plus: '<path d="M12 5v14M5 12h14"/>',
    minus: '<path d="M5 12h14"/>',
    chevD: '<path d="m6 9 6 6 6-6"/>',
    chevU: '<path d="m6 15 6-6 6 6"/>',
    chevR: '<path d="m9 6 6 6-6 6"/>',
    chevL: '<path d="m15 6-6 6 6 6"/>',
    grip: dots([
      [9, 6],
      [15, 6],
      [9, 12],
      [15, 12],
      [9, 18],
      [15, 18],
    ]),
    more: dots([
      [5, 12],
      [12, 12],
      [19, 12],
    ]),
    sidebar:
      '<rect x="3" y="4" width="18" height="16" rx="3"/><path d="M9.5 4v16"/>',
    printer:
      '<path d="M7 9V4h10v5"/><rect x="3" y="9" width="18" height="8" rx="2"/><path d="M7 14h10v6H7z"/>',
    play: '<path d="M8 5.8v12.4a.8.8 0 0 0 1.2.7l10-6.2a.8.8 0 0 0 0-1.4l-10-6.2A.8.8 0 0 0 8 5.8z"/>',
    swap: '<path d="M16 3l4 4-4 4M20 7H8M8 21l-4-4 4-4M4 17h12"/>',
    alts: '<path d="M4 6h10M4 12h10M4 18h6M18 14v8M14 18h8"/>',
    note: '<path d="M14 3H6.5A2.5 2.5 0 0 0 4 5.5v13A2.5 2.5 0 0 0 6.5 21h11a2.5 2.5 0 0 0 2.5-2.5V9z"/><path d="M14 3v6h6M8 13h8M8 17h5"/>',
    copy: '<rect x="8" y="8" width="13" height="13" rx="2.5"/><path d="M16 8V5.5A2.5 2.5 0 0 0 13.5 3h-8A2.5 2.5 0 0 0 3 5.5v8A2.5 2.5 0 0 0 5.5 16H8"/>',
    trash:
      '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4.5A1.5 1.5 0 0 1 10.5 3h3A1.5 1.5 0 0 1 15 4.5V7"/>',
    moon: '<path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z"/>',
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M4.6 4.6l1.4 1.4M18 18l1.4 1.4M2.5 12h2M19.5 12h2M4.6 19.4 6 18M18 6l1.4-1.4"/>',
    dumbbell: '<path d="M6.5 7v10M3.5 9.5v5M17.5 7v10M20.5 9.5v5M6.5 12h11"/>',
    search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
    keyboard:
      '<rect x="2.5" y="6" width="19" height="12" rx="2.5"/><path d="M6.5 10h.01M10 10h.01M14 10h.01M17.5 10h.01M7.5 14h9"/>',
    focus:
      '<path d="M4 9V5a1 1 0 0 1 1-1h4M15 4h4a1 1 0 0 1 1 1v4M20 15v4a1 1 0 0 1-1 1h-4M9 20H5a1 1 0 0 1-1-1v-4"/>',
    expandAll: '<path d="m7 15 5 5 5-5M7 9l5-5 5 5"/>',
    collapseAll: '<path d="m7 20 5-5 5 5M7 4l5 5 5-5"/>',
    check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
    x: '<path d="M6 6l12 12M18 6 6 18"/>',
    undo: '<path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/>',
    redo: '<path d="m15 14 5-5-5-5"/><path d="M20 9H9.5a5.5 5.5 0 0 0 0 11H13"/>',
    clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
    rows: '<rect x="3.5" y="4" width="17" height="7" rx="2"/><rect x="3.5" y="13" width="17" height="7" rx="2"/>',
    list: '<path d="M8.5 6h12M8.5 12h12M8.5 18h12M4 6h.01M4 12h.01M4 18h.01"/>',
    sort: '<path d="M7 4v16M3.5 16.5 7 20l3.5-3.5M17 20V4M13.5 7.5 17 4l3.5 3.5"/>',
    calendar:
      '<rect x="3.5" y="5" width="17" height="15.5" rx="3"/><path d="M3.5 10h17M8 3v4M16 3v4"/>',
    form: '<rect x="5" y="3" width="14" height="18" rx="2.5"/><path d="M9 8h6M9 12h6M9 16h3"/>',
    arrowR: '<path d="M5 12h14M13 6l6 6-6 6"/>',
    download: '<path d="M12 4v11M7.5 10.5 12 15l4.5-4.5M5 19.5h14"/>',
    restore:
      '<path d="M3.5 12a8.5 8.5 0 1 0 2.8-6.3L3.5 8.2"/><path d="M3.5 3.5v4.7h4.7"/>',
    history:
      '<path d="M3.5 12a8.5 8.5 0 1 0 2.8-6.3L3.5 8.2"/><path d="M3.5 3.5v4.7h4.7M12 7.5V12l3 2"/>',
    pencil: '<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="m13.5 6.5 4 4"/>',
    star: '<path d="m12 3.5 2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8-4.3-4.1 5.9-.9z"/>',
    archive:
      '<rect x="3" y="4" width="18" height="5" rx="1.5"/><path d="M5 9v9a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V9M10 13h4"/>',
    layers:
      '<path d="m12 3.5 8.5 4.5-8.5 4.5L3.5 8z"/><path d="m3.5 12.5 8.5 4.5 8.5-4.5"/><path d="m3.5 16.5 8.5 4.5 8.5-4.5" opacity=".5"/>',
    totop: '<path d="M5 4h14M12 20V9M7.5 13.5 12 9l4.5 4.5"/>',
    tobottom: '<path d="M5 20h14M12 4v11M7.5 10.5 12 15l4.5-4.5"/>',
    sparkle:
      '<path d="M12 3.5 13.8 9l5.7 1.8-5.7 1.8L12 18.3l-1.8-5.7L4.5 10.8 10.2 9z"/>',
    logo: '<path d="M8 4.5v15h9"/><path d="M5 8.5h6" opacity=".55"/>',
    upload: '<path d="M12 20V9M7.5 13.5 12 9l4.5 4.5M5 4.5h14"/>',
    convert:
      '<path d="M4 12a8 8 0 0 1 13.7-5.6L20 8.5M20 4v4.5h-4.5M20 12a8 8 0 0 1-13.7 5.6L4 15.5M4 20v-4.5h4.5"/>',
    eye: '<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="2.8"/>',
  };
  const ico = (n, c = '') =>
    `<svg class="i ${c}" viewBox="0 0 24 24" aria-hidden="true">${IC[n] || ''}</svg>`;
  const tip = (label, kbd) =>
    `data-tip="${esc(label)}"${kbd ? ` data-kbd="${esc(kbd)}"` : ''} aria-label="${esc(label)}"`;

  /* ================= i18n ================= */
  const STR = {
    en: {
      clients: 'Clients',
      clientName: '{c} Hassan',
      clientShort: '{c}',
      clientMeta: 'Hypertrophy · Week 4',
      overview: 'Overview',
      nutrition: 'Nutrition',
      training: 'Training',
      forms: 'Forms',
      transactions: 'Transactions',
      observations: 'Observations',
      plans: 'Plans',
      days: 'Days',
      exercises: 'Exercises',
      newPlan: 'New plan',
      load: 'Load plan',
      loadTitle: 'Load a plan from your library',
      loadDesc:
        'A copy is added to {c}’s plans as a draft. Nothing is published until you publish it.',
      sort: 'Sort plans',
      sortBy: 'Sorted by {s}',
      newest: 'Newest',
      oldest: 'Oldest',
      edited: 'Last edited',
      manual: 'Manual order',
      allPlans: 'All plans',
      manualHint: 'Drag plans to reorder',
      active: 'Active',
      archived: 'Archived',
      editedAgo: 'edited {t}',
      versions: 'Versions',
      workingDraft: 'Working draft',
      unpublished: 'Unpublished changes',
      upToDate: 'Same as v{v}',
      notPublished: 'Not published yet',
      publish: 'Publish',
      version: 'Version {v}',
      live: 'Live',
      publishedOn: 'Published {d}',
      printV: 'Print or save Version {v} as PDF',
      print: 'Print',
      printSave: 'Print / Save as PDF',
      close: 'Close',
      formSubs: 'Form submissions',
      submittedAgo: 'Submitted {t}',
      trainingDay: 'Training day',
      restDay: 'Rest day',
      restSub: 'Rest & recovery',
      noExShort: 'No exercises yet',
      trainingN: '{n} training',
      restN: '{n} rest',
      weeklySets: '{n} sets / week',
      planNotes: 'Plan notes',
      planNotesPh:
        'Guidance for the whole plan: progression rules, deloads, cardio, steps…',
      addExercise: 'Add exercise',
      expandAll: 'Expand all',
      collapseAll: 'Collapse all',
      compact: 'Compact list',
      detailed: 'Detailed cards',
      focus: 'Focus mode',
      exitFocus: 'Exit focus mode',
      sessionNotes: 'Session notes',
      sessionPh:
        'Coaching notes for this session: order, supersets, intensity…',
      warmup: 'Warm-up sets',
      working: 'Working sets',
      reps: 'Reps',
      rir: 'Target RIR',
      rest: 'Rest',
      exNote: 'Exercise notes',
      notePh: 'Cues, tempo, setup, load progression…',
      alternatives: 'Alternatives',
      manage: 'Manage',
      noAlts: 'None yet',
      add: 'Add',
      watchVideo: 'Watch video',
      replace: 'Replace exercise',
      alternativesA: 'Alternatives…',
      duplicate: 'Duplicate',
      delete: 'Delete',
      more: 'More actions',
      moveTo: 'Move to',
      moveTop: 'Move to top',
      moveBottom: 'Move to bottom',
      rename: 'Rename',
      setActive: 'Set as active plan',
      archive: 'Archive',
      unarchive: 'Restore from archive',
      convertRest: 'Change to rest day',
      convertTraining: 'Change to training day',
      editNote: 'Edit note',
      setsShort: 'sets',
      wuShort: 'WU',
      estTime: '~{n} min',
      warmupN: '{n} warm-up',
      exDeleted: 'Removed {x}',
      exDuplicated: 'Duplicated {x}',
      exAdded: 'Added {n} to {d}',
      exReplaced: 'Replaced with {x} · programming kept',
      movedTo: 'Moved {x} to {d}',
      copiedFrom: 'Copied {n} from {d}',
      dayDeleted: 'Deleted {x}',
      dayDuplicated: 'Duplicated {x}',
      dayAdded: 'Added {x}',
      converted: '{x} is now a {k}',
      planCreated: 'Plan created',
      planDeleted: 'Deleted {x}',
      planDuplicated: 'Duplicated {x}',
      planActive: '{x} is now {c}’s active plan',
      planArchived: 'Archived {x}',
      planRestored: 'Restored {x}',
      planLoaded: 'Loaded {x} as a draft',
      published: 'Version {v} published · now live for {c}',
      restored: 'Version {v} copied into the working draft',
      undone: 'Undone: {a}',
      redone: 'Redone: {a}',
      nothingUndo: 'Nothing to undo',
      nothingRedo: 'Nothing to redo',
      reordered: 'Reordered',
      onePanel: 'At least one panel stays open',
      altsSaved: 'Alternatives saved',
      altRemoved: 'Removed alternative',
      viewingV: 'Viewing Version {v}',
      readOnly: 'read-only',
      restore: 'Restore to draft',
      backToDraft: 'Back to draft',
      noPlansT: 'No plans for {c} yet',
      noPlansD: 'Create a plan from scratch, or load one from your library.',
      noDaysT: 'This plan has no days yet',
      noDaysD:
        'Add training and rest days, or start from a template and adjust it.',
      quickStart: 'Start from a template',
      noExT: '{d} is empty',
      noExD:
        'Add exercises from the library, or copy a session you already built.',
      copyFrom: 'Copy from…',
      copyFromH: 'Copy exercises from',
      restT: 'Rest day',
      restD: 'Recovery is part of the plan. There’s nothing to program here.',
      noDayT: 'Pick a day',
      noDayD: 'Choose a day to see and edit its exercises.',
      noPlanSelT: 'No plan selected',
      pkAdd: 'Add exercises',
      pkReplace: 'Replace {x}',
      pkAlts: 'Alternatives for {x}',
      pkAddD: 'Pick one or more. They’re added to the end of {d}.',
      pkReplaceD:
        'Sets, reps, RIR, rest, notes and alternatives stay as they are.',
      pkAltsD:
        'Alternatives don’t add sets. {c} can switch to one when the equipment is taken.',
      search: 'Search exercises or muscles',
      all: 'All',
      selectedN: '{n} selected',
      cancel: 'Cancel',
      addN: 'Add {n}',
      addOne: 'Add',
      replaceBtn: 'Replace',
      save: 'Save',
      assigned: 'Assigned alternatives · {n}',
      noMatch: 'No exercises match “{q}”',
      inDay: 'In this day',
      demo: 'Demo video',
      cues: 'Coaching cues',
      coachNote: 'Your note',
      done: 'Done',
      shortcuts: 'Keyboard shortcuts',
      kbAdd: 'Add exercise',
      kbFocus: 'Focus mode',
      kbPanels: 'Show or hide Plans / Days / Exercises',
      kbDays: 'Previous / next day',
      kbExpand: 'Expand all exercises',
      kbCollapse: 'Collapse all exercises',
      kbDensity: 'Compact / detailed list',
      kbNewDay: 'New training day',
      kbUndo: 'Undo',
      kbRedo: 'Redo',
      kbTheme: 'Light / dark',
      kbLang: 'English / Arabic',
      kbEsc: 'Close, cancel drag, leave focus mode',
      kbHelp: 'Show shortcuts',
      kbGrip: 'Move the item (on a drag handle)',
      kbRename: 'Rename selected plan or day',
      kbDelete: 'Delete selected item',
      undo: 'Undo',
      redo: 'Redo',
      theme: 'Light / dark',
      lang: 'العربية',
      langT: 'Switch to Arabic',
      help: 'Keyboard shortcuts',
      dragHint: 'Drag to reorder',
      reorder: 'Reorder {x}',
      collapseP: 'Collapse {p}',
      expandP: 'Expand {p}',
      resize: 'Drag to resize · double-click to reset',
      prevDay: 'Previous day',
      nextDay: 'Next day',
      dayN: 'Day {n}',
      dblRename: 'Double-click to rename',
      untitledPlan: 'Untitled plan',
      newDayName: 'New training day',
      restName: 'Rest',
      copySuffix: ' (copy)',
      stubD:
        'This prototype covers the Training workspace. Other tabs keep their current design.',
      goTraining: 'Open Training',
      back: 'Back',
      moveToDay: 'Move to {d}',
      movedPos: 'Moved to position {i} of {n}',
      decrease: 'Decrease',
      increase: 'Increase',
      removeAlt: 'Remove {x}',
      coach: 'Coach',
      generated: 'Exported from LIFTER',
      client: 'Client',
      exercise: 'Exercise',
      muscle: 'Muscle',
      warmS: 'Warm-up',
      setsS: 'Sets',
      repsS: 'Reps',
      rirS: 'RIR',
      restS: 'Rest',
      altS: 'Alt:',
      tplPPL: 'Push / Pull / Legs',
      tplUL: 'Upper / Lower',
      tplFB: 'Full body',
      tplBro: 'Classic split',
      daysSub: '{n} days · {k}',
      hyp: 'hypertrophy',
      str: 'strength',
      gen: 'general fitness',
      kTraining: 'training day',
      kRest: 'rest day',
      focusTip: 'Focus mode · Esc to exit',
    },
    ar: {
      clients: 'العملاء',
      clientName: '{c} حسن',
      clientShort: '{c}',
      clientMeta: 'تضخيم · الأسبوع 4',
      overview: 'نظرة عامة',
      nutrition: 'التغذية',
      training: 'التدريب',
      forms: 'النماذج',
      transactions: 'المعاملات',
      observations: 'الملاحظات',
      plans: 'الخطط',
      days: 'الأيام',
      exercises: 'التمارين',
      newPlan: 'خطة جديدة',
      load: 'تحميل خطة',
      loadTitle: 'تحميل خطة من مكتبتك',
      loadDesc:
        'هتتضاف نسخة لخطط {c} كمسودة، ومفيش حاجة هتتنشر غير لما تنشرها.',
      sort: 'ترتيب الخطط',
      sortBy: 'الترتيب: {s}',
      newest: 'الأحدث',
      oldest: 'الأقدم',
      edited: 'آخر تعديل',
      manual: 'ترتيب يدوي',
      allPlans: 'كل الخطط',
      manualHint: 'اسحب الخطط عشان تعيد ترتيبها',
      active: 'نشطة',
      archived: 'مؤرشفة',
      editedAgo: 'اتعدّلت {t}',
      versions: 'النسخ',
      workingDraft: 'المسودة الحالية',
      unpublished: 'تعديلات لسه متنشرتش',
      upToDate: 'مطابقة للنسخة {v}',
      notPublished: 'لسه متنشرتش',
      publish: 'نشر',
      version: 'النسخة {v}',
      live: 'المعتمدة',
      publishedOn: 'اتنشرت {d}',
      printV: 'طباعة النسخة {v} أو حفظها PDF',
      print: 'طباعة',
      printSave: 'طباعة / حفظ PDF',
      close: 'إغلاق',
      formSubs: 'ردود النماذج',
      submittedAgo: 'اتبعت {t}',
      trainingDay: 'يوم تدريب',
      restDay: 'يوم راحة',
      restSub: 'راحة واستشفاء',
      noExShort: 'لسه مفيش تمارين',
      trainingN: '{n} تدريب',
      restN: '{n} راحة',
      weeklySets: '{n} مجموعة أسبوعيًا',
      planNotes: 'ملاحظات الخطة',
      planNotesPh:
        'إرشادات للخطة كلها: قواعد التدرّج، أسابيع الـ deload، الكارديو، الخطوات…',
      addExercise: 'إضافة تمرين',
      expandAll: 'فتح الكل',
      collapseAll: 'طي الكل',
      compact: 'قائمة مضغوطة',
      detailed: 'بطاقات مفصّلة',
      focus: 'وضع التركيز',
      exitFocus: 'الخروج من وضع التركيز',
      sessionNotes: 'ملاحظات الحصة',
      sessionPh: 'ملاحظات تدريبية للحصة دي: الترتيب، السوبرسِت، الشدة…',
      warmup: 'مجموعات الإحماء',
      working: 'المجموعات الأساسية',
      reps: 'التكرارات',
      rir: 'RIR المستهدف',
      rest: 'الراحة',
      exNote: 'ملاحظات التمرين',
      notePh: 'إرشادات الأداء، التمبو، الوضعية، تدرّج الأوزان…',
      alternatives: 'البدائل',
      manage: 'إدارة',
      noAlts: 'لسه مفيش',
      add: 'إضافة',
      watchVideo: 'مشاهدة الفيديو',
      replace: 'استبدال التمرين',
      alternativesA: 'البدائل…',
      duplicate: 'تكرار',
      delete: 'حذف',
      more: 'إجراءات أخرى',
      moveTo: 'نقل إلى',
      moveTop: 'نقل لأول القائمة',
      moveBottom: 'نقل لآخر القائمة',
      rename: 'إعادة تسمية',
      setActive: 'خليها الخطة النشطة',
      archive: 'أرشفة',
      unarchive: 'رجّعها من الأرشيف',
      convertRest: 'حوّله ليوم راحة',
      convertTraining: 'حوّله ليوم تدريب',
      editNote: 'تعديل الملاحظة',
      setsShort: 'مجموعات',
      wuShort: 'إحماء',
      estTime: '~{n} دقيقة',
      warmupN: '{n} إحماء',
      exDeleted: 'اتمسح {x}',
      exDuplicated: 'اتكرر {x}',
      exAdded: 'اتضاف {n} لـ {d}',
      exReplaced: 'اتبدل بـ {x} · البرمجة زي ما هي',
      movedTo: 'اتنقل {x} لـ {d}',
      copiedFrom: 'اتنسخ {n} من {d}',
      dayDeleted: 'اتمسح {x}',
      dayDuplicated: 'اتكرر {x}',
      dayAdded: 'اتضاف {x}',
      converted: '{x} بقى {k}',
      planCreated: 'الخطة اتعملت',
      planDeleted: 'اتمسحت {x}',
      planDuplicated: 'اتكررت {x}',
      planActive: '{x} بقت خطة {c} النشطة',
      planArchived: '{x} اتأرشفت',
      planRestored: '{x} رجعت',
      planLoaded: 'اتحمّلت {x} كمسودة',
      published: 'النسخة {v} اتنشرت · وبقت المعتمدة لـ {c}',
      restored: 'النسخة {v} اتنسخت للمسودة الحالية',
      undone: 'تم التراجع: {a}',
      redone: 'تمت الإعادة: {a}',
      nothingUndo: 'مفيش حاجة تتراجع عنها',
      nothingRedo: 'مفيش حاجة تتعاد',
      reordered: 'الترتيب اتغيّر',
      onePanel: 'لازم لوحة واحدة على الأقل تفضل مفتوحة',
      altsSaved: 'البدائل اتحفظت',
      altRemoved: 'البديل اتمسح',
      viewingV: 'بتعرض النسخة {v}',
      readOnly: 'للقراءة فقط',
      restore: 'رجّعها للمسودة',
      backToDraft: 'ارجع للمسودة',
      noPlansT: 'لسه مفيش خطط لـ {c}',
      noPlansD: 'اعمل خطة من الأول، أو حمّل خطة من مكتبتك.',
      noDaysT: 'لسه مفيش أيام في الخطة دي',
      noDaysD: 'ضيف أيام تدريب وراحة، أو ابدأ من قالب وعدّل عليه.',
      quickStart: 'ابدأ من قالب',
      noExT: '{d} فاضي',
      noExD: 'ضيف تمارين من المكتبة، أو انسخ حصة جاهزة.',
      copyFrom: 'نسخ من…',
      copyFromH: 'نسخ التمارين من',
      restT: 'يوم راحة',
      restD: 'الاستشفاء جزء من الخطة، ومفيش حاجة تتبرمج هنا.',
      noDayT: 'اختار يوم',
      noDayD: 'اختار يوم عشان تشوف تمارينه وتعدّلها.',
      noPlanSelT: 'مفيش خطة متختارة',
      pkAdd: 'إضافة تمارين',
      pkReplace: 'استبدال {x}',
      pkAlts: 'بدائل {x}',
      pkAddD: 'اختار تمرين أو أكتر، وهيتضافوا في آخر {d}.',
      pkReplaceD:
        'المجموعات والتكرارات والـ RIR والراحة والملاحظات والبدائل هتفضل زي ما هي.',
      pkAltsD:
        'البدائل مش بتضيف مجموعات، و{c} يقدر يبدّل ليها لو الجهاز مشغول.',
      search: 'دوّر على تمرين أو عضلة',
      all: 'الكل',
      selectedN: 'اخترت {n}',
      cancel: 'إلغاء',
      addN: 'إضافة {n}',
      addOne: 'إضافة',
      replaceBtn: 'استبدال',
      save: 'حفظ',
      assigned: 'البدائل المضافة · {n}',
      noMatch: 'مفيش تمارين مطابقة لـ «{q}»',
      inDay: 'موجود في اليوم ده',
      demo: 'فيديو توضيحي',
      cues: 'إرشادات الأداء',
      coachNote: 'ملاحظتك',
      done: 'تم',
      shortcuts: 'اختصارات لوحة المفاتيح',
      kbAdd: 'إضافة تمرين',
      kbFocus: 'وضع التركيز',
      kbPanels: 'إظهار أو إخفاء الخطط / الأيام / التمارين',
      kbDays: 'اليوم السابق / التالي',
      kbExpand: 'فتح كل التمارين',
      kbCollapse: 'طي كل التمارين',
      kbDensity: 'قائمة مضغوطة / مفصّلة',
      kbNewDay: 'يوم تدريب جديد',
      kbUndo: 'تراجع',
      kbRedo: 'إعادة',
      kbTheme: 'فاتح / داكن',
      kbLang: 'English / العربية',
      kbEsc: 'قفل، إلغاء السحب، الخروج من التركيز',
      kbHelp: 'عرض الاختصارات',
      kbGrip: 'تحريك العنصر (على مقبض السحب)',
      kbRename: 'إعادة تسمية الخطة أو اليوم المحدد',
      kbDelete: 'حذف العنصر المحدد',
      undo: 'تراجع',
      redo: 'إعادة',
      theme: 'فاتح / داكن',
      lang: 'EN',
      langT: 'Switch to English',
      help: 'اختصارات لوحة المفاتيح',
      dragHint: 'اسحب عشان تعيد الترتيب',
      reorder: 'إعادة ترتيب {x}',
      collapseP: 'طي {p}',
      expandP: 'فتح {p}',
      resize: 'اسحب لتغيير العرض · دوستين لإعادة الضبط',
      prevDay: 'اليوم السابق',
      nextDay: 'اليوم التالي',
      dayN: 'اليوم {n}',
      dblRename: 'دوس مرتين عشان تغيّر الاسم',
      untitledPlan: 'خطة بدون اسم',
      newDayName: 'يوم تدريب جديد',
      restName: 'راحة',
      copySuffix: ' (نسخة)',
      stubD:
        'النموذج ده بيغطي مساحة التدريب بس، وباقي التبويبات بتصميمها الحالي.',
      goTraining: 'فتح التدريب',
      back: 'رجوع',
      moveToDay: 'نقل إلى {d}',
      movedPos: 'اتنقل للموضع {i} من {n}',
      decrease: 'إنقاص',
      increase: 'زيادة',
      removeAlt: 'حذف {x}',
      coach: 'المدرب',
      generated: 'صادر من LIFTER',
      client: 'العميل',
      exercise: 'التمرين',
      muscle: 'العضلة',
      warmS: 'إحماء',
      setsS: 'مجموعات',
      repsS: 'تكرارات',
      rirS: 'RIR',
      restS: 'راحة',
      altS: 'بدائل:',
      tplPPL: 'Push / Pull / Legs',
      tplUL: 'Upper / Lower',
      tplFB: 'Full body',
      tplBro: 'تقسيمة كلاسيكية',
      daysSub: '{n} أيام · {k}',
      hyp: 'تضخيم',
      str: 'قوة',
      gen: 'لياقة عامة',
      kTraining: 'يوم تدريب',
      kRest: 'يوم راحة',
      focusTip: 'وضع التركيز · Esc للخروج',
    },
  };
  Object.assign(STR.en, {
    planOf: 'Plan · {d}',
    submittedOn: 'Submitted {d}',
    corrected: 'Corrected',
    answers: 'Answers',
    answersError: 'The answers could not be loaded.',
    answersEmpty: 'No answers in this submission.',
    formsEmpty: 'No forms submitted yet.',
    formsError: 'Submissions could not be loaded. Refresh to try again.',
    retry: 'Try again',
    yes: 'Yes',
    no: 'No',
    noVideo: 'No demo video',
    noTemplates: 'No saved templates in this workspace yet.',
    templatesError:
      'Saved templates could not be loaded. Refresh to try again.',
    maxAlts: 'Up to 3 alternatives',
    repsRule: 'Reps: a number or range from 1 to 100',
    restNeedsEmpty: 'Remove the exercises before making this a rest day',
    publishedKeep: 'Published plans can be archived, not deleted',
    publishFailed:
      'Publish failed and your draft is unchanged. Check that the client has submitted their weekly check-in form, then try again.',
    publishStale:
      'Publish failed because the plan changed elsewhere. Your draft is unchanged. Refresh the page, review the plan, then publish again.',
    publishDenied:
      'Publish failed because you do not have permission to publish for this client. Your draft is unchanged.',
    publishInvalid:
      'Publish failed because the plan has an incomplete exercise or day. Your draft is unchanged. Fix it, then publish again.',
    save_saving: 'Saving…',
    save_saved: 'Saved',
    saveDraft: 'Save draft',
    publishPlan: 'Publish plan',
    save_failure: 'Not saved. Check your connection and edit again.',
    save_stale: 'Changed elsewhere. Reload to continue.',
  });
  Object.assign(STR.ar, {
    planOf: 'خطة · {d}',
    submittedOn: 'اتبعت {d}',
    corrected: 'متعدّل',
    answers: 'الإجابات',
    answersError: 'معرفناش نحمّل الإجابات.',
    answersEmpty: 'مفيش إجابات في الرد ده.',
    formsEmpty: 'لسه مفيش نماذج متبعتة.',
    formsError: 'معرفناش نحمّل الردود. حدّث الصفحة وجرّب تاني.',
    retry: 'جرّب تاني',
    yes: 'أيوه',
    no: 'لأ',
    noVideo: 'مفيش فيديو توضيحي',
    noTemplates: 'لسه مفيش قوالب محفوظة في المساحة دي.',
    templatesError: 'معرفناش نحمّل القوالب المحفوظة. حدّث الصفحة وجرّب تاني.',
    maxAlts: 'أقصى عدد 3 بدائل',
    repsRule: 'التكرارات: رقم أو مدى من 1 لـ 100',
    restNeedsEmpty: 'امسح التمارين الأول قبل ما تخليه يوم راحة',
    publishedKeep: 'الخطط المنشورة بتتأرشف ومش بتتمسح',
    publishFailed:
      'النشر فشل والمسودة زي ما هي. اتأكد إن العميل بعت استمارة المتابعة الأسبوعية، وجرّب تاني.',
    publishStale:
      'النشر فشل لأن الخطة اتغيّرت من مكان تاني. المسودة زي ما هي. حدّث الصفحة وراجع الخطة وانشر تاني.',
    publishDenied:
      'النشر فشل لأنك مش مسموحلك تنشر للعميل ده. المسودة زي ما هي.',
    publishInvalid:
      'النشر فشل لأن في تمرين أو يوم ناقص. المسودة زي ما هي. كمّله وانشر تاني.',
    saveDraft: 'احفظ المسودة',
    publishPlan: 'انشر الخطة',
    save_saving: 'بيتحفظ…',
    save_saved: 'اتحفظ',
    save_failure: 'متحفظش. اتأكد من الاتصال وعدّل تاني.',
    save_stale: 'اتغيّرت من مكان تاني. حدّث الصفحة.',
  });
  Object.assign(STR.en, {
    editX: 'Edit {x}',
    renamedX: 'Renamed to {x}',
    notesEdited: 'Edited notes',
    sessEdited: 'Edited session notes',
    movedX: 'Moved {x}',
    newDayA: 'Added a day',
    tplApplied: 'Started from {x}',
    archivedG: 'Archived',
    activeG: 'Plans',
    summaryEx: 'exercises',
    restLabel: 'Rest',
    openTraining: 'Open Training',
    exCount: '{n}',
    warmupPlus: '+{n} warm-up',
    setsXreps: '{s} × {r}',
    rirV: 'RIR {v}',
    repsV: '{v} reps',
    newBadge: 'New',
    dirtyDot: 'Unpublished changes',
    vAgo: '{d} · {a}',
    tipPublish: 'Publish the working draft as Version {v}',
    moveUp: 'Move up',
    moveDown: 'Move down',
    planNotesHint: 'No notes yet',
    sessHint: 'Add notes',
    copyFromNone: 'No other days with exercises',
    fromPlan: 'From {x}',
    fullPlan: 'Plan',
  });
  Object.assign(STR.ar, {
    editX: 'تعديل {x}',
    renamedX: 'الاسم بقى {x}',
    notesEdited: 'تعديل الملاحظات',
    sessEdited: 'تعديل ملاحظات الحصة',
    movedX: '{x} اتنقل',
    newDayA: 'إضافة يوم',
    tplApplied: 'البدء من {x}',
    archivedG: 'المؤرشفة',
    activeG: 'الخطط',
    summaryEx: 'تمارين',
    restLabel: 'راحة',
    openTraining: 'فتح التدريب',
    exCount: '{n}',
    warmupPlus: '+{n} إحماء',
    setsXreps: '{s} × {r}',
    rirV: 'RIR {v}',
    repsV: '{v} تكرار',
    newBadge: 'جديد',
    dirtyDot: 'تعديلات لسه متنشرتش',
    vAgo: '{d} · {a}',
    tipPublish: 'انشر المسودة الحالية كنسخة {v}',
    moveUp: 'حرّك لفوق',
    moveDown: 'حرّك لتحت',
    planNotesHint: 'لسه مفيش ملاحظات',
    sessHint: 'ضيف ملاحظات',
    copyFromNone: 'مفيش أيام تانية فيها تمارين',
    fromPlan: 'من {x}',
    fullPlan: 'الخطة',
  });

  const PL = {
    en: {
      days: { one: '{n} day', other: '{n} days' },
      ex: { one: '{n} exercise', other: '{n} exercises' },
      sets: { one: '{n} set', other: '{n} sets' },
      wsets: { one: '{n} working set', other: '{n} working sets' },
    },
    ar: {
      days: {
        zero: '0 أيام',
        one: 'يوم واحد',
        two: 'يومين',
        few: '{n} أيام',
        many: '{n} يوم',
        other: '{n} يوم',
      },
      ex: {
        zero: '0 تمارين',
        one: 'تمرين واحد',
        two: 'تمرينين',
        few: '{n} تمارين',
        many: '{n} تمرين',
        other: '{n} تمرين',
      },
      sets: {
        zero: '0 مجموعات',
        one: 'مجموعة واحدة',
        two: 'مجموعتين',
        few: '{n} مجموعات',
        many: '{n} مجموعة',
        other: '{n} مجموعة',
      },
      wsets: {
        zero: '0 مجموعات أساسية',
        one: 'مجموعة أساسية واحدة',
        two: 'مجموعتين أساسيتين',
        few: '{n} مجموعات أساسية',
        many: '{n} مجموعة أساسية',
        other: '{n} مجموعة أساسية',
      },
    },
  };
  let L = host.locale;
  const LOC = () => (L === 'ar' ? 'ar-EG-u-nu-latn' : 'en-US');
  const t = (k, v = {}) => {
    v = { c: host.clientName, ...v };
    let s = host.strings?.[k] ?? STR[L][k] ?? STR.en[k] ?? k;
    for (const n in v) s = s.split('{' + n + '}').join(v[n]);
    return s;
  };
  const PR = { en: new Intl.PluralRules('en'), ar: new Intl.PluralRules('ar') };
  const pl = (k, n) => {
    const f = PL[L][k];
    return (f[PR[L].select(n)] || f.other).replace('{n}', n);
  };
  const plB = (k, n) => esc(pl(k, n)).replace(/^(\d+)/, '<b>$1</b>');
  function ago(ts) {
    const diff = ts - Date.now(),
      a = Math.abs(diff),
      rtf = new Intl.RelativeTimeFormat(LOC(), { numeric: 'auto' });
    if (a < MIN_) return rtf.format(0, 'second');
    if (a < HR) return rtf.format(Math.round(diff / MIN_), 'minute');
    if (a < DAY) return rtf.format(Math.round(diff / HR), 'hour');
    if (a < 7 * DAY) return rtf.format(Math.round(diff / DAY), 'day');
    return fmtDate(ts);
  }
  const fmtDate = (ts, long) =>
    new Intl.DateTimeFormat(
      LOC(),
      long
        ? { year: 'numeric', month: 'long', day: 'numeric' }
        : { month: 'short', day: 'numeric' },
    ).format(ts);
  const fmtRest = (s) => {
    if (s === '' || s === undefined) return '—';
    s = +s;
    if (s < 60) return s + (L === 'ar' ? ' ث' : 's');
    const m = Math.floor(s / 60),
      r = s % 60;
    return m + ':' + String(r).padStart(2, '0');
  };
  const RESTS = [30, 45, 60, 75, 90, 120, 150, 180, 210, 240, 300];
  const firstLine = (s) => (s || '').split('\n')[0].trim();

  /* ================= Library ================= */
  const MUS = {
    Chest: { h: 211, ar: 'الصدر' },
    Back: { h: 168, ar: 'الظهر' },
    Traps: { h: 190, ar: 'الترابيس' },
    Shoulders: { h: 252, ar: 'الأكتاف' },
    'Rear delts': { h: 272, ar: 'الكتف الخلفي' },
    Biceps: { h: 292, ar: 'البايسبس' },
    Triceps: { h: 326, ar: 'الترايسبس' },
    Quads: { h: 24, ar: 'الفخذ الأمامي' },
    Hamstrings: { h: 40, ar: 'الفخذ الخلفي' },
    Glutes: { h: 346, ar: 'الألوية' },
    Calves: { h: 136, ar: 'السمانة' },
    Core: { h: 200, ar: 'البطن' },
    Forearms: { h: 96, ar: 'الساعد' },
  };
  const EQ = {
    Dumbbells: 'دمبلز',
    Machine: 'جهاز',
    Cable: 'كابل',
    Barbell: 'بار',
    Bodyweight: 'وزن الجسم',
    'Smith machine': 'سميث',
  };
  const musL = (m) => (L === 'ar' ? MUS[m]?.ar || m : m);
  const eqL = (e) => (L === 'ar' ? EQ[e] || e : e);
  const MUSKEY = {
    chest: 'Chest',
    back: 'Back',
    lats: 'Back',
    upper_back: 'Back',
    traps: 'Traps',
    shoulders: 'Shoulders',
    rear_delts: 'Rear delts',
    biceps: 'Biceps',
    triceps: 'Triceps',
    quads: 'Quads',
    quadriceps: 'Quads',
    hamstrings: 'Hamstrings',
    glutes: 'Glutes',
    calves: 'Calves',
    core: 'Core',
    abs: 'Core',
    forearms: 'Forearms',
  };
  const musKey = (m) =>
    MUSKEY[String(m).toLowerCase()] ||
    (m
      ? String(m)
          .replace(/_/g, ' ')
          .replace(/^./, (c) => c.toUpperCase())
      : '');
  const EQKEY = {
    dumbbell: 'Dumbbells',
    dumbbells: 'Dumbbells',
    machine: 'Machine',
    cable: 'Cable',
    barbell: 'Barbell',
    bodyweight: 'Bodyweight',
    smith_machine: 'Smith machine',
  };
  const LIB = host.library.map((l) => ({
    ...l,
    muscle: musKey(l.muscle),
    equip: l.equip.map((e) => EQKEY[e] || e.replace(/_/g, ' ')),
  }));
  const LIBMAP = Object.fromEntries(LIB.map((l) => [l.id, l]));
  const equipText = (l) => l.equip.map(eqL).join(' · ');
  host.plans.forEach((p) =>
    [p, ...p.revisions].forEach((x) =>
      x.days.forEach((d) =>
        d.ex.forEach((e) => {
          e.muscle = musKey(e.muscle);
          (e.alts || []).forEach((a) => (a.muscle = musKey(a.muscle)));
        }),
      ),
    ),
  );
  /* ================= Data ================= */
  const mkDay = (name, rest = false, ex = [], notes = '') => ({
    id: nid(),
    name,
    rest,
    ex,
    notes,
  });
  const fresh = (days) =>
    days.map((d) => ({
      ...clone(d),
      id: nid(),
      ex: d.ex.map((e) => {
        const c = { ...clone(e), id: nid(), open: false };
        if (c.raw)
          c.raw = {
            ...c.raw,
            sets: c.raw.sets.map((s) => ({ ...s, id: nid() })),
          };
        return c;
      }),
    }));
  const mkEx = (l, sets = 3, reps = '8–12', rir = 2, rest = 90) => ({
    id: nid(),
    name: l.name,
    muscle: l.muscle,
    ref: l.ref,
    warm: 0,
    sets,
    reps,
    rir,
    rest,
    note: '',
    alts: [],
    open: false,
  });
  // null = the saved templates could not be read (not the same as "none saved").
  const TPL_FAILED = host.templates === null;
  const TPL = host.templates ?? [];
  const tplMeta = (x) =>
    t('daysSub', {
      n: x.days.length,
      k: pl(
        'ex',
        x.days.reduce((a, d) => a + d.ex.length, 0),
      ),
    });

  /* ================= State ================= */
  const store = {
    get(k, d) {
      try {
        const v = localStorage.getItem('lifter.exlab.' + host.userId + '.' + k);
        return v == null ? d : JSON.parse(v);
      } catch (e) {
        return d;
      }
    },
    set(k, v) {
      try {
        localStorage.setItem(
          'lifter.exlab.' + host.userId + '.' + k,
          JSON.stringify(v),
        );
      } catch (e) {}
    },
  };
  const DEF_PREF = { plans: 300, days: 320 };
  const UI0 = {
    density: 'detailed',
    collapsed: { plans: false, days: false, exercises: false },
    pref: { ...DEF_PREF },
    split: null,
    focus: false,
    focusPrev: null,
    sort: 'newest',
    formsOpen: true,
    notesOpen: false,
    sessOpen: false,
    mview: 'days',
    lastOpened: 'days',
  };
  const UI_KEY = TEMPLATE ? 'ui.template' : 'ui';
  const UI = Object.assign({}, UI0, store.get(UI_KEY, {}));
  UI.collapsed = Object.assign({}, UI0.collapsed, UI.collapsed);
  UI.pref = Object.assign({}, DEF_PREF, UI.pref);
  if (!UI.collapsed.plans && UI.collapsed.days && UI.collapsed.exercises)
    UI.collapsed.exercises = false;
  if (UI.collapsed.plans && UI.collapsed.days && UI.collapsed.exercises)
    UI.collapsed.exercises = false;
  if (TEMPLATE) {
    if (UI.mview === 'plans') UI.mview = 'days';
    if (UI.collapsed.days && UI.collapsed.exercises)
      UI.collapsed.exercises = false;
  }
  const saveUI = () => store.set(UI_KEY, UI);

  const PLANS = host.plans;
  PLANS.forEach((p) => {
    p.selDay = store.get('day.' + p.id, null);
    if (!p.days.some((d) => d.id === p.selDay))
      p.selDay = p.days[0]?.id ?? null;
  });
  const S = {
    plans: PLANS,
    selPlan: PLANS.some((p) => p.id === host.selectedPlanId)
      ? host.selectedPlanId
      : (PLANS[0]?.id ?? null),
    viewing: null,
    viewDay: null,
    tab: 'training',
  };
  const persist = () => host.changed(() => S.plans);
  const H = { u: [], r: [] };

  const plan = () => S.plans.find((p) => p.id === S.selPlan) || null;
  const rev = (p = plan()) =>
    p && S.viewing != null ? p.revisions.find((r) => r.v === S.viewing) : null;
  const RO = () => S.viewing != null;
  const daysOf = (p = plan()) => (!p ? [] : RO() ? rev(p)?.days || [] : p.days);
  const selDayId = (p = plan()) => (!p ? null : RO() ? S.viewDay : p.selDay);
  const curDay = (p = plan()) => {
    const ds = daysOf(p);
    return ds.find((d) => d.id === selDayId(p)) || null;
  };
  const dayIndex = (d, p = plan()) => daysOf(p).indexOf(d);
  const findEx = (id) => {
    const d = curDay();
    return d ? d.ex.find((e) => e.id === id) : null;
  };
  const dayName = (d) => d.name || t(d.rest ? 'restDay' : 'trainingDay');
  const touch = (p = plan()) => {
    if (p) p.edited = Date.now();
  };

  const setsOf = (d) =>
    d.rest ? 0 : d.ex.reduce((a, e) => a + (+e.sets || 0), 0);
  const warmOf = (d) =>
    d.rest ? 0 : d.ex.reduce((a, e) => a + (+e.warm || 0), 0);
  function estMin(d) {
    if (d.rest || !d.ex.length) return 0;
    let s = 0;
    for (const e of d.ex) {
      const w = +e.warm || 0,
        n = +e.sets || 0;
      s +=
        w * 1.2 +
        n * 0.8 +
        (Math.max(n - 1, 0) * (+e.rest || 60)) / 60 +
        (w ? 0.6 : 0) +
        1.4;
    }
    return Math.max(5, Math.round(s / 5) * 5);
  }
  function musSplit(d) {
    const m = {};
    if (!d || d.rest) return [];
    for (const e of d.ex)
      if (e.muscle) m[e.muscle] = (m[e.muscle] || 0) + (+e.sets || 0);
    return Object.entries(m).sort((a, b) => b[1] - a[1]);
  }
  const norm = (days, notes) =>
    JSON.stringify({
      n: notes || '',
      d: days.map((d) => ({
        n: d.name,
        r: !!d.rest,
        s: d.notes || '',
        e: d.rest
          ? []
          : d.ex.map((e) => [
              e.name,
              e.muscle,
              +e.warm,
              +e.sets,
              e.reps,
              +e.rir,
              +e.rest,
              e.note || '',
              (e.alts || []).map((a) => a.name),
            ]),
      })),
    });
  function isDirty(p) {
    if (!p.revisions.length) return p.days.length > 0;
    const r = p.revisions[0];
    return norm(p.days, p.notes) !== norm(r.days, r.notes);
  }
  const nextV = (p) => (p.revisions[0]?.v || 0) + 1;
  function planCounts(p, days = p.days) {
    const tr = days.filter((d) => !d.rest).length;
    return {
      tr,
      rs: days.length - tr,
      sets: days.reduce((a, d) => a + setsOf(d), 0),
    };
  }
  function sortedPlans() {
    const a = [...S.plans],
      k = UI.sort;
    a.sort((x, y) =>
      k === 'manual'
        ? x.order - y.order
        : k === 'oldest'
          ? x.created - y.created
          : k === 'edited'
            ? y.edited - x.edited
            : y.created - x.created,
    );
    return [
      ...a.filter((p) => p.status !== 'archived'),
      ...a.filter((p) => p.status === 'archived'),
    ];
  }

  /* ================= History ================= */
  const snap = () => ({ plans: clone(S.plans), selPlan: S.selPlan });
  function pushHistory(label, s = snap()) {
    H.u.push({ label, s });
    if (H.u.length > 80) H.u.shift();
    H.r.length = 0;
    syncUndoBtns();
  }
  function restoreSnap(s) {
    S.plans = s.plans;
    S.selPlan = s.selPlan;
    S.viewing = null;
    persist();
  }
  function undo() {
    const e = H.u.pop();
    if (!e) {
      toast(t('nothingUndo'), { plain: true });
      return;
    }
    H.r.push({ label: e.label, s: snap() });
    restoreSnap(e.s);
    renderAll({ flip: true });
    toast(t('undone', { a: e.label }), { plain: true });
    announce(t('undone', { a: e.label }));
  }
  function redo() {
    const e = H.r.pop();
    if (!e) {
      toast(t('nothingRedo'), { plain: true });
      return;
    }
    H.u.push({ label: e.label, s: snap() });
    restoreSnap(e.s);
    renderAll({ flip: true });
    toast(t('redone', { a: e.label }), { plain: true });
  }
  function syncUndoBtns() {
    const u = $('[data-act=undo]'),
      r = $('[data-act=redo]');
    if (u) u.disabled = !H.u.length;
    if (r) r.disabled = !H.r.length;
  }
  function mutate(label, fn, o = {}) {
    pushHistory(label);
    fn();
    if (!o.noTouch) touch();
    renderAll({ flip: o.flip !== false });
    persist();
    if (o.toast) toast(o.toast, { undo: true });
    if (o.after) requestAnimationFrame(o.after);
  }

  /* ================= Rendering helpers ================= */
  const ws = $('#ws');
  let saveState = 'idle';
  const P = {
    plans: $('#p-plans'),
    days: $('#p-days'),
    exercises: $('#p-exercises'),
  };
  const PANELS = TEMPLATE
    ? ['days', 'exercises']
    : ['plans', 'days', 'exercises'];
  const planName = (p) => p?.name || t('planOf', { d: fmtDate(p.created) });
  const pillFor = (p) =>
    p.status === 'active'
      ? `<span class="pill active">${t('active')}</span>`
      : p.status === 'archived'
        ? `<span class="pill archived">${t('archived')}</span>`
        : '';
  const gripH = (label) =>
    `<span class="grip" data-grip tabindex="0" role="button" aria-roledescription="${esc(t('dragHint'))}" aria-label="${esc(t('reorder', { x: label }))}" data-tip="${esc(t('dragHint'))}">${ico('grip')}</span>`;
  const emptyH = (icon, title, desc, actions = '', extra = '') =>
    `<div class="empty"><div class="eicon">${ico(icon)}</div><h4>${esc(title)}</h4><p>${esc(desc)}</p>${actions ? `<div class="eactions">${actions}</div>` : ''}${extra}</div>`;

  /* ---------- Action bar ---------- */
  function toolbarStatus(p) {
    if (!p) return '';
    const publication = !p.revisions.length
      ? 'notPublished'
      : isDirty(p)
        ? 'unpublished'
        : 'live';
    const state =
      saveState === 'idle' ? t('save_saved') : t('save_' + saveState);
    return state + ' · ' + t(publication);
  }
  function renderTopActions() {
    const p = plan();
    if (!TEMPLATE) {
      toolbarLeading.innerHTML = `<strong><bdi>${esc(p ? planName(p) : t('plans'))}</bdi></strong><div class="xl-save" id="saveState" role="status" data-state="${saveState}">${esc(toolbarStatus(p))}</div>`;
    }
    toolbarActions.innerHTML =
      `<button class="ib" data-act="undo" ${tip(t('undo'), MOD + ' Z')} ${H.u.length ? '' : 'disabled'}>${ico('undo')}</button>` +
      `<button class="ib" data-act="redo" ${tip(t('redo'), MOD + ' Z')} ${H.r.length ? '' : 'disabled'}>${ico('redo')}</button>` +
      `<button class="btn" data-act="focus" aria-pressed="${UI.focus}" ${tip(UI.focus ? t('exitFocus') : t('focus'), 'F')}>${ico('focus', 's14')}${esc(UI.focus ? t('exitFocus') : t('focus'))}</button>` +
      (TEMPLATE
        ? ''
        : `<button class="btn" data-act="save-draft" ${!p || RO() ? 'disabled' : ''}>${esc(t('saveDraft'))}</button>` +
          `<button class="btn primary" data-act="publish" ${!p || RO() || !p.days.length || !isDirty(p) ? 'disabled' : ''}>${esc(t('publishPlan'))}</button>`) +
      `<button class="ib" data-act="help" ${tip(t('help'), '?')}>${ico('keyboard')}</button>`;
  }
  function renderBanner() {
    const b = $('#revBanner'),
      p = plan(),
      r = rev(p);
    if (!r) {
      b.hidden = true;
      b.innerHTML = '';
      return;
    }
    b.hidden = false;
    b.innerHTML = `${ico('history')}<span><b>${esc(t('viewingV', { v: r.v }))}</b> <span class="muted">· ${esc(planName(p))} · ${esc(t('publishedOn', { d: fmtDate(r.date, true) }))} · ${esc(t('readOnly'))}</span></span>
   <div class="btns"><button class="btn sm" data-act="print-v" data-v="${r.v}">${ico('printer', 's14')}${esc(t('print'))}</button><button class="btn sm" data-act="restore-v" data-v="${r.v}">${ico('restore', 's14')}${esc(t('restore'))}</button><button class="btn sm primary" data-act="back-draft">${esc(t('backToDraft'))}</button></div>`;
  }

  /* ---------- Plans panel ---------- */
  const sortLabel = () =>
    ({
      newest: t('newest'),
      oldest: t('oldest'),
      edited: t('edited'),
      manual: t('manual'),
    })[UI.sort];
  function renderPlans() {
    const list = sortedPlans(),
      manual = UI.sort === 'manual';
    $('#planHead').innerHTML =
      `<div class="prow"><div class="ptitle">${esc(t('plans'))} <span class="pcount">${S.plans.length}</span></div><span class="spacer"></span>
    <button class="ib sm" data-act="sort-menu" aria-haspopup="menu" ${tip(t('sortBy', { s: sortLabel() }))}>${ico('sort')}</button>
    <button class="ib sm collapse-btn" data-act="collapse" data-p="plans" ${tip(t('collapseP', { p: t('plans') }), '1')}>${ico('sidebar')}</button></div>
    <div class="ptools"><button class="btn sm primary" data-act="new-plan">${ico('plus', 's14')}${esc(t('newPlan'))}</button><button class="btn sm" data-act="load-plan">${ico('download', 's14')}${esc(t('load'))}</button></div>`;
    if (!list.length) {
      $('#planList').innerHTML = emptyH(
        'layers',
        t('noPlansT'),
        t('noPlansD'),
        `<button class="btn sm primary" data-act="new-plan">${ico('plus', 's14')}${esc(t('newPlan'))}</button><button class="btn sm" data-act="load-plan">${esc(t('load'))}</button>`,
      );
    } else {
      let h = `<div class="group-label">${esc(t('allPlans'))} · ${esc(sortLabel())}${manual ? ` <span style="font-weight:500;text-transform:none;letter-spacing:0">· ${esc(t('manualHint'))}</span>` : ''}</div>`;
      let arch = false;
      for (const p of list) {
        if (p.status === 'archived' && !arch) {
          arch = true;
          h += `<div class="group-label">${esc(t('archivedG'))}</div>`;
        }
        const sel = p.id === S.selPlan,
          c = planCounts(p),
          dirty = isDirty(p);
        h += `<div class="row plan-row${sel ? ' sel' : ''}${p.status === 'archived' ? ' archived' : ''}" data-key="p${p.id}" data-plan="${p.id}">
        <button type="button" class="row-hit" data-act="select-plan" data-id="${p.id}" aria-label="${esc(planName(p))}" aria-current="${sel}"></button>
        ${manual ? gripH(planName(p)) : ''}<span class="picon">${ico(p.status === 'archived' ? 'archive' : 'layers')}</span>
        <div class="row-main"><div class="row-title"><bdi>${esc(planName(p))}</bdi></div><div class="row-sub">${dirty && p.revisions.length ? `<span class="dot" style="--h:35" title="${esc(t('dirtyDot'))}"></span>` : ''}${esc(pl('days', p.days.length))} · ${esc(t('editedAgo', { t: ago(p.edited) }))}</div></div>
        ${pillFor(p)}<button class="ib xs more" data-act="plan-menu" data-id="${p.id}" aria-haspopup="menu" aria-label="${esc(t('more'))}">${ico('more')}</button></div>`;
        if (sel) h += treeH(p, dirty);
        void c;
      }
      $('#planList').innerHTML = h;
      $('#planList').dataset.sort = manual ? 'plans' : '';
    }
    renderFormsList();
  }
  /* ---------- Form submissions: inline accordion viewer inside the Plans column ---------- */
  const formsData = host.submissions;
  let viewing = null,
    formReq = 0;
  const planPanel = () => $('#p-plans .pbody');
  function renderFormsList() {
    if (viewing) return;
    const list = formsData || [];
    const body =
      formsData === null
        ? `<div class="fv-state">${esc(t('formsError'))}</div>`
        : list.length
          ? list
              .map(
                (f) =>
                  `<button class="sub-row" data-act="form" data-id="${esc(f.id)}"><span class="ficon">${ico('form', 's14')}</span><span class="row-main"><span class="row-title" style="display:block"><bdi>${esc(f.title)}</bdi></span><span class="row-sub" style="display:block">${esc(t('submittedAgo', { t: ago(Date.parse(f.submittedAt)) }))}</span></span>${ico('chevR', 's14 flip')}</button>`,
              )
              .join('')
          : `<div class="fv-state">${esc(t('formsEmpty'))}</div>`;
    $('#planFoot').innerHTML =
      `<button class="fold-h" data-act="fold" data-k="formsOpen" aria-expanded="${UI.formsOpen}">${ico('chevR', 'chev s14')}<span>${esc(t('formSubs'))}</span> <span class="count">${list.length}</span><span class="hint"></span></button>
   <div class="fold-b${UI.formsOpen ? ' open' : ''}"><div ${UI.formsOpen ? '' : 'inert'}><div class="fold-in forms-list">${body}</div></div></div>`;
  }
  const animH = (el, from, to, done) => {
    el.getAnimations?.().forEach((a) => a.cancel());
    if (reduced() || !el.animate) {
      done && done();
      return;
    }
    const a = el.animate(
      [
        { height: from + 'px', minHeight: 0, flexGrow: 0, flexBasis: 'auto' },
        { height: to + 'px', minHeight: 0, flexGrow: 0, flexBasis: 'auto' },
      ],
      { duration: 340, easing: EASE },
    );
    a.onfinish = () => done && done();
  };
  function openForm(id) {
    const f = (formsData || []).find((x) => x.id === id);
    if (!f) return;
    const body = planPanel(),
      list = $('#planList'),
      tools = $('#planHead .ptools');
    const from = list.offsetHeight;
    viewing = {
      id,
      scroll: list.scrollTop,
      rows: $('.forms-list')?.scrollTop || 0,
    };
    closeMenu(false);
    body.classList.add('viewing');
    list.inert = true;
    list.style.height = '0px';
    if (tools) {
      tools.inert = true;
      tools.style.visibility = 'hidden';
    }
    const date = new Intl.DateTimeFormat(LOC(), {
      dateStyle: 'long',
      timeStyle: 'short',
    }).format(Date.parse(f.submittedAt));
    $('#planFoot').innerHTML = `<section class="fv" aria-labelledby="fvTitle">
    <div class="fv-head"><button class="ib sm" data-act="close-form" ${tip(t('back'), 'Esc')}>${ico('chevL', 'flip')}</button>
      <div style="min-width:0"><h3 id="fvTitle"><bdi>${esc(f.title)}</bdi></h3><div class="fv-meta"><bdi>${esc(host.clientName)}</bdi> · ${esc(t('submittedOn', { d: date }))}${f.corrected ? ' · ' + esc(t('corrected')) : ''}</div></div></div>
    <div class="fv-body" id="fvBody" tabindex="0" role="region" aria-label="${esc(t('answers'))}"></div></section>`;
    animH(list, from, 0);
    $('[data-act=close-form]').focus({ preventScroll: true });
    loadAnswers(f);
  }
  function answerText(v, q) {
    if (v === null || v === undefined || v === '') return '—';
    if (Array.isArray(v)) return v.map((x) => answerText(x, q)).join(', ');
    if (typeof v === 'boolean') return t(v ? 'yes' : 'no');
    if (typeof v === 'object')
      return Object.values(v)
        .map((x) => answerText(x, q))
        .join(' · ');
    return q.options[v] ?? String(v);
  }
  async function loadAnswers(f) {
    const req = ++formReq,
      box = $('#fvBody');
    box.setAttribute('aria-busy', 'true');
    box.innerHTML =
      '<div class="fv-skel"></div><div class="fv-skel"></div><div class="fv-skel"></div>';
    let res;
    try {
      res = await host.readSubmission(f.id);
    } catch (e) {
      res = null;
    }
    if (req !== formReq || !box.isConnected) return;
    box.setAttribute('aria-busy', 'false');
    if (!res || res.status !== 'ok') {
      box.innerHTML = `<div class="fv-state" role="alert">${esc(t('answersError'))}<br><button class="btn sm" data-act="retry-form" data-id="${esc(f.id)}" style="margin-top:8px">${esc(t('retry'))}</button></div>`;
      return;
    }
    const known = new Set(f.questions.map((q) => q.id));
    const rows = [
      ...f.questions.filter((q) => q.id in res.answers),
      ...Object.keys(res.answers)
        .filter((k) => !known.has(k))
        .map((k) => ({ id: k, label: k, options: {} })),
    ];
    box.innerHTML = rows.length
      ? `<dl>${rows.map((q) => `<div><dt dir="auto">${esc(q.label)}</dt><dd dir="auto">${esc(answerText(res.answers[q.id], q))}</dd></div>`).join('')}</dl>`
      : `<div class="fv-state">${esc(t('answersEmpty'))}</div>`;
  }
  function closeForm() {
    if (!viewing) return;
    const prev = viewing,
      body = planPanel(),
      list = $('#planList'),
      tools = $('#planHead .ptools');
    viewing = null;
    formReq++;
    body.classList.remove('viewing');
    list.inert = false;
    if (tools) {
      tools.inert = false;
      tools.style.visibility = '';
    }
    const cur = list.offsetHeight;
    list.getAnimations?.().forEach((a) => a.cancel());
    list.style.height = '';
    renderFormsList();
    const to = list.offsetHeight,
      restore = () => {
        list.scrollTop = prev.scroll;
      };
    restore();
    animH(list, cur, to, restore);
    const rows = $('.forms-list');
    if (rows) rows.scrollTop = prev.rows;
    $(`[data-act=form][data-id="${prev.id}"]`)?.focus({ preventScroll: true });
  }

  function treeH(p, dirty) {
    const revs = p.revisions;
    let h = `<div class="tree" role="group" aria-label="${esc(t('versions'))}">`;
    if (p.status !== 'archived' || dirty) {
      h += `<div class="vrow draft${dirty ? '' : ' clean'}${S.viewing == null ? ' cur' : ''}" data-v-act="back-draft">
      <button type="button" class="row-hit" data-act="back-draft" aria-label="${esc(t('workingDraft'))}" aria-current="${S.viewing == null}"></button>
      <span class="vbadge">${ico('pencil', 's12')}</span>
      <div class="row-main"><div class="vt">${esc(t('workingDraft'))}</div><div class="row-sub">${esc(!revs.length ? t('notPublished') : dirty ? t('unpublished') : t('upToDate', { v: revs[0].v }))}</div></div>
      ${dirty && p.days.length ? `<button class="btn xs primary" data-act="publish" ${tip(t('tipPublish', { v: nextV(p) }))}>${esc(t('publish'))}</button>` : ''}</div>`;
    }
    revs.forEach((r, i) => {
      h += `<div class="vrow${S.viewing === r.v ? ' cur' : ''}" data-v-act="view-v" data-v="${r.v}">
      <button type="button" class="row-hit" data-act="view-v" data-v="${r.v}" aria-label="${esc(t('version', { v: r.v }))}" aria-current="${S.viewing === r.v}"></button>
      <span class="vbadge">v${r.v}</span>
      <div class="row-main"><div class="vt">${esc(t('version', { v: r.v }))}${i === 0 ? ` <span class="pill live">${esc(t('live'))}</span>` : ''}</div><div class="row-sub">${esc(t('publishedOn', { d: ago(r.date) }))}</div></div>
      <button class="ib xs" data-act="print-v" data-v="${r.v}" ${tip(t('printV', { v: r.v }))}>${ico('printer')}</button></div>`;
    });
    return h + '</div>';
  }

  /* ---------- Days panel ---------- */
  function renderDays() {
    const p = plan(),
      ro = RO();
    if (!p) {
      $('#dayHead').innerHTML =
        `<div class="prow"><button class="ib sm m-back" data-act="m-go" data-v="plans" aria-label="${esc(t('back'))}">${ico('chevL', 'flip')}</button><div class="ptitle">${esc(t('days'))}</div></div>`;
      $('#dayList').innerHTML = emptyH('calendar', t('noPlanSelT'), '');
      $('#dayFoot').innerHTML = '';
      return;
    }
    const days = daysOf(p),
      c = planCounts(p, days),
      sel = selDayId(p);
    $('#dayHead').innerHTML =
      `<div class="prow"><button class="ib sm m-back" data-act="m-go" data-v="plans" aria-label="${esc(t('back'))}">${ico('chevL', 'flip')}</button><div class="ptitle">${esc(t('days'))} <span class="pcount">${days.length}</span></div><span class="spacer"></span>
    <button class="ib sm collapse-btn" data-act="collapse" data-p="days" ${tip(t('collapseP', { p: t('days') }), '2')}>${ico('sidebar')}</button></div>
    ${
      TEMPLATE
        ? days.length
          ? `<div class="psub">${esc(t('trainingN', { n: c.tr }))} · ${esc(t('restN', { n: c.rs }))} · ${esc(t('weeklySets', { n: c.sets }))}</div>`
          : ''
        : `<div class="psub" title="${esc(planName(p))}"><bdi>${esc(planName(p))}</bdi>${days.length ? ` · ${esc(t('trainingN', { n: c.tr }))} · ${esc(t('restN', { n: c.rs }))} · ${esc(t('weeklySets', { n: c.sets }))}` : ''}</div>`
    }
    ${ro ? '' : `<div class="ptools"><button class="btn sm" data-act="add-day" ${tip(t('trainingDay'), 'N')}>${ico('plus', 's14')}${esc(t('trainingDay'))}</button><button class="btn sm" data-act="add-rest">${ico('plus', 's14')}${esc(t('restDay'))}</button></div>`}`;
    if (!days.length) {
      $('#dayList').innerHTML = emptyH(
        'calendar',
        t('noDaysT'),
        t('noDaysD'),
        '',
        ro || !TPL.length
          ? ''
          : `<div class="tpl"><div class="lbl">${esc(t('quickStart'))}</div>${TPL.slice(
              0,
              4,
            )
              .map(
                (x) =>
                  `<button data-act="apply-tpl" data-k="${x.id}">${ico('sparkle')}<span><b><bdi>${esc(x.title)}</bdi></b><small>${esc(tplMeta(x))}</small></span></button>`,
              )
              .join('')}</div>`,
      );
    } else {
      $('#dayList').innerHTML = days
        .map((d, i) => {
          const s = d.id === sel,
            n = d.ex.length;
          const sub = d.rest
            ? `${ico('moon')}${esc(t('restSub'))}`
            : n
              ? `${esc(pl('ex', n))} · ${esc(pl('sets', setsOf(d)))}`
              : `<span style="color:var(--text3)">${esc(t('noExShort'))}</span>`;
          return `<div class="row day-row${d.rest ? ' rest' : ''}${s ? ' sel' : ''}" data-key="d${d.id}" data-day="${d.id}" ${d.rest ? '' : `data-dropday="${d.id}"`}>
        <button type="button" class="row-hit" data-act="select-day" data-id="${d.id}" aria-label="${esc(dayName(d))}" aria-current="${s}"></button>
        ${ro ? '' : gripH(dayName(d))}<span class="daynum">${i + 1}</span>
        <div class="row-main"><div class="row-title">${esc(dayName(d))}</div><div class="row-sub">${sub}</div></div>
        ${ro ? '' : `<button class="ib xs more" data-act="day-menu" data-id="${d.id}" aria-haspopup="menu" aria-label="${esc(t('more'))}">${ico('more')}</button>`}</div>`;
        })
        .join('');
    }
    $('#dayList').dataset.sort = ro ? '' : 'days';
    const notes = (ro ? rev(p)?.notes : p.notes) || '';
    $('#dayFoot').innerHTML =
      `<button class="fold-h" data-act="fold" data-k="notesOpen" aria-expanded="${UI.notesOpen}">${ico('chevR', 'chev s14')}<span>${esc(t('planNotes'))}</span><span class="hint">${UI.notesOpen ? '' : esc(firstLine(notes) || t('planNotesHint'))}</span></button>
   <div class="fold-b${UI.notesOpen ? ' open' : ''}"><div ${UI.notesOpen ? '' : 'inert'}><div class="fold-in"><textarea class="notes-area" data-f="planNotes" placeholder="${esc(t('planNotesPh'))}" ${ro ? 'readonly' : ''} maxlength="2000" aria-label="${esc(t('planNotes'))}">${esc(notes)}</textarea><div class="char"><span data-char>${notes.length}</span>/2000</div></div></div></div>`;
  }

  /* ---------- Exercises panel ---------- */
  function statsH(d) {
    if (!d || d.rest || !d.ex.length) return '';
    const ws = setsOf(d),
      wu = warmOf(d),
      mus = musSplit(d).slice(0, 4);
    return (
      `<span class="stat">${plB('ex', d.ex.length)}</span><span class="stat">${plB('wsets', ws)}</span>${wu ? `<span class="stat">${esc(t('warmupPlus', { n: wu }))}</span>` : ''}<span class="stat">${ico('clock', 's12')}${esc(t('estTime', { n: estMin(d) }))}</span>` +
      mus
        .map(
          ([m, n]) =>
            `<span class="stat mus"><span class="dot" style="--h:${MUS[m]?.h ?? 210}"></span>${esc(musL(m))} <b>${n}</b></span>`,
        )
        .join('')
    );
  }
  function renderExHead() {
    const p = plan(),
      d = curDay(p),
      ro = RO(),
      el = $('#exHead');
    if (!p || !d) {
      el.innerHTML = `<div class="exhead"><div class="ex-title-row"><button class="ib sm m-back" data-act="m-go" data-v="days" aria-label="${esc(t('back'))}">${ico('chevL', 'flip')}</button><h2 class="ex-title ro">${esc(t('exercises'))}</h2><span class="spacer"></span><button class="ib sm collapse-btn" data-act="collapse" data-p="exercises" ${tip(t('collapseP', { p: t('exercises') }), '3')}>${ico('sidebar')}</button></div><div style="height:12px"></div></div>`;
      return;
    }
    const days = daysOf(p),
      i = days.indexOf(d);
    const strip = UI.focus
      ? `<div class="daystrip" role="tablist">${days.map((x, j) => `<button class="${x.rest ? 'rest ' : ''}${x.id === d.id ? 'cur' : ''}" data-act="pick-day" data-id="${x.id}" ${x.rest ? '' : `data-dropday="${x.id}"`} role="tab" aria-selected="${x.id === d.id}"><b>${j + 1}</b>${esc(dayName(x))}</button>`).join('')}</div>`
      : '';
    const training = !d.rest;
    const sessHas = !!(d.notes || '').trim();
    const tb = training
      ? `<div class="toolbar">
      ${ro ? '' : `<button class="btn primary" data-act="add-ex" ${tip(t('addExercise'), 'A')}>${ico('plus', 's14')}${esc(t('addExercise'))}</button>`}
      ${!ro || sessHas ? `<button class="sess${sessHas ? ' has' : ''}" data-act="toggle-sess" aria-expanded="${UI.sessOpen}">${ico('note', 's14')}<span>${esc(t('sessionNotes'))}</span>${UI.sessOpen ? '' : `<span class="hint">${esc(firstLine(d.notes))}</span>`}</button>` : ''}
      <span class="spacer"></span>
      ${
        d.ex.length
          ? `<div class="tgroup"><button class="ib sm" data-act="expand-all" ${tip(t('expandAll'), 'E')}>${ico('expandAll')}</button><button class="ib sm" data-act="collapse-all" ${tip(t('collapseAll'), '⇧ E')}>${ico('collapseAll')}</button></div>
      <div class="seg" role="group"><button data-act="density" data-v="detailed" aria-pressed="${UI.density === 'detailed'}" ${tip(t('detailed'), 'D')}>${ico('rows', 's14')}</button><button data-act="density" data-v="compact" aria-pressed="${UI.density === 'compact'}" ${tip(t('compact'), 'D')}>${ico('list', 's14')}</button></div>`
          : ''
      }
    </div>
    <div class="fold-b sess-fold${UI.sessOpen ? ' open' : ''}"><div ${UI.sessOpen ? '' : 'inert'}><div class="sess-area"><textarea class="notes-area" data-f="sessNotes" style="min-height:64px" placeholder="${esc(t('sessionPh'))}" ${ro ? 'readonly' : ''} aria-label="${esc(t('sessionNotes'))}">${esc(d.notes || '')}</textarea></div></div></div>`
      : '<div style="height:12px"></div>';
    el.innerHTML = `<div class="exhead">
    <div class="ex-title-row">
      <button class="ib sm m-back" data-act="m-go" data-v="days" aria-label="${esc(t('back'))}">${ico('chevL', 'flip')}</button>
      <span class="day-badge${d.rest ? ' rest' : ''}">${esc(t('dayN', { n: i + 1 }))}</span>
      <h2 class="ex-title${ro ? ' ro' : ''}" id="exTitle" ${ro ? '' : `data-dbl="rename-day" title="${esc(t('dblRename'))}"`}>${esc(dayName(d))}</h2>
      <span class="spacer"></span>
      <button class="ib sm" data-act="prev-day" ${i <= 0 ? 'disabled' : ''} ${tip(t('prevDay'), '[')}>${ico('chevL', 'flip')}</button>
      <button class="ib sm" data-act="next-day" ${i >= days.length - 1 ? 'disabled' : ''} ${tip(t('nextDay'), ']')}>${ico('chevR', 'flip')}</button>
      <button class="ib sm collapse-btn" data-act="collapse" data-p="exercises" ${tip(t('collapseP', { p: t('exercises') }), '3')}>${ico('sidebar')}</button>
    </div>
    <div class="summary" id="exSummary">${statsH(d) || `<span class="stat">${esc(d.rest ? t('restSub') : t('noExShort'))}</span>`}</div>
    ${strip}${tb}</div>`;
  }
  function exHeadH(e, i, ro) {
    const h = MUS[e.muscle]?.h ?? 36,
      alts = (e.alts || []).length,
      hasNote = !!(e.note || '').trim();
    return `${ro ? '' : gripH(e.name)}<span class="exn">${i + 1}</span>
   <button class="thumb" style="--h:${h}" data-act="video" ${tip(t('demo'))}>${ico('dumbbell')}<span class="play">${ico('play', 's14')}</span></button>
   <div class="exname-wrap"><div class="exname" dir="auto" title="${esc(e.name)}">${esc(e.name)}</div>
     <div class="exmeta">${e.muscle ? `<span>${esc(musL(e.muscle))}</span><span class="sep">·</span>` : ''}<span class="tnum">${esc(t('repsV', { v: '\u0001' })).replace('\u0001', `<bdi dir="ltr">${esc(e.reps)}</bdi>`)}</span><span class="sep">·</span><span class="tnum">${esc(t('rirV', { v: e.rir }))}</span><span class="sep">·</span><span class="tnum">${ico('clock', 's12')} ${esc(fmtRest(e.rest))}</span>${alts ? `<span class="sep">·</span><span class="badge">${ico('alts')}${alts}</span>` : ''}${hasNote ? `<span class="sep">·</span><span class="badge" title="${esc(firstLine(e.note))}">${ico('note')}</span>` : ''}</div></div>
   <span class="c-col c-mus">${esc(musL(e.muscle))}</span><span class="c-col c-rx">${esc(t('setsXreps', { s: e.sets, r: e.reps }))}</span><span class="c-col c-rir">RIR ${esc(e.rir)}</span><span class="c-col c-rest">${esc(fmtRest(e.rest))}</span>
   <div class="setstat"><b>${e.sets}</b><span>${esc(t('setsShort'))}</span>${+e.warm ? `<small>+${e.warm} ${esc(t('wuShort'))}</small>` : ''}</div>
   <div class="exact">${ro ? '' : `<button class="ib sm hide-n${alts ? ' has' : ''}" data-act="alts" ${tip(t('alternatives'))}>${ico('alts')}</button><button class="ib sm hide-n" data-act="replace" ${tip(t('replace'))}>${ico('swap')}</button><button class="ib sm hide-n" data-act="dup" ${tip(t('duplicate'))}>${ico('copy')}</button><button class="ib sm more" data-act="ex-menu" aria-haspopup="menu" ${tip(t('more'))}>${ico('more')}</button>`}
     <button class="ib sm chev-btn" data-act="ex-toggle" aria-expanded="${!!e.open}" aria-label="${esc(e.name)}">${ico('chevD')}</button></div>`;
  }
  function stepper(e, f, label, min, max) {
    const id = `f-${e.id}-${f}`;
    return `<div class="field"><label for="${id}">${esc(label)}</label><div class="stepper"><button type="button" data-act="step" data-f="${f}" data-d="-1" aria-label="${esc(t('decrease'))} ${esc(label)}" tabindex="-1">${ico('minus')}</button><input id="${id}" type="number" inputmode="numeric" data-f="${f}" min="${min}" max="${max}" value="${esc(e[f])}"><button type="button" data-act="step" data-f="${f}" data-d="1" aria-label="${esc(t('increase'))} ${esc(label)}" tabindex="-1">${ico('plus')}</button></div></div>`;
  }
  function exBodyH(e, ro) {
    if (ro) {
      const v = (l, x) =>
        `<div class="field"><label>${esc(l)}</label><div class="ro-val">${esc(x)}</div></div>`;
      return `<div class="fields">${v(t('warmup'), e.warm)}${v(t('working'), e.sets)}${v(t('reps'), e.reps)}${v(t('rir'), e.rir)}${v(t('rest'), fmtRest(e.rest))}</div>
     <div class="ex-extra"><div><div class="lbl">${ico('note', 's12')}${esc(t('exNote'))}</div><div class="muted-s" style="white-space:pre-wrap;color:${e.note ? 'var(--text)' : ''}">${esc(e.note || '—')}</div></div>
     <div><div class="lbl">${ico('alts', 's12')}${esc(t('alternatives'))}</div><div class="chips">${(e.alts || []).map((a) => `<span class="chip" style="padding:0 9px"><span>${esc(a.name)}</span></span>`).join('') || `<span class="muted-s">${esc(t('noAlts'))}</span>`}</div></div></div>`;
    }
    const rests =
      e.rest === ''
        ? ['', ...RESTS]
        : RESTS.includes(+e.rest)
          ? RESTS
          : [...RESTS, +e.rest].sort((a, b) => a - b);
    return `<div class="fields">${stepper(e, 'warm', t('warmup'), 0, 10)}${stepper(e, 'sets', t('working'), 0, 12)}
    <div class="field"><label for="f-${e.id}-reps">${esc(t('reps'))}</label><input class="tin" id="f-${e.id}-reps" data-f="reps" value="${esc(e.reps)}" maxlength="12" autocomplete="off"></div>
    ${stepper(e, 'rir', t('rir'), 0, 5)}
    <div class="field"><label id="l-${e.id}-rest" for="f-${e.id}-rest">${esc(t('rest'))}</label><button type="button" class="tin xl-rest" id="f-${e.id}-rest" data-act="rest-menu" aria-haspopup="menu" aria-expanded="false" aria-labelledby="l-${e.id}-rest f-${e.id}-rest">${esc(fmtRest(e.rest))}${ico('chevD')}</button></div></div>
   <div class="ex-extra">
    <div><div class="lbl"><label for="f-${e.id}-note" style="display:flex;align-items:center;gap:6px">${ico('note', 's12')}${esc(t('exNote'))}</label></div><textarea class="ex-note" id="f-${e.id}-note" data-f="note" rows="2" placeholder="${esc(t('notePh'))}">${esc(e.note || '')}</textarea></div>
    <div><div class="lbl">${ico('alts', 's12')}${esc(t('alternatives'))}<button class="btn xs ghost" data-act="alts">${esc(t('manage'))}</button></div>
     <div class="chips">${(e.alts || []).map((a, j) => `<span class="chip"><span>${esc(a.name)}</span><button class="ib xs" data-act="rm-alt" data-j="${j}" aria-label="${esc(t('removeAlt', { x: a.name }))}">${ico('x')}</button></span>`).join('')}<button class="chip add" data-act="alts">${ico('plus', 's12')}${esc(t('add'))}</button></div></div>
   </div>`;
  }
  const exCard = (e, i, ro) =>
    `<div class="ex${e.open ? ' open' : ''}" data-key="e${e.id}" data-ex="${e.id}"><div class="exh">${exHeadH(e, i, ro)}</div><div class="exb"><div><div class="exb-in" ${e.open ? '' : 'inert'}>${exBodyH(e, ro)}</div></div></div></div>`;
  function renderExList() {
    const p = plan(),
      d = curDay(p),
      ro = RO(),
      el = $('#exList');
    P.exercises.classList.toggle('d-compact', UI.density === 'compact');
    let h = '';
    if (!p) h = emptyH('layers', t('noPlanSelT'), '');
    else if (!d)
      h = daysOf(p).length
        ? emptyH('calendar', t('noDayT'), t('noDayD'))
        : emptyH('calendar', t('noDaysT'), t('noDaysD'));
    else if (d.rest)
      h = emptyH(
        'moon',
        t('restT'),
        t('restD'),
        ro
          ? ''
          : `<button class="btn sm" data-act="convert-day" data-id="${d.id}">${ico('convert', 's14')}${esc(t('convertTraining'))}</button>`,
      );
    else if (!d.ex.length)
      h = emptyH(
        'dumbbell',
        t('noExT', { d: dayName(d) }),
        t('noExD'),
        ro
          ? ''
          : `<button class="btn sm primary" data-act="add-ex">${ico('plus', 's14')}${esc(t('addExercise'))}</button><button class="btn sm" data-act="copy-from" aria-haspopup="menu">${ico('copy', 's14')}${esc(t('copyFrom'))}</button>`,
      );
    else
      h =
        d.ex.map((e, i) => exCard(e, i, ro)).join('') +
        (ro
          ? ''
          : `<button class="add-row" data-act="add-ex">${ico('plus', 's14')}${esc(t('addExercise'))}</button>`);
    el.innerHTML = h;
    el.dataset.sort = ro ? '' : 'ex';
  }
  function renderEx() {
    renderExHead();
    renderExList();
  }

  /* ---------- Rails & mobile nav ---------- */
  function renderRails() {
    const p = plan(),
      d = curDay(p);
    const cnt = {
      plans: S.plans.length,
      days: daysOf(p).length,
      exercises: d && !d.rest ? d.ex.length : 0,
    };
    for (const k of PANELS) {
      const r = $(`.rail[data-expand=${k}]`);
      r.innerHTML = `<span class="rail-icon">${ico('sidebar')}</span><span class="rail-label">${esc(t(k))}</span> <span class="rail-count">${cnt[k]}</span>`;
      r.setAttribute('aria-label', `${t('expandP', { p: t(k) })} ${cnt[k]}`);
      r.dataset.tip = t('expandP', { p: t(k) });
      r.dataset.kbd = String(PANELS.indexOf(k) + 1);
    }
  }
  function renderMnav() {
    const p = plan(),
      d = curDay(p);
    const it = [
      ['plans', 'layers', p ? planName(p) : ''],
      [
        'days',
        'calendar',
        d ? `${t('dayN', { n: dayIndex(d) + 1 })} · ${dayName(d)}` : '',
      ],
      ['exercises', 'dumbbell', d && !d.rest ? pl('ex', d.ex.length) : ''],
    ];
    $('#mnav').innerHTML = it
      .filter(([k]) => PANELS.includes(k))
      .map(
        ([k, i, s]) =>
          `<button data-act="m-go" data-v="${k}" aria-current="${UI.mview === k}">${ico(i)}<span>${esc(t(k))}</span></button>`,
      )
      .join('');
    void it;
  }

  /* ---------- FLIP ---------- */
  function measure() {
    const m = new Map();
    $$('#ws [data-key]').forEach((el) => {
      if (el.offsetParent) m.set(el.dataset.key, el.getBoundingClientRect());
    });
    return m;
  }
  function play(before) {
    if (reduced()) return;
    $$('#ws [data-key]').forEach((el) => {
      if (!el.offsetParent) return;
      const b = before.get(el.dataset.key),
        a = el.getBoundingClientRect();
      if (!b) {
        if (before.size)
          el.animate(
            [
              { opacity: 0, transform: 'translateY(-4px) scale(.985)' },
              { opacity: 1, transform: 'none' },
            ],
            { duration: 260, easing: EASE },
          );
        return;
      }
      const dx = b.left - a.left,
        dy = b.top - a.top;
      if (Math.abs(dy) > 1 || Math.abs(dx) > 1)
        el.animate(
          [{ transform: `translate(${dx}px,${dy}px)` }, { transform: 'none' }],
          { duration: 320, easing: EASE },
        );
    });
  }
  let dayScroll = {};
  function renderAll(o = {}) {
    const fk = document.activeElement?.closest?.('[data-key]');
    const focusKey = fk?.dataset.key,
      focusGrip = document.activeElement?.matches?.('[data-grip]');
    const before = o.flip ? measure() : null;
    const prevDay = renderAll.day;
    renderTopActions();
    renderBanner();
    renderPlans();
    renderDays();
    renderEx();
    renderRails();
    renderMnav();
    const d = curDay();
    renderAll.day = d?.id + ':' + S.viewing;
    if (prevDay !== renderAll.day) {
      $('#exScroll').scrollTop = (d && !RO() ? dayScroll[d.id] : 0) || 0;
    }
    if (before) play(before);
    if (focusKey && !o.noRefocus) {
      const el = $(`#ws [data-key="${focusKey}"]`);
      const tgt = focusGrip
        ? el?.querySelector('[data-grip]')
        : el?.querySelector('.row-hit') || el;
      if (
        tgt &&
        tgt !== document.activeElement &&
        tgt.matches('.row-hit,.row,[data-grip]')
      )
        tgt.focus({ preventScroll: false });
    }
    ws.classList.toggle('ro', RO());
    syncUndoBtns();
  }
  $('#exScroll').addEventListener(
    'scroll',
    () => {
      const d = curDay();
      if (d && !RO()) dayScroll[d.id] = $('#exScroll').scrollTop;
    },
    { passive: true },
  );

  /* ================= Layout engine ================= */
  const MINW = { plans: 230, days: 230, exercises: 400 },
    COMF = 560,
    RAIL = 44,
    DIVW = 12;
  let auto = { plans: false, days: false };
  const mq = matchMedia('(max-width: 760px)');
  const isMobile = () => mq.matches;
  const isOpen = (p) =>
    !(TEMPLATE && p === 'plans') && !UI.collapsed[p] && !auto[p];
  function computeWidths() {
    const sides = TEMPLATE ? ['days'] : ['plans', 'days'];
    const W = Math.max(0, ws.clientWidth - sides.length * DIVW),
      w = {};
    auto = { plans: false, days: false };
    if (TEMPLATE) w.plans = 0;
    if (!UI.collapsed.exercises) {
      const order =
        UI.lastOpened === 'plans' ? ['days', 'plans'] : ['plans', 'days'];
      const fit = (exMin) => {
        const open = sides.filter(isOpen),
          avail = W - exMin - (sides.length - open.length) * RAIL,
          r = {};
        const want = open.reduce((a, p) => a + UI.pref[p], 0),
          mins = open.reduce((a, p) => a + MINW[p], 0);
        if (want <= avail) open.forEach((p) => (r[p] = UI.pref[p]));
        else if (mins <= avail)
          open.forEach(
            (p) =>
              (r[p] =
                MINW[p] +
                ((UI.pref[p] - MINW[p]) * (avail - mins)) / (want - mins)),
          );
        else return null;
        return r;
      };
      const collapseOne = () => {
        const open = sides.filter(isOpen);
        if (!open.length) return false;
        auto[order.find(isOpen)] = true;
        return true;
      };
      let r = fit(COMF);
      if (!r && sides.filter(isOpen).length === 2) {
        collapseOne();
        r = fit(COMF);
      }
      if (!r) r = fit(MINW.exercises);
      while (!r && collapseOne()) r = fit(MINW.exercises);
      Object.assign(w, r || {});
      sides.forEach((p) => {
        if (!isOpen(p)) w[p] = RAIL;
      });
      w.exercises = W - (w.plans || 0) - w.days;
    } else {
      w.exercises = RAIL;
      const open = sides.filter(isOpen),
        avail = W - RAIL - (sides.length - open.length) * RAIL;
      if (open.length === 2) {
        const r = UI.split ?? UI.pref.plans / (UI.pref.plans + UI.pref.days);
        w.plans = clamp(
          Math.round(avail * r),
          MINW.plans,
          Math.max(MINW.plans, avail - MINW.days),
        );
        w.days = avail - w.plans;
      } else if (open.length === 1) w[open[0]] = avail;
      sides.forEach((p) => {
        if (!isOpen(p)) w[p] = RAIL;
      });
    }
    for (const k in w) w[k] = Math.round(w[k]);
    return w;
  }
  const lastW = {};
  function divTarget(i) {
    if (i === 0)
      return isOpen('plans') && (isOpen('days') || isOpen('exercises'))
        ? 'plans'
        : null;
    return isOpen('days') && isOpen('exercises') ? 'days' : null;
  }
  function layout(o = {}) {
    if (isMobile()) {
      layoutMobile();
      return;
    }
    ws.classList.remove('mobile');
    if (o.instant) ws.classList.add('no-anim');
    const w = computeWidths();
    for (const p of PANELS) {
      const el = P[p],
        open = isOpen(p),
        body = el.querySelector('.pbody'),
        was = !el.classList.contains('collapsed');
      el.classList.remove('m-off');
      el.style.removeProperty('--pos');
      el.removeAttribute('inert');
      el.classList.toggle('collapsed', !open);
      el.querySelector('.rail').classList.toggle('auto', !!auto[p]);
      el.style.width = w[p] + 'px';
      if (p === 'exercises') {
        if (open) body.style.width = '100%';
        else if (was) body.style.width = (lastW[p] || w[p]) + 'px';
      } else if (open) body.style.width = w[p] + 'px';
      body.toggleAttribute('inert', !open);
      if (open) lastW[p] = w[p];
    }
    $$('.divider').forEach((dv, i) => {
      const tg = divTarget(i);
      dv.classList.toggle('dead', !tg);
      const h = dv.querySelector('.hit');
      h.setAttribute('aria-label', t('resize'));
      // A separator that cannot resize anything must not be focusable.
      if (tg) h.tabIndex = 0;
      else h.removeAttribute('tabindex');
      if (tg) {
        h.setAttribute('aria-controls', 'p-' + tg);
        h.setAttribute('aria-valuenow', Math.round(P[tg].offsetWidth || w[tg]));
        h.setAttribute('aria-valuemin', MINW[tg]);
      }
    });
    if (o.instant) {
      void ws.offsetWidth;
      requestAnimationFrame(() => ws.classList.remove('no-anim'));
    }
  }
  function layoutMobile() {
    ws.classList.add('mobile');
    const idx = PANELS.indexOf(UI.mview);
    PANELS.forEach((p, i) => {
      const el = P[p],
        b = el.querySelector('.pbody');
      el.classList.remove('collapsed');
      el.style.width = '';
      b.style.width = '';
      b.removeAttribute('inert');
      el.style.setProperty('--pos', i - idx);
      el.classList.toggle('m-off', i !== idx);
      el.toggleAttribute('inert', i !== idx);
    });
  }
  function goMobile(v) {
    UI.mview = v;
    saveUI();
    layout();
    renderMnav();
  }
  function ensurePanel(p) {
    if (isMobile()) {
      if (UI.mview !== p) goMobile(p);
    } else if (!isOpen(p)) togglePanel(p, true);
  }
  function togglePanel(p, force) {
    if (isMobile()) {
      goMobile(p);
      return;
    }
    const want = force ?? !isOpen(p);
    if (want) {
      UI.collapsed[p] = false;
      UI.lastOpened = p;
      if (UI.focus && p !== 'exercises') {
        UI.focus = false;
        UI.focusPrev = null;
      }
    } else {
      if (!PANELS.some((x) => x !== p && isOpen(x))) {
        toast(t('onePanel'), { plain: true });
        return;
      }
      UI.collapsed[p] = true;
      if (p === 'exercises' && UI.focus) {
        UI.focus = false;
        UI.focusPrev = null;
      }
    }
    saveUI();
    layout();
    renderTopActions();
    renderExHead();
    announce(want ? t('expandP', { p: t(p) }) : t('collapseP', { p: t(p) }));
  }
  function setFocus(on) {
    if (isMobile()) {
      if (on) goMobile('exercises');
      return;
    }
    if (on === UI.focus) return;
    if (on) {
      UI.focusPrev = { ...UI.collapsed };
      UI.collapsed = { plans: true, days: true, exercises: false };
    } else {
      UI.collapsed = UI.focusPrev
        ? { ...UI.focusPrev }
        : { plans: false, days: false, exercises: false };
      UI.focusPrev = null;
      if (!PANELS.some((p) => !UI.collapsed[p])) UI.collapsed.exercises = false;
    }
    UI.focus = on;
    saveUI();
    layout();
    renderTopActions();
    renderExHead();
    if (on) toast(t('focusTip'), { plain: true });
  }
  /* Divider drag + keyboard */
  function resizeTo(tg, nw, split, tot) {
    if (split) {
      nw = clamp(nw, MINW.plans, tot - MINW.days);
      UI.split = nw / tot;
    } else {
      const W = ws.clientWidth - 2,
        other = tg === 'plans' ? 'days' : 'plans';
      const max =
        W - MINW.exercises - (isOpen(other) ? P[other].offsetWidth : RAIL);
      UI.pref[tg] = Math.round(
        clamp(nw, MINW[tg], Math.max(MINW[tg], Math.min(max, 720))),
      );
    }
    layout();
  }
  $$('.divider .hit').forEach((hit, i) => {
    hit.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      const tg = divTarget(i);
      if (!tg) return;
      e.preventDefault();
      hit.setPointerCapture(e.pointerId);
      hideTip();
      const dv = hit.parentElement;
      dv.classList.add('active');
      ws.classList.add('resizing');
      document.body.classList.add('col-resizing');
      const x0 = e.clientX,
        w0 = P[tg].offsetWidth,
        dir = L === 'ar' ? -1 : 1,
        split = !isOpen('exercises'),
        tot = split ? P.plans.offsetWidth + P.days.offsetWidth : 0;
      const mv = (ev) => resizeTo(tg, w0 + (ev.clientX - x0) * dir, split, tot);
      const up = () => {
        hit.removeEventListener('pointermove', mv);
        hit.removeEventListener('pointerup', up);
        hit.removeEventListener('pointercancel', up);
        dv.classList.remove('active');
        ws.classList.remove('resizing');
        document.body.classList.remove('col-resizing');
        saveUI();
      };
      hit.addEventListener('pointermove', mv);
      hit.addEventListener('pointerup', up);
      hit.addEventListener('pointercancel', up);
    });
    hit.addEventListener('dblclick', () => {
      const tg = divTarget(i);
      if (!tg) return;
      if (!isOpen('exercises')) UI.split = null;
      else UI.pref[tg] = DEF_PREF[tg];
      saveUI();
      layout();
    });
    hit.addEventListener('keydown', (e) => {
      const tg = divTarget(i);
      if (!tg) return;
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight' && e.key !== 'Home')
        return;
      e.preventDefault();
      if (e.key === 'Home') {
        UI.pref[tg] = DEF_PREF[tg];
        UI.split = null;
        saveUI();
        layout();
        return;
      }
      const step =
        (e.shiftKey ? 48 : 16) *
        (e.key === 'ArrowRight' ? 1 : -1) *
        (L === 'ar' ? -1 : 1);
      const split = !isOpen('exercises'),
        tot = split ? P.plans.offsetWidth + P.days.offsetWidth : 0;
      ws.classList.add('resizing');
      resizeTo(tg, P[tg].offsetWidth + step, split, tot);
      ws.classList.remove('resizing');
      saveUI();
    });
  });

  /* ================= Feedback: toast, tip, live ================= */
  let toastT;
  function toast(msg, o = {}) {
    const el = $('#toast');
    el.className = 'toast' + (o.undo ? '' : ' plain');
    el.innerHTML = `<span class="msg">${esc(msg)}</span>${o.undo ? `<button class="tbtn" data-act="undo">${esc(t('undo'))}<kbd>${MOD}Z</kbd></button>` : ''}`;
    void el.offsetWidth;
    el.classList.add('show');
    clearTimeout(toastT);
    toastT = setTimeout(
      () => el.classList.remove('show'),
      o.undo ? 5200 : 2600,
    );
  }
  function announce(msg) {
    const l = $('#live');
    l.textContent = '';
    setTimeout(() => (l.textContent = msg), 40);
  }
  const tipEl = $('#tip');
  let tipT = 0,
    tipFor = null;
  function hideTip() {
    clearTimeout(tipT);
    tipFor = null;
    tipEl.classList.remove('show');
    tipEl.removeAttribute('role');
  }
  function showTip(el) {
    if (!el.isConnected || document.body.classList.contains('dragging')) return;
    tipEl.innerHTML =
      `<span>${esc(el.dataset.tip)}</span>` +
      (el.dataset.kbd
        ? el.dataset.kbd
            .split(' ')
            .map((k) => `<kbd>${esc(k)}</kbd>`)
            .join('')
        : '');
    tipEl.style.left = '0px';
    tipEl.style.top = '0px';
    const r = el.getBoundingClientRect(),
      tr = tipEl.getBoundingClientRect();
    let x = r.left + r.width / 2 - tr.width / 2,
      y = r.bottom + 7;
    if (el.classList.contains('rail')) {
      x = L === 'ar' ? r.left - tr.width - 8 : r.right + 8;
      y = r.top + r.height / 2 - tr.height / 2;
    }
    if (y + tr.height > innerHeight - 6) y = r.top - tr.height - 7;
    tipEl.style.left = clamp(x, 6, innerWidth - tr.width - 6) + 'px';
    tipEl.style.top = Math.max(6, y) + 'px';
    tipEl.classList.add('show');
    tipEl.setAttribute('role', 'tooltip');
  }
  on(root, 'pointerover', (e) => {
    if (e.pointerType === 'touch') return;
    const el = e.target.closest?.('[data-tip]');
    if (el === tipFor) return;
    hideTip();
    if (!el || el.disabled) return;
    tipFor = el;
    tipT = setTimeout(
      () => showTip(el),
      el.classList.contains('rail') ? 250 : 480,
    );
  });
  on(root, 'pointerdown', hideTip, true);
  on(root, 'scroll', hideTip, true);
  on(root, 'focusin', (e) => {
    const el = e.target.closest?.('[data-tip]');
    if (el && el.matches(':focus-visible') && !el.closest('.menu')) {
      hideTip();
      tipFor = el;
      tipT = setTimeout(() => showTip(el), 600);
    }
  });
  on(root, 'focusout', () => hideTip());

  /* ================= Menus ================= */
  let menuEl = null,
    menuAnchor = null;
  function closeMenu(back = true) {
    if (!menuEl) return;
    menuEl.remove();
    menuEl = null;
    if (menuAnchor) {
      menuAnchor.setAttribute('aria-expanded', 'false');
      if (back && menuAnchor.isConnected)
        menuAnchor.focus({ preventScroll: true });
    }
    menuAnchor = null;
  }
  function openMenu(anchor, items, pt) {
    closeMenu(false);
    hideTip();
    const m = document.createElement('div');
    m.className = 'menu';
    m.setAttribute('role', 'menu');
    const acts = [];
    m.innerHTML = items
      .filter(Boolean)
      .map((it) => {
        if (it === 'sep') return '<div class="msep" role="separator"></div>';
        if (it.header) return `<div class="mlbl">${esc(it.header)}</div>`;
        const i = acts.push(it) - 1;
        return `<button class="mi${it.danger ? ' danger' : ''}" role="${it.check === undefined ? 'menuitem' : 'menuitemradio'}" ${it.check === undefined ? '' : `aria-checked="${it.check}"`} data-mi="${i}" ${it.disabled ? 'disabled' : ''}>${it.check !== undefined ? `<span class="chk">${it.check ? ico('check', 's14') : ''}</span>` : ''}${it.icon ? ico(it.icon, 's14' + (it.flip ? ' flip' : '')) : ''}<span class="lbltxt">${esc(it.label)}</span>${it.kbd ? `<span class="kb">${esc(it.kbd)}</span>` : ''}${it.sub ? `<span class="kb">${esc(it.sub)}</span>` : ''}</button>`;
      })
      .join('');
    root.appendChild(m);
    menuEl = m;
    menuAnchor = pt ? null : anchor;
    const mr = m.getBoundingClientRect();
    let x, y;
    if (pt) {
      x = L === 'ar' ? pt.x - mr.width : pt.x;
      y = pt.y;
    } else {
      const r = anchor.getBoundingClientRect();
      y = r.bottom + 4;
      x = L === 'ar' ? r.left : r.right - mr.width;
      anchor.setAttribute('aria-expanded', 'true');
    }
    if (y + mr.height > innerHeight - 8)
      y = Math.max(
        8,
        (pt ? pt.y : anchor.getBoundingClientRect().top) - mr.height - 4,
      );
    x = clamp(x, 8, innerWidth - mr.width - 8);
    m.style.left = x + 'px';
    m.style.top = y + 'px';
    m.addEventListener('click', (e) => {
      const b = e.target.closest('[data-mi]');
      if (!b) return;
      const it = acts[+b.dataset.mi];
      closeMenu(!it.keepFocus);
      it.act && it.act();
    });
    m.addEventListener('keydown', (e) => {
      const bs = $$('.mi:not(:disabled)', m),
        i = bs.indexOf(document.activeElement);
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        bs[(i + 1) % bs.length]?.focus();
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        bs[(i - 1 + bs.length) % bs.length]?.focus();
      } else if (e.key === 'Home') {
        e.preventDefault();
        bs[0]?.focus();
      } else if (e.key === 'End') {
        e.preventDefault();
        bs[bs.length - 1]?.focus();
      } else if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        closeMenu();
      } else if (e.key === 'Tab') {
        e.preventDefault();
        closeMenu();
      }
    });
    requestAnimationFrame(() =>
      $('.mi:not(:disabled)', m)?.focus({ preventScroll: true }),
    );
  }
  on(
    root,
    'pointerdown',
    (e) => {
      if (
        menuEl &&
        !menuEl.contains(e.target) &&
        !(menuAnchor && menuAnchor.contains(e.target))
      )
        closeMenu(false);
    },
    true,
  );
  on(window, 'resize', () => closeMenu(false));
  $$('.plist').forEach((s) =>
    s.addEventListener('scroll', () => closeMenu(false), { passive: true }),
  );

  /* ================= Inline rename ================= */
  function inlineRename(target, value, onCommit, cls = '') {
    if (!target) return;
    const inp = document.createElement('input');
    inp.className = 'inline-input ' + cls;
    inp.value = value;
    inp.maxLength = 120;
    inp.setAttribute('aria-label', t('rename'));
    inp.spellcheck = false;
    const prev = target.style.display;
    target.style.display = 'none';
    target.after(inp);
    inp.focus();
    inp.select();
    let done = false;
    const fin = (c) => {
      if (done) return;
      done = true;
      const v = inp.value.trim();
      inp.remove();
      target.style.display = prev;
      if (c && v && v !== value) onCommit(v);
    };
    inp.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Enter') {
        e.preventDefault();
        fin(true);
      } else if (e.key === 'Escape') {
        e.preventDefault();
        fin(false);
        const rowEl = target.closest('.row');
        (rowEl?.querySelector('.row-hit') || rowEl)?.focus();
      }
    });
    inp.addEventListener('blur', () => fin(true));
    ['pointerdown', 'click', 'dblclick'].forEach((ev) =>
      inp.addEventListener(ev, (e) => e.stopPropagation()),
    );
  }
  function renamePlan(id) {
    const p = S.plans.find((x) => x.id === id);
    if (!p) return;
    ensurePanel('plans');
    requestAnimationFrame(() => {
      const row = $(`.row[data-plan="${id}"]`);
      if (!row) return;
      row.scrollIntoView({ block: 'nearest' });
      inlineRename(row.querySelector('.row-title'), planName(p), (v) =>
        mutate(
          t('renamedX', { x: v }),
          () => {
            p.name = v;
          },
          { flip: false },
        ),
      );
    });
  }
  function renameDay(id) {
    if (RO()) return;
    const p = plan(),
      d = p?.days.find((x) => x.id === id);
    if (!d) return;
    const rowVisible = isMobile() ? UI.mview === 'days' : isOpen('days');
    const commit = (v) =>
      mutate(
        t('renamedX', { x: v }),
        () => {
          d.name = v;
        },
        { flip: false },
      );
    if (
      !rowVisible &&
      curDay()?.id === id &&
      (!isMobile() || UI.mview === 'exercises')
    ) {
      inlineRename($('#exTitle'), d.name, commit, 'ex-title-input');
      return;
    }
    ensurePanel('days');
    requestAnimationFrame(() => {
      const row = $(`.row[data-day="${id}"]`);
      if (!row) return;
      row.scrollIntoView({ block: 'nearest' });
      inlineRename(row.querySelector('.row-title'), d.name, commit);
    });
  }

  /* ================= Operations ================= */
  function flash(id) {
    requestAnimationFrame(() => {
      const el = $(`.ex[data-ex="${id}"]`);
      if (!el) return;
      el.scrollIntoView({
        block: 'nearest',
        behavior: reduced() ? 'auto' : 'smooth',
      });
      el.classList.remove('flash');
      void el.offsetWidth;
      el.classList.add('flash');
      setTimeout(() => el.classList.remove('flash'), 1500);
    });
  }
  function animateOut(el) {
    if (!el || reduced()) return Promise.resolve();
    const a = el.animate(
      [
        { opacity: 1, transform: 'none' },
        { opacity: 0, transform: 'scale(.97)' },
      ],
      { duration: 160, easing: 'ease-in', fill: 'forwards' },
    );
    return a.finished.catch(() => {});
  }
  function selectPlan(id) {
    if (S.selPlan === id && !RO()) {
      if (isMobile()) goMobile('days');
      return;
    }
    S.selPlan = id;
    S.viewing = null;
    renderAll();
    host.selected(id);
    if (isMobile()) goMobile('days');
  }
  function selectDay(id) {
    const p = plan();
    if (!p) return;
    if (RO()) S.viewDay = id;
    else {
      p.selDay = id;
      store.set('day.' + p.id, id);
    }
    renderAll();
    if (isMobile()) goMobile('exercises');
  }
  function stepDay(dir) {
    const p = plan(),
      ds = daysOf(p),
      d = curDay(p);
    if (!d) return;
    const i = ds.indexOf(d) + dir;
    if (i < 0 || i >= ds.length) return;
    selectDay(ds[i].id);
  }
  function toggleEx(id, force) {
    const e = findEx(id);
    if (!e) return;
    e.open = force ?? !e.open;
    const c = $(`.ex[data-ex="${id}"]`);
    if (!c) return;
    c.classList.toggle('open', e.open);
    c.querySelector('.exb-in').toggleAttribute('inert', !e.open);
    c.querySelector('.chev-btn')?.setAttribute('aria-expanded', e.open);
  }
  function expandAll(v) {
    const d = curDay();
    if (!d || d.rest) return;
    d.ex.forEach((e) => toggleEx(e.id, v));
  }
  function setDensity(v) {
    UI.density = v;
    saveUI();
    P.exercises.classList.toggle('d-compact', v === 'compact');
    $$('[data-act=density]').forEach((b) =>
      b.setAttribute('aria-pressed', b.dataset.v === v),
    );
  }
  const restDefault = (m) =>
    ['Quads', 'Hamstrings', 'Back', 'Chest', 'Glutes'].includes(m) ? 120 : 75;
  function dupEx(id) {
    if (RO()) return;
    const d = curDay(),
      e = findEx(id);
    if (!e) return;
    const c = { ...clone(e), id: nid(), open: false };
    mutate(
      t('exDuplicated', { x: e.name }),
      () => {
        d.ex.splice(d.ex.indexOf(e) + 1, 0, c);
      },
      { toast: t('exDuplicated', { x: e.name }), after: () => flash(c.id) },
    );
  }
  async function delEx(id) {
    if (RO()) return;
    const d = curDay(),
      e = findEx(id);
    if (!e) return;
    await animateOut($(`.ex[data-ex="${id}"]`));
    mutate(
      t('exDeleted', { x: e.name }),
      () => {
        d.ex.splice(d.ex.indexOf(e), 1);
      },
      { toast: t('exDeleted', { x: e.name }) },
    );
  }
  function moveEx(id, where) {
    if (RO()) return;
    const d = curDay(),
      e = findEx(id);
    if (!e) return;
    mutate(
      t('movedX', { x: e.name }),
      () => {
        d.ex.splice(d.ex.indexOf(e), 1);
        where === 'top' ? d.ex.unshift(e) : d.ex.push(e);
      },
      { after: () => flash(e.id) },
    );
  }
  function moveExToDay(id, dayId) {
    if (RO()) return;
    const p = plan(),
      d = curDay(),
      e = findEx(id),
      to = p.days.find((x) => x.id === dayId);
    if (!e || !to) return;
    const msg = t('movedTo', {
      x: e.name,
      d: t('dayN', { n: p.days.indexOf(to) + 1 }),
    });
    mutate(
      msg,
      () => {
        d.ex.splice(d.ex.indexOf(e), 1);
        e.open = false;
        to.ex.push(e);
      },
      { toast: msg },
    );
  }
  function rmAlt(id, j) {
    const e = findEx(id);
    if (!e || RO()) return;
    mutate(
      t('altRemoved'),
      () => {
        e.alts.splice(j, 1);
      },
      { flip: false },
    );
  }
  function editNote(id) {
    const e = findEx(id);
    if (!e) return;
    if (!e.open) toggleEx(id, true);
    setTimeout(
      () => {
        const ta = $(`#f-${id}-note`);
        ta?.focus();
        ta?.scrollIntoView({
          block: 'nearest',
          behavior: reduced() ? 'auto' : 'smooth',
        });
      },
      reduced() ? 0 : 280,
    );
  }
  function addDay(rest) {
    const p = plan();
    if (!p || RO()) return;
    const d = mkDay(rest ? '' : t('newDayName'), rest);
    mutate(
      t('dayAdded', { x: rest ? t('restDay') : d.name }),
      () => {
        p.days.push(d);
        if (!rest || !p.selDay) p.selDay = d.id;
      },
      {
        toast: t('dayAdded', { x: rest ? t('restDay') : d.name }),
        after: () => {
          const r = $(`.row[data-day="${d.id}"]`);
          r?.scrollIntoView({
            block: 'nearest',
            behavior: reduced() ? 'auto' : 'smooth',
          });
          if (!rest) renameDay(d.id);
        },
      },
    );
  }
  function dupDay(id) {
    const p = plan(),
      d = p.days.find((x) => x.id === id);
    if (!d || RO()) return;
    const c = fresh([d])[0];
    if (!d.rest) c.name = d.name + t('copySuffix');
    mutate(
      t('dayDuplicated', { x: dayName(d) }),
      () => {
        p.days.splice(p.days.indexOf(d) + 1, 0, c);
        p.selDay = c.id;
      },
      { toast: t('dayDuplicated', { x: dayName(d) }) },
    );
  }
  async function delDay(id) {
    const p = plan(),
      d = p.days.find((x) => x.id === id);
    if (!d || RO()) return;
    await animateOut($(`.row[data-day="${id}"]`));
    mutate(
      t('dayDeleted', { x: dayName(d) }),
      () => {
        const i = p.days.indexOf(d);
        p.days.splice(i, 1);
        if (p.selDay === id)
          p.selDay = (p.days[i] || p.days[i - 1])?.id ?? null;
      },
      { toast: t('dayDeleted', { x: dayName(d) }) },
    );
  }
  function convertDay(id) {
    const p = plan(),
      d = p.days.find((x) => x.id === id);
    if (!d || RO()) return;
    if (!d.rest && d.ex.length) {
      toast(t('restNeedsEmpty'), { plain: true });
      return;
    }
    mutate(
      t('converted', {
        x: dayName(d),
        k: d.rest ? t('kTraining') : t('kRest'),
      }),
      () => {
        d.rest = !d.rest;
        d.name = '';
      },
      {
        toast: t('converted', {
          x: dayName(d),
          k: d.rest ? t('kTraining') : t('kRest'),
        }),
      },
    );
  }
  function moveDay(id, where) {
    const p = plan(),
      d = p.days.find((x) => x.id === id);
    if (!d || RO()) return;
    mutate(t('movedX', { x: dayName(d) }), () => {
      p.days.splice(p.days.indexOf(d), 1);
      where === 'top' ? p.days.unshift(d) : p.days.push(d);
    });
  }
  async function addPlan(title, days, msg, after) {
    const created = await host.createPlan({ title, days });
    if (!created) {
      toast(t('save_failure'), { plain: true });
      return;
    }
    mutate(
      msg,
      () => {
        created.selDay = created.days[0]?.id ?? null;
        created.order = Math.min(0, ...S.plans.map((x) => x.order)) - 1;
        S.plans.push(created);
        S.selPlan = created.id;
        S.viewing = null;
      },
      { noTouch: true, after: () => after?.(created) },
    );
  }
  const newPlan = () =>
    addPlan('', [], t('planCreated'), (p) => renamePlan(p.id));
  function dupPlan(id) {
    const p = S.plans.find((x) => x.id === id);
    if (!p) return;
    addPlan(
      (planName(p) + t('copySuffix')).slice(0, 120),
      fresh(p.days),
      t('planDuplicated', { x: planName(p) }),
      () => toast(t('planDuplicated', { x: planName(p) }), { plain: true }),
    );
  }
  async function delPlan(id) {
    const p = S.plans.find((x) => x.id === id);
    if (!p) return;
    if (p.revisions.length) {
      toast(t('publishedKeep'), { plain: true });
      return;
    }
    await animateOut($(`.row[data-plan="${id}"]`));
    mutate(
      t('planDeleted', { x: planName(p) }),
      () => {
        S.plans.splice(S.plans.indexOf(p), 1);
        if (S.selPlan === id) {
          S.selPlan = sortedPlans()[0]?.id ?? null;
          S.viewing = null;
        }
      },
      { toast: t('planDeleted', { x: planName(p) }), noTouch: true },
    );
  }
  function archivePlan(id, a) {
    const p = S.plans.find((x) => x.id === id);
    const m = a
      ? t('planArchived', { x: planName(p) })
      : t('planRestored', { x: planName(p) });
    mutate(
      m,
      () => {
        p.status = a ? 'archived' : p.delivered ? 'active' : 'draft';
      },
      { toast: m, noTouch: true },
    );
  }
  function applyTpl(k) {
    const p = plan(),
      x = TPL.find((z) => z.id === k);
    if (!p || !x || RO()) return;
    const m = t('tplApplied', { x: x.title });
    mutate(
      m,
      () => {
        p.days = fresh(x.days);
        p.selDay = p.days[0]?.id ?? null;
      },
      { toast: m },
    );
  }
  function loadTpl(k) {
    const x = TPL.find((z) => z.id === k);
    if (x) addPlan(x.title, fresh(x.days), t('planLoaded', { x: x.title }));
  }
  function copyFrom(pid, did) {
    const d = curDay(),
      src = S.plans.find((x) => x.id === pid)?.days.find((x) => x.id === did);
    if (!d || !src || RO()) return;
    const m = t('copiedFrom', { n: pl('ex', src.ex.length), d: dayName(src) });
    mutate(
      m,
      () => {
        d.ex = fresh([src])[0].ex;
      },
      { toast: m },
    );
  }
  let publishing = false;
  async function publish() {
    const p = plan();
    if (!p || !p.days.length || publishing) return;
    publishing = true;
    try {
      const r = await host.publish(p.id, () => S.plans);
      if (!r || r.error) {
        const reason = r?.error;
        toast(
          t(
            reason === 'stale_version' || reason === 'key_conflict'
              ? 'publishStale'
              : reason === 'not_permitted'
                ? 'publishDenied'
                : reason === 'invalid_document'
                  ? 'publishInvalid'
                  : 'publishFailed',
          ),
          { plain: true },
        );
        return;
      }
      const m = t('published', { v: r.v });
      p.revisions.unshift({
        v: r.v,
        date: Date.now(),
        days: clone(p.days),
        notes: p.notes || '',
        printHref: r.printHref,
      });
      p.delivered = true;
      S.viewing = null;
      renderAll({ flip: true });
      toast(m, { plain: true });
      announce(m);
    } finally {
      publishing = false;
    }
  }
  function viewV(v) {
    const p = plan(),
      r = p?.revisions.find((x) => x.v === v);
    if (!r) return;
    S.viewing = v;
    S.viewDay =
      (
        r.days.find((d) => d.id === p.selDay) ||
        r.days.find((d) => !d.rest) ||
        r.days[0]
      )?.id ?? null;
    renderAll();
    announce(t('viewingV', { v }));
    if (isMobile() && UI.mview === 'plans') goMobile('days');
  }
  function backToDraft() {
    if (S.viewing == null) return;
    S.viewing = null;
    renderAll();
  }
  function restoreV(v) {
    const p = plan(),
      r = p?.revisions.find((x) => x.v === v);
    if (!r) return;
    const idx = r.days.findIndex((d) => d.id === S.viewDay);
    const m = t('restored', { v });
    mutate(
      m,
      () => {
        p.days = fresh(r.days);
        p.notes = r.notes;
        p.selDay = (p.days[idx] || p.days[0])?.id ?? null;
        S.viewing = null;
      },
      { toast: m },
    );
  }
  /* ================= Menus content ================= */
  function planMenu(id, anchor, pt) {
    const p = S.plans.find((x) => x.id === id);
    if (!p) return;
    openMenu(
      anchor,
      [
        {
          label: t('rename'),
          icon: 'pencil',
          kbd: 'F2',
          act: () => renamePlan(id),
        },
        { label: t('duplicate'), icon: 'copy', act: () => dupPlan(id) },

        p.status === 'archived'
          ? {
              label: t('unarchive'),
              icon: 'restore',
              act: () => archivePlan(id, false),
            }
          : {
              label: t('archive'),
              icon: 'archive',
              act: () => archivePlan(id, true),
            },
        p.revisions.length
          ? {
              label: t('printV', { v: p.revisions[0].v }),
              icon: 'printer',
              act: () => {
                if (S.selPlan !== id) selectPlan(id);
                openPrint(p.revisions[0].v);
              },
            }
          : null,
        'sep',
        {
          label: t('delete'),
          icon: 'trash',
          danger: true,
          disabled: !!p.revisions.length,
          kbd: MAC ? '⌫' : 'Del',
          act: () => delPlan(id),
        },
      ],
      pt,
    );
  }
  function dayMenu(id, anchor, pt) {
    const p = plan(),
      d = p?.days.find((x) => x.id === id);
    if (!d || RO()) return;
    const i = p.days.indexOf(d);
    openMenu(
      anchor,
      [
        {
          label: t('rename'),
          icon: 'pencil',
          kbd: 'F2',
          act: () => renameDay(id),
        },
        { label: t('duplicate'), icon: 'copy', act: () => dupDay(id) },
        {
          label: d.rest ? t('convertTraining') : t('convertRest'),
          icon: 'convert',
          act: () => convertDay(id),
        },
        'sep',
        {
          label: t('moveTop'),
          icon: 'totop',
          disabled: i === 0,
          act: () => moveDay(id, 'top'),
        },
        {
          label: t('moveBottom'),
          icon: 'tobottom',
          disabled: i === p.days.length - 1,
          act: () => moveDay(id, 'bottom'),
        },
        'sep',
        {
          label: t('delete'),
          icon: 'trash',
          danger: true,
          kbd: MAC ? '⌫' : 'Del',
          act: () => delDay(id),
        },
      ],
      pt,
    );
  }
  function exMenu(id, anchor, pt) {
    const p = plan(),
      d = curDay(),
      e = findEx(id);
    if (!e) return;
    const i = d.ex.indexOf(e);
    if (RO()) {
      openMenu(
        anchor,
        [{ label: t('watchVideo'), icon: 'play', act: () => openVideo(id) }],
        pt,
      );
      return;
    }
    const targets = p.days.filter((x) => x !== d && !x.rest);
    openMenu(
      anchor,
      [
        { label: t('watchVideo'), icon: 'play', act: () => openVideo(id) },
        {
          label: t('replace'),
          icon: 'swap',
          act: () => openPicker('replace', id),
        },
        {
          label: t('alternativesA'),
          icon: 'alts',
          act: () => openPicker('alts', id),
        },
        { label: t('editNote'), icon: 'note', act: () => editNote(id) },
        { label: t('duplicate'), icon: 'copy', act: () => dupEx(id) },
        'sep',
        {
          label: t('moveTop'),
          icon: 'totop',
          disabled: i === 0,
          act: () => moveEx(id, 'top'),
        },
        {
          label: t('moveBottom'),
          icon: 'tobottom',
          disabled: i === d.ex.length - 1,
          act: () => moveEx(id, 'bottom'),
        },
        ...(targets.length
          ? [
              { header: t('moveTo') },
              ...targets.map((x) => ({
                label: `${t('dayN', { n: p.days.indexOf(x) + 1 })} · ${dayName(x)}`,
                icon: 'arrowR',
                flip: true,
                sub: String(x.ex.length),
                act: () => moveExToDay(id, x.id),
              })),
            ]
          : []),
        'sep',
        {
          label: t('delete'),
          icon: 'trash',
          danger: true,
          kbd: MAC ? '⌫' : 'Del',
          act: () => delEx(id),
        },
      ],
      pt,
    );
  }
  function sortMenu(anchor) {
    openMenu(anchor, [
      { header: t('sort') },
      ...['newest', 'oldest', 'edited', 'manual'].map((k) => ({
        label: t(k),
        check: UI.sort === k,
        act: () => {
          UI.sort = k;
          saveUI();
          renderAll({ flip: true });
        },
      })),
    ]);
  }
  function copyFromMenu(anchor) {
    const cur = plan(),
      d = curDay(),
      items = [{ header: t('copyFromH') }];
    const ps = [
      cur,
      ...sortedPlans().filter((p) => p !== cur && p.status !== 'archived'),
    ];
    ps.forEach((p, pi) => {
      const ds = p.days.filter((x) => x !== d && !x.rest && x.ex.length);
      if (!ds.length) return;
      if (pi) items.push('sep', { header: t('fromPlan', { x: planName(p) }) });
      ds.forEach((x) =>
        items.push({
          label: `${t('dayN', { n: p.days.indexOf(x) + 1 })} · ${dayName(x)}`,
          icon: 'copy',
          sub: String(x.ex.length),
          act: () => copyFrom(p.id, x.id),
        }),
      );
    });
    if (items.length === 1)
      items.push({ label: t('copyFromNone'), disabled: true });
    openMenu(anchor, items);
  }

  /* ================= Click delegation ================= */
  let suppressClick = false;
  on(
    root,
    'click',
    (e) => {
      if (suppressClick) {
        suppressClick = false;
        e.preventDefault();
        e.stopPropagation();
      }
    },
    true,
  );
  const exIdOf = (el) => el.closest('.ex')?.dataset.ex;
  const ACT = {
    'close-form': () => closeForm(),
    'retry-form': (a) => {
      const f = formsData.find((x) => x.id === a.dataset.id);
      if (f) loadAnswers(f);
    },
    undo: () => undo(),
    redo: () => redo(),
    focus: () => setFocus(!UI.focus),
    help: () => showShortcuts(),
    'print-v': (a) => openPrint(+a.dataset.v),
    'restore-v': (a) => restoreV(+a.dataset.v),
    'back-draft': () => backToDraft(),
    'view-v': (a) => viewV(+a.dataset.v),
    publish: () => publish(),
    'save-draft': () => host.saveDraft(),
    'rest-menu': (anchor) => {
      if (menuAnchor === anchor) return closeMenu();
      const ex = findEx(exIdOf(anchor));
      if (!ex || RO()) return;
      const options = [
        ...new Set([...RESTS, ...(ex.rest === '' ? [] : [+ex.rest])]),
      ].sort((a, b) => a - b);
      if (ex.rest === '') options.unshift('');
      const restItems = options.map((value) => ({
        label: fmtRest(value),
        check: ex.rest === value,
        act() {
          if (value === ex.rest) return;
          pushHistory(t('editX', { x: ex.name }));
          ex.rest = value;
          touch();
          anchor.firstChild.textContent = fmtRest(value);
          refreshEx(anchor.closest('.ex'), ex);
          persist();
        },
      }));
      openMenu(anchor, restItems);
      // Great UI animated select (approved, as in Nutrition Lab): clip reveal + staggered options.
      if (menuEl) {
        menuEl.classList.add('menu-select');
        const ar = anchor.getBoundingClientRect();
        menuEl.style.minWidth = ar.width + 'px';
        const mw = menuEl.getBoundingClientRect().width;
        menuEl.style.left =
          clamp(L === 'ar' ? ar.right - mw : ar.left, 8, innerWidth - mw - 8) +
          'px';
        $$('.mi', menuEl).forEach((el, i) => el.style.setProperty('--i', i));
      }
    },
    'sort-menu': (a) => (menuAnchor === a ? closeMenu() : sortMenu(a)),
    collapse: (a) => togglePanel(a.dataset.p, false),
    'new-plan': () => newPlan(),
    'load-plan': () => showLoad(),
    'plan-menu': (a) =>
      menuAnchor === a ? closeMenu() : planMenu(a.dataset.id, a),
    'day-menu': (a) =>
      menuAnchor === a ? closeMenu() : dayMenu(a.dataset.id, a),
    'ex-menu': (a) => (menuAnchor === a ? closeMenu() : exMenu(exIdOf(a), a)),
    'copy-from': (a) => (menuAnchor === a ? closeMenu() : copyFromMenu(a)),
    fold: (a) => {
      const k = a.dataset.k;
      UI[k] = !UI[k];
      saveUI();
      a.setAttribute('aria-expanded', UI[k]);
      const b = a.nextElementSibling;
      b.classList.toggle('open', UI[k]);
      b.firstElementChild.toggleAttribute('inert', !UI[k]);
      if (k === 'notesOpen') {
        const p = plan();
        a.querySelector('.hint').textContent = UI[k]
          ? ''
          : firstLine((RO() ? rev()?.notes : p?.notes) || '') ||
            t('planNotesHint');
        if (UI[k])
          setTimeout(
            () => b.querySelector('textarea')?.focus(),
            reduced() ? 0 : 200,
          );
      }
    },
    form: (a) => openForm(a.dataset.id),
    'm-go': (a) => goMobile(a.dataset.v),
    'add-day': () => addDay(false),
    'add-rest': () => addDay(true),
    'apply-tpl': (a) => applyTpl(a.dataset.k),
    'add-ex': () => openPicker('add'),
    'convert-day': (a) => convertDay(a.dataset.id),
    'toggle-sess': (a) => {
      UI.sessOpen = !UI.sessOpen;
      saveUI();
      a.setAttribute('aria-expanded', UI.sessOpen);
      const f = $('.sess-fold');
      f.classList.toggle('open', UI.sessOpen);
      f.firstElementChild.toggleAttribute('inert', !UI.sessOpen);
      const h = a.querySelector('.hint');
      if (UI.sessOpen) {
        h?.remove();
        setTimeout(
          () => f.querySelector('textarea')?.focus(),
          reduced() ? 0 : 200,
        );
      } else if (!h)
        a.insertAdjacentHTML(
          'beforeend',
          `<span class="hint">${esc(firstLine(curDay()?.notes))}</span>`,
        );
    },
    'expand-all': () => expandAll(true),
    'collapse-all': () => expandAll(false),
    density: (a) => setDensity(a.dataset.v),
    'prev-day': () => stepDay(-1),
    'next-day': () => stepDay(1),
    'select-plan': (a) => selectPlan(a.dataset.id),
    'select-day': (a) => selectDay(a.dataset.id),
    'pick-day': (a) => selectDay(a.dataset.id),
    video: (a) => openVideo(exIdOf(a)),
    alts: (a) => openPicker('alts', exIdOf(a)),
    replace: (a) => openPicker('replace', exIdOf(a)),
    dup: (a) => dupEx(exIdOf(a)),
    'ex-toggle': (a) => toggleEx(exIdOf(a)),
    'rm-alt': (a) => rmAlt(exIdOf(a), +a.dataset.j),
    step: (a) => stepField(a),
  };
  on(root, 'click', (e) => {
    const a = e.target.closest('[data-act]');
    if (a) {
      if (a.disabled) return;
      const fn = ACT[a.dataset.act];
      if (fn) {
        e.preventDefault();
        fn(a, e);
      }
      return;
    }
    const rail = e.target.closest('.rail[data-expand]');
    if (rail) {
      togglePanel(rail.dataset.expand, true);
      return;
    }
    const pr = e.target.closest('.row[data-plan]');
    if (pr) {
      selectPlan(pr.dataset.plan);
      return;
    }
    const dr = e.target.closest('.row[data-day]');
    if (dr) {
      selectDay(dr.dataset.day);
      return;
    }
    const vr = e.target.closest('.vrow[data-v-act]');
    if (vr) {
      vr.dataset.vAct === 'back-draft' ? backToDraft() : viewV(+vr.dataset.v);
      return;
    }
    const exh = e.target.closest('.exh');
    if (exh && !e.target.closest('button,input,a,[data-grip]')) {
      toggleEx(exh.closest('.ex').dataset.ex);
    }
  });
  on(root, 'dblclick', (e) => {
    if (e.target.closest('[data-dbl=rename-day]')) {
      renameDay(curDay()?.id);
      return;
    }
    const tt = e.target.closest('.row-title');
    if (!tt) return;
    const pr = tt.closest('.row[data-plan]');
    if (pr) {
      renamePlan(pr.dataset.plan);
      return;
    }
    const dr = tt.closest('.row[data-day]');
    if (dr && !RO()) renameDay(dr.dataset.day);
  });
  on(root, 'contextmenu', (e) => {
    if (e.target.closest('input,textarea,select,.menu,dialog')) return;
    const pt = { x: e.clientX, y: e.clientY };
    const pr = e.target.closest('.row[data-plan]');
    if (pr) {
      e.preventDefault();
      planMenu(pr.dataset.plan, null, pt);
      return;
    }
    const dr = e.target.closest('.row[data-day]');
    if (dr && !RO()) {
      e.preventDefault();
      dayMenu(dr.dataset.day, null, pt);
      return;
    }
    const ex = e.target.closest('.ex[data-ex]');
    if (ex && !ex.closest('.drag-wrap')) {
      e.preventDefault();
      exMenu(ex.dataset.ex, null, pt);
    }
  });

  /* ================= Field editing ================= */
  let pend = null,
    stepT = 0,
    stepKey = '';
  const LIM = { warm: [0, 10], sets: [0, 12], rir: [0, 5] };
  const isField = (el) =>
    el?.matches?.('input[data-f],textarea[data-f],select[data-f]');
  on(root, 'focusin', (e) => {
    if (isField(e.target) && !e.target.readOnly) pend = snap();
  });
  on(root, 'focusout', (e) => {
    if (isField(e.target)) pend = null;
  });
  const hist = (label) => {
    if (pend) {
      pushHistory(label, pend);
      pend = null;
    }
  };
  let soonT = 0;
  const soon = () => {
    clearTimeout(soonT);
    soonT = setTimeout(() => {
      renderPlans();
      renderRails();
      renderMnav();
    }, 180);
  };
  let soonDT = 0;
  const soonDays = () => {
    clearTimeout(soonDT);
    soonDT = setTimeout(() => {
      renderDays();
      soon();
    }, 140);
  };
  function refreshEx(card, e) {
    const d = curDay();
    card.querySelector('.exh').innerHTML = exHeadH(e, d.ex.indexOf(e), false);
    $('#exSummary').innerHTML = statsH(d);
    soonDays();
  }
  on(root, 'input', (e) => {
    const el = e.target,
      f = el.dataset?.f;
    if (!f || el.readOnly || !isField(el)) return;
    if (f === 'planNotes') {
      const p = plan();
      if (!p) return;
      queueMicrotask(persist);
      hist(t('notesEdited'));
      p.notes = el.value;
      touch(p);
      const c = $('[data-char]');
      if (c) c.textContent = el.value.length;
      soon();
      return;
    }
    if (f === 'sessNotes') {
      const d = curDay();
      if (!d) return;
      queueMicrotask(persist);
      hist(t('sessEdited'));
      d.notes = el.value;
      touch();
      $('.sess')?.classList.toggle('has', !!el.value.trim());
      soon();
      return;
    }
    const card = el.closest('.ex'),
      ex = card && findEx(card.dataset.ex);
    if (!ex) return;
    if (LIM[f]) {
      const v = parseInt(el.value, 10);
      if (isNaN(v)) return;
      hist(t('editX', { x: ex.name }));
      ex[f] = clamp(v, ...LIM[f]);
    } else if (f === 'reps') {
      const bad = !host.validReps(el.value);
      el.setAttribute('aria-invalid', bad);
      if (bad) return;
      hist(t('editX', { x: ex.name }));
      ex.reps = el.value.trim();
    } else if (f === 'rest') {
      hist(t('editX', { x: ex.name }));
      ex.rest = +el.value;
    } else if (f === 'note') {
      hist(t('editX', { x: ex.name }));
      ex.note = el.value;
    }
    touch();
    refreshEx(card, ex);
    persist();
  });
  on(root, 'change', (e) => {
    const el = e.target,
      f = el.dataset?.f;
    if (!f) return;
    const card = el.closest?.('.ex'),
      ex = card && findEx(card.dataset.ex);
    if (!ex) return;
    if (LIM[f]) el.value = ex[f];
    if (f === 'reps' && !host.validReps(el.value)) {
      el.value = ex.reps;
      el.removeAttribute('aria-invalid');
      toast(t('repsRule'), { plain: true });
    }
  });
  function stepField(a) {
    const card = a.closest('.ex'),
      ex = findEx(card.dataset.ex),
      f = a.dataset.f;
    if (!ex || RO()) return;
    const v = clamp((+ex[f] || 0) + +a.dataset.d, ...LIM[f]);
    if (v === +ex[f]) return;
    const key = ex.id + f,
      now = Date.now();
    if (now - stepT > 1500 || stepKey !== key)
      pushHistory(t('editX', { x: ex.name }));
    stepT = now;
    stepKey = key;
    ex[f] = v;
    const inp = card.querySelector(`input[data-f="${f}"]`);
    if (inp) inp.value = v;
    touch();
    refreshEx(card, ex);
    persist();
  }

  /* ================= Drag & drop ================= */
  const SORT = {
    plans: {
      item: '.row[data-plan]',
      id: (el) => el.dataset.plan,
      lockX: true,
    },
    days: { item: '.row[data-day]', id: (el) => el.dataset.day, lockX: true },
    ex: { item: '.ex[data-ex]', id: (el) => el.dataset.ex, cross: true },
  };
  let drag = null;
  on(root, 'pointerdown', (e) => {
    if (e.button !== 0 || drag) return;
    const list = e.target.closest?.('[data-sort]');
    if (!list || !list.dataset.sort) return;
    const cfg = SORT[list.dataset.sort],
      item = e.target.closest(cfg.item);
    if (!item || !list.contains(item)) return;
    const grip = e.target.closest('[data-grip]');
    if (!grip) {
      if (e.pointerType !== 'mouse') return;
      if (
        e.target.closest(
          'button,input,textarea,select,a,label,.exb,.inline-input,[contenteditable]',
        )
      )
        return;
    } else e.preventDefault();
    drag = {
      pending: true,
      list,
      cfg,
      item,
      kind: list.dataset.sort,
      x0: e.clientX,
      y0: e.clientY,
      px: e.clientX,
      py: e.clientY,
      pid: e.pointerId,
      grip: !!grip,
    };
    on(window, 'pointermove', onDragMove, { passive: false });
    on(window, 'pointerup', onDragEnd);
    on(window, 'pointercancel', onDragCancel);
  });
  function dragListeners(off) {
    removeEventListener('pointermove', onDragMove);
    removeEventListener('pointerup', onDragEnd);
    removeEventListener('pointercancel', onDragCancel);
  }
  function onDragMove(e) {
    if (!drag || e.pointerId !== drag.pid) return;
    drag.px = e.clientX;
    drag.py = e.clientY;
    if (drag.pending) {
      if (
        Math.hypot(e.clientX - drag.x0, e.clientY - drag.y0) <
        (drag.grip ? 3 : 6)
      )
        return;
      startDrag();
    }
    e.preventDefault();
    posGhost();
    hitTest();
  }
  function startDrag() {
    const d = drag,
      r = d.item.getBoundingClientRect();
    d.pending = false;
    d.offX = d.x0 - r.left;
    d.offY = d.y0 - r.top;
    d.left = r.left;
    let width = r.width;
    if (d.kind === 'ex') {
      // Compact preview that stays under the cursor and leaves neighbouring panels visible.
      width = Math.min(280, r.width);
      const lead =
        getComputedStyle(d.item).direction === 'rtl' ? width - 24 : 24;
      d.left = Math.min(Math.max(d.x0 - lead, r.left), r.right - width);
      d.offX = d.x0 - d.left;
      d.offY = Math.min(d.offY, 24);
    }
    const wrap = document.createElement('div');
    wrap.className =
      'drag-wrap' +
      (d.kind === 'ex' && UI.density === 'compact' ? ' d-compact' : '');
    wrap.style.cssText = `left:0;top:0;width:${width}px`;
    const g = d.item.cloneNode(true);
    g.classList.add('drag-ghost');
    g.removeAttribute('data-key');
    g.querySelectorAll('[id]').forEach((n) => n.removeAttribute('id'));
    g.querySelectorAll('[data-tip]').forEach((n) =>
      n.removeAttribute('data-tip'),
    );
    wrap.appendChild(g);
    if (d.cfg.cross) {
      const h = document.createElement('div');
      h.className = 'drag-hint';
      wrap.appendChild(h);
      d.hint = h;
    }
    root.appendChild(wrap);
    d.wrap = wrap;
    d.ghost = g;
    d.item.classList.add('is-placeholder');
    document.body.classList.add('dragging');
    getSelection()?.removeAllRanges();
    hideTip();
    closeMenu(false);
    d.scroller = d.list.closest('.plist');
    d.start = $$(d.cfg.item, d.list).map(d.cfg.id);
    if (!reduced())
      g.animate([{ transform: 'scale(1.04)' }, { transform: 'scale(1)' }], {
        duration: 180,
        fill: 'forwards',
        easing: EASE,
      });
    posGhost();
    autoScroll();
  }
  function posGhost() {
    const d = drag;
    const x = d.cfg.lockX ? d.left : d.px - d.offX;
    d.wrap.style.transform = `translate(${x}px,${d.py - d.offY}px)`;
  }
  function hitTest() {
    const d = drag;
    if (!d || d.pending) return;
    if (d.cfg.cross) {
      const under = document.elementFromPoint(d.px, d.py),
        tg = under?.closest?.('[data-dropday]');
      const valid = tg && tg.dataset.dropday !== curDay()?.id ? tg : null;
      if (valid !== d.drop) {
        d.drop?.classList.remove('drop-target');
        d.drop = valid;
        valid?.classList.add('drop-target');
        d.wrap.classList.toggle('crossing', !!valid);
        if (valid) {
          const p = plan(),
            x = p.days.find((z) => z.id === valid.dataset.dropday);
          d.hint.innerHTML =
            ico('arrowR', 's12 flip') +
            esc(
              t('moveToDay', {
                d: `${t('dayN', { n: p.days.indexOf(x) + 1 })} · ${dayName(x)}`,
              }),
            );
        }
      }
      if (valid) return;
    }
    const sc = d.scroller,
      sr = sc.getBoundingClientRect();
    if (d.px < sr.left - 60 || d.px > sr.right + 60) return;
    const y = d.py - sr.top - sc.clientTop + sc.scrollTop;
    const items = $$(d.cfg.item, d.list),
      others = items.filter((x) => x !== d.item);
    if (!others.length) return;
    let before = null;
    for (const it of others) {
      if (y < it.offsetTop + it.offsetHeight / 2) {
        before = it;
        break;
      }
    }
    const curNext = items[items.indexOf(d.item) + 1] || null;
    if (before === curNext) return;
    const first = new Map(others.map((it) => [it, it.offsetTop]));
    if (before) before.before(d.item);
    else others[others.length - 1].after(d.item);
    if (!reduced())
      for (const it of others) {
        const dy = first.get(it) - it.offsetTop;
        if (dy)
          it.animate(
            [{ transform: `translateY(${dy}px)` }, { transform: 'none' }],
            { duration: 220, easing: EASE },
          );
      }
  }
  function autoScroll() {
    const d = drag;
    if (!d || d.pending) return;
    const sc = d.scroller,
      r = sc.getBoundingClientRect(),
      edge = 60;
    let v = 0;
    if (d.px > r.left - 80 && d.px < r.right + 80) {
      if (d.py < r.top + edge) v = -(r.top + edge - d.py);
      else if (d.py > r.bottom - edge) v = d.py - (r.bottom - edge);
    }
    if (v) {
      const before = sc.scrollTop;
      sc.scrollTop += clamp(v, -edge, edge) * 0.35;
      if (sc.scrollTop !== before) hitTest();
    }
    d.raf = requestAnimationFrame(autoScroll);
  }
  function endCleanup(d) {
    cancelAnimationFrame(d.raf);
    d.wrap?.remove();
    d.item.classList.remove('is-placeholder');
    document.body.classList.remove('dragging');
    d.drop?.classList.remove('drop-target');
  }
  function onDragEnd(e) {
    if (!drag || e.pointerId !== drag.pid) return;
    dragListeners();
    const d = drag;
    drag = null;
    if (d.pending) return;
    suppressClick = true;
    setTimeout(() => (suppressClick = false), 0);
    cancelAnimationFrame(d.raf);
    const id = d.cfg.id(d.item);
    if (d.drop) {
      const to = +d.drop.dataset.dropday;
      const fin = () => {
        endCleanup(d);
        moveExToDay(id, to);
      };
      if (reduced()) fin();
      else
        d.ghost.animate(
          [
            { opacity: 1, transform: 'scale(1.02)' },
            { opacity: 0, transform: 'scale(.9)' },
          ],
          { duration: 170, fill: 'forwards' },
        ).onfinish = fin;
      return;
    }
    const order = $$(d.cfg.item, d.list).map(d.cfg.id),
      changed = order.join() !== d.start.join();
    const pr = d.item.getBoundingClientRect();
    const fin = () => {
      endCleanup(d);
      if (changed) applyOrder(d.kind, order, id, false);
      else d.item.focus?.({ preventScroll: true });
    };
    if (reduced()) fin();
    else {
      const a = d.wrap.animate(
        [
          { transform: d.wrap.style.transform },
          {
            transform: `translate(${d.cfg.lockX ? d.left : pr.left}px,${pr.top}px)`,
          },
        ],
        { duration: 190, easing: EASE, fill: 'forwards' },
      );
      d.ghost.animate(
        [{ transform: 'scale(1.02)' }, { transform: 'scale(1)' }],
        { duration: 190, fill: 'forwards' },
      );
      a.onfinish = fin;
    }
  }
  function onDragCancel(e) {
    if (!drag || (e && e.pointerId !== drag.pid)) return;
    dragListeners();
    const d = drag;
    drag = null;
    if (d.pending) return;
    endCleanup(d);
    renderAll();
  }
  function cancelDrag() {
    if (!drag) return;
    dragListeners();
    const d = drag;
    drag = null;
    if (d.pending) return;
    endCleanup(d);
    renderAll();
    announce(t('cancel'));
  }
  function applyOrder(kind, order, movedId, flip) {
    const p = plan();
    const pos = order.indexOf(movedId) + 1,
      n = order.length;
    if (kind === 'plans') {
      mutate(
        t('reordered'),
        () => {
          order.forEach((id, i) => {
            const x = S.plans.find((z) => z.id === id);
            if (x) x.order = i;
          });
        },
        { flip, noTouch: true },
      );
    } else if (kind === 'days') {
      const d = p.days.find((z) => z.id === movedId);
      mutate(
        t('movedX', { x: dayName(d) }),
        () => {
          p.days = order.map((id) => p.days.find((z) => z.id === id));
        },
        { flip },
      );
    } else if (kind === 'ex') {
      const dd = curDay(),
        e = dd.ex.find((z) => z.id === movedId);
      mutate(
        t('movedX', { x: e.name }),
        () => {
          dd.ex = order.map((id) => dd.ex.find((z) => z.id === id));
        },
        { flip },
      );
    }
    announce(t('movedPos', { i: pos, n }));
  }
  on(root, 'keydown', (e) => {
    const g = e.target.closest?.('[data-grip]');
    if (!g) return;
    if (
      (e.key === 'ArrowUp' || e.key === 'ArrowDown') &&
      !e.metaKey &&
      !e.ctrlKey
    ) {
      e.preventDefault();
      const list = g.closest('[data-sort]');
      if (!list?.dataset.sort) return;
      const cfg = SORT[list.dataset.sort],
        item = g.closest(cfg.item),
        ids = $$(cfg.item, list).map(cfg.id),
        id = cfg.id(item),
        i = ids.indexOf(id),
        j = i + (e.key === 'ArrowUp' ? -1 : 1);
      if (j < 0 || j >= ids.length) return;
      [ids[i], ids[j]] = [ids[j], ids[i]];
      applyOrder(list.dataset.sort, ids, id, true);
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
    }
  });

  /* ================= Picker ================= */
  const pk = {
    mode: 'add',
    exId: null,
    sel: new Set(),
    f: 'all',
    q: '',
    alts: [],
  };
  const pkDlg = $('#pickerDlg');
  function openPicker(mode, exId) {
    if (RO()) return;
    const d = curDay();
    if (!d || d.rest) return;
    const e = exId ? findEx(exId) : null;
    if (mode !== 'add' && !e) return;
    Object.assign(pk, {
      mode,
      exId,
      sel: new Set(),
      q: '',
      f: mode === 'add' ? 'all' : e.muscle,
      alts: mode === 'alts' ? (e.alts || []).map((a) => a.ref.identity_id) : [],
    });
    $('#pkTitle').textContent =
      mode === 'add'
        ? t('pkAdd')
        : mode === 'replace'
          ? t('pkReplace', { x: e.name })
          : t('pkAlts', { x: e.name });
    $('#pkDesc').textContent =
      mode === 'add'
        ? t('pkAddD', { d: dayName(d) })
        : mode === 'replace'
          ? t('pkReplaceD')
          : t('pkAltsD');
    const s = $('#pkSearch');
    s.value = '';
    s.placeholder = t('search');
    s.setAttribute('aria-label', t('search'));
    $('#pkSearchIcon').innerHTML = ico('search', 's14');
    $('#pkCancel').textContent = t('cancel');
    renderPicker();
    pkDlg.showModal();
    s.focus();
  }
  function renderPicker(keep) {
    const d = curDay(),
      e = pk.exId ? findEx(pk.exId) : null,
      inDay = new Set(d.ex.map((x) => x.ref.identity_id));
    $('#pkFilters').innerHTML = [
      ['all', t('all')],
      ...[...new Set(LIB.map((l) => l.muscle).filter(Boolean))].map((m) => [
        m,
        musL(m),
      ]),
    ]
      .map(
        ([k, l]) =>
          `<button type="button" data-pf="${esc(k)}" aria-pressed="${pk.f === k}">${esc(l)}</button>`,
      )
      .join('');
    const q = pk.q.trim().toLowerCase();
    const items = LIB.filter(
      (l) =>
        (pk.f === 'all' || l.muscle === pk.f) &&
        (!q ||
          [l.name, l.muscle, musL(l.muscle), equipText(l), ...l.equip].some(
            (s) => s.toLowerCase().includes(q),
          )),
    );
    const on = (l) =>
      pk.mode === 'alts' ? pk.alts.includes(l.id) : pk.sel.has(l.id);
    const box = $('#pkList'),
      st = box.scrollTop;
    box.innerHTML = items.length
      ? items
          .map((l) => {
            const self = e && l.id === e.ref.identity_id;
            return `<button type="button" class="lib-item${on(l) ? ' on' : ''}${inDay.has(l.id) && pk.mode === 'add' ? ' in-day' : ''}" data-pn="${esc(l.id)}" data-inday="${esc(t('inDay'))}" aria-pressed="${on(l)}" ${self ? 'disabled style="opacity:.45"' : ''}><span class="thumb" style="--h:${MUS[l.muscle]?.h ?? 36}">${ico('dumbbell')}</span><span class="nm"><b>${esc(l.name)}</b><small>${esc(musL(l.muscle))} · ${esc(equipText(l))}</small></span><span class="tick">${ico('check')}</span></button>`;
          })
          .join('')
      : `<div class="empty" style="min-height:220px"><div class="eicon">${ico('search')}</div><p>${esc(t('noMatch', { q: pk.q }))}</p></div>`;
    if (keep) box.scrollTop = st;
    else box.scrollTop = 0;
    const as = $('#pkAssigned');
    if (pk.mode === 'alts') {
      as.hidden = false;
      as.innerHTML =
        `<div class="ttl">${esc(t('assigned', { n: pk.alts.length }))}</div>` +
        (pk.alts.length
          ? pk.alts
              .map(
                (n, i) =>
                  `<div class="arow"><span class="nm">${esc(LIBMAP[n]?.name || '—')}<small>${esc(musL(LIBMAP[n]?.muscle || ''))}</small></span><button type="button" class="ib xs" data-pa="up" data-i="${i}" ${i ? '' : 'disabled'} aria-label="${esc(t('moveUp'))}">${ico('chevU')}</button><button type="button" class="ib xs" data-pa="down" data-i="${i}" ${i < pk.alts.length - 1 ? '' : 'disabled'} aria-label="${esc(t('moveDown'))}">${ico('chevD')}</button><button type="button" class="ib xs danger" data-pa="rm" data-i="${i}" aria-label="${esc(t('removeAlt', { x: LIBMAP[n]?.name || '—' }))}">${ico('x')}</button></div>`,
              )
              .join('')
          : `<div class="muted-s">${esc(t('noAlts'))}</div>`);
    } else as.hidden = true;
    const n = pk.sel.size,
      c = $('#pkConfirm');
    $('#pkCount').textContent =
      pk.mode === 'add' && n ? t('selectedN', { n }) : '';
    c.textContent =
      pk.mode === 'add'
        ? n > 1
          ? t('addN', { n })
          : t('addOne')
        : pk.mode === 'replace'
          ? t('replaceBtn')
          : t('save');
    c.disabled = pk.mode !== 'alts' && !n;
  }
  $('#pkList').addEventListener('click', (e) => {
    const b = e.target.closest('[data-pn]');
    if (!b || b.disabled) return;
    const n = b.dataset.pn;
    if (pk.mode === 'add') pk.sel.has(n) ? pk.sel.delete(n) : pk.sel.add(n);
    else if (pk.mode === 'replace') pk.sel = new Set([n]);
    else {
      const i = pk.alts.indexOf(n);
      if (i >= 0) pk.alts.splice(i, 1);
      else if (pk.alts.length < 3) pk.alts.push(n);
      else toast(t('maxAlts'), { plain: true });
    }
    renderPicker(true);
  });
  $('#pkList').addEventListener('dblclick', (e) => {
    const b = e.target.closest('[data-pn]');
    if (b && pk.mode === 'replace') {
      pk.sel = new Set([b.dataset.pn]);
      confirmPicker();
    }
  });
  $('#pkFilters').addEventListener('click', (e) => {
    const b = e.target.closest('[data-pf]');
    if (!b) return;
    pk.f = b.dataset.pf;
    renderPicker();
  });
  $('#pkSearch').addEventListener('input', (e) => {
    pk.q = e.target.value;
    renderPicker();
  });
  $('#pkSearch').addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      $('#pkList [data-pn]:not(:disabled)')?.focus();
    }
  });
  $('#pkList').addEventListener('keydown', (e) => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    const bs = $$('#pkList [data-pn]:not(:disabled)'),
      i = bs.indexOf(document.activeElement);
    if (i < 0) return;
    e.preventDefault();
    if (e.key === 'ArrowUp' && i === 0) {
      $('#pkSearch').focus();
      return;
    }
    bs[clamp(i + (e.key === 'ArrowDown' ? 1 : -1), 0, bs.length - 1)].focus();
  });
  $('#pkAssigned').addEventListener('click', (e) => {
    const b = e.target.closest('[data-pa]');
    if (!b) return;
    const i = +b.dataset.i,
      a = pk.alts;
    if (b.dataset.pa === 'rm') a.splice(i, 1);
    else {
      const j = b.dataset.pa === 'up' ? i - 1 : i + 1;
      [a[i], a[j]] = [a[j], a[i]];
    }
    renderPicker(true);
  });
  $('#pkConfirm').addEventListener('click', confirmPicker);
  function confirmPicker() {
    const d = curDay(),
      e = pk.exId ? findEx(pk.exId) : null;
    if (pk.mode === 'add') {
      const names = [...pk.sel];
      if (!names.length) return;
      const added = names.map((n) =>
        mkEx(LIBMAP[n], 3, '8–12', 2, restDefault(LIBMAP[n].muscle)),
      );
      const m = t('exAdded', { n: pl('ex', added.length), d: dayName(d) });
      pkDlg.close();
      mutate(
        m,
        () => {
          d.ex.push(...added);
        },
        {
          toast: m,
          after: () => {
            added.forEach((x) => flash(x.id));
          },
        },
      );
    } else if (pk.mode === 'replace') {
      const n = [...pk.sel][0];
      if (!n || !e) return;
      pkDlg.close();
      const l = LIBMAP[n],
        m = t('exReplaced', { x: l.name });
      mutate(
        m,
        () => {
          e.name = l.name;
          e.muscle = l.muscle;
          e.ref = l.ref;
          e.alts = e.alts.filter((a) => a.ref.identity_id !== l.id);
        },
        { toast: m, flip: false, after: () => flash(e.id) },
      );
    } else {
      if (!e) return;
      pkDlg.close();
      mutate(
        t('altsSaved'),
        () => {
          e.alts = pk.alts.map((n) => {
            const old = e.alts.find((a) => a.ref.identity_id === n);
            return LIBMAP[n]
              ? {
                  name: LIBMAP[n].name,
                  muscle: LIBMAP[n].muscle,
                  ref: old?.ref ?? LIBMAP[n].ref,
                }
              : old;
          });
        },
        { toast: t('altsSaved'), flip: false },
      );
    }
  }
  $$('dialog').forEach((dl) => {
    dl.addEventListener('click', (e) => {
      if (e.target.closest('[data-close]')) {
        dl.close();
        return;
      }
      if (e.target === dl) {
        const r = dl.getBoundingClientRect();
        if (
          e.clientX < r.left ||
          e.clientX > r.right ||
          e.clientY < r.top ||
          e.clientY > r.bottom
        )
          dl.close();
      }
    });
    dl.addEventListener('close', () => {
      if (dl.id === 'videoDlg') $('#vdFrame').classList.remove('playing');
    });
  });

  /* ================= Video, info dialogs ================= */
  function openVideo(id) {
    const e = findEx(id);
    if (!e) return;
    const l = LIBMAP[e.ref.identity_id];
    $('#vdTitle').textContent = e.name;
    $('#vdSub').textContent = [musL(e.muscle), l ? equipText(l) : '', t('demo')]
      .filter(Boolean)
      .join(' · ');
    const f = $('#vdFrame');
    f.className = 'video';
    f.innerHTML = `<div class="fig">${ico('dumbbell')}</div>${l?.video ? `<a class="playbtn" href="${esc(l.video)}" target="_blank" rel="noopener noreferrer" aria-label="${esc(t('watchVideo'))}">${ico('play')}</a>` : `<span style="position:relative">${esc(t('noVideo'))}</span>`}`;
    $('#vdCues').innerHTML =
      `${l?.cues ? `<h4>${esc(t('cues'))}</h4><p dir="auto" style="font-size:13px;line-height:1.45;white-space:pre-wrap">${esc(l.cues)}</p>` : ''}${(e.note || '').trim() ? `<h4 style="margin-top:12px">${esc(t('coachNote'))}</h4><p dir="auto" style="font-size:13px;line-height:1.45;white-space:pre-wrap">${esc(e.note)}</p>` : ''}`;
    const rp = $('#vdReplace');
    rp.hidden = RO();
    rp.innerHTML = ico('swap', 's14') + esc(t('replace'));
    rp.onclick = () => {
      $('#videoDlg').close();
      openPicker('replace', id);
    };
    $('#vdDone').textContent = t('done');
    $('#videoDlg').showModal();
  }
  function showInfo(title, sub, body, done = true) {
    $('#ifTitle').textContent = title;
    $('#ifSub').textContent = sub || '';
    $('#ifSub').hidden = !sub;
    $('#ifBody').innerHTML = body;
    $('#ifFoot').hidden = !done;
    $('#ifDone').textContent = t('done');
    $('#infoDlg').showModal();
    $('#ifBody').scrollTop = 0;
  }
  function showShortcuts() {
    const k = (s) =>
      s
        .split(' ')
        .map((x) => `<kbd>${esc(x)}</kbd>`)
        .join('');
    const rows = [
      ['kbAdd', 'A'],
      ['kbFocus', 'F'],
      ['kbPanels', '1 2 3'],
      ['kbDays', '[ ]'],
      ['kbExpand', 'E'],
      ['kbCollapse', '⇧ E'],
      ['kbDensity', 'D'],
      ['kbNewDay', 'N'],
      ['kbRename', 'F2'],
      ['kbDelete', MAC ? '⌫' : 'Del'],
      ['kbGrip', '↑ ↓'],
      [TEMPLATE ? 'saveTemplate' : 'saveDraft', MOD + ' S'],
      ['kbUndo', MOD + ' Z'],
      ['kbRedo', '⇧ ' + MOD + ' Z'],
      ['kbEsc', 'Esc'],
      ['kbHelp', '?'],
    ];
    showInfo(
      t('shortcuts'),
      '',
      `<div class="kgrid">${rows.map(([a, b]) => `<div class="krow"><span>${esc(t(a))}</span><span>${k(b)}</span></div>`).join('')}</div>`,
    );
  }
  function showLoad() {
    showInfo(
      t('loadTitle'),
      t('loadDesc'),
      `<div style="padding:8px 14px 14px">${TPL.length ? TPL.map((x) => `<button type="button" class="tplcard" data-tpl="${x.id}"><span class="picon">${ico('layers')}</span><span style="flex:1;min-width:0"><b><bdi>${esc(x.title)}</bdi></b><small>${esc(tplMeta(x))}</small></span>${ico('chevR', 's14 flip')}</button>`).join('') : `<p class="muted-s">${esc(t(TPL_FAILED ? 'templatesError' : 'noTemplates'))}</p>`}</div>`,
      false,
    );
  }
  $('#ifBody').addEventListener('click', (e) => {
    const b = e.target.closest('[data-tpl]');
    if (!b) return;
    $('#infoDlg').close();
    loadTpl(b.dataset.tpl);
  });

  /* ================= Print a published version ================= */
  function openPrint(v) {
    const r = plan()?.revisions.find((x) => x.v === v);
    if (r?.printHref) window.open(r.printHref, '_blank', 'noopener');
  }

  /* ================= Keyboard shortcuts ================= */
  on(document, 'keydown', (e) => {
    if (e.defaultPrevented) return;
    const k = e.key,
      c = e.code,
      mod = e.metaKey || e.ctrlKey,
      tg = e.target;
    const typing = !!tg.closest?.(
      'input,textarea,select,[contenteditable=true]',
    );
    if (tg !== document.body && !root.contains(tg)) return;
    const dlg = document.querySelector('dialog[open]'),
      printing = null;
    if (k === 'Escape') {
      if (drag && !drag.pending) {
        e.preventDefault();
        cancelDrag();
        return;
      }
      if (menuEl) {
        e.preventDefault();
        closeMenu();
        return;
      }
      if (dlg) return;
      if (viewing && P.plans.contains(tg)) {
        e.preventDefault();
        closeForm();
        return;
      }
      if (typing) {
        tg.blur();
        return;
      }
      if (UI.focus) {
        setFocus(false);
        return;
      }
      if (RO()) {
        backToDraft();
        return;
      }
      return;
    }
    if (dlg || printing) return;
    if (
      !TEMPLATE &&
      mod &&
      !e.altKey &&
      !e.shiftKey &&
      c === 'KeyS' &&
      plan() &&
      !RO()
    ) {
      e.preventDefault();
      void host.saveDraft();
      return;
    }
    if (mod && !e.altKey && (c === 'KeyZ' || k === 'z' || k === 'Z')) {
      if (typing) return;
      e.preventDefault();
      e.shiftKey ? redo() : undo();
      return;
    }
    if (mod && (c === 'KeyY' || k === 'y')) {
      if (typing) return;
      e.preventDefault();
      redo();
      return;
    }
    if (mod || e.altKey || typing) return;
    const row = tg.closest?.('.row,.vrow');
    if (row && (k === 'ArrowDown' || k === 'ArrowUp')) {
      e.preventDefault();
      const rows = $$('.row,.vrow', row.closest('.plist')).filter(
        (r) => r.offsetParent,
      );
      const i = rows.indexOf(row);
      const next =
        rows[clamp(i + (k === 'ArrowDown' ? 1 : -1), 0, rows.length - 1)];
      (next?.querySelector('.row-hit') || next)?.focus();
      return;
    }
    if (row && (k === 'Enter' || k === ' ') && tg === row) {
      e.preventDefault();
      row.click();
      return;
    }
    if (k === 'F2') {
      e.preventDefault();
      if (tg.closest?.('#planList'))
        renamePlan(+(tg.closest('.row[data-plan]')?.dataset.plan || S.selPlan));
      else
        renameDay(+(tg.closest('.row[data-day]')?.dataset.day || selDayId()));
      return;
    }
    if (k === 'Delete' || k === 'Backspace') {
      const ex = tg.closest?.('.ex[data-ex]');
      if (ex && !RO()) {
        e.preventDefault();
        delEx(ex.dataset.ex);
        return;
      }
      if (row?.dataset.day && !RO()) {
        e.preventDefault();
        delDay(row.dataset.day);
        return;
      }
      if (row?.dataset.plan) {
        e.preventDefault();
        delPlan(row.dataset.plan);
        return;
      }
      return;
    }
    if (viewing && P.plans.contains(tg)) return;
    if (k === '?' || (c === 'Slash' && e.shiftKey)) {
      e.preventDefault();
      showShortcuts();
      return;
    }
    switch (c) {
      case 'KeyA':
        if (!e.shiftKey) {
          e.preventDefault();
          openPicker('add');
        }
        break;
      case 'KeyF':
        setFocus(!UI.focus);
        break;
      case 'Digit1':
      case 'Digit2':
      case 'Digit3':
        if (PANELS[+c.slice(-1) - 1]) togglePanel(PANELS[+c.slice(-1) - 1]);
        break;
      case 'BracketLeft':
        stepDay(-1);
        break;
      case 'BracketRight':
        stepDay(1);
        break;
      case 'KeyE':
        expandAll(!e.shiftKey);
        break;
      case 'KeyD':
        setDensity(UI.density === 'compact' ? 'detailed' : 'compact');
        break;
      case 'KeyN':
        addDay(false);
        break;
    }
  });

  /* ================= Init ================= */
  $$('[data-i18n]').forEach((el) => (el.textContent = t(el.dataset.i18n)));
  $$('[data-close]').forEach((b) => {
    if (b.classList.contains('ib')) {
      b.innerHTML = ico('x');
      b.setAttribute('aria-label', t('close'));
    }
  });
  renderAll();
  layout({ instant: true });
  for (const id of ['pkClose', 'vdClose', 'ifClose']) {
    $('#' + id).setAttribute('aria-label', t('close'));
  }
  const sizes = new ResizeObserver(() => {
    if (!drag) layout({ instant: true });
  });
  sizes.observe(ws);
  mq.addEventListener?.(
    'change',
    () => {
      layout({ instant: true });
      renderMnav();
    },
    { signal: aborter.signal },
  );
  return {
    templateToolbar: toolbarTrailing
      ? { leading: toolbarLeading, trailing: toolbarTrailing }
      : null,
    setSaveState(s) {
      saveState = s;
      const el = $('#saveState');
      if (el) {
        el.dataset.state = s;
        el.textContent = toolbarStatus(plan());
      }
    },
    destroy() {
      aborter.abort();
      sizes.disconnect();
      clearTimeout(toastT);
      clearTimeout(tipT);
      dragListeners();
      if (drag) endCleanup(drag);
      document.body.classList.remove('col-resizing', 'dragging');
      root.innerHTML = '';
    },
  };
}
