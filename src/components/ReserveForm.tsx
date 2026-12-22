import { type FormEvent, type ReactNode, useEffect, useRef, useState } from "react";
import { clock, longDay } from "../../shared/dates.ts";
import type { FieldErrors, Reservation, ReservationInput, Visit } from "../../shared/types.ts";
import { MAX_GUESTS, validateReservation } from "../../shared/validate.ts";
import { ApiError, type DemoMode, type Failure, reserve } from "../api/client.ts";
import styles from "./ReserveForm.module.css";

interface Props {
  visit: Visit;
  demo: DemoMode;
  onBack: () => void;
  onSwitch: (visit: Visit) => void;
  onDone: (reservation: Reservation) => void;
}

type Details = Omit<ReservationInput, "visitId">;
const order = ["name", "email", "guests", "access"] as const;

export function ReserveForm({ visit, demo, onBack, onSwitch, onDone }: Props) {
  const [details, setDetails] = useState<Details>({ name: "", email: "", guests: 0, access: "" });
  const [errors, setErrors] = useState<FieldErrors>({});
  const [failure, setFailure] = useState<Failure | null>(null);
  const [sending, setSending] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const form = useRef<HTMLFormElement>(null);
  const alertBox = useRef<HTMLDivElement>(null);
  /** One key per distinct request. Trying again after a lost reply reuses it, so nobody is booked twice. */
  const attempt = useRef({ body: "", key: "" });

  // Move to the details when a time is picked, including when a shared link opens on one.
  useEffect(() => {
    heading.current?.focus({ preventScroll: true });
    heading.current?.scrollIntoView({ block: "nearest" });
  }, [visit.id]);

  useEffect(() => {
    if (failure) alertBox.current?.focus();
  }, [failure]);

  const set = <K extends keyof Details>(key: K, value: Details[K]) => {
    setDetails((d) => ({ ...d, [key]: value }));
    if (errors[key]) setErrors((e) => ({ ...e, [key]: undefined }));
  };

  const showErrors = (found: FieldErrors) => {
    setErrors(found);
    const first = order.find((k) => found[k]);
    if (first) (form.current?.elements.namedItem(first) as HTMLElement | null)?.focus();
  };

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (sending) return;
    const input: ReservationInput = { ...details, visitId: visit.id };
    const found = validateReservation(input);
    setFailure(null);
    if (Object.keys(found).length) return showErrors(found);

    const body = JSON.stringify(input);
    if (attempt.current.body !== body) attempt.current = { body, key: crypto.randomUUID() };
    setSending(true);
    try {
      onDone(await reserve(input, attempt.current.key, demo));
    } catch (error) {
      const why: Failure = error instanceof ApiError ? error.failure : { kind: "server" };
      if (why.kind === "invalid") showErrors(why.fields);
      else setFailure(why);
      setSending(false);
    }
  }

  const describe = (key: keyof FieldErrors) => (errors[key] ? { "aria-invalid": true, "aria-describedby": `${key}-error` } : {});

  return (
    <form ref={form} className={styles.form} onSubmit={submit} noValidate>
      <button type="button" className={styles.back} onClick={onBack}>Change time</button>
      <h2 ref={heading} tabIndex={-1}>
        <span>{longDay(visit.date)}</span> <span>at {clock(visit.time)}</span>
      </h2>
      <p className={styles.where}>
        {visit.title}
        <br />
        {visit.place}
      </p>

      {failure && (
        <div ref={alertBox} tabIndex={-1} className={styles.failure} role="alert">
          {failure.kind === "full" ? (
            <>
              <p>{failure.seatsLeft ? `Only ${failure.seatsLeft} left at this time, not enough for your group.` : "Someone just took the last seat at this time."} Your details are still here.</p>
              {failure.alternatives.length > 0 && (
                <ul>
                  {failure.alternatives.map((v) => (
                    <li key={v.id}>
                      <button
                        type="button"
                        onClick={() => {
                          setFailure(null);
                          onSwitch(v);
                        }}
                      >
                        Switch to {longDay(v.date)} at {clock(v.time)}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </>
          ) : (
            <p>
              {failure.kind === "offline" ? "You seem to be offline. " : failure.kind === "timeout" ? "We didn’t hear back in time. " : "Something went wrong on our side. "}
              Your details are still here. It’s safe to try again, you won’t be booked twice.
            </p>
          )}
        </div>
      )}

      <Field id="name" label="Your name" error={errors.name}>
        <input id="name" name="name" autoComplete="name" value={details.name} onChange={(e) => set("name", e.target.value)} {...describe("name")} />
      </Field>
      <Field id="email" label="Email" error={errors.email}>
        <input id="email" name="email" type="email" inputMode="email" autoComplete="email" value={details.email} onChange={(e) => set("email", e.target.value)} {...describe("email")} />
      </Field>
      <Field id="guests" label="Guests coming with you" error={errors.guests}>
        <select id="guests" name="guests" value={details.guests} onChange={(e) => set("guests", Number(e.target.value))} {...describe("guests")}>
          {Array.from({ length: MAX_GUESTS + 1 }, (_, n) => (
            <option key={n} value={n}>{n === 0 ? "Just me" : n}</option>
          ))}
        </select>
      </Field>
      <Field id="access" label="Anything we should set up for you? (optional)" error={errors.access}>
        <textarea id="access" name="access" rows={3} value={details.access} onChange={(e) => set("access", e.target.value)} {...describe("access")} />
      </Field>

      <button type="submit" className={styles.submit} aria-disabled={sending}>{sending ? "Saving your seat" : "Save my seat"}</button>
      <p className="sr" role="status">{sending ? "Saving your seat" : ""}</p>
    </form>
  );
}

function Field({ id, label, error, children }: { id: string; label: string; error?: string; children: ReactNode }) {
  return (
    <div className={styles.field}>
      <label htmlFor={id}>{label}</label>
      {children}
      {error && <p id={`${id}-error`} className={styles.error}>{error}</p>}
    </div>
  );
}
