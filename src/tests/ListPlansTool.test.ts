import { describe, it, expect, beforeEach, vi, Mock } from 'vitest';
import * as ynab from 'ynab';
import * as ListPlansTool from '../tools/ListPlansTool';

vi.mock('ynab');

describe('ListPlansTool', () => {
  let mockApi: {
    plans: {
      getPlans: Mock;
    };
  };

  beforeEach(() => {
    vi.clearAllMocks();

    mockApi = {
      plans: {
        getPlans: vi.fn(),
      },
    };

    (ynab.API as any).mockImplementation(() => mockApi);

    process.env.YNAB_API_TOKEN = 'test-token';
  });

  describe('execute', () => {
    const mockBudgetsData = [
      {
        id: 'budget-1',
        name: 'My Personal Budget',
        last_modified_on: '2023-01-01T00:00:00Z',
        first_month: '2023-01-01',
        last_month: '2023-12-01',
        date_format: {
          format: 'MM/DD/YYYY',
        },
        currency_format: {
          iso_code: 'USD',
          example_format: '123,456.78',
          decimal_digits: 2,
          decimal_separator: '.',
          symbol_first: true,
          group_separator: ',',
          currency_symbol: '$',
          display_symbol: true,
        },
      },
      {
        id: 'budget-2',
        name: 'Family Budget',
        last_modified_on: '2023-01-02T00:00:00Z',
        first_month: '2023-01-01',
        last_month: '2023-12-01',
        date_format: {
          format: 'DD/MM/YYYY',
        },
        currency_format: {
          iso_code: 'EUR',
          example_format: '123.456,78',
          decimal_digits: 2,
          decimal_separator: ',',
          symbol_first: false,
          group_separator: '.',
          currency_symbol: '€',
          display_symbol: true,
        },
      },
      {
        id: 'budget-3',
        name: 'Business Budget',
        last_modified_on: '2023-01-03T00:00:00Z',
        first_month: '2023-01-01',
        last_month: '2023-12-01',
        date_format: {
          format: 'YYYY-MM-DD',
        },
        currency_format: {
          iso_code: 'GBP',
          example_format: '£123,456.78',
          decimal_digits: 2,
          decimal_separator: '.',
          symbol_first: true,
          group_separator: ',',
          currency_symbol: '£',
          display_symbol: true,
        },
      },
    ];

    it('should successfully list all budgets', async () => {
      mockApi.plans.getPlans.mockResolvedValue({
        data: { plans: mockBudgetsData },
      });

      const result = await ListPlansTool.execute({}, mockApi as any);

      expect(mockApi.plans.getPlans).toHaveBeenCalledWith();

      const expectedResult = {
        content: [{
          type: "text",
          text: JSON.stringify([
            ...mockBudgetsData,
          ], null, 2)
        }]
      };

      expect(result).toEqual(expectedResult);
    });

    it('should handle empty budget list', async () => {
      mockApi.plans.getPlans.mockResolvedValue({
        data: { plans: [] },
      });

      const result = await ListPlansTool.execute({}, mockApi as any);

      expect(mockApi.plans.getPlans).toHaveBeenCalledWith();

      const expectedResult = {
        content: [{
          type: "text",
          text: JSON.stringify([], null, 2)
        }]
      };

      expect(result).toEqual(expectedResult);
    });

    it('should handle single budget', async () => {
      const singleBudget = [mockBudgetsData[0]];

      mockApi.plans.getPlans.mockResolvedValue({
        data: { plans: singleBudget },
      });

      const result = await ListPlansTool.execute({}, mockApi as any);

      const expectedResult = {
        content: [{
          type: "text",
          text: JSON.stringify([
            mockBudgetsData[0],
          ], null, 2)
        }]
      };

      expect(result).toEqual(expectedResult);
    });

    it('should omit metadata that YNAB leaves out or returns as null', async () => {
      mockApi.plans.getPlans.mockResolvedValue({
        data: {
          plans: [
            { id: 'bare', name: 'Bare', accounts: [{ id: 'a1', name: 'Checking' }], extra: 'x' },
            { id: 'partial', name: 'Partial', first_month: '2023-01-01', last_month: null },
            { id: 'nulls', name: 'Nulls', date_format: null, currency_format: null, first_month: null, last_month: null, last_modified_on: null },
          ],
        },
      });

      const result = await ListPlansTool.execute({}, mockApi as any);

      expect(JSON.parse(result.content[0].text)).toEqual([
        { id: 'bare', name: 'Bare' },
        { id: 'partial', name: 'Partial', first_month: '2023-01-01' },
        { id: 'nulls', name: 'Nulls' },
      ]);
    });

    it('should return error message when YNAB API token is not set', async () => {
      delete process.env.YNAB_API_TOKEN;

      const result = await ListPlansTool.execute({}, mockApi as any);

      expect(result.isError).toBe(true);
      expect(JSON.parse(result.content[0].text)).toEqual({
        success: false,
        error: "YNAB API Token is not set",
      });
      expect(mockApi.plans.getPlans).not.toHaveBeenCalled();
    });

    it('should return error message when YNAB API token is empty string', async () => {
      process.env.YNAB_API_TOKEN = '';

      const result = await ListPlansTool.execute({}, mockApi as any);

      expect(result.isError).toBe(true);
      expect(JSON.parse(result.content[0].text)).toEqual({
        success: false,
        error: "YNAB API Token is not set",
      });
      expect(mockApi.plans.getPlans).not.toHaveBeenCalled();
    });

    it('should handle API error', async () => {
      const apiError = new Error('API Error: Unauthorized');
      mockApi.plans.getPlans.mockRejectedValue(apiError);

      const result = await ListPlansTool.execute({}, mockApi as any);

      const response = JSON.parse(result.content[0].text);
      expect(response.success).toBe(false);
      expect(response.error).toContain('API Error: Unauthorized');
    });

    it('should handle budgets with special characters in names', async () => {
      const specialBudgets = [
        {
          id: 'budget-special-1',
          name: 'Budget with "Quotes" & Symbols!',
          last_modified_on: '2023-01-01T00:00:00Z',
          first_month: '2023-01-01',
          last_month: '2023-12-01',
          date_format: { format: 'MM/DD/YYYY' },
          currency_format: {
            iso_code: 'USD',
            example_format: '123,456.78',
            decimal_digits: 2,
            decimal_separator: '.',
            symbol_first: true,
            group_separator: ',',
            currency_symbol: '$',
            display_symbol: true,
          },
        },
        {
          id: 'budget-special-2',
          name: 'émojis 🎯 & ünîcødé',
          last_modified_on: '2023-01-02T00:00:00Z',
          first_month: '2023-01-01',
          last_month: '2023-12-01',
          date_format: { format: 'DD/MM/YYYY' },
          currency_format: {
            iso_code: 'EUR',
            example_format: '123.456,78',
            decimal_digits: 2,
            decimal_separator: ',',
            symbol_first: false,
            group_separator: '.',
            currency_symbol: '€',
            display_symbol: true,
          },
        },
      ];

      mockApi.plans.getPlans.mockResolvedValue({
        data: { plans: specialBudgets },
      });

      const result = await ListPlansTool.execute({}, mockApi as any);

      const expectedResult = {
        content: [{
          type: "text",
          text: JSON.stringify([
            ...specialBudgets,
          ], null, 2)
        }]
      };

      expect(result).toEqual(expectedResult);
    });
  });

  describe('tool configuration', () => {
    it('should have correct name and description', () => {
      expect(ListPlansTool.name).toBe('ynab_list_plans');
      expect(ListPlansTool.description).toContain('Lists every YNAB plan');
      expect(ListPlansTool.description).toContain('planId');
      expect(ListPlansTool.description).toContain('YNAB_READ_ONLY=false');
    });

    it('does not offer importing among the write tools, since YNAB deprecated its import call', () => {
      expect(ListPlansTool.description).toContain('create, edit and delete transactions');
      expect(ListPlansTool.description).not.toMatch(/\bimport/i);
    });

    it('should have empty input schema', () => {
      expect(ListPlansTool.inputSchema).toEqual({});
    });
  });
});