-- ============================================================================
-- Event Ticket Booking System - PostgreSQL Schema
-- ============================================================================

-- Drop existing tables in reverse dependency order
DROP TABLE IF EXISTS booking_items CASCADE;
DROP TABLE IF EXISTS bookings CASCADE;
DROP TABLE IF EXISTS event_seats CASCADE;
DROP TABLE IF EXISTS events CASCADE;
DROP TABLE IF EXISTS users CASCADE;

-- ============================================================================
-- 1. USERS TABLE
-- ============================================================================
CREATE TABLE users (
  id SERIAL PRIMARY KEY,
  name VARCHAR(100) NOT NULL,
  email VARCHAR(150) UNIQUE NOT NULL,
  phone VARCHAR(20),
  password_hash TEXT NOT NULL,
  role VARCHAR(20) NOT NULL DEFAULT 'user' CHECK (role IN ('user', 'admin')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- ============================================================================
-- 2. EVENTS TABLE
-- ============================================================================
CREATE TABLE events (
  id SERIAL PRIMARY KEY,
  title VARCHAR(200) NOT NULL,
  description TEXT,
  category VARCHAR(50) NOT NULL DEFAULT 'concert', -- e.g., concert, conference, sports, theatre
  venue VARCHAR(200) NOT NULL,
  city VARCHAR(100) NOT NULL,
  event_date TIMESTAMPTZ NOT NULL,
  banner_url TEXT,
  base_price NUMERIC(10, 2) NOT NULL CHECK (base_price >= 0),
  total_seats INT NOT NULL CHECK (total_seats > 0),
  available_seats INT NOT NULL CHECK (available_seats >= 0),
  status VARCHAR(20) NOT NULL DEFAULT 'upcoming'
    CHECK (status IN ('upcoming', 'ongoing', 'completed', 'cancelled')),
  created_by INT REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT check_available_lte_total CHECK (available_seats <= total_seats)
);

-- ============================================================================
-- 3. EVENT SEATS TABLE (Supports individual seat selection & tier pricing)
-- ============================================================================
CREATE TABLE event_seats (
  id SERIAL PRIMARY KEY,
  event_id INT NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  seat_number VARCHAR(15) NOT NULL, -- e.g., 'A1', 'VIP-05'
  tier VARCHAR(30) NOT NULL DEFAULT 'Regular' CHECK (tier IN ('Regular', 'Premium', 'VIP')),
  price NUMERIC(10, 2) NOT NULL CHECK (price >= 0),
  is_booked BOOLEAN NOT NULL DEFAULT FALSE,
  locked_until TIMESTAMPTZ, -- Optional temporary hold during checkout
  UNIQUE (event_id, seat_number)
);

-- ============================================================================
-- 4. BOOKINGS TABLE
-- ============================================================================
CREATE TABLE bookings (
  id SERIAL PRIMARY KEY,
  booking_reference UUID UNIQUE NOT NULL DEFAULT gen_random_uuid(),
  user_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  event_id INT NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  seats_count INT NOT NULL CHECK (seats_count > 0),
  total_amount NUMERIC(10, 2) NOT NULL CHECK (total_amount >= 0),
  payment_status VARCHAR(20) NOT NULL DEFAULT 'pending'
    CHECK (payment_status IN ('pending', 'paid', 'failed', 'refunded')),
  booking_status VARCHAR(20) NOT NULL DEFAULT 'confirmed'
    CHECK (booking_status IN ('confirmed', 'cancelled')),
  booked_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- ============================================================================
-- 5. BOOKING ITEMS TABLE (Maps each booking to exact seats reserved)
-- ============================================================================
CREATE TABLE booking_items (
  id SERIAL PRIMARY KEY,
  booking_id INT NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
  seat_id INT NOT NULL REFERENCES event_seats(id) ON DELETE RESTRICT,
  price_paid NUMERIC(10, 2) NOT NULL CHECK (price_paid >= 0),
  UNIQUE (booking_id, seat_id)
);

-- ============================================================================
-- 6. INDEXES (Improves query speed for search, filtering & user dashboards)
-- ============================================================================
CREATE INDEX idx_events_city ON events(city);
CREATE INDEX idx_events_category ON events(category);
CREATE INDEX idx_events_date ON events(event_date);
CREATE INDEX idx_events_status ON events(status);
CREATE INDEX idx_event_seats_event_id ON event_seats(event_id);
CREATE INDEX idx_event_seats_available ON event_seats(event_id, is_booked);
CREATE INDEX idx_bookings_user_id ON bookings(user_id);
CREATE INDEX idx_bookings_event_id ON bookings(event_id);


-- ============================================================================
-- 7. AUTOMATIC `updated_at` TIMESTAMP TRIGGER
-- ============================================================================
CREATE OR REPLACE FUNCTION update_timestamp()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = CURRENT_TIMESTAMP;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_users_updated
BEFORE UPDATE ON users
FOR EACH ROW EXECUTE FUNCTION update_timestamp();

CREATE TRIGGER trg_events_updated
BEFORE UPDATE ON events
FOR EACH ROW EXECUTE FUNCTION update_timestamp();

CREATE TRIGGER trg_bookings_updated
BEFORE UPDATE ON bookings
FOR EACH ROW EXECUTE FUNCTION update_timestamp();