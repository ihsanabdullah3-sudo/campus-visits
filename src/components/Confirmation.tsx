import { useEffect, useRef } from "react";
import { clock, longDay } from "../../shared/dates.ts";
import type { Reservation } from "../../shared/types.ts";
import styles from "./Confirmation.module.css";

export function Confirmation({ reservation: r, onAnother }: { reservation: Reservation; onAnother: () => void }) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    heading.current?.focus();
    window.scrollTo({ top: 0 });
  }, []);
  const people = r.guests ? `${r.name} and ${r.guests} ${r.guests === 1 ? "guest" : "guests"}` : r.name;
  return (
    <section className={styles.done} aria-labelledby="done-title">
      <h1 id="done-title" ref={heading} tabIndex={-1}>You’re on the list for {longDay(r.visit.date)}</h1>
      <dl>
        <div><dt>Time</dt><dd>{clock(r.visit.time)}, {r.visit.minutes} minutes</dd></div>
        <div><dt>Visit</dt><dd>{r.visit.title}</dd></div>
        <div><dt>Go to</dt><dd>{r.visit.place}</dd></div>
        <div><dt>Who</dt><dd>{people}</dd></div>
        <div><dt>Code</dt><dd>{r.code}</dd></div>
      </dl>
      <p>This is a sample, so no email was sent and no real seat was saved.</p>
      <button type="button" onClick={onAnother}>Book another visit</button>
    </section>
  );
}
