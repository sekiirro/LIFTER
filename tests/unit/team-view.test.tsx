// @vitest-environment happy-dom
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { TeamView, type TeamViewData } from '../../components/team/TeamView';
import type { TeamMember } from '../../lib/team/model';

const coach = (over: Partial<TeamMember>): TeamMember => ({
  id: 'c1',
  name: 'Karim Mahmoud',
  role: 'trainer',
  assignedClients: 10,
  completedPlans: 16,
  completedFollowUps: 4,
  latePlans: 1,
  lateFollowUps: 1,
  ...over,
});

const month = (
  members: readonly TeamMember[],
): TeamViewData['periodWorkload'] => ({
  periodStart: '2026-12-01',
  periodEnd: '2026-12-31',
  planScope: 'p',
  followupScope: 'f',
  rows: members
    .filter((member) => member.role === 'trainer')
    .map((member) => ({
      trainerUserId: member.id,
      completedPlans: member.completedPlans ?? 0,
      latePlans: member.latePlans ?? 0,
      completedFollowups: member.completedFollowUps ?? 0,
      lateFollowups: member.lateFollowUps ?? 0,
    })),
});

function render(
  data: TeamViewData,
  locale: 'en' | 'ar' = 'en',
  initialPage = 0,
) {
  return renderToStaticMarkup(
    createElement(TeamView, {
      locale,
      initialPage,
      data: {
        ...data,
        periodWorkload:
          data.periodWorkload === undefined
            ? month(data.members)
            : data.periodWorkload,
      },
    }),
  );
}

describe('TeamView', () => {
  const available = { plans: 'available', followUps: 'available' } as const;

  it('lists every staff role once, read-only, with no combined totals', () => {
    const html = render({
      workspaceName: 'P9 Cairo Studio',
      workloadAvailable: true,
      sources: available,
      members: [
        coach({}),
        coach({ id: 's1', name: 'Sara', role: 'sales', assignedClients: null }),
        coach({ id: 'o1', name: 'Owner', role: 'workspace_owner' }),
      ],
    });
    expect(html.match(/data-member-id=/g)).toHaveLength(3);
    expect(html).toContain('Workspace owner');
    expect(html).toContain('Late plans');
    expect(html).toContain('Late check-ins');
    // Non-trainers read "not applicable", never zero metrics.
    expect(
      html.match(/Workload counts apply to trainers only/g),
    ).not.toBeNull();
    expect(html).not.toMatch(/invite|remove|revoke|change role/i);
    // 16 completed plans + 4 completed check-ins + 2 late is never shown as 22.
    expect(html).not.toContain('>22<');
    expect(html).toContain('aria-label="Search by name"');
    expect(html.match(/role="status"/g)).toHaveLength(1);
  });

  it('shows a failed month read as unavailable, never zero', () => {
    const html = render({
      workspaceName: null,
      workloadAvailable: true,
      sources: available,
      periodWorkload: null,
      members: [coach({})],
    });
    expect(html).toContain('Unavailable');
    expect(html).toContain('Some counts couldn’t be loaded');
    expect(html).not.toContain('Karim Mahmoud, Needs attention');
  });

  it('shows distributed zero markers and contextual copy without a baseline', () => {
    const html = render({
      workspaceName: 'P9 Cairo Studio',
      workloadAvailable: true,
      sources: available,
      members: [
        coach({
          id: 'c1',
          completedPlans: 0,
          completedFollowUps: 0,
          latePlans: 0,
          lateFollowUps: 0,
        }),
        coach({
          id: 'c2',
          name: 'Sara',
          completedPlans: 0,
          completedFollowUps: 0,
          latePlans: 0,
          lateFollowUps: 0,
        }),
      ],
    });
    const plansChart = html.match(
      /<svg[^>]*aria-label="Training plans"[^>]*>([\s\S]*?)<\/svg>/,
    )?.[1];
    const checkinsChart = html.match(
      /<svg[^>]*aria-label="Check-ins"[^>]*>([\s\S]*?)<\/svg>/,
    )?.[1];
    expect(plansChart).toBeDefined();
    expect(plansChart?.match(/<circle/g)).toHaveLength(4);
    expect(
      new Set([...plansChart!.matchAll(/cx="([^"]+)"/g)].map((m) => m[1])).size,
    ).toBe(4);
    expect(plansChart).not.toContain('<line');
    expect(checkinsChart?.match(/<circle/g)).toHaveLength(4);
    expect(html).toContain('No plans recorded this month');
    expect(html).toContain('No check-ins recorded this month');
    expect(html).not.toContain('One column pair per trainer');
  });

  it('keeps the roster when the workload reader fails', () => {
    const html = render({
      workspaceName: null,
      workloadAvailable: false,
      sources: { plans: 'error', followUps: 'error' },
      periodWorkload: null,
      members: [coach({ assignedClients: null })],
    });
    expect(html).toContain('Karim Mahmoud');
    expect(html).toContain('Unavailable');
    expect(html).not.toContain('No assigned clients');
  });

  it('renders natural Egyptian Arabic with Western digits (SOL-14)', () => {
    const html = render(
      {
        workspaceName: 'Cairo',
        workloadAvailable: true,
        sources: available,
        members: [coach({})],
      },
      'ar',
    );
    expect(html).toContain('الفريق');
    expect(html).toContain('محتاجين متابعة');
    expect(html).toMatch(/16/);
    expect(html).not.toMatch(/[٠-٩]/);
    expect(html).not.toContain('وصول فعّال');
    expect(html).not.toContain('انضموا');
  });

  it('pages eight rows at a time and honors initialPage (SOL-09)', () => {
    const members = Array.from({ length: 19 }, (_, i) =>
      coach({
        id: `c${i}`,
        name: `Coach ${String(i).padStart(2, '0')}`,
        latePlans: 0,
        lateFollowUps: 0,
      }),
    );
    const data = {
      workspaceName: null,
      workloadAvailable: true,
      sources: available,
      members,
    };
    const rows = (html: string) =>
      [...html.matchAll(/data-member-id="(c\d+)"/g)].map((match) => match[1]);
    expect(rows(render(data))).toHaveLength(8);
    expect(render(data)).toContain('1–8 of 19');
    expect(rows(render(data, 'en', 1))).toEqual(
      members.slice(8, 16).map((member) => member.id),
    );
  });
});
