# Database changes after the first schema

`schema.sql` is the starting point. The files here were applied on top of it, in order, to the live
database. To rebuild the database from nothing, run `schema.sql`, then each file here in number order.

| File | What it does |
| --- | --- |
| 001_business_logo.sql | Adds the business logo column |
| 002_staff_roles.sql | Owner, manager and staff roles, permissions, invite codes |
| 003_cost_protection.sql | Moves cost prices into tables only permitted people can read |
| 004_price_log.sql | Records every selling-price change |
| 005_add_member_by_email.sql | Adds people by email; they join once their email is confirmed |
| 006_business_branding.sql | Brand colour and receipt style for each business |
| 007_notes.sql | Notes from staff and managers to the owner or manager, with who may write to whom |
| 008_schedule.sql | The shared Schedule (owner and managers add, everyone sees) and the tables behind phone alerts |
| 009_alerts.sql | Which alerts each person wants (notes, replies, cancelled sales, schedule) and a log so none is sent twice |
| 010_daily_alerts.sql | End-of-day sales alert and low-stock alert, with a switch for each |
| 011_occurrences.sql | The occurrences log (power cuts, faults, theft) and its alert switch |
| 019_pickup_alerts.sql | Morning alert for pickups and bookings that are due or late |
| 012_attendance.sql | Clock in and out (attendance) and its alert switch |
| 013_policy.sql | Business policy (written rules), owner approval of manager changes, and two alert switches. A manager no longer starts with the policy permission |
| 014_roster.sql | The shift roster: shift types, weekly rosters (private until published) and its alert switch |
| 015_cash_counts.sql | End-of-day cash check saved as a record (who counted, expected, gap) and its alert switch |
| 016_stock_counts.sql | Stock counts (shelf against system), staff counts reviewed by the owner or a manager, and the alert switch |
| 017_supplier_debts.sql | Money owed to suppliers (debts and payments, owner and managers only) and the due-date alert switch |
| 018_quiet_debts.sql | Weekly alert to the owner about customer debts with no payment for 30+ days, and its switch |

Adding people by email only works for accounts whose email was confirmed through a real
confirmation message, so turn on "Confirm email" and a custom SMTP sender in Supabase first.
