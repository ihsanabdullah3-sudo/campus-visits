import { useEffect, useRef, useState } from "react";
import { addDays, monthDay } from "../shared/dates.ts";
import type { Program, Reservation, Visit } from "../shared/types.ts";
import styles from "./App.module.css";
import { type DemoMode, getPrograms } from "./api/client.ts";
import { useVisits } from "./api/useVisits.ts";
import { Confirmation } from "./components/Confirmation.tsx";
import { DemoControls } from "./components/DemoControls.tsx";
import { ProgramPicker } from "./components/ProgramPicker.tsx";
import { ReserveForm } from "./components/ReserveForm.tsx";
import { VisitList } from "./components/VisitList.tsx";
import { useQuery } from "./useQuery.ts";

export function App() {
  const [query, update] = useQuery();
  const [demo, setDemo] = useState<DemoMode>("");
  const [programs, setPrograms] = useState<Program[]>([]);
  const [reservation, setReservation] = useState<Reservation | null>(null);
  const { data, failure, loading, reload } = useVisits(query.program, query.week, demo);
  const lastRow = useRef("");

  // Back after booking returns to the list instead of leaving an old confirmation up.
  useEffect(() => {
    const onPop = () => setReservation(null);
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  useEffect(() => {
    const cancel = new AbortController();
    // The list still works without the filter, so a failure here stays quiet.
    getPrograms({ signal: cancel.signal }).then(setPrograms, () => {});
    return () => cancel.abort();
  }, []);

  const chosen = data?.visits.find((v) => v.id === query.visit) ?? null;
  const [kept, setKept] = useState<Visit | null>(null);
  if (chosen && chosen.id !== kept?.id) setKept(chosen);
  // Keep showing the chosen visit while its week reloads, so the form never unmounts and loses what was typed.
  const visit = query.visit ? (chosen ?? (kept?.id === query.visit ? kept : null)) : null;
  const week = data?.week ?? query.week;

  const choose = (v: Visit) => {
    lastRow.current = v.id;
    setKept(v);
    // The week goes in the link too, or a shared link would open on the wrong week.
    update({ visit: v.id, week: data?.week ?? query.week });
  };
  const backToList = () => {
    update({ visit: "" });
    requestAnimationFrame(() => document.getElementById(`choose-${lastRow.current}`)?.focus());
  };
  const startOver = () => {
    setReservation(null);
    update({ visit: "" });
    reload();
    requestAnimationFrame(() => document.getElementById("title")?.focus());
  };

  return (
    <div className={styles.page}>
      <header className={styles.top}>
        <p className={styles.name}>Larkmoor Community College</p>
        <p className={styles.sample}>Portfolio sample. The college and visits are fictional.</p>
      </header>

      <main className={styles.main} data-step={reservation ? "done" : visit ? "details" : "list"}>
        {reservation ? (
          <Confirmation reservation={reservation} onAnother={startOver} />
        ) : (
          <>
            <section className={styles.browse} aria-labelledby="title">
              <h1 id="title" tabIndex={-1}>Try the shop, the ward or the kitchen before you enroll</h1>
              <p className={styles.lede}>Pick a program and a time. A student in that program shows you around.</p>
              <ProgramPicker programs={programs} value={query.program} onChange={(program) => update({ program, week: "", visit: "" }, "replace")} />
              <div className={styles.week}>
                <h2 id="week-title">{week ? `${monthDay(week)} to ${monthDay(addDays(week, 5))}` : "Upcoming visits"}</h2>
                <div>
                  <button type="button" disabled={!data?.hasEarlier || loading} onClick={() => update({ week: addDays(week, -7), visit: "" }, "replace")}>
                    <Arrow back /> <span>Earlier</span>
                  </button>
                  <button type="button" disabled={!data?.hasLater || loading} onClick={() => update({ week: addDays(week, 7), visit: "" }, "replace")}>
                    <span>Later</span> <Arrow />
                  </button>
                </div>
              </div>
              <VisitList
                data={data}
                programs={programs}
                failure={failure}
                loading={loading}
                chosenId={query.visit}
                onChoose={choose}
                onWeek={(w) => update({ week: w, visit: "" }, "replace")}
                onRetry={() => (demo === "error" ? setDemo("") : reload())}
              />
            </section>

            <section className={styles.panel} aria-label="Your visit">
              {visit ? (
                <ReserveForm
                  key="form"
                  visit={visit}
                  demo={demo}
                  onBack={backToList}
                  onSwitch={(v) => {
                    lastRow.current = v.id;
                    setKept(v);
                    update({ visit: v.id, week: v.date }, "replace");
                  }}
                  onDone={(r) => {
                    setReservation(r);
                    setDemo("");
                  }}
                />
              ) : (
                <p className={styles.hint}>Choose a time to see where to go and save your seat.</p>
              )}
            </section>
          </>
        )}
      </main>

      <DemoControls value={demo} onChange={setDemo} />
    </div>
  );
}

function Arrow({ back = false }: { back?: boolean }) {
  return (
    <svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true" style={back ? { transform: "scaleX(-1)" } : undefined}>
      <path d="M4 10h12M11 5l5 5-5 5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
