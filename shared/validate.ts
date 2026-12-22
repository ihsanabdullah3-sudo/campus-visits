import type { FieldErrors, ReservationInput } from "./types.ts";

export const MAX_GUESTS = 3;

/** Used by the form for quick feedback and again by the API, which never trusts the form. */
export function validateReservation(input: ReservationInput): FieldErrors {
  const errors: FieldErrors = {};
  if (!input.visitId) errors.visitId = "Choose a visit time.";
  if (input.name.trim().length < 2) errors.name = "Enter your name.";
  else if (input.name.length > 80) errors.name = "Use 80 characters or fewer.";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(input.email.trim())) errors.email = "Enter an email address like name@example.com.";
  if (!Number.isInteger(input.guests) || input.guests < 0 || input.guests > MAX_GUESTS) errors.guests = `Bring up to ${MAX_GUESTS} guests.`;
  if (input.access.length > 300) errors.access = "Use 300 characters or fewer.";
  return errors;
}
