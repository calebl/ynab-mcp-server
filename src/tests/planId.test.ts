import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { isPlanIdPlaceholder, resolvePlanId } from '../tools/planId';

describe('resolvePlanId', () => {
  const saved = { plan: process.env.YNAB_PLAN_ID, budget: process.env.YNAB_BUDGET_ID };

  beforeEach(() => {
    delete process.env.YNAB_PLAN_ID;
    delete process.env.YNAB_BUDGET_ID;
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    vi.restoreAllMocks();
    if (saved.plan === undefined) delete process.env.YNAB_PLAN_ID; else process.env.YNAB_PLAN_ID = saved.plan;
    if (saved.budget === undefined) delete process.env.YNAB_BUDGET_ID; else process.env.YNAB_BUDGET_ID = saved.budget;
  });

  it('prefers planId, then budgetId, then the configured default', () => {
    process.env.YNAB_PLAN_ID = 'configured';
    expect(resolvePlanId({ planId: 'p', budgetId: 'b' })).toBe('p');
    expect(resolvePlanId({ budgetId: 'b' })).toBe('b');
    expect(resolvePlanId({})).toBe('configured');
  });

  it.each(['YNAB_PLAN_ID', 'ynab_plan_id', '$YNAB_PLAN_ID', '${YNAB_PLAN_ID}', '<YNAB_PLAN_ID>', ' "YNAB_PLAN_ID" ', 'YNAB_BUDGET_ID'])(
    'reads the setting name %j as the configured default plan',
    (placeholder) => {
      process.env.YNAB_PLAN_ID = 'configured';
      expect(resolvePlanId({ planId: placeholder })).toBe('configured');
      expect(resolvePlanId({ budgetId: placeholder })).toBe('configured');
    }
  );

  it('lets a real budgetId win over a placeholder planId', () => {
    expect(resolvePlanId({ planId: 'YNAB_PLAN_ID', budgetId: 'real' })).toBe('real');
    process.env.YNAB_PLAN_ID = 'configured';
    expect(resolvePlanId({ planId: 'YNAB_PLAN_ID', budgetId: 'real' })).toBe('real');
  });

  it('falls back to the legacy YNAB_BUDGET_ID setting for a placeholder too', () => {
    process.env.YNAB_BUDGET_ID = 'legacy';
    expect(resolvePlanId({ planId: 'YNAB_PLAN_ID' })).toBe('legacy');
  });

  it('refuses a placeholder with a clear message when no default plan is configured', () => {
    expect(() => resolvePlanId({ planId: 'YNAB_PLAN_ID' })).toThrow(
      'planId "YNAB_PLAN_ID" is the name of a setting, not a plan id, and YNAB_PLAN_ID is not set. Call ynab_list_plans and pass one of its ids as planId.'
    );
  });

  it('leaves real ids, and YNAB\'s own "last-used" and "default", alone', () => {
    process.env.YNAB_PLAN_ID = 'configured';
    for (const id of ['0f7d1a52-3b9e-4c55-9a43-6a2be0f1c001', 'last-used', 'default', 'MY_YNAB_PLAN_ID_2']) {
      expect(isPlanIdPlaceholder(id)).toBe(false);
      expect(resolvePlanId({ planId: id })).toBe(id);
    }
  });

  it('still asks for a plan when none is given or configured', () => {
    expect(() => resolvePlanId({})).toThrow('No plan ID provided');
  });
});
