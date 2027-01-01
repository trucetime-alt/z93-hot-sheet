# Year-long list (2027)

One file per month, `01.json` to `12.json`. The app reads these for the Days page, This day in history and Celebrity Birthdays.

- `days["MM-DD"]`: `mi` (Michigan), `events`, `births` and one `photo` with its credit and license. Good for any year.
- `national["2027-MM-DD"]`: the national days, in the same shape as a sheet's `days` list. These are for 2027 only, because many of them move.

A daily sheet's own `days`, `daysNext` and `onThisDay` always win for its date. If a file here can't be read, the app falls back to `history-days-MM.json`.

The publishing computer rewrites `days.json` and `history-days-MM.json`, so keep this list out of those files.
