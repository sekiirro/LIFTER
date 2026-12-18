import { describe, expect, it } from 'vitest';
import {
  parseTeamQuery,
  stepsFor,
  staffProvisionErrorCopyKey,
  teamHref,
  toMinor,
  validateStep,
  type CreateStaffDraft,
} from '../../../lib/platform-owner/team';

const draft = (over: Partial<CreateStaffDraft> = {}): CreateStaffDraft => ({
  name: 'Mona Adel',
  email: 'mona@example.test',
  role: 'trainer',
  workspaces: [{ id: 'w1', name: 'Nile' }],
  salary: { amount: '12000', market: 'Egypt', currency: 'EGP' },
  ...over,
});

describe('platform people model', () => {
  it('parses role, workspace, page and rejects junk', () => {
    expect(parseTeamQuery({ role: 'sales', page: '3' })).toMatchObject({
      role: 'sales',
      page: 3,
      workspace: null,
    });
    expect(
      parseTeamQuery({
        role: 'platform_owner',
        page: '-1',
        workspace: 'x;drop',
      }),
    ).toMatchObject({ role: 'all', page: 1, workspace: null });
    const id = '8c7b63e6-5cba-4948-b55e-cb76174b2f27';
    expect(parseTeamQuery({ workspace: [id] }).workspace).toBe(id);
  });

  it('builds hrefs without defaults', () => {
    const q = parseTeamQuery({});
    expect(teamHref('/team', q, {})).toBe('/team');
    expect(teamHref('/team', q, { role: 'trainer', page: 2 })).toBe(
      '/team?role=trainer&page=2',
    );
  });

  it('skips the pay step for workspace owners only', () => {
    expect(stepsFor('workspace_owner')).toEqual([
      'person',
      'workspaces',
      'review',
    ]);
    expect(stepsFor('trainer')).toContain('pay');
    expect(stepsFor(null)).toContain('pay');
  });

  it('validates each step', () => {
    expect(
      validateStep('person', draft({ name: ' ', email: 'nope', role: null })),
    ).toEqual({ name: 'required', email: 'invalid', role: 'required' });
    expect(validateStep('workspaces', draft({ workspaces: [] }))).toEqual({
      workspaces: 'required',
    });
    expect(
      validateStep(
        'pay',
        draft({ salary: { amount: '0', market: 'Egypt', currency: 'EGP' } }),
      ),
    ).toEqual({ amount: 'invalid' });
    expect(
      validateStep(
        'pay',
        draft({ salary: { amount: '100', market: 'Egypt', currency: 'USD' } }),
      ),
    ).toEqual({ amount: 'invalid' });
    expect(
      validateStep(
        'pay',
        draft({
          salary: { amount: '100.5', market: 'International', currency: 'USD' },
        }),
      ),
    ).toEqual({});
    expect(
      validateStep(
        'review',
        draft({
          role: 'workspace_owner',
          salary: { amount: '', market: 'Egypt', currency: 'EGP' },
        }),
      ),
    ).toEqual({});
    expect(validateStep('review', draft())).toEqual({});
  });

  it('converts major to minor units exactly', () => {
    expect(toMinor('12000')).toBe('1200000');
    expect(toMinor('0.1')).toBe('10');
    expect(toMinor('19.99')).toBe('1999');
  });

  it('maps provisioning error codes to stable localized copy keys', () => {
    expect(staffProvisionErrorCopyKey('email_taken')).toBe('csErrEmailTaken');
    expect(staffProvisionErrorCopyKey('limit_reached')).toBe(
      'csErrLimitReached',
    );
    expect(staffProvisionErrorCopyKey('not_permitted')).toBe(
      'csErrNotPermitted',
    );
    expect(staffProvisionErrorCopyKey('unavailable')).toBe('csErrUnavailable');
  });
});
