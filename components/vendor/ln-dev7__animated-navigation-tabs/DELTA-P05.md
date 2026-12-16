# DELTA-P05 ln-dev7__animated-navigation-tabs (C35)

| property        | upstream            | LIFTER                                                                         | reason       |
| --------------- | ------------------- | ------------------------------------------------------------------------------ | ------------ |
| semantics       | `<button>`          | Next.js `<Link>` with `aria-current="page"` for stable deep-linked URLs        | GEN-05 / S14 |
| tokens          | Tailwind slate/blue | Apple `--tint`, `--tint-text`, `--tinted-blue`, `--label-2`                    | DS-08        |
| mobile overflow | horizontal row      | auto-scroll active/focused tab into view (`scroll-margin-inline: 16px`) + fade | G-A11Y / S14 |
| reduced motion  | always layoutId     | `layoutId` disabled + colour transition removed under `prefers-reduced-motion` | G-IX         |
