# AI Development Prompts — Event Ticket Booking System - Antigravity Coding AI Agent

## Prompt 1: User Authentication & JWT Authorization (TDD)

```text
Build complete User Registration and Login authentication with JWT for my Event Ticket Booking System using strict Test-Driven Development (TDD) — write all tests FIRST before writing any implementation code.

Tech Stack & Project Structure
Backend: Node.js (ES Modules "type": "module"), Express v5, PostgreSQL (pg Pool already configured in backend/config/db.js), bcrypt, jsonwebtoken.
Frontend: React + Vite (frontend/), React Router, Tailwind CSS (or clean CSS), Axios/Fetch using Vite /api proxy.
Database Schema (users table): id (SERIAL PRIMARY KEY), name (VARCHAR 100), email (VARCHAR 150 UNIQUE), phone (VARCHAR 20), password_hash (TEXT), role (VARCHAR 20 DEFAULT 'user'), created_at, updated_at.
Step 1: Write All Tests First (Red Phase)
Before creating controllers, routes, or UI components, write failing tests covering:

Backend Integration & Unit Tests (using Jest + Supertest):
POST /api/auth/register:
Registers a new user, hashes password (never returns password_hash), returns 201 with user object and JWT token.
Fails with 400 if required fields (name, email, password) are missing or invalid.
Fails with 409 if email is already registered.
POST /api/auth/login:
Logs in with valid credentials, returns 200 with user info and JWT token.
Fails with 401 on wrong password or non-existent email.
GET /api/auth/me (Protected Route):
Returns 200 and current user profile when valid Authorization: Bearer <token> header is provided.
Fails with 401 if token is missing, malformed, or expired.
Frontend Component Tests (using Vitest + React Testing Library):
Register Form: Renders inputs (name, email, phone, password), validates empty fields, submits payload, stores token, and displays API error messages (e.g., duplicate email).
Login Form: Renders email and password inputs, submits credentials, updates Auth Context, and displays invalid credential errors.
Protected Route: Redirects unauthenticated users to /login.
Step 2: Backend Implementation (Green Phase)
Organize cleanly into modular MVC folders inside backend/:

backend/controllers/authController.js: registerUser, loginUser, getCurrentUser using parameterized SQL queries ($1, $2...) to prevent SQL injection.
backend/middleware/authMiddleware.js: Verify JWT token and attach req.user (id, role).
backend/routes/authRoutes.js: Mount /register, /login, and /me.
Export app separately from app.listen() in backend/server.js (or backend/app.js) so Supertest can test without port conflicts.
List exact npm install commands (including -D jest supertest and NODE_OPTIONS=--experimental-vm-modules for ES Module support).
Step 3: Frontend Implementation (Green Phase)
Organize cleanly inside frontend/src/:

context/AuthContext.jsx: Manage user, token (persisted in localStorage), login(), register(), and logout().
pages/Register.jsx & pages/Login.jsx: Clean, responsive forms with loading states and error feedback.
components/ProtectedRoute.jsx & components/Navbar.jsx: Show user name + Logout button when logged in, or Login/Register links when logged out.
List exact npm install commands (including -D vitest @testing-library/react @testing-library/jest-dom jsdom).
Provide the complete file-by-file code in exact TDD order (Tests first -> Backend -> Frontend -> Verification commands).
```

---

## Prompt 2: Event Management CRUD, Search Filters & Admin UI (TDD)

```text
Build a production-grade Event Management API & Frontend for my Event Ticket Booking System using strict Test-Driven Development (TDD) — write all failing tests FIRST before writing any implementation code.

1. Existing Stack & Project Context
Backend (backend/): Node.js (v24+, ES Modules "type": "module"), Express v5, PostgreSQL (pg Pool in backend/config/db.js), zod validation, AppError (backend/utils/AppError.js), centralized error middleware (backend/middleware/errorMiddleware.js), and existing auth middlewares protect & authorizeRoles('admin') (backend/middleware/authMiddleware.js).
Frontend (frontend/): React + Vite, React Router, Axios instance (frontend/src/api/axios.js), AuthContext (frontend/src/context/AuthContext.jsx), Tailwind CSS (or clean modular CSS).
Database Schema (events & event_seats tables in PostgreSQL):
events: id (SERIAL PRIMARY KEY), title (VARCHAR 200 NOT NULL), description (TEXT), category (VARCHAR 50 DEFAULT 'General'), venue (VARCHAR 200 NOT NULL), city (VARCHAR 100 NOT NULL), event_date (TIMESTAMPTZ NOT NULL), banner_url (TEXT), base_price (NUMERIC(10,2) >= 0), total_seats (INT > 0), available_seats (INT >= 0), status (VARCHAR 20 DEFAULT 'upcoming' CHECK IN ('upcoming', 'ongoing', 'completed', 'cancelled')), created_by (INT REFERENCES users(id)), created_at, updated_at.
event_seats: id (SERIAL PRIMARY KEY), event_id (INT REFERENCES events(id) ON DELETE CASCADE), seat_number (VARCHAR 15), tier (VARCHAR 30 DEFAULT 'Regular'), price (NUMERIC(10,2)), is_booked (BOOLEAN DEFAULT FALSE), locked_until (TIMESTAMPTZ).
2. Required API Endpoints & Business Rules
POST /api/events (Admin Only — protect, authorizeRoles('admin')):
Creates a new event with created_by = req.user.id, sets available_seats = total_seats automatically, and auto-generates seat rows in event_seats inside a PostgreSQL transaction (BEGIN / COMMIT / ROLLBACK) so event + seat creation is atomic.
Validates body via Zod: title, description, category, venue, city, event_date (must be in the future), banner_url (optional valid URL), base_price (>= 0), total_seats (positive integer).
Returns 201 with { success: true, event }.
GET /api/events (Public):
Returns all events where status = 'upcoming' and event_date >= NOW(), ordered by event_date ASC.
Supports pagination (page, limit, default page=1, limit=10) and returns { success: true, count, total, page, totalPages, events }.
GET /api/events/search (Public — register BEFORE /api/events/:id so search is not parsed as an :id):
Dynamically builds a safe, parameterized SQL WHERE clause ($1, $2...) supporting any combination of optional query parameters: - q or name: case-insensitive partial match (ILIKE) on title or description - venue: case-insensitive partial match (ILIKE) on venue or city - category: exact case-insensitive match (LOWER(category) = LOWER($n))
startDate & endDate: ISO date range filtering on event_date
minPrice & maxPrice: numeric range filtering on base_price
Validates query params with Zod (rejects non-numeric minPrice or minPrice > maxPrice with 400).
PUT /api/events/:id (Admin Only — protect, authorizeRoles('admin')):
Validates :id is a positive integer (400 if invalid) and allows partial updates (title, description, category, venue, city, event_date, banner_url, base_price, status).
Prevents reducing total_seats below already booked seats (total_seats - available_seats).
Returns 404 if event ID does not exist; 200 with updated { success: true, event }.
DELETE /api/events/:id (Admin Only — protect, authorizeRoles('admin')):
Deletes the event by ID (400 on invalid ID, 404 if not found).
Blocks deletion (409 Conflict) if confirmed bookings already exist for that event (instructing admin to set status = 'cancelled' instead).
Returns 200 with { success: true, message: 'Event deleted successfully' }.
3. Phase 1: Write All Tests First (Red Phase)
Output complete failing test suites before any implementation code:

Backend Integration & RBAC Tests (backend/tests/events.test.js using Jest + Supertest):

Test setup: create 1 admin user and 1 regular user in event_booking_test, obtain JWT tokens for both, and clean tables (TRUNCATE event_seats, events, users RESTART IDENTITY CASCADE) between test blocks.
POST /api/events:
201: Admin creates valid event; verifies available_seats === total_seats, created_by === admin.id, and seats created in event_seats.
403: Regular 'user' token is rejected.
401: Unauthenticated request is rejected.
400: Invalid payload (past event_date, negative base_price, total_seats <= 0, missing venue) returns Zod field errors.
GET /api/events:
200: Returns only 'upcoming' future events sorted by event_date ASC; excludes 'cancelled' or past events.
GET /api/events/search:
Filters accurately by name (partial case-insensitive), venue/city, category, startDate–endDate, minPrice–maxPrice, and combined filters; returns 400 on invalid query types (minPrice=abc or minPrice > maxPrice).
PUT /api/events/:id:
200: Admin updates event title/price/status.
403: Non-admin user blocked.
404: Non-existent event ID.
400: Non-numeric :id (e.g., /api/events/abc).
DELETE /api/events/:id:
200: Admin deletes event with no bookings; subsequent GET confirms removal.
403: Non-admin user blocked.
404: Non-existent event ID.
Frontend Component & Integration Tests (frontend/src/__tests__/Events.test.jsx using Vitest + React Testing Library):

Events Listing & Search Bar: Renders upcoming events list, triggers /api/events/search when filtering by keyword/category/price range, and displays an empty-state message when no events match.
Admin Event Form (Create / Edit): Renders form inputs, validates required fields, submits POST /api/events or PUT /api/events/:id, and displays API errors.
Role-Based UI Controls: Verifies Edit/Delete/Create Event buttons render ONLY when user.role === 'admin' and are hidden for regular users or guests.
4. Phase 2: Backend Implementation (Green Phase)
Organize cleanly into modular files:

backend/validators/eventValidator.js (Zod schemas for create, update, search query params, and :id param validation)
backend/controllers/eventController.js (createEvent, getUpcomingEvents, searchEvents, updateEvent, deleteEvent using strictly parameterized queries $1, $2...)
backend/routes/eventRoutes.js (Register /search BEFORE /:id, attach protect and authorizeRoles('admin') on write routes)
Register /api/events in backend/app.js
5. Phase 3: Frontend Implementation (Green Phase)
Organize cleanly inside frontend/src/:

api/eventsApi.js (API service functions wrapping Axios calls)
pages/EventsPage.jsx (Upcoming events grid + live filter/search bar for name, venue, category, date range, price range)
pages/AdminEventFormPage.jsx (Create & Edit event form protected by Admin route guard)
Update App.jsx & Navbar.jsx with routes and conditional Admin links.
6. Strict Output Order
All Backend & Frontend Tests first (Red Phase).
All Backend & Frontend Implementation files (Green Phase).
Exact commands to run the backend and frontend test suites and confirm 100% passing tests.
```

---

## Prompt 3: Ticket Booking, Seat Allocation & Cancellation (TDD & Concurrency)

```text
Build a **production-grade Ticket Booking & Seat Management system (Backend + Frontend)** for my **Event Ticket Booking System** using strict **Test-Driven Development (TDD)** — write all failing tests FIRST before writing any implementation code.

---

### 1. Existing Stack & Database Context
- **Backend (`backend/`):** Node.js (v24+, ES Modules `"type": "module"`), Express v5, PostgreSQL (`pg` Pool in `backend/config/db.js`), `zod` validation, `AppError` (`backend/utils/AppError.js`), centralized error middleware (`backend/middleware/errorMiddleware.js`), and existing auth middlewares `protect` & `authorizeRoles('admin')` (`backend/middleware/authMiddleware.js`).
- **Frontend (`frontend/`):** React + Vite, React Router, Axios instance (`frontend/src/api/axios.js`), `AuthContext` (`frontend/src/context/AuthContext.jsx`), Tailwind CSS (or clean modular CSS).
- **Database Schema (`events`, `event_seats`, `bookings`, `booking_items` in PostgreSQL):**
  - `events`: `id`, `title`, `venue`, `city`, `event_date`, `base_price`, `total_seats`, `available_seats`, `status` (`'upcoming' | 'ongoing' | 'completed' | 'cancelled'`).
  - `event_seats`: `id`, `event_id`, `seat_number`, `tier`, `price`, `is_booked` (`BOOLEAN DEFAULT FALSE`).
  - `bookings`: `id (SERIAL PRIMARY KEY)`, `booking_reference (UUID)`, `user_id (INT REFERENCES users(id))`, `event_id (INT REFERENCES events(id))`, `seats_count (INT > 0)`, `total_amount (NUMERIC(10,2))`, `payment_status (VARCHAR 20 DEFAULT 'paid')`, `booking_status (VARCHAR 20 DEFAULT 'confirmed' CHECK IN ('confirmed', 'cancelled'))`, `booked_at`, `updated_at`.
  - `booking_items`: `id`, `booking_id (INT REFERENCES bookings(id))`, `seat_id (INT REFERENCES event_seats(id))`, `price_paid (NUMERIC(10,2))`.

---

### 2. Required API Endpoints & Production Concurrency Rules
All endpoints below require authentication (`protect`).

1. **`POST /api/events/:id/book` (Authenticated Users):**
  - Validates `:id` (positive integer) and body `{ "tickets": number }` via Zod (integer `>= 1`, max `10` per transaction to prevent scalping).
  - **Concurrency & ACID Transaction (`BEGIN` → `COMMIT` / `ROLLBACK`):**
    - Lock the target event row with `SELECT * FROM events WHERE id = $1 FOR UPDATE` so simultaneous booking requests cannot race or overbook.
    - Reject with `404` if event does not exist; reject with `400` if `event.status !== 'upcoming'` or `event.event_date <= NOW()`.
    - Reject with `409 Conflict` if `event.available_seats < tickets` (e.g., `"Not enough seats available"`).
    - Select `tickets` unbooked seats from `event_seats` (`WHERE event_id = $1 AND is_booked = FALSE ORDER BY id ASC LIMIT $2 FOR UPDATE`), mark them `is_booked = TRUE`, calculate `total_amount = tickets * event.base_price`, insert into `bookings` (`payment_status = 'paid'`, `booking_status = 'confirmed'`), insert linked rows into `booking_items`, and decrement `events.available_seats` by `tickets`.
  - Returns `201` with `{ success: true, booking, seats }`.

2. **`POST /api/events/:id/add-seats` (Admin Only — `protect`, `authorizeRoles('admin')`):**
- Validates `:id` and body `{ "seats": number }` via Zod (positive integer `>= 1`, max `5000`).
  - Inside a PostgreSQL transaction (`FOR UPDATE` on `events`):
    - Reject with `404` if event not found; reject with `400` if `event.status === 'cancelled'` or `'completed'`.
    - Increment both `total_seats` and `available_seats` by `seats`.
    - Generate `seats` new rows in `event_seats` continuing sequentially from the existing seat count (e.g., `S-101`, `S-102`...) with `price = event.base_price`.
  - Returns `200` with `{ success: true, event, addedSeats: seats }`.

3. **`GET /api/bookings/me` (Authenticated Users):**
- Fetches all bookings belonging to `req.user.id` joined with `events` (`title`, `venue`, `city`, `event_date`, `banner_url`, `status`) and aggregated booked `seat_numbers`, ordered by `booked_at DESC`.
  - Returns `200` with `{ success: true, count, bookings }`.

4. **`POST /api/bookings/:id/cancel` (Authenticated Users — Owner Only):**
- Validates `:id` (positive integer).
  - Inside a PostgreSQL transaction (`FOR UPDATE` on `bookings` and `events`):
    - Reject with `404` if booking does not exist.
    - **Strict Ownership Check:** Reject with `403 Forbidden` if `booking.user_id !== req.user.id` (even for other users; only the user who made the booking can cancel it).
    - Reject with `400` if `booking.booking_status === 'cancelled'` (idempotency guard: prevent double-cancelling and inflating `available_seats`).
    - Reject with `400` if the event has already started or completed (`event.event_date <= NOW()`).
    - Update `bookings.booking_status = 'cancelled'` and `payment_status = 'refunded'`, release the linked seats in `event_seats` (`is_booked = FALSE`), and increment `events.available_seats` by `booking.seats_count`.
  - Returns `200` with `{ success: true, message: 'Booking cancelled successfully', booking }`.

---

### 3. Phase 1: Write All Tests First (Red Phase)
Output complete failing test suites **before** any implementation code:

1. **Backend Integration, Ownership & Concurrency Tests (`backend/tests/bookings.test.js` using Jest + Supertest):**
  - Setup: create 1 `admin`, `userA`, and `userB`, plus an upcoming event with `10` seats (`base_price = 500`), cleaning tables (`TRUNCATE booking_items, bookings, event_seats, events, users RESTART IDENTITY CASCADE`) between test cases.
  - **`POST /api/events/:id/book`:**
    - `201`: `userA` books `2` tickets → verifies `available_seats` drops from `10` to `8`, `total_amount === 1000`, and `2` rows in `event_seats` have `is_booked = true`.
    - `409`: Fails when requesting more tickets than `available_seats` (e.g., `9` tickets when `8` remain) and verifies `available_seats` stays `8` (transaction rollback).
    - **Race Condition / Concurrency Test:** Fire two simultaneous `Promise.all` requests for `6` tickets each when only `10` seats exist → asserts one succeeds with `201` and one fails with `409`, leaving `available_seats === 4` (never negative).
    - `400`: Rejects `tickets <= 0`, non-integer `tickets`, or booking a `'cancelled'` / past event.
    - `401`: Rejects unauthenticated requests.
  - **`POST /api/events/:id/add-seats`:**
    - `200`: Admin adds `50` seats → verifies `total_seats === 60`, `available_seats === 60`, and `60` total rows in `event_seats`.
    - `403`: Regular user (`userA`) is blocked.
    - `400` / `404`: Invalid seat count (`0` or `-5`) or non-existent event ID.
  - **`GET /api/bookings/me`:**
    - `200`: Returns only `userA`'s bookings with event details and seat numbers; excludes `userB`'s bookings.
  - **`POST /api/bookings/:id/cancel`:**
    - `200`: `userA` cancels their own booking → verifies `booking_status === 'cancelled'`, `available_seats` increases back by `2`, and `event_seats.is_booked` resets to `false`.
    - `403`: `userB` attempting to cancel `userA`'s booking is strictly rejected (`403 Forbidden`), and seats remain booked.
    - `400`: Attempting to cancel an already-cancelled booking a second time fails without double-incrementing `available_seats`.
    - `404`: Non-existent booking ID.

2. **Frontend Component & Integration Tests (`frontend/src/__tests__/Bookings.test.jsx` using Vitest + React Testing Library):**
- **Book Tickets Modal / Form:** Allows selecting ticket count (bounded by `available_seats`), displays live calculated total price, calls `POST /api/events/:id/book`, and shows confirmation or sold-out error alerts.
  - **My Bookings Page (`MyBookingsPage.jsx`):** Renders user's bookings with status badges (`confirmed` / `cancelled`), seat numbers, and a "Cancel Booking" button (hidden for already cancelled bookings) that triggers `POST /api/bookings/:id/cancel` and updates UI state.
  - **Admin Add Seats Control:** Renders "Add Seats" input/modal only when `user.role === 'admin'` and submits `POST /api/events/:id/add-seats`.

---

### 4. Phase 2: Backend Implementation (Green Phase)
Organize cleanly into modular files:
- `backend/validators/bookingValidator.js` (Zod schemas for `bookTicketsSchema`, `addSeatsSchema`, and `:id` param validation)
- `backend/controllers/bookingController.js` (`bookEventTickets`, `addEventSeats`, `getMyBookings`, `cancelBooking` using `pool.connect()` transactions and parameterized queries)
- `backend/routes/bookingRoutes.js` & mount routes cleanly in `backend/routes/eventRoutes.js` (for `/:id/book` and `/:id/add-seats`) and `backend/app.js` (`/api/bookings`)

---

### 5. Phase 3: Frontend Implementation (Green Phase)
Organize cleanly inside `frontend/src/`:
- `api/bookingsApi.js` (`bookTickets`, `addSeats`, `getMyBookings`, `cancelBooking`)
- `components/BookTicketModal.jsx` & `components/AddSeatsModal.jsx` (integrated into `EventsPage.jsx`)
- `pages/MyBookingsPage.jsx` (Protected user dashboard displaying booking history, reference UUID, seat numbers, and cancel action)
- Update `App.jsx` & `Navbar.jsx` with `/my-bookings` route and navigation link.

---

### 6. Strict Output Order
1. **All Backend & Frontend Tests first (Red Phase).**
2. **All Backend & Frontend Implementation files (Green Phase).**
3. Exact commands to run the backend and frontend test suites and verify 100% passing tests.
```

---

## Prompt 4: Project README.md Documentation Generation

```text
Generate a **production-grade, developer-ready `README.md`** in clean Markdown for my **Event Ticket Booking System** built on the PERN stack.

### 1. Project Context & Technical Architecture
Include accurate, structured documentation reflecting the exact implementation of this repository:
- **Project Overview:** Full-stack Event Ticket Booking System enabling users to browse/search upcoming events, book tickets with real-time seat allocation, view booking history, and cancel their own bookings, while admins manage events and dynamically expand seat capacity.
- **Tech Stack:**
  - **Frontend:** React, Vite, React Router, Axios (with silent JWT refresh interceptor), Tailwind CSS / modular CSS, Vitest & React Testing Library.
  - **Backend:** Node.js (v24+, ES Modules `"type": "module"`), Express v5, PostgreSQL (`pg` connection pool), Zod schema validation, JWT (Access + `HttpOnly` Refresh token rotation), `helmet` (with configured CSP), `express-rate-limit`, Jest & Supertest.
  - **Database:** PostgreSQL relational schema (`users`, `events`, `event_seats`, `bookings`, `booking_items`, `refresh_tokens`).

---

### 2. Required Sections to Include in `README.md`
1. **Project Title, Badges & Executive Summary:**
  - Clear description of core capabilities, ACID concurrency guarantees, and TDD engineering workflow.
2. **Key Features (User vs. Admin Roles):**
  - **Authentication & Security:** Registration, login, silent token refresh via `HttpOnly` cookies, logout revocation, Role-Based Access Control (`user` vs. `admin`), rate limiting, and parameterized SQL queries.
  - **Event Management & Search:** Upcoming event feed with pagination, multi-criteria filtering (keyword, venue/city, category, date range, price range), and admin CRUD with atomic seat generation.
  - **Ticket Booking & Seat Allocation:** Concurrency-safe ticket booking using PostgreSQL row-level locking (`SELECT ... FOR UPDATE`), admin seat expansion (`add-seats`), personal booking history (`/my-bookings`), and owner-restricted booking cancellation with automatic seat release.
3. **System Architecture & Folder Structure:**
  - Clean ASCII directory tree for `backend/` (`config/`, `controllers/`, `middleware/`, `routes/`, `validators/`, `utils/`, `tests/`) and `frontend/` (`src/api/`, `src/components/`, `src/context/`, `src/pages/`, `src/__tests__/`).
4. **Database Schema Overview:**
  - Summary table of all core PostgreSQL tables (`users`, `events`, `event_seats`, `bookings`, `booking_items`, `refresh_tokens`), their primary/foreign keys, and key constraints.
5. **Complete API Reference Table:**
  - Group endpoints by **Auth**, **Events**, and **Bookings**, listing `Method`, `Endpoint`, `Access` (`Public`, `Authenticated`, `Admin Only`, `Booking Owner`), `Request Body / Query Params`, and `Success / Error Status Codes`:
    - `POST /api/auth/register`, `POST /api/auth/login`, `POST /api/auth/refresh`, `POST /api/auth/logout`, `GET /api/auth/me`
    - `GET /api/events`, `GET /api/events/search`, `POST /api/events`, `PUT /api/events/:id`, `DELETE /api/events/:id`
    - `POST /api/events/:id/book`, `POST /api/events/:id/add-seats`, `GET /api/bookings/me`, `POST /api/bookings/:id/cancel`
6. **Local Setup & Installation Guide (Step-by-Step):**
  - Prerequisites (Node.js v24+, PostgreSQL 15+, npm).
  - Database creation and schema initialization commands.
  - Complete `.env.example` templates for both `backend/.env` and `backend/.env.test` (using placeholder secrets, never real credentials).
  - Commands to install dependencies and run both `backend` and `frontend` concurrently (`npm run dev`).
  - Quick SQL snippet to promote a registered user to `admin` for testing admin workflows.
7. **Testing & TDD Verification:**
  - Commands to run backend integration/concurrency tests (`cd backend && npm test`) and frontend component tests (`cd frontend && npm test`).
  - Brief explanation of critical edge cases covered (simultaneous overbooking race conditions, ownership authorization, token rotation, and RBAC enforcement).
8. **Security & Concurrency Highlights:**
  - Explain how `BEGIN` / `COMMIT` / `ROLLBACK` + `FOR UPDATE` prevents double-booking under concurrent traffic, and how Zod + parameterized queries prevent injection.

---

### 3. Formatting Constraints
- Output the entire `README.md` inside a **single, unbroken Markdown code block** so it can be copied directly into `README.md`.
- Keep tone concise, technical, and scannable with clean tables and copy-pasteable terminal commands.
```