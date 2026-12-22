import { clock, longDay, shortDay } from "../../shared/dates.ts";
import type { Program, Visit, VisitsResponse } from "../../shared/types.ts";
import type { Failure } from "../api/client.ts";
import styles from "./VisitList.module.css";

interface Props {
  data: VisitsResponse | null;
  programs: Program[];
  failure: Failure | null;
  loading: boolean;
  chosenId: string;
  onChoose: (visit: Visit) => void;
  onWeek: (week: string) => void;
  onRetry: () => void;
}

const problem: Record<Failure["kind"], string> = {
  offline: "You seem to be offline. Check your connection, then try again.",
  timeout: "This is taking longer than it should. Try again in a moment.",
  server: "We couldn’t load the visit times. Nothing you’ve picked is lost.",
  invalid: "We couldn’t load the visit times. Try again.",
  full: "We couldn’t load the visit times. Try again.",
};

export function VisitList({ data, programs, failure, loading, chosenId, onChoose, onWeek, onRetry }: Props) {
  const status = loading ? "Loading visit times" : failure ? "" : data ? `${data.visits.length} visits this week` : "";
  return (
    <div className={styles.wrap} aria-busy={loading}>
      <p className="sr" role="status">{status}</p>

      {failure && (
        <div className={styles.notice} role="alert">
          <p>{problem[failure.kind]}</p>
          <button type="button" onClick={onRetry}>Try again</button>
        </div>
      )}

      {!data && loading && <Skeleton />}
      {data && !failure && <Days data={data} programs={programs} stale={loading} chosenId={chosenId} onChoose={onChoose} onWeek={onWeek} />}
    </div>
  );
}

type DaysProps = Pick<Props, "programs" | "chosenId" | "onChoose" | "onWeek"> & { data: VisitsResponse; stale: boolean };

function Days({ data, programs, stale, chosenId, onChoose, onWeek }: DaysProps) {
  const dates = [...new Set([...data.visits.map((v) => v.date), ...data.closures.map((c) => c.date)])].sort();
  return (
    <div className={styles.days} data-stale={stale || undefined}>
      {data.next && (
        <div className={styles.notice}>
          <p>{data.visits.length ? "Every visit this week is full." : "No visits to book this week."} The next open one is {longDay(data.next.date)}.</p>
          <button type="button" onClick={() => onWeek(data.next!.week)}>Go to that week</button>
        </div>
      )}
      {dates.map((date) => {
        const closed = data.closures.find((c) => c.date === date);
        return (
          <section key={date} className={styles.day}>
            <h3>{shortDay(date)}</h3>
            {closed ? (
              <p className={styles.closed}>No visits. {closed.reason}</p>
            ) : (
              <ul>
                {data.visits.filter((v) => v.date === date).map((v) => (
                  <Row key={v.id} visit={v} program={programs.find((p) => p.id === v.program)?.name} chosen={v.id === chosenId} disabled={stale} onChoose={onChoose} />
                ))}
              </ul>
            )}
          </section>
        );
      })}
    </div>
  );
}

function Row({ visit: v, program, chosen, disabled, onChoose }: { visit: Visit; program?: string; chosen: boolean; disabled: boolean; onChoose: (v: Visit) => void }) {
  const full = v.seatsLeft === 0;
  return (
    <li className={styles.row} data-full={full || undefined}>
      <button
        type="button"
        id={`choose-${v.id}`}
        aria-pressed={chosen}
        disabled={full || disabled}
        onClick={() => onChoose(v)}
      >
        <span className={styles.time}>{clock(v.time)}</span>
        <span className={styles.what}>
          <b>{v.title}</b>
          <span>{program ? `${program}, ` : ""}{v.minutes} minutes</span>
        </span>
        <span className={styles.seats} data-low={(v.seatsLeft > 0 && v.seatsLeft <= 3) || undefined}>
          {full ? "Full" : v.seatsLeft === 1 ? "1 seat" : `${v.seatsLeft} seats`}
        </span>
      </button>
    </li>
  );
}

function Skeleton() {
  return (
    <div className={styles.skeleton} aria-hidden="true">
      {[0, 1, 2, 3].map((i) => (
        <span key={i} />
      ))}
    </div>
  );
}
