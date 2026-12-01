# Setup

## 1. Supabase project

1. Create a project at [supabase.com](https://supabase.com).
2. Copy **Project URL**, **anon key**, and **service_role key** into `.env.local`.
3. Apply your schema migrations (from the shared backend), then run The Grounds seed:

   - `supabase/migrations/20261102000001_the_grounds_seed.sql`
   - `supabase/migrations/20261102070000_member_api_grants.sql`
   - `supabase/migrations/20261109120000_court_schedule_blocks.sql` (court closures, walk-ins, overlap rules)
   - `supabase/migrations/20261110140000_create_booking_debit_after_insert.sql` (FCFS: book row before wallet debit)
   - `supabase/migrations/20261110141500_create_booking_single_overload.sql` (drop duplicate `create_booking` signature)
   - `supabase/migrations/20261110143000_create_booking_fee_by_duration.sql` (fee = hourly rate × hours)
   - `supabase/migrations/20261201120000_membership_monthly_offer.sql` (branch monthly offer, `purchase_membership`, open play quote)
   - `supabase/migrations/20261209120000_membership_active_cap.sql` (active member cap + `membership_slot_status`)
   - `supabase/migrations/20261209131500_membership_slots_full_message.sql` (cap purchase error copy)
   - `supabase/migrations/20261210141500_quote_open_play_registration_detail.sql` (open play quote detail for member UI)
   - `supabase/migrations/20261210150000_member_cancel_open_play.sql` (member self-cancel before session start)

4. Confirm seed branch id matches env:

```
NEXT_PUBLIC_DEFAULT_BRANCH_ID=39ff10ae-f2c4-42e8-9548-54c25a8af434
```

Also apply later migrations in order (including profile avatars / public `avatars` storage bucket and RLS). Confirm in Studio → Storage that bucket `avatars` exists and is public.

## 2. Auth

### Email / password
Enable Email provider in Authentication → Providers.

### Google
1. Enable Google provider with OAuth client ID/secret.
2. Add redirect URLs:
   - `http://localhost:3000/auth/callback`
   - `https://<your-vercel-domain>/auth/callback`

## 3. Local app

```bash
npm install
cp .env.example .env.local
# fill keys
npm run dev
```

Open [http://localhost:3000](http://localhost:3000). Sign up, then open `/dashboard`.

Set `SUPABASE_SERVICE_ROLE_KEY` in `.env.local` and on Vercel so the marketing homepage can load courts, Open Play, and closures reliably (anon + RLS still works for `open_play_sessions` on the default branch when the service key is omitted).

Set `NEXT_PUBLIC_ADMIN_APP_URL` to your Admin deployment (same Supabase project as this app). Staff see **Reservations** in the nav, linking to Admin `/reservations`.

## 4. Member app and Admin (shared Supabase)

Use the **same** `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY` in both repos (ref `oydwidfkzimrtoocraoh`). Branch id: `NEXT_PUBLIC_DEFAULT_BRANCH_ID=39ff10ae-f2c4-42e8-9548-54c25a8af434` or per-user `resolveMemberBranchId`.

| Data | Admin | Member |
|------|-------|--------|
| Operating hours | Settings → Pricing | `branch_settings` on Book a court |
| Closures | Reservations week grid | `court_schedule_blocks` (times only) |
| Walk-ins | Reservations | Confirmed `bookings` (no `walk_in_label` in member UI) |
| Open Play schedules | Admin schedules | Marketing **Schedule → Open Play** (`listOpenPlaySessionsInRange`, same branch id) |
| Monthly membership | Settings → Membership (enable, prices, perks) | Landing `#membership`, `/dashboard/membership`, `GET /api/marketing/membership-offer`, `GET /api/memberships/offer` |
| Member book | — | `POST /api/bookings` → `create_booking` (insert then wallet debit; FCFS) |

**Membership pricing sync (no deploy for price changes)**

1. In **Admin** → **Settings** → **Membership**, enable the offer, set initial/renewal (centavos in DB), perks, open play per day, and shop discount → **Save** (activates the monthly plan, deactivates other plans on that branch).
2. The marketing page and member app read `branch_settings` on the shared Supabase project; pages revalidate about every 60 seconds.
3. Do not hardcode amounts in the member/website UI — display values come from Supabase only. Personalized “your price today” uses `membership_offer_price_cents` when the user is signed in.

**Studio SQL smoke checks** (after migrations):

```sql
SELECT 1 FROM public.court_schedule_blocks LIMIT 1;
SELECT public.court_slot_blocked(
  (SELECT id FROM courts WHERE is_exclusive LIMIT 1),
  now(), now() + interval '1 hour'
);
SELECT pg_get_functiondef(
  'public.create_booking(uuid,timestamptz,timestamptz,booking_type,gender,skill_level)'::regprocedure
);
```

Confirm `create_booking` inserts the booking **before** `wallet_debit` and handles `exclusion_violation` → `court_booked`.

**Parity tests**

1. Admin: close one hour tomorrow on Court 1 (note “Test”) → member exclusive calendar shows slot unavailable; pay never succeeds.
2. Member books an open hour → Admin week cell shows Booked (member name).
3. Admin walk-in on an hour → member cannot book that slot.
4. Two members confirm pay on the same slot at once → one success, one toast: wallet was not charged.

## 5. RFID scan test

With a card assigned in the admin project (or via SQL into `rfid_cards`), an open Open Play session, and wallet balance:

```bash
curl -X POST http://localhost:3000/api/rfid/scan \
  -H "Content-Type: application/json" \
  -H "x-rfid-api-key: $RFID_API_KEY" \
  -d '{"card_uid":"H14-CARD-001","branch_id":"39ff10ae-f2c4-42e8-9548-54c25a8af434"}'
```

## 6. PayMongo (wallet QR top-up)

1. Copy **Secret** and **Public** keys into `.env.local` (`PAYMONGO_SECRET_KEY`, `PAYMONGO_PUBLIC_KEY`).
2. Register a webhook in the PayMongo Dashboard pointing to:

   ```
   https://<your-production-domain>/api/webhooks/paymongo
   ```

   For local testing, wallet credit still works via **poll sync** (`GET /api/wallet/topup/[id]`) while the QR modal is open; register a tunnel URL only if you need to test webhooks locally.

3. Subscribe to events: `payment.paid`, `payment_intent.succeeded`, `payment.failed`, `qrph.expired`.
4. Copy the webhook **signing secret** (`whsk_...`) into `PAYMONGO_WEBHOOK_SECRET`.
5. **Public key is required** — QR Ph attach uses `PAYMONGO_PUBLIC_KEY` (same mode as secret key).
6. Ensure `wallet_topups` table exists in Supabase (from your schema migrations).

## 7. Vercel deploy

1. Push repo and import into Vercel.
2. Set the same env vars as `.env.example`.
3. Redeploy after adding env vars.
4. Update Supabase Auth redirect URLs to the production domain.

## Production checklist

- [ ] Migrations applied
- [ ] Seed branch + plans + courts present
- [ ] `RFID_API_KEY` is a strong secret
- [ ] Service role key never exposed to client
- [ ] Google OAuth redirect allowlist updated
- [ ] PWA manifest loads (`/manifest.webmanifest`)
- [ ] PayMongo webhook URL registered and `PAYMONGO_*` env vars set on Vercel
- [ ] `NEXT_PUBLIC_ADMIN_APP_URL` set for staff Reservations link
- [ ] Admin ↔ member parity tests passed (closures, walk-in, FCFS booking)
