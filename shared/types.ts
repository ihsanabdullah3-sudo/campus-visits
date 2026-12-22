/** The contract between the API and the page. Dates are plain 'YYYY-MM-DD' in the college's own calendar. */
export type ProgramId = "nursing" | "welding" | "culinary" | "hvac";

export interface Program {
  id: ProgramId;
  name: string;
}

export interface Visit {
  id: string;
  program: ProgramId;
  title: string;
  date: string;
  /** 24-hour 'HH:MM', college time. */
  time: string;
  minutes: number;
  place: string;
  seatsLeft: number;
}

export interface Closure {
  date: string;
  reason: string;
}

export interface VisitsResponse {
  week: string;
  visits: Visit[];
  closures: Closure[];
  hasEarlier: boolean;
  hasLater: boolean;
  /** First open visit after this week, sent only when the week has none. */
  next: { week: string; date: string } | null;
}

export interface ReservationInput {
  visitId: string;
  name: string;
  email: string;
  guests: number;
  access: string;
}

export interface Reservation {
  code: string;
  visit: Visit;
  name: string;
  email: string;
  guests: number;
}

export type FieldErrors = Partial<Record<"visitId" | "name" | "email" | "guests" | "access", string>>;

export type ApiErrorBody =
  | { error: "invalid"; fields: FieldErrors }
  | { error: "visit_full"; seatsLeft: number; alternatives: Visit[] }
  | { error: "bad_request" | "not_found" | "unavailable" };
