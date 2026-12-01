import type { SupabaseClient } from "@supabase/supabase-js";

export type SessionCourtEmbed = {
  court_id: string;
  court: {
    id: string;
    name: string;
    status: string;
    is_open_play: boolean;
  } | null;
};

export type OpenPlaySessionRow = {
  id: string;
  branch_id: string;
  title: string | null;
  starts_at: string;
  ends_at: string;
  status: "scheduled" | "open" | "closed";
  max_players: number;
  court_id?: string | null;
  courts?: { name: string } | { name: string }[] | null;
  session_courts?: SessionCourtEmbed[];
};

const PRIMARY_SELECT =
  "id, branch_id, title, starts_at, ends_at, status, max_players, court_id, courts(name), session_courts:open_play_session_courts!open_play_session_courts_session_id_fkey(court_id, court:courts!open_play_session_courts_court_id_fkey(id, name, status, is_open_play))";

/** No embeds — avoids ambiguous `open_play_sessions` ↔ `courts` FKs (public homepage). */
const PUBLIC_SELECT =
  "id, branch_id, title, starts_at, ends_at, status, max_players, court_id";

const FALLBACK_SELECT =
  "id, branch_id, title, starts_at, ends_at, status, max_players, court_id, courts!open_play_sessions_court_id_fkey(name)";

/** Manila has no DST. */
const MANILA_OFFSET = "+08:00";

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export function manilaToday(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Manila",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

function manilaDayBounds(date: string): {
  dayStart: string;
  dayEndExclusive: string;
} {
  if (!DATE_RE.test(date)) {
    throw new Error("Invalid date");
  }
  const dayStart = `${date}T00:00:00${MANILA_OFFSET}`;
  const [y, m, d] = date.split("-").map(Number);
  const next = new Date(Date.UTC(y, m - 1, d + 1));
  const nextDate = `${next.getUTCFullYear()}-${String(next.getUTCMonth() + 1).padStart(2, "0")}-${String(next.getUTCDate()).padStart(2, "0")}`;
  const dayEndExclusive = `${nextDate}T00:00:00${MANILA_OFFSET}`;
  return { dayStart, dayEndExclusive };
}

function isSchemaOrRelationError(message: string): boolean {
  const lower = message.toLowerCase();
  return (
    lower.includes("could not find") ||
    lower.includes("relationship") ||
    lower.includes("does not exist") ||
    lower.includes("schema cache") ||
    lower.includes("column") ||
    lower.includes("foreign key") ||
    lower.includes("more than one relationship") ||
    lower.includes("could not embed")
  );
}

function normalizeRows(data: unknown): OpenPlaySessionRow[] {
  return ((data ?? []) as OpenPlaySessionRow[]).map((row) => ({
    ...row,
    title: row.title ?? null,
    max_players: row.max_players ?? 32,
  }));
}

type SessionQuery = {
  eq: (col: string, val: string) => SessionQuery;
  in: (col: string, vals: string[]) => SessionQuery;
  gte: (col: string, val: string) => SessionQuery;
  gt: (col: string, val: string) => SessionQuery;
  lt: (col: string, val: string) => SessionQuery;
  order: (
    col: string,
    opts: { ascending: boolean }
  ) => PromiseLike<{ data: unknown; error: { message: string } | null }>;
};

type QuerySessionsOptions = {
  /** Homepage / anon: flat select + separate court name lookup. */
  publicRead?: boolean;
};

async function attachCourtNames(
  supabase: SupabaseClient,
  rows: OpenPlaySessionRow[]
): Promise<OpenPlaySessionRow[]> {
  if (rows.length === 0) return rows;

  const sessionIds = rows.map((r) => r.id);
  const directCourtIds = [
    ...new Set(
      rows
        .map((r) => r.court_id)
        .filter((id): id is string => typeof id === "string" && id.length > 0)
    ),
  ];

  const { data: junctionRows } = await supabase
    .from("open_play_session_courts")
    .select("session_id, court_id")
    .in("session_id", sessionIds);

  const allCourtIds = [
    ...new Set([
      ...directCourtIds,
      ...(junctionRows ?? []).map((j) => j.court_id as string),
    ]),
  ];

  const nameById = new Map<string, string>();
  if (allCourtIds.length > 0) {
    const { data: courts } = await supabase
      .from("courts")
      .select("id, name")
      .in("id", allCourtIds);
    for (const c of courts ?? []) {
      nameById.set(c.id, c.name);
    }
  }

  const junctionBySession = new Map<string, SessionCourtEmbed[]>();
  for (const j of junctionRows ?? []) {
    const sid = j.session_id as string;
    const cid = j.court_id as string;
    const list = junctionBySession.get(sid) ?? [];
    const name = nameById.get(cid);
    list.push({
      court_id: cid,
      court: name
        ? { id: cid, name, status: "available", is_open_play: true }
        : null,
    });
    junctionBySession.set(sid, list);
  }

  return rows.map((row) => {
    const directName =
      row.court_id && nameById.has(row.court_id)
        ? nameById.get(row.court_id)!
        : null;
    return {
      ...row,
      courts: directName ? { name: directName } : row.courts,
      session_courts: junctionBySession.get(row.id) ?? row.session_courts,
    };
  });
}

async function querySessions(
  supabase: SupabaseClient,
  branchId: string,
  applyFilters: (q: SessionQuery) => SessionQuery,
  options?: QuerySessionsOptions
): Promise<OpenPlaySessionRow[]> {
  const selects = options?.publicRead
    ? [PUBLIC_SELECT]
    : [PRIMARY_SELECT, FALLBACK_SELECT];
  let lastError: string | null = null;

  for (const select of selects) {
    const base = supabase
      .from("open_play_sessions")
      .select(select)
      .eq("branch_id", branchId)
      .in("status", ["scheduled", "open"]) as unknown as SessionQuery;

    const result = await applyFilters(base).order("starts_at", {
      ascending: true,
    });

    if (!result.error) {
      const rows = normalizeRows(result.data);
      if (options?.publicRead) {
        return attachCourtNames(supabase, rows);
      }
      return rows;
    }

    lastError = result.error.message;
    if (!isSchemaOrRelationError(result.error.message)) {
      throw new Error(result.error.message);
    }
  }

  throw new Error(lastError ?? "Could not load open play schedules");
}

/** Upcoming sessions (legacy list). */
export async function listMemberOpenPlaySessions(
  supabase: SupabaseClient,
  branchId: string
): Promise<OpenPlaySessionRow[]> {
  const from = new Date(Date.now() - 86400000).toISOString();
  const nowIso = new Date().toISOString();

  return querySessions(supabase, branchId, (q) =>
    q.gte("starts_at", from).gt("ends_at", nowIso)
  );
}

/** Staff-created schedules overlapping a Manila calendar date. */
export async function listMemberOpenPlaySessionsForDate(
  supabase: SupabaseClient,
  branchId: string,
  date: string
): Promise<OpenPlaySessionRow[]> {
  const { dayStart, dayEndExclusive } = manilaDayBounds(date);

  return querySessions(supabase, branchId, (q) =>
    q.lt("starts_at", dayEndExclusive).gt("ends_at", dayStart)
  );
}

/** Schedules overlapping [rangeStart, rangeEnd) — marketing schedule (up to BOOKING_DAYS_AHEAD). */
export async function listOpenPlaySessionsInRange(
  supabase: SupabaseClient,
  branchId: string,
  rangeStart: Date,
  rangeEnd: Date,
  options?: QuerySessionsOptions
): Promise<OpenPlaySessionRow[]> {
  const startIso = rangeStart.toISOString();
  const endIso = rangeEnd.toISOString();

  return querySessions(
    supabase,
    branchId,
    (q) => q.lt("starts_at", endIso).gt("ends_at", startIso),
    { publicRead: options?.publicRead ?? true }
  );
}

export function sessionCourtNames(session: OpenPlaySessionRow): string {
  const fromJunction = (session.session_courts ?? [])
    .map((sc) => sc.court?.name)
    .filter((n): n is string => Boolean(n));
  if (fromJunction.length > 0) {
    return fromJunction.join(", ");
  }

  const court = session.courts;
  if (Array.isArray(court)) {
    const names = court.map((c) => c.name).filter(Boolean);
    if (names.length > 0) return names.join(", ");
  } else if (court?.name) {
    return court.name;
  }

  return "Courts TBA";
}

function asCountMap(
  rows: { id: string; count: number }[] | null
): Map<string, number> {
  const counts = new Map<string, number>();
  for (const row of rows ?? []) {
    counts.set(row.id, Number(row.count ?? 0));
  }
  return counts;
}

export async function countOpenPlayRegistrations(
  supabase: SupabaseClient,
  sessionIds: string[],
  statuses: string[] = ["registered", "checked_in"]
): Promise<Map<string, number>> {
  if (sessionIds.length === 0) return new Map();
  const { data, error } = await supabase
    .from("open_play_registrations")
    .select("session_id, count()")
    .in("session_id", sessionIds)
    .in("status", statuses);
  if (!error && data) {
    return asCountMap(
      (data as unknown as { session_id: string; count: number }[]).map(
        (row) => ({ id: row.session_id, count: row.count })
      )
    );
  }
  const counts = new Map<string, number>();
  const { data: rows } = await supabase
    .from("open_play_registrations")
    .select("session_id")
    .in("session_id", sessionIds)
    .in("status", statuses);
  for (const row of rows ?? []) {
    counts.set(row.session_id, (counts.get(row.session_id) ?? 0) + 1);
  }
  return counts;
}

export async function countTournamentRegistrations(
  supabase: SupabaseClient,
  tournamentIds: string[]
): Promise<Map<string, number>> {
  if (tournamentIds.length === 0) return new Map();
  const { data, error } = await supabase
    .from("tournament_registrations")
    .select("tournament_id, count()")
    .in("tournament_id", tournamentIds)
    .neq("status", "withdrawn");
  if (!error && data) {
    return asCountMap(
      (data as unknown as { tournament_id: string; count: number }[]).map(
        (row) => ({ id: row.tournament_id, count: row.count })
      )
    );
  }
  const counts = new Map<string, number>();
  const { data: rows } = await supabase
    .from("tournament_registrations")
    .select("tournament_id")
    .in("tournament_id", tournamentIds)
    .neq("status", "withdrawn");
  for (const row of rows ?? []) {
    counts.set(
      row.tournament_id,
      (counts.get(row.tournament_id) ?? 0) + 1
    );
  }
  return counts;
}
