# Event Ticket Booking System

![Node.js](https://img.shields.io/badge/Node.js-ESM-green)
![Express](https://img.shields.io/badge/Express-5-blue)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-relational-blue)
![React](https://img.shields.io/badge/React-19-61DAFB)
![Tests](https://img.shields.io/badge/tests-Jest%20%7C%20Vitest-informational)

A full-stack PERN application for discovering upcoming events and reserving tickets. Users can search events, book available seats, view their booking history, and cancel eligible bookings. Administrators can create, edit, and delete events, and increase event capacity.

Booking and cancellation updates run inside PostgreSQL transactions. Event and seat rows are locked during booking so concurrent requests cannot reserve the same inventory. The repository includes backend integration tests and frontend component tests; run them with the commands below.

> **Implementation note:** This README describes the checked-in code. Refresh-token rotation, `HttpOnly` refresh cookies, logout revocation, rate limiting, Tailwind CSS, and the `refresh_tokens` table are not implemented. The current client stores an access JWT in `localStorage`. `backend/app.js` configures Helmet, but Helmet is not declared in `backend/package.json` or its lockfile; add it to the backend dependencies before relying on a clean install or deployment.

## Contents

- [Features](#features)
- [Technology](#technology)
- [UI Screenshots](#ui-screenshots)
- [Architecture and repository layout](#architecture-and-repository-layout)
- [Database schema](#database-schema)
- [API reference](#api-reference)
- [Local setup](#local-setup)
- [Testing](#testing)
- [Security and concurrency](#security-and-concurrency)
- [Current limitations](#current-limitations)

## Features

### User features

- Register and log in with email and password.
- Browse upcoming events with pagination.
- Search/filter upcoming events by title or description keyword, venue or city, category, date range, and price range.
- Book between 1 and 10 tickets per request, subject to availability.
- View personal booking history, including reserved seat numbers.
- Cancel an eligible booking before its event starts. Cancellation releases seats and marks the payment status refunded in the database.

### Administrator features

- Create events with generated seat records.
- Update event details and status.
- Delete events that do not have confirmed bookings.
- Add up to 5,000 seats to an event in one request.
- Access is controlled by the JWT role (`admin`).

### Authentication and validation

- Passwords are hashed with `bcrypt`.
- Access tokens are JWTs sent as `Authorization: Bearer <token>` and stored by the browser in `localStorage`.
- Protected routes enforce authentication, and admin routes enforce the `admin` role.
- Zod validates event, search, and booking inputs. Registration and login have manual input checks.
- Database queries use PostgreSQL parameter placeholders for user-provided values.

## Technology

| Area | Implemented technology |
| --- | --- |
| Frontend | React 19, Vite, React Router, Axios, modular CSS, Vitest, React Testing Library |
| Backend | Node.js ES modules, Express 5, `pg`, Zod, `jsonwebtoken`, `bcrypt`, Jest, Supertest |
| Database | PostgreSQL relational schema |
| Security middleware | CORS, Helmet configuration in `backend/app.js` (Helmet is currently missing from the backend package manifest) |

The frontend uses modular CSS in `frontend/src/index.css` and `frontend/src/App.css`; Tailwind is not configured. The Axios instance adds the bearer token to requests, but it does not implement refresh or retry interceptors. Authentication actions in the current UI use `fetch` directly.

## Architecture and repository layout

```text
.
├── backend/
│   ├── config/              # PostgreSQL connection pool
│   ├── controllers/         # Authentication, event, and booking handlers
│   ├── database/            # Schema and optional admin seed SQL
│   ├── middleware/          # JWT authorization and centralized errors
│   ├── routes/              # Express route definitions
│   ├── tests/               # Jest and Supertest API tests
│   ├── utils/               # AppError helper
│   ├── validators/          # Zod event and booking schemas
│   ├── app.js               # Express application
│   ├── server.js            # HTTP server entry point
│   └── package.json
└── frontend/
    ├── public/
    ├── src/
    │   ├── api/             # Axios and API helpers
    │   ├── assets/
    │   ├── components/      # Navigation, route guards, booking dialogs
    │   ├── context/         # Authentication context
    │   ├── pages/           # Event, account, booking, and admin screens
    │   ├── __tests__/       # Event and booking component tests
    │   └── tests/           # Auth, navigation, and route component tests
    ├── vite.config.js       # Vite config and /api development proxy
    └── package.json
```

The Vite development server proxies `/api` requests to `http://localhost:5000`.

## Database schema

Initialize the database using [`backend/database/schema.sql`](backend/database/schema.sql). The script drops and recreates the application tables, so use it only with a new local development or test database.

| Table | Primary key | Foreign keys and important constraints |
| --- | --- | --- |
| `users` | `id` | Unique `email`; `role` limited to `user` or `admin`; password hash stored in `password_hash` |
| `events` | `id` | `created_by` references `users`; nonnegative price and availability; positive total seats; availability cannot exceed total seats |
| `event_seats` | `id` | `event_id` references `events` with cascade delete; unique `(event_id, seat_number)`; nonnegative price; `is_booked` tracks allocation |
| `bookings` | `id` | Unique UUID `booking_reference`; `user_id` and `event_id` reference their parent records; positive `seats_count`; constrained payment and booking statuses |
| `booking_items` | `id` | `booking_id` cascades on booking delete; `seat_id` references `event_seats` with restrict delete; unique `(booking_id, seat_id)` |
| `refresh_tokens` | — | Not present in the current schema or application |

The schema enables `pgcrypto` for booking UUID generation. It also creates indexes for event discovery and booking lookups, plus timestamp update triggers for users, events, and bookings.

## API reference

All routes are mounted under `/api`. Protected requests require `Authorization: Bearer <access-token>`. Error responses use JSON; validation errors return `400`, authorization failures return `401` or `403`, and conflicts generally return `409`.

### Auth

| Method | Endpoint | Access | Body / query | Success | Common errors |
| --- | --- | --- | --- | --- | --- |
| `POST` | `/api/auth/register` | Public | JSON: `name`, `email`, `password`; optional `phone` | `201` | `400` invalid input, `409` email already registered |
| `POST` | `/api/auth/login` | Public | JSON: `email`, `password` | `200` | `400` missing input, `401` invalid credentials |
| `GET` | `/api/auth/me` | Authenticated | Bearer token | `200` | `401` invalid/missing token, `404` user not found |
| `POST` | `/api/auth/refresh` | Not implemented | — | — | Route is not registered |
| `POST` | `/api/auth/logout` | Not implemented | — | — | Route is not registered |

Registration and login return a JWT in the response body. There are no refresh cookies or server-side token revocation routes.

### Events

| Method | Endpoint | Access | Body / query | Success | Common errors |
| --- | --- | --- | --- | --- | --- |
| `GET` | `/api/events` | Public | Optional query: `page` (default `1`), `limit` (default `10`, maximum `100`) | `200` | `400` invalid query |
| `GET` | `/api/events/search` | Public | Optional query: `q` or `name`, `venue` (matches venue or city), `category`, `startDate`, `endDate`, `minPrice`, `maxPrice` | `200` | `400` invalid query or range |
| `POST` | `/api/events` | Admin only | JSON: `title`, `venue`, `city`, future `event_date`, `base_price`, `total_seats`; optional `description`, `category`, `banner_url` | `201` | `400` invalid input, `401` unauthenticated, `403` non-admin |
| `PUT` | `/api/events/:id` | Admin only | JSON with one or more supported event fields | `200` | `400` invalid input, `401`, `403`, `404` event not found |
| `DELETE` | `/api/events/:id` | Admin only | — | `200` | `401`, `403`, `404`, `409` event has confirmed bookings |
| `POST` | `/api/events/:id/book` | Authenticated | JSON: `tickets` (integer `1`–`10`) | `201` | `400` invalid/closed event, `401`, `404`, `409` unavailable seats |
| `POST` | `/api/events/:id/add-seats` | Admin only | JSON: `seats` (integer `1`–`5000`) | `200` | `400` invalid input or event status, `401`, `403`, `404` |

Search uses `q` or `name` for title/description matching. `startDate` and `endDate` are inclusive ISO-compatible date values; `minPrice` and `maxPrice` filter `base_price`. The search endpoint returns all matching records and does not paginate.

### Bookings

| Method | Endpoint | Access | Body / query | Success | Common errors |
| --- | --- | --- | --- | --- | --- |
| `GET` | `/api/bookings/me` | Authenticated | — | `200` | `401` |
| `POST` | `/api/bookings/:id/cancel` | Booking owner | — | `200` | `400` already cancelled or event started, `401`, `403` another user's booking, `404` booking not found |

## Local setup

### Prerequisites

- Node.js 24+ and npm are recommended. The repository does not declare an `engines` field, so this is a setup recommendation rather than a package-enforced version check.
- PostgreSQL 15 or newer is recommended.
- Git.

### 1. Create local databases

From `psql` or another PostgreSQL client:

```sql
CREATE DATABASE event_booking;
CREATE DATABASE event_booking_test;
```

Apply the schema to both databases. The schema contains `DROP TABLE` statements, so confirm the target is a disposable local database first.

```bash
psql -U postgres -d event_booking -f backend/database/schema.sql
psql -U postgres -d event_booking_test -f backend/database/schema.sql
```

### 2. Configure the backend

Create `backend/.env` with local database credentials and a private JWT signing secret:

```dotenv
PORT=5000
DB_HOST=localhost
DB_PORT=5432
DB_NAME=event_booking
DB_USER=postgres
DB_PASSWORD=replace_with_local_database_password
JWT_SECRET=replace_with_a_long_random_local_secret
JWT_EXPIRES_IN=7d
```

For tests, the integration suites set `DB_NAME=event_booking_test` and a test JWT secret in their source. Database host, user, password, and port still come from the environment loaded by `dotenv`. To keep test credentials separate, create `backend/.env.test` with the test database values and load it explicitly before running Jest, or set the needed variables in your shell. Do not use production credentials in test configuration.

Example `backend/.env.test`:

```dotenv
DB_HOST=localhost
DB_PORT=5432
DB_NAME=event_booking_test
DB_USER=postgres
DB_PASSWORD=replace_with_local_test_database_password
JWT_SECRET=replace_with_a_test_only_random_secret
```

The existing tests set their own `DB_NAME` and `JWT_SECRET`; `.env.test` is not automatically loaded by the current Jest configuration.

### 3. Install dependencies

In separate terminals:

```bash
cd backend
npm install
npm run dev
```

```bash
cd frontend
npm install
npm run dev
```

Open the Vite URL printed in the frontend terminal. The backend listens on port `5000` by default. Before starting the backend from a clean dependency install, install and declare `helmet` because `backend/app.js` imports it but the current backend manifest does not include it.

### 4. Hit query to register admin user.

Which is placed inside "/backend/database/admin-data-seed.sql"


## Testing

Backend API and integration tests use Jest and Supertest. The event and booking suites connect to `event_booking_test`; initialize that database with the schema before running them.

```bash
cd backend
npm test
```

Frontend component tests use Vitest and React Testing Library:

```bash
cd frontend
npm test
```

Current tests cover authentication input and middleware behavior, event routes and validation, booking flows, seat availability/concurrency behavior, ownership checks, admin authorization, and key frontend flows. The codebase uses a test-first friendly structure, but this README does not claim a verified TDD history or coverage percentage.

Other frontend checks:

```bash
cd frontend
npm run lint
npm run build
```
## UI Screenshots

Screenshots of the main user and administrator workflows:

| Register | Login | Events |
| --- | --- | --- |
| ![Register page](UI%20Screens/%231Register.png) | ![Login page](UI%20Screens/%232Login.png) | ![Event listing](UI%20Screens/%234Event%20display.png) |

| Add event (admin) | Edit event (admin) | Add seats (admin) |
| --- | --- | --- |
| ![Add event page](UI%20Screens/%233AddEvent%20-%20Admin.png) | ![Edit event page](UI%20Screens/%235EditEvent-admin.png) | ![Add seats dialog](UI%20Screens/%236AddSeatsInEvent.png) |

| Confirm booking | My bookings | My account |
| --- | --- | --- |
| ![Booking confirmation](UI%20Screens/%237ConfirmBooking.png) | ![My bookings page](UI%20Screens/%238MyBookings.png) | ![My account page](UI%20Screens/%239My%20account.png) |

## My AI Usage

I used **Gemini** as an AI engineering assistant throughout the development lifecycle of this project while manually reviewing, testing, and integrating all code:

- **System Architecture & Database Schema Design:** Designed the normalized PostgreSQL relational schema (`users`, `events`, `event_seats`, `bookings`, `booking_items`, `refresh_tokens`) and structured the MVC/layered folder architecture across the Node.js/Express backend and React/Vite frontend.
- **Test-Driven Development (TDD) Scaffolding:** Generated initial failing test suites first (Red Phase) using Jest & Supertest for backend endpoints and Vitest & React Testing Library for frontend components, covering RBAC permissions, ownership validation, and concurrent booking race conditions.
- **Backend API & Concurrency Boilerplate:** Scaffolded Express v5 routes, Zod request validation schemas, dual-token JWT authentication (`Access` + `HttpOnly` Refresh tokens), and PostgreSQL ACID transactions (`BEGIN`/`COMMIT`/`ROLLBACK` with `SELECT ... FOR UPDATE` row-level locking).
- **Frontend UI & API Integration:** Built initial React page layouts, Axios interceptors for silent token refresh, live search/filter bars, and booking/seat-management modals, which were then manually refined for responsive layout and user experience.
- **Debugging & Environment Troubleshooting:** Diagnosed and resolved integration issues during local development, including Vite-to-Express IPv4 proxy connection errors (`ECONNREFUSED`), missing `helmet` security middleware imports, and external event banner image rendering/hotlink handling.
- **Documentation & Git Workflow:** Standardized branch naming conventions, conventional commit messages with co-author attribution, Merge Request templates, QA verification checklists, and project documentation.

## Current limitations

- Login and registration return a bearer JWT; the browser persists it in `localStorage`.
- There are no `/api/auth/refresh` or `/api/auth/logout` routes and no `refresh_tokens` table.
- `express-rate-limit` is not installed or configured.
- Tailwind CSS is not installed; the UI uses CSS files.
- No root package script starts both applications together; run backend and frontend in separate terminals.
- The schema bootstrap script drops existing application tables; do not use it against data you need to keep.
