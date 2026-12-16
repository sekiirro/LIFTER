# DELTA-P09 deepraj21__glass-date-picker (C27)

P09 places the existing direct vendor port `components/client-record/RecordDatePicker.tsx` (from `components/vendor/deepraj21__glass-date-picker/commit-a/upstream/src/components/ui/glass-date-picker.tsx`, glass removed) in both payment recording date fields:

- `components/registration-approval/ApprovalReview.tsx` (initial payment recording date on full-page approve/reconsider)
- `components/registration-approval/PaymentHistory.tsx` (later-installment recording date)

Additional P09 deltas over `DELTA-P05.md`:

| property                   | upstream / P05                   | LIFTER P09                                                                                                        | reason                                                                                                                         |
| -------------------------- | -------------------------------- | ----------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| trigger attributes         | `aria-label`, `data-c27-trigger` | added optional `id`, `aria-describedby`, `aria-invalid`, `autoFocus`, `className`, `triggerRef`                   | form label association, inline validation error linkage, and focus restoration on missing-date submit (P09-04, P09-13, G-A11Y) |
| max date & timezone        | arbitrary date                   | `max={cairoTodayDate()}` (Africa/Cairo local date), emits canonical `YYYY-MM-DD` ISO string                       | F12 FR-013 historical dates allowed, future dates rejected (P09-04)                                                            |
| placeholder & localization | EN/AR                            | EN `"Select payment date"`, AR `"اختار تاريخ الدفع"`, Western digits via `ar-EG-u-nu-latn`, no Latin `mm/dd/yyyy` | BIZ-01/BIZ-02 (P09-04)                                                                                                         |
