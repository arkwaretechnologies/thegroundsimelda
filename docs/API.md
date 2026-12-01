# API Reference

All JSON APIs return `{ ... }` on success or `{ "error": "message" }` on failure.

## Auth-required member APIs

### `GET /api/profile`

Returns the authenticated member’s profile.

### `PATCH /api/profile`

Update own profile.

```json
{
  "full_name": "Member Name",
  "phone": "09XXXXXXXXX",
  "address": "optional",
  "club": "optional free-text club name",
  "gender": "male | female | null (optional)",
  "skill_level": "beginner | novice | low_intermediate | intermediate | advanced | professional | null (optional)"
}
```

`club` is free text for the pickle club they joined (not `branch_id`). Gender and skill level are profile defaults.

### `POST /api/profile/avatar`

Upload a profile photo (`multipart/form-data`, field `file`). JPEG, PNG, WebP, or GIF up to 2 MB.

Stores the file in the public `avatars` bucket under `{user_id}/avatar.*` and updates `profiles.avatar_url` with the public URL.

```json
{ "avatar_url": "https://…/storage/v1/object/public/avatars/…/avatar.jpg?v=…" }
```

### `POST /api/wallet/topup`

Creates a PayMongo QR Ph payment. Returns QR image and top-up id. Credits on PayMongo webhook or when the client polls `GET /api/wallet/topup/[id]` after payment succeeds.

```json
{ "amount_cents": 100000 }
```

Response:

```json
{
  "topup_id": "uuid",
  "payment_intent_id": "pi_...",
  "qr_image_url": "data:image/png;base64,...",
  "expires_at": "ISO-8601"
}
```

### `GET /api/wallet/topup/[id]`

Poll top-up status: `pending`, `paid`, `failed`, or `expired`. While `pending`, the server checks PayMongo for a succeeded payment intent and credits the wallet if the webhook has not run yet.

### `POST /api/webhooks/paymongo`

PayMongo webhook (signature required). Register:

`https://<your-production-domain>/api/webhooks/paymongo`

Events: `payment.paid`, `payment_intent.succeeded`, `payment.failed`, `qrph.expired`.

### `GET /api/memberships/offer`

Auth required. Branch-scoped monthly offer from `branch_settings` plus `membership_offer_price_cents` for the signed-in user (first purchase vs renewal). Same numbers as `/dashboard/membership` and Admin → Settings → Membership.

When the offer is disabled: `{ "enabled": false }`.

When enabled:

```json
{
  "enabled": true,
  "plan": { "id": "uuid", "name": "…", "interval": "month", "open_play_fee_cents": 0, "perks": ["…"] },
  "price_cents": 200000,
  "initial_cents": 200000,
  "renewal_cents": 150000,
  "is_first_purchase": true,
  "open_play_per_day": 1,
  "shop_discount_percent": 10,
  "slots_limited": true,
  "accepting_new": true,
  "viewer_can_purchase": true
}
```

`slots_limited` is true when Admin set a max active member cap. `accepting_new` is false when the cap is reached for new joins. `viewer_can_purchase` is false for new users at cap; active members may still renew.

### `POST /api/memberships/purchase`

```json
{ "plan_id": "uuid" }
```

Debits wallet and activates membership via `purchase_membership` RPC (server applies initial vs renewal; client must not send a price).

When the active member cap is full, returns **400** with `{ "error": "Sorry membership slots are full", "code": "membership_slots_full" }` (no wallet debit).

### `GET /api/marketing/membership-offer`

Public, no auth. Non-sensitive fields for the marketing homepage (`revalidate` ~60s). No wallet, profile, or user-specific price.

```json
{
  "enabled": true,
  "initial_cents": 200000,
  "renewal_cents": 150000,
  "perks": ["…"],
  "open_play_per_day": 1,
  "shop_discount_percent": 10,
  "plan_name": "Monthly",
  "slots_limited": true,
  "accepting_new": true
}
```

When `enabled` is false, the landing page hides the membership section and nav link. The public response never includes remaining slot counts—only `slots_limited` and whether new joins are accepted (`accepting_new`).

### `POST /api/bookings`

Exclusive court only. Open Play uses registration below. The bookings page lists exclusive courts with `status = available` only. Concurrent requests for the same court/time return a friendly **already booked** error; Postgres enforces one confirmed exclusive booking per court slot.

```json
{
  "court_id": "uuid",
  "starts_at": "ISO-8601",
  "ends_at": "ISO-8601"
}
```

### `GET /api/courts/availability?date=YYYY-MM-DD`

Public read (service role when available). Returns per-hour aggregates for the Manila calendar day: free, booked, and closed court counts from confirmed bookings and `court_schedule_blocks`.

### `GET /api/bookings/availability`

Auth required. Live snapshot for Book a court: `court_occupancy` (confirmed exclusive bookings) and `court_blocks` (staff closures, no reason). Refreshed before pay in the booking dialog.

### Staff reservations (Admin is source of truth)

Closures, walk-ins, and `exclusive_open_hour` / `exclusive_close_hour` are managed in **The Grounds Admin** (`POST /api/reservations/blocks`, etc.). The member app still ships legacy `/api/staff/*` routes for emergencies; staff should use Admin (`NEXT_PUBLIC_ADMIN_APP_URL`).

### `GET /api/open-play/sessions?date=YYYY-MM-DD`

Auth required. Lists **staff-created** `open_play_sessions` schedules overlapping that Manila calendar date (status `scheduled` or `open`, no court filter). Court names come from multi-court links or the session’s `court_id`. Each row includes registration counts when available.

```json
{
  "sessions": [
    {
      "id": "uuid",
      "title": "Open Play",
      "starts_at": "ISO-8601",
      "ends_at": "ISO-8601",
      "status": "scheduled | open",
      "max_players": 16,
      "court_names": "Court 1, Court 2",
      "registered_count": 4,
      "my_registration_status": "registered | checked_in | null",
      "my_registration_id": "uuid | null"
    }
  ]
}
```

### `GET /api/open-play/register?session_id=uuid`

Quote from `quote_open_play_registration_detail` for the current user and session.

```json
{
  "fee_cents": 0,
  "balance_cents": 720000,
  "used_today": 0,
  "included_per_day": 1,
  "member_offer_active": true,
  "included_free": true,
  "included_exhausted_today": false
}
```

When the monthly membership offer is on and the member has an active plan:

- Up to `included_per_day` registrations per **Manila calendar day** at `fee_cents: 0` (`included_free: true`).
- Counts `open_play_registrations` with status `registered` or `checked_in` where Manila date of `coalesce(checked_in_at, created_at)` is today (same branch).
- After the daily included slots are used, `fee_cents` is the branch `default_open_play_fee_cents` and `included_exhausted_today` is true.
- Legacy memberships (offer off) use plan `open_play_fee` instead; `member_offer_active` is false.

### `POST /api/open-play/register`

Register for a staff-scheduled Open Play session (wallet debit when `fee_cents` &gt; 0; roster status `registered`; staff check-in in Admin). Returns **402** with `code: "insufficient_balance"` when wallet is too low.

```json
{ "session_id": "uuid" }
```

### `DELETE /api/open-play/register?session_id=uuid`

Cancel the authenticated member’s own registration via `member_cancel_open_play_session`.

- Only while status is **`registered`** (not checked in).
- Only **before** `session.starts_at`.
- **No wallet refund** (included or paid registrations).

Returns `{ "registration": { …, "status": "cancelled" } }` or `{ "error": "…" }` (400).

## RFID webhook

### `POST /api/rfid/scan`

Headers: `x-rfid-api-key: <RFID_API_KEY>`

```json
{
  "card_uid": "PV-CARD-001",
  "branch_id": "11111111-1111-1111-1111-111111111111"
}
```

Response includes `queue_id`, `fee_charged_cents`, `matches_created`.

## Postgres RPCs (shared backend)

| Function | Purpose |
|---|---|
| `wallet_topup` | Credit wallet + ledger |
| `wallet_debit` | Debit with balance check |
| `purchase_membership` | Buy plan (offer-aware initial/renewal cents) |
| `membership_offer_price_cents` | User’s price for the monthly offer |
| `quote_open_play_registration_fee` | Open play fee cents (wrapper over detail) |
| `quote_open_play_registration_detail` | Open play quote jsonb (`fee_cents`, `used_today`, flags) |
| `member_cancel_open_play_session` | Member cancel before start (no refund) |
| `cancel_open_play_registration` | Staff cancel by registration id |
| `create_booking` | Book court + debit |
| `staff_create_booking` | Walk-in court hold (staff) |
| `staff_set_court_blocks` | Close selected hours |
| `staff_close_court_day` | Close operating hours for one court/day |
| `staff_delete_court_blocks` | Remove closures |
| `staff_update_exclusive_hours` | Branch open/close hours |
| `rfid_scan` | Full scan pipeline |
| `open_play_session_set` | Open/close session (admin app) |
| `try_matchmake` | Form matches (admin app) |
| `complete_open_play_match` | End match + free court (admin app) |
