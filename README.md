# Campus visits

A small booking page for campus tours, built with React, TypeScript and a REST API.
Larkmoor Community College, its programs and every visit are fictional.

A student picks a program and a time, leaves their details, and gets a confirmation. The page is built to hold up when things go wrong: a slow connection, a server that's down, or someone else taking the last seat.

![The desktop booking form alongside the selected nursing tour](screens/booking.png)

## Try the last-seat case

1. Open a visit, enter a fictional name and email, then select **Seat taken at the last second** in the review bar.
2. Choose **Save my seat**. The server returns a conflict. Switch to one of the suggested times without retyping your details.
3. Choose **Working normally**, then save again. [See the mobile recovery screen](screens/recovery.png).

The [reservation endpoint](server/api.ts) checks capacity. The [form](src/components/ReserveForm.tsx) handles the conflict and reuses a booking key when a reply is lost. [Browser tests](test/browser.mjs) use a fixed date for repeatable availability. The running demo uses the current date.

## Run it

You need Node 24.2 or newer.

```
npm ci
npm run dev
```

To run the finished build with its API: `npm run build`, then `npm start`, then open http://127.0.0.1:4180.

The bar at the bottom of the page switches between a normal connection, a slow one, a server that's down, and a seat taken at the last second.

## Test it

```
npm test               # API rules, dates and the API client
npm run build
npm run test:browser   # the built page in headless Chrome
```

The browser test needs Chrome. If it isn't found, set `CHROME` to its path.

## The API

| Request | What it returns |
| --- | --- |
| `GET /api/programs` | The four programs |
| `GET /api/visits?program=&week=` | One week of visits, any closed days, and the next open week if this one has nothing to book |
| `POST /api/reservations` | `201` booked, `409` seat taken with nearby times, `422` which fields need fixing |

## Where things are

- `server/api.ts` is the whole API: one function from `Request` to `Response`. The dev server, the Node server and the tests all call it.
- `server/schedule.ts` holds the weekly pattern and the closed days.
- `shared/` has the types, dates and validation used by both sides.
- `src/api/` talks to the API. `src/components/` is what you see.

## Decisions worth knowing

- **Closed days can't be booked.** The API leaves them out and the page says why, instead of offering a time nobody can host.
- **Trying again is safe.** Each booking attempt carries a key. If the reply gets lost and the student presses the button again, the API returns the first booking instead of making a second one.
- **A late reply can't overwrite a newer choice.** Changing the program cancels the request in flight.
- **The address holds your place.** Program, week and visit are in the URL, so refresh, Back and shared links work.
- **Dates are plain text like `2027-01-14`.** They're formatted without a time zone shift, so nobody sees the day before.
- **No router, state or component library.** The page is small enough that they'd add more than they'd save.

## What it doesn't do

Bookings live in memory and reset when the server restarts. There's no sign-in, database or email. `X-Demo` exists only for the review bar and wouldn't belong on a real site.

## How it was made

Built with help from an AI coding assistant. Fonts are Bricolage Grotesque and Instrument Sans, both under the SIL Open Font License (texts in `src/fonts`).
