import { useCallback, useEffect, useState } from "react";

export interface Query {
  program: string;
  week: string;
  visit: string;
}

const read = (): Query => {
  const p = new URLSearchParams(window.location.search);
  return { program: p.get("program") ?? "", week: p.get("week") ?? "", visit: p.get("visit") ?? "" };
};

/**
 * The address bar holds the program, week and chosen visit. A refresh keeps your place,
 * a link can be texted to a parent, and the phone's Back button returns to the list.
 */
export function useQuery() {
  const [query, setQuery] = useState(read);

  useEffect(() => {
    const onPop = () => setQuery(read());
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  const update = useCallback((change: Partial<Query>, mode: "push" | "replace" = "push") => {
    const next = { ...read(), ...change };
    const params = new URLSearchParams(Object.entries(next).filter(([, v]) => v));
    window.history[mode === "push" ? "pushState" : "replaceState"](null, "", params.size ? `?${params}` : window.location.pathname);
    setQuery(next);
  }, []);

  return [query, update] as const;
}
