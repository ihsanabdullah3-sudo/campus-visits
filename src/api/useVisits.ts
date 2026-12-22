import { useEffect, useState } from "react";
import type { VisitsResponse } from "../../shared/types.ts";
import { ApiError, type DemoMode, type Failure, getVisits } from "./client.ts";

interface State {
  data: VisitsResponse | null;
  failure: Failure | null;
  /** Which request `data` or `failure` belongs to. */
  settled: string;
}

/**
 * Loads one week of visits.
 * Changing the program or week cancels the request in flight, so a slow old reply
 * can never overwrite a newer one. The last good list stays visible while the next loads.
 */
export function useVisits(program: string, week: string, demo: DemoMode) {
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<State>({ data: null, failure: null, settled: "" });
  const request = [program, week, demo, attempt].join("|");

  useEffect(() => {
    const cancel = new AbortController();
    getVisits({ program, week }, { signal: cancel.signal, demo })
      .then((data) => {
        if (!cancel.signal.aborted) setState({ data, failure: null, settled: request });
      })
      .catch((error: unknown) => {
        if (cancel.signal.aborted) return;
        setState((s) => ({ ...s, failure: error instanceof ApiError ? error.failure : { kind: "server" }, settled: request }));
      });
    return () => cancel.abort();
  }, [program, week, demo, request]);

  const loading = state.settled !== request;
  return { data: state.data, failure: loading ? null : state.failure, loading, reload: () => setAttempt((n) => n + 1) };
}
