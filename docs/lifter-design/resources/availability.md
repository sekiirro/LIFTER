# Required skills and MCPs • binding policy

Use this during authorized LIFTER work in T3 Code. A document-only review runs no installation. A skill or tool is needed if the owner explicitly requires it, the applicable mode requires it, or the agent selects it to deliver a specific capability or missing evidence. Do not check or install every catalog entry. A new suggestion can be read and evaluated first.

## Required skill

1. Identify actual T3 server, provider and Lab project root. Check the provider's live inventory, project and user paths, including .agents/skills and provider-specific roots. Verify the exact SKILL.md name and source. A generic search result, same-name fork, pointer or an installation visible only to another provider cannot establish readiness.
2. If missing, **automatically attempt one project-scoped installation in the active T3 provider**. This is authorized for the needed skill. No preliminary permission question. Prefer a supported provider installation path. Resolve the approved upstream and exact skill ID, inspect instructions and any executable helpers, record revision, avoid global, all-skills, all-agents, paid or destructive options. Prefer a verified existing local copy over a network fetch. Never overwrite a divergent skill, alter unrelated workspace settings or run arbitrary bundled hooks. A blocked source, unclear identity or unavailable installer is an installation failure.
3. Example for Pi in the assigned Lab, only after checking the available CLI and package source. Run from that project's root. In another provider substitute its verified agent ID. Do not install into this guide directory. For the Anthropic example verify that frontend-design resolves to anthropics/skills, not Ilm-Alan. Prefer a pinned, audited CLI and a verified upstream checkout. Check local help first.

```sh
npx skills add anthropics/skills --list
npx skills add anthropics/skills --skill frontend-design --agent pi
```

4. Refresh discovery for the same provider if supported, open its actual skill and an essential referenced file, verify source, version and role, then record evidence. An exit code or visible folder alone is insufficient. If a restart needs owner action, discovery fails, or installation fails, stop the dependent step immediately and use the MCQ below. No silent fallback. Do not repeat an attempt until answered. Keep unrelated work moving. Keep generated local setup files outside shipping changes.
5. Required MCP unavailable, denied or quota exhausted goes directly to the MCQ. A valid empty result may be refined. Do not rotate accounts automatically. Never paste credentials. If a skipped dependency leaves required evidence missing, verdict remains pending.

## One multiple-choice question

Use T3's structured choice UI when available, otherwise the same numbered question. Include the exact name, provider, reason, attempted action, affected step and a specific alternative with trade-off. No default consent. Follow [decision helper](../scripts/availability.mjs).

> تعذّر استخدام [الاسم] في [المشغّل] بعد [المحاولة] بسبب [السبب]. ده يوقف [الخطوة]. البديل [الاسم] هيفوّت [الفرق]. تختار إيه؟
> 1. هظبط التثبيت أو الربط وأبلغك.
> 2. أعد المحاولة بعد معالجة السبب. عند نفاد الحصة، انتظر التجديد في الموعد المعروف أو اذكر إنه غير معروف.
> 3. استخدم البديل المذكور.
> 4. تخطّى وسجّل اللي ما اتراجعش.

[Provider setup](https://github.com/pingdotgg/t3code/blob/main/docs/user/install.md) · [Agent paths](https://github.com/vercel-labs/skills/blob/main/docs/agents.md) · [CLI syntax](https://github.com/vercel-labs/skills/blob/main/docs/commands.md)
