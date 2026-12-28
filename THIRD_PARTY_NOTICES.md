# Third-party notices

This repository contains code adapted from third-party projects. This file records the licence and attribution notices for the adapted intake controls under `components/forms/intake-controls/` (and related components). Provenance details for the private upstream copies are in [docs/vendor-provenance/intake-controls.md](docs/vendor-provenance/intake-controls.md).

## MIT-licensed sources

### Bencho Rolling Counter

- Project: Bencho Rolling Counter
- Author: Bencho
- Upstream URL: https://bencho.dev/licence (licence pointer stated in the supplied source; block URL not stated)
- Licence: MIT (stated in the supplied source: "It is MIT licensed – bencho.dev/licence")
- Copyright: Copyright (c) Bencho (holder per upstream attribution; verify)
- Adapted files:
  - `components/forms/intake-controls/BenchoRollingCounter.tsx`
  - `components/forms/intake-controls/ExactSources.module.css` (`.rct*`)

```text
MIT License

Copyright (c) Bencho (holder per upstream attribution; verify)

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

### Bencho Time Scrubber

- Project: Bencho Time Scrubber
- Author: Bencho <https://bencho.dev> (`author` field in the upstream `registry.json`)
- Upstream URL: https://bencho.dev/blocks/time-scrubber (registry: https://bencho.dev/r/time-scrubber.json)
- Licence: MIT (`meta.license: "MIT"` in the upstream `registry.json`)
- Copyright: Copyright (c) Bencho <https://bencho.dev> (holder per upstream attribution; verify)
- Adapted files:
  - `components/forms/intake-controls/HeightScrubber.tsx`
  - `components/forms/intake-controls/IntakeControls.module.css` (§11)

```text
MIT License

Copyright (c) Bencho <https://bencho.dev> (holder per upstream attribution; verify)

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

### Halaska UI SegmentedControl

- Project: Halaska UI SegmentedControl (Halaska Studio)
- Author: Halaska
- Upstream URL: https://ui.halaska.com (via https://21st.dev/@halaska-studio/components/segmented-control/two-segments, id 34763)
- Licence: MIT (source header: `(c) Halaska – https://ui.halaska.com – MIT License`)
- Copyright: Copyright (c) Halaska (no year stated in the source)
- Adapted files:
  - `components/forms/intake-controls/StatusPicker.tsx`
  - `components/forms/intake-controls/ExactSources.module.css` (`.hlk*`)

```text
MIT License

Copyright (c) Halaska

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

### Beautiful UI Approval Card

- Project: Beautiful UI Approval Card (extracted from 21st.dev Approval Card by @shehryarali8709)
- Author: Shane Levine / Beautiful UI
- Upstream URL: https://beautifului.dev (via https://21st.dev/@shehryarali8709/components/approval-card, id 50086)
- Licence: MIT (source header: `Adapted from Beautiful UI (beautifului.dev), MIT License © 2026 Shane Levine.`)
- Copyright: Copyright (c) 2026 Shane Levine
- Adapted files:
  - `components/forms/intake-controls/RollingCounter.tsx`

```text
MIT License

Copyright (c) 2026 Shane Levine

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## CC0 (public domain dedication)

### Open Peeps

- Project: Open Peeps, hand-drawn illustration library
- Author: Pablo Stanley
- Upstream URL: https://www.openpeeps.com
- Licence: CC0 1.0 Universal (stated on the project page). No attribution is required; it is recorded here for provenance.
- Used in: `components/po/people/peeps.json` (the original vector parts, stored as path data) and drawn by `components/po/people/Peep.tsx`

## Attribution — licence pending verification (PO decision S97)

No licence was found for any of the sources listed below: the retrieved upstream payloads and provenance records state no licence. No licence is asserted for these sources or for the adapted code derived from them. They are kept with attribution, and their licence status is **pending verification**. Do not redistribute these adaptations externally until a licence is confirmed for each source.

| Project                   | Author                         | Upstream URL                                                                             | Adapted files                                                                                                                           | Licence found               |
| ------------------------- | ------------------------------ | ---------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- | --------------------------- |
| Input With Tags           | @chetanverma16                 | https://21st.dev/@chetanverma16/components/input-with-tags (id 346)                      | `components/forms/intake-controls/TagPreferenceInput.tsx`                                                                               | None — pending verification |
| Segmented Control         | @ddoemonn                      | https://21st.dev/@ddoemonn/components/segmented-control (id 23552)                       | `components/forms/intake-controls/PresetSegmentedControl.tsx`; `components/forms/intake-controls/ExactSources.module.css` (`.ddo*`)     | None — pending verification |
| Pricing Plan Toggle       | @emiralbayrak038               | https://21st.dev/@emiralbayrak038/components/pricing-plan-toggle (id 48108)              | `components/forms/intake-controls/BudgetPlanToggle.tsx`; `components/forms/intake-controls/IntakeControls.module.css` (§12)             | None — pending verification |
| Status Picker             | @emiralbayrak038               | https://21st.dev/@emiralbayrak038/components/status-picker (id 47857)                    | `components/forms/intake-controls/IntakeControls.module.css` (§1 `.sp*`; dead CSS remnant — `StatusPicker.tsx` is now the Halaska port) | None — pending verification |
| MultiStepForm             | Jatin Yadav (@jatin-yadav05)   | https://21st.dev/@jatin-yadav05/components/multistep-form (id 9660)                      | `components/cp/questionnaire/SectionStepper.tsx`; `components/cp/questionnaire/SectionStepper.module.css`                               | None — pending verification |
| Cards                     | @lavikatiyar                   | https://21st.dev/@lavikatiyar/components/cards (id 7840)                                 | `components/forms/intake-controls/InfoChoiceCards.tsx`                                                                                  | None — pending verification |
| Send Button               | @m.umairwaheedansari           | https://21st.dev/@m.umairwaheedansari/components/send-button (id 5976)                   | `components/forms/intake-controls/NextSendButton.tsx`                                                                                   | None — pending verification |
| Member Selector           | @osiris-balonga                | https://21st.dev/@osiris-balonga/components/member-selector (component 6721 / demo 9908) | `components/forms/intake-controls/MemberSelector.tsx`                                                                                   | None — pending verification |
| 3D Radio Group            | @ravikatiyar162                | https://21st.dev/@ravikatiyar162/components/3d-radio-group (id 5251)                     | `components/forms/intake-controls/Radio3DGroup.tsx`                                                                                     | None — pending verification |
| Glass Radio Group         | Ravi Katiyar (@ravikatiyar162) | https://21st.dev/@ravikatiyar162/components/glass-radio-group (id 5408)                  | `components/forms/intake-controls/GlassRadioGroup.tsx`; `components/forms/intake-controls/ExactSources.module.css` (`.grg*`)            | None — pending verification |
| Time Ruler                | @romanvasnev                   | https://21st.dev/@romanvasnev/components/time-ruler (id 40126)                           | `components/forms/intake-controls/TimeRuler.tsx`; `components/forms/intake-controls/IntakeControls.module.css` (§6)                     | None — pending verification |
| Rating Scale Group        | @ruixen.ui                     | https://21st.dev/@ruixen.ui/components/rating-scale-group (id 8241)                      | `components/forms/intake-controls/RatingScaleGroup.tsx`; `components/forms/intake-controls/ExactSources.module.css` (`.rsg*`)           | None — pending verification |
| Timeline Scrubber         | @sajad                         | https://21st.dev/@sajad/components/timeline-scrubber (id 46731)                          | `components/forms/intake-controls/ElasticBodyFatGallery.tsx`; `components/forms/intake-controls/IntakeControls.module.css` (§15)        | None — pending verification |
| Segmented Control         | @sarmaasis                     | https://21st.dev/@sarmaasis/components/segmented-control (id 48278)                      | `components/forms/intake-controls/SegmentedChoice.tsx`                                                                                  | None — pending verification |
| Popover                   | @sean0205                      | https://21st.dev/@sean0205/components/popover (id 4070)                                  | `components/forms/intake-controls/InfoChoiceCards.tsx` (popover half); `components/forms/intake-controls/IntakeControls.module.css`     | None — pending verification |
| Amount Slider             | @serafimcloud                  | https://21st.dev/@serafimcloud/components/amount-slider (id 22007)                       | `components/forms/intake-controls/AmountSlider.tsx`; `components/forms/intake-controls/IntakeControls.module.css` (§14)                 | None — pending verification |
| Cuisine Selector Chips    | @uniquesonu                    | https://21st.dev/@uniquesonu/components/cuisine-selector-chips (id 6940)                 | `components/forms/intake-controls/ChoiceChips.tsx`                                                                                      | None — pending verification |
| Prompt Input Dynamic Grow | @zochory                       | https://21st.dev/@zochory/components/prompt-input-dynamic-grow (id 9313)                 | `components/forms/intake-controls/DynamicGrowInput.tsx`; `components/forms/intake-controls/ExactSources.module.css` (`.zch*`)           | None — pending verification |
