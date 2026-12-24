# Harbor CRM

A CRM for people, companies and deals. It has custom fields, tables and boards, lists, tasks, notes, CSV import, an API, and an AI assistant that waits for your yes before it changes anything.

**Stack:** Next.js 15, React 19, TypeScript, PostgreSQL, Drizzle, Better Auth, Tailwind CSS, Vitest.

## What was fixed

This started as an open-source CRM with working screens and serious problems underneath. Each fix below has a test, unless it says otherwise. The tracking code and the chat errors were checked in the browser.

| Problem | Now |
| --- | --- |
| Any member could read the workspace's secret AI key | The key never leaves the server |
| With an id, one company could change or delete another company's fields, deal stages and list entries | Every id is checked against the sender's workspace |
| Notes, tasks, links and AI tools accepted records and people from other companies, and showed their names and emails | Refused |
| Every visitor's page views were sent to the first author's analytics account | All tracking code is gone |
| A removed member's API key kept working | It stops at once |
| "Read only" on a key did nothing | A read-only key cannot change anything |
| One wrong value deleted the old value and saved nothing | Everything is checked first, then saved in one step |
| Failed imports left empty records behind | Good rows are saved, and bad rows are listed with a reason |
| "Required" and "unique" fields were never checked | Checked, also when two people save at the same moment |
| Filters on money and names crashed, and "is not" skipped empty fields | All filters work |
| The AI could run one approved action twice, and broke when it asked for two things at once | One yes runs once, and every change asks separately |
| Text in the AI chat could run as code in the browser | Shown as plain text (no automatic test) |
| "Private" lists were visible to everyone | Only their maker sees them |
| The last admin could lock everybody out | A workspace always keeps one admin |
| The sign-in link could send people to a fake website | Only pages of this app |
| On a new installation tasks did not work, because one database update was never registered | A new database gets every update |
| The app could not use a local database in production mode | The right connection is chosen |
| Exported CSV cells could run as formulas in Excel | Made safe |
| Errors in the AI chat disappeared at once | They stay on the screen, and the question is given back |
| Changes that were not saved still looked saved | The reason is shown and the old value returns (checked in the browser for new records only) |

## Run it on your computer

You need Node.js 22 and pnpm. You do not need Docker or a paid service.

```bash
pnpm install
cp .env.example apps/web/.env.local
pnpm db:local
```

`pnpm db:local` prints a database address. Put it in `apps/web/.env.local` as `DATABASE_URL`, set `DATABASE_POOL=1`, `NEXT_PUBLIC_APP_URL=http://localhost:3000`, and a long random text as `BETTER_AUTH_SECRET`. Then, in a second window:

```bash
pnpm dev
```

Open http://localhost:3000 and create an account. For another PostgreSQL, run `pnpm db:migrate` once with `DATABASE_URL` set.

The AI assistant is optional. An admin can add an OpenRouter key in Settings.

## Checks

```bash
cd apps/web
pnpm test && pnpm typecheck && pnpm lint && pnpm build
```

The 38 tests call the real API routes on a real PostgreSQL that runs in memory. GitHub runs all checks on every push.

## Limits

- The AI assistant was tested with a stand-in for the AI service, not with a real model.
- Sign-in with GitHub and Google was not tested.
- There is no password reset and no email confirmation yet, because the app does not send emails.
- A person must have an account before you can add them to a workspace.
- The AI key is stored in the database without encryption.

## License

MIT, see [LICENSE](LICENSE). Based on [openclaw-crm](https://github.com/giorgosn/openclaw-crm).
