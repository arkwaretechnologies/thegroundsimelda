-- Open play quote detail for member UI (Manila-day included sessions).

CREATE OR REPLACE FUNCTION public.quote_open_play_registration_detail(p_session_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  session_row public.open_play_sessions;
  settings public.branch_settings;
  fee int;
  active_membership public.memberships;
  v_used_today int := 0;
  v_manila_day date;
  v_member_offer_active boolean := false;
  v_included_per_day int := 0;
  v_included_free boolean := false;
  v_included_exhausted_today boolean := false;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  SELECT * INTO session_row
  FROM public.open_play_sessions
  WHERE id = p_session_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Session not found';
  END IF;

  SELECT * INTO settings
  FROM public.branch_settings
  WHERE branch_id = session_row.branch_id;

  fee := coalesce(settings.default_open_play_fee_cents, 15000);

  SELECT * INTO active_membership
  FROM public.memberships
  WHERE profile_id = auth.uid()
    AND branch_id = session_row.branch_id
    AND status = 'active'
    AND ends_at > now()
  ORDER BY ends_at DESC
  LIMIT 1;

  IF FOUND AND coalesce(settings.membership_offer_enabled, false) THEN
    v_member_offer_active := true;
    v_included_per_day := coalesce(settings.membership_open_play_per_day, 1);
    v_manila_day := (timezone('Asia/Manila', now()))::date;

    SELECT count(*)::int INTO v_used_today
    FROM public.open_play_registrations r
    INNER JOIN public.open_play_sessions s ON s.id = r.session_id
    WHERE r.profile_id = auth.uid()
      AND s.branch_id = session_row.branch_id
      AND r.status IN ('registered', 'checked_in')
      AND (timezone('Asia/Manila', coalesce(r.checked_in_at, r.created_at)))::date = v_manila_day;

    IF v_used_today < v_included_per_day THEN
      fee := 0;
      v_included_free := true;
    ELSE
      fee := coalesce(settings.default_open_play_fee_cents, 15000);
      v_included_exhausted_today := true;
    END IF;
  ELSIF FOUND THEN
    SELECT (mp.open_play_fee * 100)::int INTO fee
    FROM public.membership_plans mp
    WHERE mp.id = active_membership.plan_id;
    fee := coalesce(fee, 0);
  END IF;

  RETURN jsonb_build_object(
    'fee_cents', fee,
    'used_today', v_used_today,
    'included_per_day', v_included_per_day,
    'member_offer_active', v_member_offer_active,
    'included_free', v_included_free,
    'included_exhausted_today', v_included_exhausted_today
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.quote_open_play_registration_detail(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.quote_open_play_registration_fee(p_session_id uuid)
RETURNS integer
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT (public.quote_open_play_registration_detail(p_session_id)->>'fee_cents')::integer;
$$;

GRANT EXECUTE ON FUNCTION public.quote_open_play_registration_fee(uuid) TO authenticated;