import { describe, it, expect, vi } from 'vitest';
import { looksLikeAccountId, resolveAccountFilter, resolveAccountRef, resolveAccountRefs } from '../tools/accountRefs';

const UUID = '0f7d1a52-3b9e-4c55-9a43-6a2be0f1c001';

const ACCOUNTS = [
  { id: UUID, name: 'Ally Checking', closed: false, deleted: false },
  { id: 'b', name: 'Chase Checking', closed: false, deleted: false },
  { id: 'c', name: 'Savings', closed: false, deleted: false },
  { id: 'd', name: 'Old Savings', closed: true, deleted: false },
  { id: 'e', name: 'Brokerage', closed: true, deleted: false },
  { id: 'f', name: 'Gone', closed: false, deleted: true },
];

describe('resolveAccountRef', () => {
  it('matches an id exactly, ignoring case and spaces', () => {
    expect(resolveAccountRef(` ${UUID.toUpperCase()} `, ACCOUNTS)).toMatchObject({ account: { name: 'Ally Checking' }, by: 'id' });
    expect(resolveAccountRef('c', ACCOUNTS)).toMatchObject({ account: { name: 'Savings' }, by: 'id' });
  });

  it('matches a name with the same matcher as the write tools', () => {
    expect(resolveAccountRef('ally', ACCOUNTS)).toMatchObject({ account: { id: UUID }, by: 'name' });
    expect(resolveAccountRef('  SAVINGS ', ACCOUNTS)).toMatchObject({ account: { id: 'c' }, by: 'name' });
  });

  it('takes the best match, preferring an open account over a closed one only when they match equally', () => {
    expect(resolveAccountRef('savings', ACCOUNTS).account.id).toBe('c');
    expect(resolveAccountRef('brokerage', ACCOUNTS).account.id).toBe('e');
    // An exact closed name beats a looser open match.
    expect(resolveAccountRef('old savings', ACCOUNTS).account.id).toBe('d');
    // Equal matches: the open account wins rather than a tie.
    const withClosedTwin = [...ACCOUNTS, { id: 'g', name: 'Ally Savings', closed: true, deleted: false }];
    expect(resolveAccountRef('ally', withClosedTwin).account.id).toBe(UUID);
    // Two closed accounts that match equally are still a tie.
    expect(() => resolveAccountRef('old', [...ACCOUNTS, { id: 'h', name: 'Old Card', closed: true, deleted: false }])).toThrow(/ambiguous/);
  });

  it('never matches a deleted account, by id or by name', () => {
    expect(() => resolveAccountRef('f', ACCOUNTS)).toThrow('No account matching "f"');
    expect(() => resolveAccountRef('gone', ACCOUNTS)).toThrow('No account matching "gone"');
  });

  it('refuses a tie, naming the candidates', () => {
    expect(() => resolveAccountRef('checking', ACCOUNTS)).toThrow(
      '"checking" is ambiguous - it matches several accounts equally well: Ally Checking, Chase Checking. Pass the account\'s full name or its id.'
    );
  });

  it('refuses an unknown name, listing every account that is not deleted', () => {
    expect(() => resolveAccountRef('visa', ACCOUNTS)).toThrow(
      'No account matching "visa". Accounts in this plan: Ally Checking, Chase Checking, Savings, Old Savings (closed), Brokerage (closed).'
    );
  });

  it('never reads an unknown id-shaped value as a name', () => {
    expect(() => resolveAccountRef('11111111-2222-4333-8444-555555555555', ACCOUNTS)).toThrow(/^Unknown account id: 11111111-/);
  });

  it('refuses an empty value', () => {
    expect(() => resolveAccountRef('   ', ACCOUNTS)).toThrow('An account was given as an empty string');
  });
});

describe('resolveAccountRefs', () => {
  it('resolves a mix of ids and names', () => {
    expect(resolveAccountRefs(['c', 'chase'], ACCOUNTS).map((ref) => [ref.account.id, ref.by])).toEqual([['c', 'id'], ['b', 'name']]);
  });

  it('reports every value that fails in one error', () => {
    expect(() => resolveAccountRefs(['visa', 'c', 'checking'], ACCOUNTS)).toThrow(/No account matching "visa".* "checking" is ambiguous/);
  });
});

describe('resolveAccountFilter', () => {
  const api = () => ({ accounts: { getAccounts: vi.fn().mockResolvedValue({ data: { accounts: ACCOUNTS } }) } });

  it('passes an id-shaped value through without reading the accounts', async () => {
    const mock = api();
    expect(await resolveAccountFilter(UUID, 'plan', mock as any)).toEqual({ id: UUID });
    expect(await resolveAccountFilter(` ${UUID.toUpperCase()} `, 'plan', mock as any)).toEqual({ id: UUID });
    expect(mock.accounts.getAccounts).not.toHaveBeenCalled();
  });

  it('reads the accounts once for a name, and returns the matched name', async () => {
    const mock = api();
    expect(await resolveAccountFilter('chase', 'plan', mock as any)).toEqual({ id: 'b', matchedName: 'Chase Checking' });
    expect(mock.accounts.getAccounts).toHaveBeenCalledWith('plan');
  });

  it('returns no matched name when a short value is an exact id', async () => {
    expect(await resolveAccountFilter('c', 'plan', api() as any)).toEqual({ id: 'c' });
  });

  it('knows a UUID when it sees one', () => {
    expect(looksLikeAccountId(UUID)).toBe(true);
    expect(looksLikeAccountId('checking')).toBe(false);
  });
});

describe('resolveAccountRef exact names', () => {
  it('takes an exact name, ignoring case, before any looser match', () => {
    const accounts = [
      { id: 'a', name: 'Savings', closed: false, deleted: false },
      { id: 'b', name: '💰 Savings', closed: false, deleted: false },
      { id: 'c', name: 'Сбербанк', closed: false, deleted: false },
    ];
    expect(resolveAccountRef('Savings', accounts).account.id).toBe('a');
    expect(resolveAccountRef('💰 savings', accounts).account.id).toBe('b');
    expect(resolveAccountRef('Сбербанк', accounts).account.id).toBe('c');
  });

  it('still prefers an open account when an exact name is shared with a closed one', () => {
    const accounts = [
      { id: 'a', name: 'Checking', closed: true, deleted: false },
      { id: 'b', name: 'checking', closed: false, deleted: false },
    ];
    expect(resolveAccountRef('CHECKING', accounts).account.id).toBe('b');
  });
});
