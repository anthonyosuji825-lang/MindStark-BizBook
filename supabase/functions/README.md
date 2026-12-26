# Phone alerts for the Schedule

Reminders reach people's phones even when BizBook is closed. Set this up once.

## 1. Make the alert keys

On your computer, in the project folder:

```
npx web-push generate-vapid-keys
```

It prints a **Public Key** and a **Private Key**. Keep the private one secret.

## 2. Tell the app the public key

Add this line to `.env.local`, and add the same name and value in Vercel (Project, Settings, Environment Variables), then redeploy:

```
VITE_VAPID_PUBLIC_KEY=<the public key>
```

## 3. Deploy the sender (needs the Supabase CLI)

```
supabase login
supabase link --project-ref <your project ref>
supabase secrets set VAPID_PUBLIC_KEY=<public key> VAPID_PRIVATE_KEY=<private key> VAPID_SUBJECT=mailto:<your email> CRON_SECRET=<any long random text>
supabase functions deploy send-reminders --no-verify-jwt
```

## 4. Run it every minute

In Supabase, turn on the `pg_cron` and `pg_net` extensions (Database, Extensions), then run this once in the SQL Editor.
Replace the two placeholders. Use the same CRON_SECRET as above.

```sql
select cron.schedule(
  'send-reminders', '* * * * *',
  $$ select net.http_post(
       url := 'https://<your project ref>.supabase.co/functions/v1/send-reminders',
       headers := jsonb_build_object('x-cron-secret', '<your CRON_SECRET>')
     ) $$
);
```

To stop it: `select cron.unschedule('send-reminders');`

## Pickup reminders

After running `019_pickup_alerts.sql`, deploy the sender again so it learns the new alert:

```
supabase functions deploy send-reminders --no-verify-jwt
```

## Notes

- iPhones only get alerts from the installed app (Share, Add to Home Screen) on iOS 16.4 or newer.
- The app also shows a reminder on its own while it is open, even without this setup.
