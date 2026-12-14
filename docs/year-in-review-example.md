# Year in review: an example on sample data

> **Sample data.** Everything below is made up: the plan, payees and amounts come from the
> sample plan of the sample-data demo, not from anyone's real budget.

This is the real reply of `ynab_year_in_review` to the question *"Give me my 2026 budget year in review"*,
asked on 2026-12-12, so 2026 is reviewed up to that day. The arguments were `{"year": 2026}`.

## What it was run on

- The server as of the change that added this tool, started over stdio by the MCP SDK's own client, in its default read-only mode.
- Its requests to the YNAB API were answered offline by the sample-data demo's mock (`scripts/demo/mock-ynab.mjs` and
  `scripts/demo/sample-plan.mjs`, in pull request #137, since replaced by the server's sample mode in `src/sample/`): a made-up plan of about 400 days with a paycheck every other
  Friday, rent, bills, subscriptions (one of which stops), groceries, coffee and dining out.
- That mock does not serve a month's categories (`GET /plans/{id}/months/{month}`), which the plan figures need. For
  this example a small wrapper served them, with made-up assignments: each category gets its typical month
  (the median of its full months, rounded up to $10), car insurance is saved for at $90 a month, and $100 a month goes
  to a "Rainy Day Fund" that is never spent. Every other figure comes from the demo's sample plan unchanged.

## The share card

The reply carries a card made only of shares and counts, with no amounts and no payee names, so it can be posted without showing what was earned or spent:

```text
My 2026 budget year so far
Kept 39% of what came in
Biggest spending: Rent 53% · Groceries 19% · Dining Out 7%
103 visits to my most-visited place
86 no-spend days
Age of money: 24 days
10 recurring charges found, 1 stopped
```

Category names do appear on it, so the card comes with one line to show beside it: *Check the category names before you post this: some people put amounts or private words in them.*

## Headline

| | |
| --- | --- |
| Period | 2026-01-01 to 2026-12-12 (346 days, year still running) |
| Income | $61,250.00 |
| Spent | $37,109.34 |
| Saved | $24,140.66 (39.41% of income) |
| Average a day | $107.25 |
| No-spend days | 86 |
| Best month | Oct 2026: saved $4,221.65 |
| Toughest month | Jun 2026: saved $1,322.19 |
| Best month against plan | Jul 2026: $281.35 under what was assigned |
| Worst month against plan | Jun 2026: $247.81 over what was assigned |
| Most visited | Corner Coffee, 103 times |
| Biggest one-off | $540.00 at Harbor Auto Insurance on 2026-06-23 |
| Recurring charges | 10 found, 1 stopped, $23,357.20 paid |
| Age of money | 24 days all year |

## Facts, as the tool words them

- You kept 39% of what came in so far: $24,141 of $61,250.
- Rent was your biggest category: $19,800, 53% of all spending.
- You paid Corner Coffee 103 times (about 2 times a week): $588 in all, $5.71 a visit.
- Your biggest one-off purchase was $540 at Harbor Auto Insurance on Jun 23 (Car Insurance).
- 10 recurring charges, such as bills and subscriptions, took $23,357 so far: 63% of the money that went out.
- Charges that stopped: PuzzleDaily (last charged Aug 5).
- 86 of 346 days had no spending at all.
- June was your biggest spending month ($3,578); July the quietest ($3,049).
- Your age of money held at 24 days.
- Groceries ended 3 of 11 months overspent, more than any other category.
- Money you set aside and never touched: Rainy Day Fund ($1,400).

## Caveats it reported

- 2026 is not over: the figures run from Jan 1 to Dec 12.
- No comparison with 2025: the plan does not cover all of 2025-01 to 2025-12.

The sample plan covers about 13 months, so there is no comparison with the year before here. On a plan with two
years of history the reply adds `compared_with_previous_year` (income and spending against the same period a year
earlier, and the categories that rose and fell most) and two or three more facts. The sample's age of money is the same
every month, which is why it "held".

## The whole reply

<details>
<summary>JSON returned by <code>ynab_year_in_review</code> (sample data)</summary>

```json
{
  "year": 2026,
  "period": {
    "since_date": "2026-01-01",
    "until_date": "2026-12-12",
    "is_partial": true,
    "days": 346,
    "months": 12
  },
  "currency": {
    "iso_code": "USD",
    "symbol": "$",
    "decimal_digits": 2,
    "note": "Amounts are in this plan's currency, in currency units (not milliunits). Never add them to another plan's."
  },
  "headline": {
    "income": 61250,
    "spent": 37109.34,
    "saved": 24140.66,
    "savings_rate_pct": 39.41,
    "refunds": 0,
    "sent_to_tracking_accounts": 0,
    "spending_transactions": 450,
    "average_daily_spend": 107.25,
    "no_spend_days": 86,
    "age_of_money": {
      "start": 24,
      "end": 24,
      "change_days": 0,
      "highest": 24
    },
    "best_month": {
      "month": "2026-10",
      "income": 7350,
      "spent": 3128.35,
      "saved": 4221.65
    },
    "toughest_month": {
      "month": "2026-06",
      "income": 4900,
      "spent": 3577.81,
      "saved": 1322.19
    },
    "biggest_spending_month": {
      "month": "2026-06",
      "income": 4900,
      "spent": 3577.81,
      "saved": 1322.19
    },
    "most_visited_payee": {
      "name": "Corner Coffee",
      "visits": 103,
      "spent": 588.49,
      "average_per_visit": 5.71
    },
    "biggest_one_off": {
      "payee": "Harbor Auto Insurance",
      "category": "Car Insurance",
      "amount": 540,
      "date": "2026-06-23"
    }
  },
  "facts": [
    {
      "id": "kept",
      "text": "You kept 39% of what came in so far: $24,141 of $61,250."
    },
    {
      "id": "top_category",
      "text": "Rent was your biggest category: $19,800, 53% of all spending."
    },
    {
      "id": "most_visited",
      "text": "You paid Corner Coffee 103 times (about 2 times a week): $588 in all, $5.71 a visit."
    },
    {
      "id": "biggest_one_off",
      "text": "Your biggest one-off purchase was $540 at Harbor Auto Insurance on Jun 23 (Car Insurance)."
    },
    {
      "id": "recurring",
      "text": "10 recurring charges, such as bills and subscriptions, took $23,357 so far: 63% of the money that went out."
    },
    {
      "id": "stopped",
      "text": "Charges that stopped: PuzzleDaily (last charged Aug 5)."
    },
    {
      "id": "no_spend_days",
      "text": "86 of 346 days had no spending at all."
    },
    {
      "id": "biggest_month",
      "text": "June was your biggest spending month ($3,578); July the quietest ($3,049)."
    },
    {
      "id": "age_of_money",
      "text": "Your age of money held at 24 days."
    },
    {
      "id": "overspent",
      "text": "Groceries ended 3 of 11 months overspent, more than any other category."
    },
    {
      "id": "untouched",
      "text": "Money you set aside and never touched: Rainy Day Fund ($1,400)."
    }
  ],
  "share_card": {
    "note": "Shares and counts only, no amounts and no payee names, so it can be posted without showing what you earn or spend.",
    "check_before_sharing": "Check the category names before you post this: some people put amounts or private words in them.",
    "lines": [
      "My 2026 budget year so far",
      "Kept 39% of what came in",
      "Biggest spending: Rent 53% · Groceries 19% · Dining Out 7%",
      "103 visits to my most-visited place",
      "86 no-spend days",
      "Age of money: 24 days",
      "10 recurring charges found, 1 stopped"
    ]
  },
  "top_categories": [
    {
      "name": "Rent",
      "group": "Bills",
      "spent": 19800,
      "share_pct": 53.36,
      "per_month": 1741.8
    },
    {
      "name": "Groceries",
      "group": "Everyday",
      "spent": 7111.94,
      "share_pct": 19.16,
      "per_month": 625.63
    },
    {
      "name": "Dining Out",
      "group": "Everyday",
      "spent": 2526.65,
      "share_pct": 6.81,
      "per_month": 222.27
    },
    {
      "name": "Shopping",
      "group": "Fun",
      "spent": 1892.63,
      "share_pct": 5.1,
      "per_month": 166.49
    },
    {
      "name": "Utilities",
      "group": "Bills",
      "spent": 1866.11,
      "share_pct": 5.03,
      "per_month": 164.16
    }
  ],
  "top_payees": [
    {
      "name": "Maple Street Apartments",
      "spent": 19800,
      "visits": 12,
      "recurring": true
    },
    {
      "name": "Fresh Market",
      "spent": 6228.24,
      "visits": 49,
      "recurring": false
    },
    {
      "name": "Online Marketplace",
      "spent": 1892.63,
      "visits": 36,
      "recurring": false
    },
    {
      "name": "QuickFuel",
      "spent": 1617.67,
      "visits": 34,
      "recurring": false
    },
    {
      "name": "City Power & Light",
      "spent": 1146.11,
      "visits": 12,
      "recurring": true
    }
  ],
  "months": [
    {
      "month": "2026-01",
      "income": 4900,
      "spent": 3080.77,
      "saved": 1819.23,
      "assigned": 3330,
      "overspent_categories": 0,
      "age_of_money": 24,
      "complete": true
    },
    {
      "month": "2026-02",
      "income": 4900,
      "spent": 3051.89,
      "saved": 1848.11,
      "assigned": 3330,
      "overspent_categories": 0,
      "age_of_money": 24,
      "complete": true
    },
    {
      "month": "2026-03",
      "income": 4900,
      "spent": 3141.63,
      "saved": 1758.37,
      "assigned": 3330,
      "overspent_categories": 1,
      "age_of_money": 24,
      "complete": true
    },
    {
      "month": "2026-04",
      "income": 4900,
      "spent": 3055.6,
      "saved": 1844.4,
      "assigned": 3330,
      "overspent_categories": 0,
      "age_of_money": 24,
      "complete": true
    },
    {
      "month": "2026-05",
      "income": 7350,
      "spent": 3180.56,
      "saved": 4169.44,
      "assigned": 3330,
      "overspent_categories": 0,
      "age_of_money": 24,
      "complete": true
    },
    {
      "month": "2026-06",
      "income": 4900,
      "spent": 3577.81,
      "saved": 1322.19,
      "assigned": 3330,
      "overspent_categories": 0,
      "age_of_money": 24,
      "complete": true
    },
    {
      "month": "2026-07",
      "income": 4900,
      "spent": 3048.65,
      "saved": 1851.35,
      "assigned": 3330,
      "overspent_categories": 0,
      "age_of_money": 24,
      "complete": true
    },
    {
      "month": "2026-08",
      "income": 4900,
      "spent": 3235.11,
      "saved": 1664.89,
      "assigned": 3330,
      "overspent_categories": 1,
      "age_of_money": 24,
      "complete": true
    },
    {
      "month": "2026-09",
      "income": 4900,
      "spent": 3101.96,
      "saved": 1798.04,
      "assigned": 3330,
      "overspent_categories": 0,
      "age_of_money": 24,
      "complete": true
    },
    {
      "month": "2026-10",
      "income": 7350,
      "spent": 3128.35,
      "saved": 4221.65,
      "assigned": 3330,
      "overspent_categories": 1,
      "age_of_money": 24,
      "complete": true
    },
    {
      "month": "2026-11",
      "income": 4900,
      "spent": 3251.74,
      "saved": 1648.26,
      "assigned": 3330,
      "overspent_categories": 0,
      "age_of_money": 24,
      "complete": true
    },
    {
      "month": "2026-12",
      "income": 2450,
      "spent": 2255.27,
      "saved": 194.73,
      "assigned": 3330,
      "overspent_categories": null,
      "age_of_money": 24,
      "complete": false
    }
  ],
  "recurring": {
    "count": 10,
    "paid": 23357.2,
    "share_of_outflows_pct": 62.94,
    "annual_cost_active": 23388,
    "top": [
      {
        "payee": "Maple Street Apartments",
        "category": "Rent",
        "cadence": "monthly",
        "latest_amount": 1650,
        "paid": 19800,
        "charges": 12,
        "stopped": false
      },
      {
        "payee": "City Power & Light",
        "category": "Utilities",
        "cadence": "monthly",
        "latest_amount": 93.53,
        "paid": 1146.11,
        "charges": 12,
        "stopped": false
      },
      {
        "payee": "Lakeside Internet",
        "category": "Utilities",
        "cadence": "monthly",
        "latest_amount": 60,
        "paid": 720,
        "charges": 12,
        "stopped": false
      },
      {
        "payee": "Bluecell Mobile",
        "category": "Phone",
        "cadence": "monthly",
        "latest_amount": 65,
        "paid": 715,
        "charges": 11,
        "stopped": false
      },
      {
        "payee": "FitLife Gym",
        "category": "Fitness",
        "cadence": "monthly",
        "latest_amount": 39,
        "paid": 468,
        "charges": 12,
        "stopped": false
      }
    ],
    "stopped": [
      {
        "payee": "PuzzleDaily",
        "last_date": "2026-08-05"
      }
    ]
  },
  "plan": {
    "assigned": 39960,
    "spent": 37109.34,
    "variance": 2850.66,
    "months_with_overspending": 3,
    "complete_months": 11,
    "best_month_against_plan": {
      "month": "2026-07",
      "assigned": 3330,
      "spent": 3048.65,
      "variance": 281.35
    },
    "worst_month_against_plan": {
      "month": "2026-06",
      "assigned": 3330,
      "spent": 3577.81,
      "variance": -247.81
    },
    "most_often_overspent": [
      {
        "name": "Groceries",
        "group": "Everyday",
        "months": 3
      }
    ],
    "untouched": [
      {
        "name": "Rainy Day Fund",
        "group": "Savings",
        "assigned": 1200,
        "balance": 1400
      }
    ]
  },
  "compared_with_previous_year": null,
  "caveats": [
    "2026 is not over: the figures run from Jan 1 to Dec 12.",
    "No comparison with 2025: the plan does not cover all of 2025-01 to 2025-12."
  ],
  "how_counted": [
    "Spending is money out of budget accounts in any category, less refunds into the same category. Income is money into Ready to Assign. Saved is income minus spending.",
    "Transfers between budget accounts, credit card payments included, are neither; money sent to a tracking account (such as a mortgage) is spending. Tracking accounts, starting balances and balance adjustments are left out. Splits count by their parts.",
    "Plan figures are YNAB's month-end numbers per category, without credit card payment and internal categories; a category is overspent when a month ended below zero.",
    "Recurring charges are a heuristic: a payee's similar amounts at a regular spacing, found over this year and the two before."
  ]
}
```

</details>

---

This project is not affiliated with or endorsed by YNAB. YNAB and You Need A Budget are trademarks of YNAB.
