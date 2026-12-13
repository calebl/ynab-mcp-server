import { describe, it, expect, beforeEach, vi, Mock } from 'vitest';
import * as ynab from 'ynab';
import * as ListScheduledTransactionsTool from '../tools/ListScheduledTransactionsTool';

vi.mock('ynab');

describe('ListScheduledTransactionsTool', () => {
  let mockApi: {
    scheduledTransactions: {
      getScheduledTransactions: Mock;
      getScheduledTransactionById: Mock;
    };
    accounts: { getAccounts: Mock };
  };

  beforeEach(() => {
    vi.clearAllMocks();

    mockApi = {
      scheduledTransactions: {
        getScheduledTransactions: vi.fn(),
        getScheduledTransactionById: vi.fn(),
      },
      // Short ids are looked up among the accounts; a real YNAB id is not.
      accounts: {
        getAccounts: vi.fn().mockResolvedValue({
          data: {
            accounts: [
              { id: 'account-1', name: 'Joint Checking', closed: false, deleted: false },
              { id: 'account-2', name: 'Visa Card', closed: false, deleted: false },
              { id: 'account-3', name: 'Old Savings', closed: true, deleted: false },
            ],
          },
        }),
      },
    };

    (ynab.API as any).mockImplementation(() => mockApi);

    process.env.YNAB_API_TOKEN = 'test-token';
    process.env.YNAB_BUDGET_ID = 'test-budget-id';
  });

  describe('execute', () => {
    const mockScheduledTransactionsData = {
      data: {
        scheduled_transactions: [
          {
            id: 'scheduled-1',
            date_first: '2024-01-01',
            date_next: '2024-02-01',
            frequency: 'monthly',
            amount: -1500000,
            memo: 'Rent payment',
            flag_color: null,
            account_id: 'account-1',
            account_name: 'Checking',
            payee_id: 'payee-1',
            payee_name: 'Landlord',
            category_id: 'cat-1',
            category_name: 'Rent',
            transfer_account_id: null,
            deleted: false,
          },
          {
            id: 'scheduled-2',
            date_first: '2024-01-15',
            date_next: '2024-02-15',
            frequency: 'everyOtherWeek',
            amount: 2500000,
            memo: 'Paycheck',
            flag_color: 'green',
            account_id: 'account-1',
            account_name: 'Checking',
            payee_id: 'payee-2',
            payee_name: 'Employer',
            category_id: 'cat-income',
            category_name: 'Income',
            transfer_account_id: null,
            deleted: false,
          },
          {
            id: 'scheduled-deleted',
            date_first: '2024-01-01',
            date_next: '2024-02-01',
            frequency: 'monthly',
            amount: -50000,
            memo: 'Deleted subscription',
            flag_color: null,
            account_id: 'account-1',
            account_name: 'Checking',
            payee_id: 'payee-3',
            payee_name: 'Old Service',
            category_id: 'cat-2',
            category_name: 'Subscriptions',
            transfer_account_id: null,
            deleted: true,
          },
        ],
      },
    };

    it('should successfully list scheduled transactions', async () => {
      mockApi.scheduledTransactions.getScheduledTransactions.mockResolvedValue(
        mockScheduledTransactionsData
      );

      const result = await ListScheduledTransactionsTool.execute(
        { budgetId: 'test-budget-id' },
        mockApi as any
      );

      expect(mockApi.scheduledTransactions.getScheduledTransactions).toHaveBeenCalledWith(
        'test-budget-id'
      );

      const response = JSON.parse(result.content[0].text);
      expect(response.count).toBe(2); // Excludes deleted
    });

    it('should filter out deleted scheduled transactions', async () => {
      mockApi.scheduledTransactions.getScheduledTransactions.mockResolvedValue(
        mockScheduledTransactionsData
      );

      const result = await ListScheduledTransactionsTool.execute(
        { budgetId: 'test-budget-id' },
        mockApi as any
      );

      const response = JSON.parse(result.content[0].text);
      const txnIds = response.scheduled_transactions.map((t: any) => t.id);
      expect(txnIds).not.toContain('scheduled-deleted');
    });

    it('should format amounts correctly', async () => {
      mockApi.scheduledTransactions.getScheduledTransactions.mockResolvedValue(
        mockScheduledTransactionsData
      );

      const result = await ListScheduledTransactionsTool.execute(
        { budgetId: 'test-budget-id' },
        mockApi as any
      );

      const response = JSON.parse(result.content[0].text);
      const rentPayment = response.scheduled_transactions.find(
        (t: any) => t.memo === 'Rent payment'
      );
      expect(rentPayment.amount).toBe(-1500);

      const paycheck = response.scheduled_transactions.find(
        (t: any) => t.memo === 'Paycheck'
      );
      expect(paycheck.amount).toBe(2500);
    });

    it('should include all transaction details', async () => {
      mockApi.scheduledTransactions.getScheduledTransactions.mockResolvedValue(
        mockScheduledTransactionsData
      );

      const result = await ListScheduledTransactionsTool.execute(
        { budgetId: 'test-budget-id' },
        mockApi as any
      );

      const response = JSON.parse(result.content[0].text);
      const rentPayment = response.scheduled_transactions.find(
        (t: any) => t.memo === 'Rent payment'
      );

      expect(rentPayment.date_first).toBe('2024-01-01');
      expect(rentPayment.date_next).toBe('2024-02-01');
      expect(rentPayment.frequency).toBe('monthly');
      expect(rentPayment.account_name).toBe('Checking');
      expect(rentPayment.payee_name).toBe('Landlord');
      expect(rentPayment.category_name).toBe('Rent');
    });

    it('should use YNAB_BUDGET_ID from env when budgetId not provided', async () => {
      mockApi.scheduledTransactions.getScheduledTransactions.mockResolvedValue(
        mockScheduledTransactionsData
      );

      await ListScheduledTransactionsTool.execute({}, mockApi as any);

      expect(mockApi.scheduledTransactions.getScheduledTransactions).toHaveBeenCalledWith(
        'test-budget-id'
      );
    });

    it('should fetch a single scheduled transaction by ID', async () => {
      mockApi.scheduledTransactions.getScheduledTransactionById.mockResolvedValue({
        data: { scheduled_transaction: mockScheduledTransactionsData.data.scheduled_transactions[0] },
      });

      const result = await ListScheduledTransactionsTool.execute(
        { budgetId: 'test-budget-id', scheduledTransactionId: 'scheduled-1' },
        mockApi as any
      );

      expect(mockApi.scheduledTransactions.getScheduledTransactionById).toHaveBeenCalledWith(
        'test-budget-id',
        'scheduled-1'
      );
      expect(mockApi.scheduledTransactions.getScheduledTransactions).not.toHaveBeenCalled();

      const response = JSON.parse(result.content[0].text);
      expect(response.count).toBe(1);
      expect(response.scheduled_transactions[0].id).toBe('scheduled-1');
      expect(response.scheduled_transactions[0].amount).toBe(-1500);
      expect(response.scheduled_transactions[0].payee_name).toBe('Landlord');
    });

    it('should return no rows when the scheduled transaction is deleted', async () => {
      mockApi.scheduledTransactions.getScheduledTransactionById.mockResolvedValue({
        data: { scheduled_transaction: mockScheduledTransactionsData.data.scheduled_transactions[2] },
      });

      const result = await ListScheduledTransactionsTool.execute(
        { budgetId: 'test-budget-id', scheduledTransactionId: 'scheduled-deleted' },
        mockApi as any
      );

      const response = JSON.parse(result.content[0].text);
      expect(response.scheduled_transactions).toEqual([]);
      expect(response.count).toBe(0);
    });

    it('should handle API error when fetching by ID', async () => {
      mockApi.scheduledTransactions.getScheduledTransactionById.mockRejectedValue(
        new Error('API Error')
      );

      const result = await ListScheduledTransactionsTool.execute(
        { budgetId: 'test-budget-id', scheduledTransactionId: 'missing' },
        mockApi as any
      );

      const response = JSON.parse(result.content[0].text);
      expect(response.success).toBe(false);
      expect(response.error).toBe('API Error');
    });

    it('should return error when no plan ID is available', async () => {
      delete process.env.YNAB_PLAN_ID;
      delete process.env.YNAB_BUDGET_ID;

      const result = await ListScheduledTransactionsTool.execute({}, mockApi as any);

      const response = JSON.parse(result.content[0].text);
      expect(response.success).toBe(false);
      expect(response.error).toContain('No plan ID provided');
    });

    it('should handle API error', async () => {
      mockApi.scheduledTransactions.getScheduledTransactions.mockRejectedValue(
        new Error('API Error')
      );

      const result = await ListScheduledTransactionsTool.execute(
        { budgetId: 'test-budget-id' },
        mockApi as any
      );

      const response = JSON.parse(result.content[0].text);
      expect(response.success).toBe(false);
      expect(response.error).toBe('API Error');
    });

    it('should handle empty scheduled transactions list', async () => {
      mockApi.scheduledTransactions.getScheduledTransactions.mockResolvedValue({
        data: { scheduled_transactions: [] },
      });

      const result = await ListScheduledTransactionsTool.execute(
        { budgetId: 'test-budget-id' },
        mockApi as any
      );

      const response = JSON.parse(result.content[0].text);
      expect(response.count).toBe(0);
      expect(response.scheduled_transactions).toHaveLength(0);
    });
  });

  describe('accountId filter', () => {
    const row = (id: string, accountId: string, deleted = false) => ({
      id,
      date_first: '2024-01-01',
      date_next: '2024-02-01',
      frequency: 'monthly',
      amount: -1000,
      memo: null,
      flag_color: null,
      account_id: accountId,
      account_name: accountId,
      payee_id: null,
      payee_name: null,
      category_id: null,
      category_name: null,
      transfer_account_id: null,
      deleted,
    });

    it('should return only the given account\'s scheduled transactions', async () => {
      mockApi.scheduledTransactions.getScheduledTransactions.mockResolvedValue({
        data: {
          scheduled_transactions: [
            row('a1', 'account-1'),
            row('a1-deleted', 'account-1', true),
            row('b1', 'account-2'),
            row('b2', 'account-2'),
          ],
        },
      });

      const result = await ListScheduledTransactionsTool.execute({ accountId: 'account-2' }, mockApi as any);

      expect(mockApi.scheduledTransactions.getScheduledTransactions).toHaveBeenCalledWith('test-budget-id');
      const response = JSON.parse(result.content[0].text);
      expect(response.scheduled_transactions.map((t: any) => t.id)).toEqual(['b1', 'b2']);
      expect(response.count).toBe(2);
    });

    it('should ignore accountId when scheduledTransactionId is given', async () => {
      mockApi.scheduledTransactions.getScheduledTransactionById.mockResolvedValue({
        data: { scheduled_transaction: row('a1', 'account-1') },
      });

      const result = await ListScheduledTransactionsTool.execute(
        { scheduledTransactionId: 'a1', accountId: 'account-2' },
        mockApi as any,
      );

      expect(mockApi.accounts.getAccounts).not.toHaveBeenCalled();

      const response = JSON.parse(result.content[0].text);
      expect(response.scheduled_transactions.map((t: any) => t.id)).toEqual(['a1']);
      expect(response.count).toBe(1);
    });

    it('should take the account by name, and say which account it matched', async () => {
      mockApi.scheduledTransactions.getScheduledTransactions.mockResolvedValue({
        data: { scheduled_transactions: [row('a1', 'account-1'), row('b1', 'account-2')] },
      });

      const result = await ListScheduledTransactionsTool.execute({ accountId: 'visa' }, mockApi as any);

      const response = JSON.parse(result.content[0].text);
      expect(response.account_match).toEqual({ input: 'visa', account: 'Visa Card' });
      expect(response.scheduled_transactions.map((t: any) => t.id)).toEqual(['b1']);
    });

    it('should not read the accounts for an id-shaped accountId', async () => {
      const uuid = '6c1e0d1a-77f2-4a8e-b0a2-3a1f5c9e0b42';
      mockApi.scheduledTransactions.getScheduledTransactions.mockResolvedValue({
        data: { scheduled_transactions: [row('u1', uuid), row('a1', 'account-1')] },
      });

      const result = await ListScheduledTransactionsTool.execute({ accountId: uuid }, mockApi as any);

      expect(mockApi.accounts.getAccounts).not.toHaveBeenCalled();
      const response = JSON.parse(result.content[0].text);
      expect(response.scheduled_transactions.map((t: any) => t.id)).toEqual(['u1']);
      expect(response).not.toHaveProperty('account_match');
    });

    it('should refuse an unknown account name, listing the accounts', async () => {
      const result = await ListScheduledTransactionsTool.execute({ accountId: 'brokerage' }, mockApi as any);

      const response = JSON.parse(result.content[0].text);
      expect(response.success).toBe(false);
      expect(response.error).toBe('No account matching "brokerage". Accounts in this plan: Joint Checking, Visa Card, Old Savings (closed).');
      expect(mockApi.scheduledTransactions.getScheduledTransactions).not.toHaveBeenCalled();
    });

    it('should have accountId in input schema', () => {
      expect(ListScheduledTransactionsTool.inputSchema).toHaveProperty('accountId');
    });
  });

  describe('tool configuration', () => {
    it('should have correct name and description', () => {
      expect(ListScheduledTransactionsTool.name).toBe('ynab_list_scheduled_transactions');
      expect(ListScheduledTransactionsTool.description).toContain('scheduled');
      expect(ListScheduledTransactionsTool.description).toContain('scheduledTransactionId');
    });

    it('should have optional budgetId in input schema', () => {
      expect(ListScheduledTransactionsTool.inputSchema).toHaveProperty('budgetId');
      expect(ListScheduledTransactionsTool.inputSchema).toHaveProperty('scheduledTransactionId');
    });
  });
});
