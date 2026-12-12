import bcrypt from 'bcrypt';
import request from 'supertest';

process.env.NODE_ENV = 'test';
process.env.DB_NAME = 'event_booking_test';
process.env.JWT_SECRET = 'test-jwt-secret-key';

const { default: pool } = await import('../config/db.js');
const { default: app } = await import('../app.js');

const futureDate = (daysFromNow = 10) =>
  new Date(Date.now() + daysFromNow * 24 * 60 * 60 * 1000).toISOString();

const pastDate = (daysAgo = 2) =>
  new Date(Date.now() - daysAgo * 24 * 60 * 60 * 1000).toISOString();

describe('Bookings & Seat Management API Tests', () => {
  let adminToken;
  let userAToken;
  let userBToken;
  let adminUser;
  let userA;
  let userB;
  let eventId;

  const seedFixtures = async () => {
    const adminHash = await bcrypt.hash('AdminPass123!', 4);
    const userHash = await bcrypt.hash('UserPass123!', 4);

    const adminRes = await pool.query(
      `INSERT INTO users (name, email, phone, password_hash, role)
       VALUES ('Admin User', 'admin@test.com', '555-0001', $1, 'admin')
       RETURNING id, name, email, role`,
      [adminHash]
    );
    adminUser = adminRes.rows[0];

    const userARes = await pool.query(
      `INSERT INTO users (name, email, phone, password_hash, role)
       VALUES ('Alice Buyer', 'alice@test.com', '555-0002', $1, 'user')
       RETURNING id, name, email, role`,
      [userHash]
    );
    userA = userARes.rows[0];

    const userBRes = await pool.query(
      `INSERT INTO users (name, email, phone, password_hash, role)
       VALUES ('Bob Other', 'bob@test.com', '555-0003', $1, 'user')
       RETURNING id, name, email, role`,
      [userHash]
    );
    userB = userBRes.rows[0];

    const [adminLogin, userALogin, userBLogin] = await Promise.all([
      request(app).post('/api/auth/login').send({
        email: 'admin@test.com',
        password: 'AdminPass123!',
      }),
      request(app).post('/api/auth/login').send({
        email: 'alice@test.com',
        password: 'UserPass123!',
      }),
      request(app).post('/api/auth/login').send({
        email: 'bob@test.com',
        password: 'UserPass123!',
      }),
    ]);

    adminToken = adminLogin.body.token;
    userAToken = userALogin.body.token;
    userBToken = userBLogin.body.token;

    const eventRes = await request(app)
      .post('/api/events')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        title: 'Concurrency Concert',
        description: 'Live arena show',
        category: 'concert',
        venue: 'Grand Arena',
        city: 'Austin',
        event_date: futureDate(14),
        base_price: 500,
        total_seats: 10,
      });

    eventId = eventRes.body.event.id;
  };

  beforeEach(async () => {
    await pool.query(
      'TRUNCATE booking_items, bookings, event_seats, events, users RESTART IDENTITY CASCADE'
    );
    await seedFixtures();
  }, 15000);

  afterAll(async () => {
    await pool.end();
  });

  describe('POST /api/events/:id/book', () => {
    it('returns 201 when userA books 2 tickets, calculates total_amount = 1000, decrements available_seats to 8, and marks 2 seats booked', async () => {
      const res = await request(app)
        .post(`/api/events/${eventId}/book`)
        .set('Authorization', `Bearer ${userAToken}`)
        .send({ tickets: 2 });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.booking).toEqual(
        expect.objectContaining({
          id: expect.any(Number),
          booking_reference: expect.any(String),
          user_id: userA.id,
          event_id: eventId,
          seats_count: 2,
          payment_status: 'paid',
          booking_status: 'confirmed',
        })
      );
      expect(Number(res.body.booking.total_amount)).toBe(1000);
      expect(res.body.seats).toHaveLength(2);

      const eventCheck = await pool.query('SELECT available_seats FROM events WHERE id = $1', [
        eventId,
      ]);
      expect(eventCheck.rows[0].available_seats).toBe(8);

      const bookedSeatsCheck = await pool.query(
        'SELECT COUNT(*)::int AS count FROM event_seats WHERE event_id = $1 AND is_booked = TRUE',
        [eventId]
      );
      expect(bookedSeatsCheck.rows[0].count).toBe(2);
    });

    it('returns 409 Conflict when requesting more tickets than available_seats and rolls back cleanly', async () => {
      await request(app)
        .post(`/api/events/${eventId}/book`)
        .set('Authorization', `Bearer ${userAToken}`)
        .send({ tickets: 2 });

      const overbookRes = await request(app)
        .post(`/api/events/${eventId}/book`)
        .set('Authorization', `Bearer ${userBToken}`)
        .send({ tickets: 9 });

      expect(overbookRes.status).toBe(409);
      expect(overbookRes.body.error).toMatch(/not enough seats/i);

      const eventCheck = await pool.query('SELECT available_seats FROM events WHERE id = $1', [
        eventId,
      ]);
      expect(eventCheck.rows[0].available_seats).toBe(8);
    });

    it('handles concurrent Promise.all booking requests with row locking so only one succeeds (201) and one fails (409)', async () => {
      const [res1, res2] = await Promise.all([
        request(app)
          .post(`/api/events/${eventId}/book`)
          .set('Authorization', `Bearer ${userAToken}`)
          .send({ tickets: 6 }),
        request(app)
          .post(`/api/events/${eventId}/book`)
          .set('Authorization', `Bearer ${userBToken}`)
          .send({ tickets: 6 }),
      ]);

      const statuses = [res1.status, res2.status].sort((a, b) => a - b);
      expect(statuses).toEqual([201, 409]);

      const eventCheck = await pool.query('SELECT available_seats FROM events WHERE id = $1', [
        eventId,
      ]);
      expect(eventCheck.rows[0].available_seats).toBe(4);

      const bookedSeatsCheck = await pool.query(
        'SELECT COUNT(*)::int AS count FROM event_seats WHERE event_id = $1 AND is_booked = TRUE',
        [eventId]
      );
      expect(bookedSeatsCheck.rows[0].count).toBe(6);
    });

    it('returns 400 on invalid ticket counts (<= 0, > 10, non-integer) or cancelled/past events', async () => {
      for (const badBody of [{ tickets: 0 }, { tickets: -2 }, { tickets: 1.5 }, { tickets: 11 }]) {
        const res = await request(app)
          .post(`/api/events/${eventId}/book`)
          .set('Authorization', `Bearer ${userAToken}`)
          .send(badBody);
        expect(res.status).toBe(400);
      }

      // Cancelled event
      await pool.query("UPDATE events SET status = 'cancelled' WHERE id = $1", [eventId]);
      const cancelledRes = await request(app)
        .post(`/api/events/${eventId}/book`)
        .set('Authorization', `Bearer ${userAToken}`)
        .send({ tickets: 1 });
      expect(cancelledRes.status).toBe(400);

      // Past event
      const pastEventRes = await pool.query(
        `INSERT INTO events (title, category, venue, city, event_date, base_price, total_seats, available_seats, status, created_by)
         VALUES ('Old Concert', 'concert', 'Arena', 'NYC', $1, 100, 10, 10, 'upcoming', $2)
         RETURNING id`,
        [pastDate(2), adminUser.id]
      );
      const pastBookRes = await request(app)
        .post(`/api/events/${pastEventRes.rows[0].id}/book`)
        .set('Authorization', `Bearer ${userAToken}`)
        .send({ tickets: 1 });
      expect(pastBookRes.status).toBe(400);
    });

    it('returns 401 when unauthenticated', async () => {
      const res = await request(app)
        .post(`/api/events/${eventId}/book`)
        .send({ tickets: 1 });

      expect(res.status).toBe(401);
    });
  });

  describe('POST /api/events/:id/add-seats', () => {
    it('returns 200 when admin adds 50 seats, updating total_seats and available_seats to 60 and creating 50 sequential seats', async () => {
      const res = await request(app)
        .post(`/api/events/${eventId}/add-seats`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ seats: 50 });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.addedSeats).toBe(50);
      expect(res.body.event.total_seats).toBe(60);
      expect(res.body.event.available_seats).toBe(60);

      const seatsRes = await pool.query(
        'SELECT seat_number FROM event_seats WHERE event_id = $1 ORDER BY id ASC',
        [eventId]
      );
      expect(seatsRes.rows).toHaveLength(60);
      expect(seatsRes.rows[10].seat_number).toBe('S-11');
      expect(seatsRes.rows[59].seat_number).toBe('S-60');
    });

    it('returns 403 when a regular user tries to add seats', async () => {
      const res = await request(app)
        .post(`/api/events/${eventId}/add-seats`)
        .set('Authorization', `Bearer ${userAToken}`)
        .send({ seats: 10 });

      expect(res.status).toBe(403);
    });

    it('returns 400 on invalid seat count and 404 for non-existent event ID', async () => {
      for (const badBody of [{ seats: 0 }, { seats: -5 }]) {
        const res = await request(app)
          .post(`/api/events/${eventId}/add-seats`)
          .set('Authorization', `Bearer ${adminToken}`)
          .send(badBody);
        expect(res.status).toBe(400);
      }

      const notFoundRes = await request(app)
        .post('/api/events/999999/add-seats')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ seats: 10 });
      expect(notFoundRes.status).toBe(404);
    });
  });

  describe('GET /api/bookings/me', () => {
    it('returns 200 with only userA bookings including event details and seat numbers, excluding userB bookings', async () => {
      await request(app)
        .post(`/api/events/${eventId}/book`)
        .set('Authorization', `Bearer ${userAToken}`)
        .send({ tickets: 2 });

      await request(app)
        .post(`/api/events/${eventId}/book`)
        .set('Authorization', `Bearer ${userBToken}`)
        .send({ tickets: 3 });

      const res = await request(app)
        .get('/api/bookings/me')
        .set('Authorization', `Bearer ${userAToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.count).toBe(1);
      expect(res.body.bookings).toHaveLength(1);
      expect(res.body.bookings[0]).toEqual(
        expect.objectContaining({
          user_id: userA.id,
          event_id: eventId,
          seats_count: 2,
          title: 'Concurrency Concert',
          venue: 'Grand Arena',
          city: 'Austin',
          seat_numbers: expect.arrayContaining(['S-1', 'S-2']),
        })
      );
    });
  });

  describe('POST /api/bookings/:id/cancel', () => {
    it('returns 200 when owner userA cancels booking, restores available_seats, and unmarks event_seats', async () => {
      const bookRes = await request(app)
        .post(`/api/events/${eventId}/book`)
        .set('Authorization', `Bearer ${userAToken}`)
        .send({ tickets: 2 });

      const bookingId = bookRes.body.booking.id;

      const cancelRes = await request(app)
        .post(`/api/bookings/${bookingId}/cancel`)
        .set('Authorization', `Bearer ${userAToken}`);

      expect(cancelRes.status).toBe(200);
      expect(cancelRes.body.success).toBe(true);
      expect(cancelRes.body.booking.booking_status).toBe('cancelled');
      expect(cancelRes.body.booking.payment_status).toBe('refunded');

      const eventCheck = await pool.query('SELECT available_seats FROM events WHERE id = $1', [
        eventId,
      ]);
      expect(eventCheck.rows[0].available_seats).toBe(10);

      const bookedSeatsCheck = await pool.query(
        'SELECT COUNT(*)::int AS count FROM event_seats WHERE event_id = $1 AND is_booked = TRUE',
        [eventId]
      );
      expect(bookedSeatsCheck.rows[0].count).toBe(0);
    });

    it('returns 403 Forbidden when userB tries to cancel userA booking and keeps seats booked', async () => {
      const bookRes = await request(app)
        .post(`/api/events/${eventId}/book`)
        .set('Authorization', `Bearer ${userAToken}`)
        .send({ tickets: 2 });

      const bookingId = bookRes.body.booking.id;

      const cancelRes = await request(app)
        .post(`/api/bookings/${bookingId}/cancel`)
        .set('Authorization', `Bearer ${userBToken}`);

      expect(cancelRes.status).toBe(403);

      const eventCheck = await pool.query('SELECT available_seats FROM events WHERE id = $1', [
        eventId,
      ]);
      expect(eventCheck.rows[0].available_seats).toBe(8);
    });

    it('returns 400 when cancelling an already-cancelled booking and does not double-increment available_seats', async () => {
      const bookRes = await request(app)
        .post(`/api/events/${eventId}/book`)
        .set('Authorization', `Bearer ${userAToken}`)
        .send({ tickets: 2 });

      const bookingId = bookRes.body.booking.id;

      await request(app)
        .post(`/api/bookings/${bookingId}/cancel`)
        .set('Authorization', `Bearer ${userAToken}`);

      const secondCancel = await request(app)
        .post(`/api/bookings/${bookingId}/cancel`)
        .set('Authorization', `Bearer ${userAToken}`);

      expect(secondCancel.status).toBe(400);

      const eventCheck = await pool.query('SELECT available_seats FROM events WHERE id = $1', [
        eventId,
      ]);
      expect(eventCheck.rows[0].available_seats).toBe(10);
    });

    it('returns 404 when booking ID does not exist', async () => {
      const res = await request(app)
        .post('/api/bookings/999999/cancel')
        .set('Authorization', `Bearer ${userAToken}`);

      expect(res.status).toBe(404);
    });
  });
});
