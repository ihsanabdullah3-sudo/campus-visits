import type { ApiErrorBody, FieldErrors, Program, Reservation, ReservationInput, Visit, VisitsResponse } from "../../shared/types.ts";

export type DemoMode = "" | "slow" | "error" | "taken";

/** Every way a call can fail, named by what the page should do next. */
export type Failure =
  | { kind: "offline" }
  | { kind: "timeout" }
  | { kind: "server" }
  | { kind: "invalid"; fields: FieldErrors }
  | { kind: "full"; seatsLeft: number; alternatives: Visit[] };

export class ApiError extends Error {
  readonly failure: Failure;
  constructor(failure: Failure) {
    super(failure.kind);
    this.name = "ApiError";
    this.failure = failure;
  }
}

interface Options {
  signal?: AbortSignal;
  demo?: DemoMode;
  method?: "GET" | "POST";
  body?: unknown;
  headers?: Record<string, string>;
  timeoutMs?: number;
}

async function call<T>(path: string, { signal, demo = "", method = "GET", body, headers = {}, timeoutMs = 8000 }: Options = {}): Promise<T> {
  const timeout = AbortSignal.timeout(timeoutMs);
  let res: Response;
  let data: unknown;
  try {
    res = await fetch(path, {
      method,
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
      headers: {
        Accept: "application/json",
        ...(body === undefined ? {} : { "Content-Type": "application/json" }),
        ...(demo ? { "X-Demo": demo } : {}),
        ...headers,
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    data = await res.json();
  } catch (error) {
    // The caller cancelled on purpose (new filter, page closed). Let it ignore this.
    if (signal?.aborted) throw error;
    if (timeout.aborted) throw new ApiError({ kind: "timeout" });
    // A reply that isn't JSON means the server is unwell. No reply at all means the connection is.
    throw new ApiError({ kind: error instanceof SyntaxError ? "server" : "offline" });
  }
  if (res.ok) return data as T;
  const problem = data as ApiErrorBody;
  if (problem.error === "invalid") throw new ApiError({ kind: "invalid", fields: problem.fields });
  if (problem.error === "visit_full") throw new ApiError({ kind: "full", seatsLeft: problem.seatsLeft, alternatives: problem.alternatives });
  throw new ApiError({ kind: "server" });
}

export const getPrograms = (o: Pick<Options, "signal">) => call<Program[]>("/api/programs", o);

export function getVisits(q: { program: string; week: string }, o: Pick<Options, "signal" | "demo">) {
  const params = new URLSearchParams();
  if (q.program) params.set("program", q.program);
  if (q.week) params.set("week", q.week);
  return call<VisitsResponse>(`/api/visits?${params}`, o);
}

export const reserve = (input: ReservationInput, key: string, demo: DemoMode) =>
  call<Reservation>("/api/reservations", { method: "POST", body: input, demo, headers: { "Idempotency-Key": key } });
