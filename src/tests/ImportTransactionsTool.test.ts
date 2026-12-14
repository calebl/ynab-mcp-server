import { describe, it, expect, beforeEach, vi } from 'vitest';
import * as ImportTransactionsTool from '../tools/ImportTransactionsTool';

describe('ImportTransactionsTool (deprecated)', () => {
  const importTransactions = vi.fn();
  const mockApi = { transactions: { importTransactions } };

  beforeEach(() => {
    vi.clearAllMocks();
    process.env.YNAB_BUDGET_ID = 'test-budget-id';
  });

  describe('execute', () => {
    it('makes no request to YNAB and says nothing was imported', async () => {
      const result = await ImportTransactionsTool.execute(
        { budgetId: 'test-budget-id' },
        mockApi as any
      );

      expect(importTransactions).not.toHaveBeenCalled();
      const response = JSON.parse(result.content[0].text);
      expect(response).toEqual({
        success: true,
        deprecated: true,
        imported_count: 0,
        transaction_ids: [],
        message: ImportTransactionsTool.DEPRECATION_MESSAGE,
      });
      expect(response.message).toMatch(/^Nothing was imported\./);
      expect(response.message).toContain('imports transactions on linked accounts by itself');
      expect(response.message).toContain('ynab_get_transactions');
    });

    it('answers the same with no plan ID at all', async () => {
      delete process.env.YNAB_PLAN_ID;
      delete process.env.YNAB_BUDGET_ID;

      const result = await ImportTransactionsTool.execute({}, mockApi as any);

      expect(importTransactions).not.toHaveBeenCalled();
      const response = JSON.parse(result.content[0].text);
      expect(response.deprecated).toBe(true);
      expect(response.imported_count).toBe(0);
    });
  });

  describe('tool configuration', () => {
    it('keeps its name and says it is deprecated and imports nothing', () => {
      expect(ImportTransactionsTool.name).toBe('ynab_import_transactions');
      expect(ImportTransactionsTool.description).toMatch(/^Deprecated: imports nothing/);
      expect(ImportTransactionsTool.description).toContain('linked accounts by itself');
      expect(ImportTransactionsTool.description).not.toMatch(/equivalent to clicking/i);
    });

    it('still accepts planId and budgetId so existing calls work', () => {
      expect(ImportTransactionsTool.inputSchema).toHaveProperty('planId');
      expect(ImportTransactionsTool.inputSchema).toHaveProperty('budgetId');
    });
  });
});
