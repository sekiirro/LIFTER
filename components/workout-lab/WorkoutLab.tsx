'use client';

/* The Exercise Lab on a client's real plans, or on a template of the workspace. The showcase draws the same lab on sample ones. */
import { ExerciseLab } from './Lab';
import type { LiveInit } from './real';
import type { TemplateInit } from './real-template';
import type { Locale } from './store';
import './lab.css';

export function WorkoutLab({
  locale,
  home,
  init,
}: {
  locale: Locale;
  home: string;
  init: LiveInit | TemplateInit;
}) {
  return <ExerciseLab locale={locale} home={home} live={init} />;
}
