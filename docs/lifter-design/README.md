# LIFTER | Design System • RC 2

**نسخة مراجعة مستقلة.** فك الضغط خارج المشروع. ابدأ بمراجعة الحزمة باستخدام [برومبت النقد](review/REVIEW-PROMPT.md). لا تستبدل أي ملف في المشروع. بعد النقد نراجع الاقتراحات ثم نجرّب التوجيه محليًا. [ملخص القرارات](review/OWNER-DECISIONS-AR.md) للسياق فقط. [دليل الترحيل](review/ADOPTION.md) يوضح نقاط التعارض.

Read [AGENTS](AGENTS.md) → [DESIGN](DESIGN.md) → [manual route](resources/routing.md). This is a proposed instruction system and testable reference data, with no runtime UI, dependency changes or installed skills. Run from this extracted directory using Node 22.12+ or 24. No install needed. Never copy this package.json over the application's manifest.

```sh
npm run design:validate
npm test
npm run design:context -- full tp editor drag prototype
npm run design:context -- targeted wo table bulk shared
npm run design:context -- polish cp type
node scripts/type.mjs
```

The selector prints required files and checks. Read their contents. Pass specific paths or lowercase tags, plus behavior, e.g. commands, research, confirmation, permissions, auth, motion, type, shared, states. Use all for cross-portal scope. Unknown terms deliberately expand reading. The last command prints opt-in trial CSS to stdout. Supply lang on the correct text and data-lifter-type with an exact role ID. Profiles are selected by media query. Never load this CSS globally. Review [the type delta](review/TYPE-DELTA.md) first.

Start [local work](templates/DESIGNER-START.md) only after approval. Use [the independent screen brief](templates/SCREEN-REVIEW.md) after implementation. Distinguish reviewing this kit from reviewing a built page. All repository links are references, not copied credentials or access grants.

Optional role hint example — `npm run design:context -- full tp role=trainer editor drag prototype`. Roles owner, trainer, client, guest, staff and reviewer adjust reading only. A hint cannot grant access. Run `node scripts/contrast.mjs` for the contrast snapshot. See [checks and limits](quality/probes.md).

## RC2
Use [pilot brief](review/PILOT.md) and [tool recovery](resources/availability.md). Quick Repair example — npm run design:context -- repair cp type. Read the context groups by phase. A conflicts list needs resolution before edits. The archive fingerprint applies to the unmodified release. Extract with original LF bytes. Validate before modifying anything. Keep local notes outside the distribution. Regenerate the manifest only after review of intentional changes in a new edition.

T3 Code is the host. Pi is a provider. S98 identifies a work session. P9 labels a historical design effort. YBS is an unrelated project. Muse Balanced C is the starting typography experiment. Historical notes preserve the original discussion. [Current policies](DESIGN.md) govern the pilot.
