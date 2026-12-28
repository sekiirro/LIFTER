# Coach assignment after an approval

An approval never picks a coach itself. In the same transaction it puts one job, `client.distribution`, in `public.jobs`
(one per approval). A runner takes the job, and the database chooses the coach with the fewest active clients in that
workspace. Rules and tests: `write_client_trainer_distribution`, `tests/integration/client-trainer-distribution.test.ts`,
`tests/integration/registration-review-coach.test.ts`.

| Outcome                                                  | What the Platform Owner sees                |
| -------------------------------------------------------- | ------------------------------------------- |
| waiting, or trying again                                 | A coach is being chosen                     |
| `assigned`                                               | The coach's name                            |
| `no_eligible` (nobody works there), or five failed tries | Nobody yet, choose one in the client's file |

`no_eligible` is final: a coach who joins later is not given that client automatically.

## The runner

| Where      | Runner                                                                                                                                                                                                                                  |
| ---------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Production | The Cloudflare Worker `lifter-cron` (`workers/cron`), every minute. It also runs exports, reminders, expiry notices and deletions                                                                                                       |
| Shared Lab | No Worker. `supabase-stack-lab/coach-assignment-cron.sql` schedules this one kind of job in the Lab's own database. Nothing leaves the database. It is not a migration, so it cannot reach Production. Run the file again after a reset |

## Production activation (not done, not checked: needs the owner's release approval)

1. Deploy the Worker: `.github/workflows/deploy.yml`, mode `deploy-cron`, with its two secrets (`SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`).
2. Before the first run, count waiting jobs: `select kind, count(*), min(created_at) from public.jobs where status = 'pending' group by 1;`
   Old jobs all run in the first minutes.
3. After it, approve one test registration and check `status = 'done'` and `outcome` on its job within two minutes.
4. Do not run the Lab's schedule file there.
