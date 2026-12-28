/** A stretch of time the way an Egyptian coach says it: "ساعة ونص", "7 ساعات وربع". One wording for the control and the replies. */
export function arabicDuration(minutes: number, minuteWord: 'د' | 'دقيقة') {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h === 0) return `${m} ${minuteWord}`;
  const hours =
    h === 1
      ? 'ساعة'
      : h === 2
        ? 'ساعتين'
        : `${h} ${h <= 10 ? 'ساعات' : 'ساعة'}`;
  if (m === 0) return hours;
  if (m === 30) return `${hours} ونص`;
  if (m === 15) return `${hours} وربع`;
  return `${hours} و${m} ${minuteWord}`;
}

/** Minutes as the client reads them: on the ruler, on its quick answers and in the answer history. */
export function durationText(minutes: number, locale: 'ar' | 'en'): string {
  if (locale === 'ar') return arabicDuration(minutes, 'دقيقة');
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return h === 0 ? `${m}m` : m === 0 ? `${h}h` : `${h}h ${m}m`;
}
