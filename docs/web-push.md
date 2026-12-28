# Install and reminders

## Release order

1. Confirm the final HTTPS origin, auth redirects and a working sign-in. Existing installations and notification permissions belong to their original origin. People using the old address need to install again and opt in on the new address.
2. Apply the migrations through `20261228101949_reminder_dispatch_ticket.sql` on the intended Supabase project. Hosted scheduling needs pg_cron, pg_net and Supabase Vault. The local PGlite suite omits the extension setup.
3. Deploy `supabase functions deploy reminder-push --no-verify-jwt` to that project. Keep the two separate authentication paths in the function. The public-key request validates a user through Auth. Delivery requires a single-use token in a private request header. The scheduler rotates it on each dispatch and it expires after 60 seconds. A user JWT alone cannot send a reminder.
4. Build the client with `npm run build` and deploy `dist`. Confirm that `/sw.js` serves JavaScript and `/manifest.webmanifest` serves the manifest. The worker never caches private pages, personal data or release bundles.
5. On the first explicit opt-in, the function provisions a VAPID pair for this project. SQL keeps the private key and scheduler token in Vault and returns only the public key for the browser. Do not copy secrets into the Expo environment or logs. Rotating the VAPID pair requires a new subscription for each browser.

## Scheduling

The most recently enabled browser receives the account's morning and night notifications. The profile supplies the times and timezone. PostgreSQL uses the local date for Sunday and a unique reservation per account, day and slot. The quarter-hour job is complemented by checks between quarters for times such as 07:07 and 21:35. The database only calls the function when a reminder is due. There is a 15-minute catch-up window and each outgoing push has a 15-minute lifetime.

A 404 or 410 removes the expired subscription. Explicit temporary rejections (429 or 5xx) allow a retry. Ambiguous failures are not resent because the provider may have accepted the message. Delivery ultimately depends on the network, browser and OS. The scheduler claims up to 80 reminders per invocation. Monitor dispatch volume before broad rollout.

Check the scheduler without printing request headers or Vault contents.

```sql
select jobname, schedule, active
from cron.job
where jobname in ('iwillbe-quarter-hour', 'iwillbe-between-quarters');

select j.jobname, r.start_time, r.status
from cron.job j join cron.job_run_details r using (jobid)
where j.jobname like 'iwillbe-%'
order by start_time desc limit 10;
```

To pause delivery, deactivate both jobs in Supabase Cron. Keep Vault and existing subscriptions intact for resumption.

## Checks

- Run `node --import tsx --test tests/reminder-push.test.ts` for the worker routes, weekday schedule, local Sundays, DST, authorization and delivery reservations.
- Against a local export served by `npm run preview`, run `node --import tsx scripts/verify-reminder-push.mjs`. Set `PLAYWRIGHT_EXECUTABLE_PATH` when needed. This uses synthetic browsers and API fixtures.
- On Android Chrome and a physical iPhone with iOS 16.4 or newer, check the sign-up installation invitation, Later, the Me row, and a launch from the app icon. On iPhone enable notifications inside the installed app. No permission dialog should appear before a tap.
- Use a dedicated test account to choose two times a few minutes ahead. Close the app and confirm receipt and the two click destinations. Repeat on a Sunday in America/New_York, checking that the weekly review replaces the ordinary morning notification. Verify opt-out, denial, calendar fallback and sign-out. Remove any older imported calendar reminders manually to avoid duplicate calendar alerts.
