-- Member self-cancel for open play (before session start, registered only, no refund).

CREATE OR REPLACE FUNCTION public.member_cancel_open_play_session(p_session_id uuid)
RETURNS public.open_play_registrations
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  session_row public.open_play_sessions;
  reg public.open_play_registrations;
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

  IF session_row.status NOT IN ('scheduled', 'open') THEN
    RAISE EXCEPTION 'Session is not available for cancellation';
  END IF;

  IF now() >= session_row.starts_at THEN
    RAISE EXCEPTION 'Cannot cancel after the session has started';
  END IF;

  SELECT * INTO reg
  FROM public.open_play_registrations
  WHERE session_id = p_session_id
    AND profile_id = auth.uid()
    AND status = 'registered';

  IF NOT FOUND THEN
    RAISE EXCEPTION 'No active registration found for this session';
  END IF;

  UPDATE public.open_play_registrations
  SET status = 'cancelled'
  WHERE id = reg.id
  RETURNING * INTO reg;

  RETURN reg;
END;
$$;

GRANT EXECUTE ON FUNCTION public.member_cancel_open_play_session(uuid) TO authenticated;