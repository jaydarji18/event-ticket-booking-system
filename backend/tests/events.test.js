import bcrypt from 'bcrypt';
import request from 'supertest';

process.env.NODE_ENV = 'test';
process.env.DB_NAME = 'event_booking_test';
process.env.JWT_SECRET = 'test-jwt-secret-key';

const { default: pool } = await import('../config/db.js');
const { default: app } = await import('../app.js');

const futureDate = (daysFromNow = 10) =>
  new Date(Date.now() + daysFromNow * 24 * 60 * 60 * 1000).toISOString();

const pastDate = (daysAgo = 5) =>
  new Date(Date.now() - daysAgo * 24 * 60 * 60 * 1000).toISOString();

describe('Events API & RBAC Integration Tests', () => {
  let adminToken;
  let userToken;
  let adminUser;
  let regularUser;

  const seedUsersAndTokens = async () => {
    const adminHash = await bcrypt.hash('AdminPass123!', 4);
    const userHash = await bcrypt.hash('UserPass123!', 4);

    const adminRes = await pool.query(
      `INSERT INTO users (name, email, phone, password_hash, role)
       VALUES ($1, $2, $3, $4, 'admin')
       RETURNING id, name, email, role`,
      ['Admin User', 'admin@test.com', '555-0001', adminHash]
    );
    adminUser = adminRes.rows[0];

    const regularRes = await pool.query(
      `INSERT INTO users (name, email, phone, password_hash, role)
       VALUES ($1, $2, $3, $4, 'user')
       RETURNING id, name, email, role`,
      ['Regular User', 'user@test.com', '555-0002', userHash]
    );
    regularUser = regularRes.rows[0];

    const adminLogin = await request(app).post('/api/auth/login').send({
      email: 'admin@test.com',
      password: 'AdminPass123!',
    });
    adminToken = adminLogin.body.token;

    const userLogin = await request(app).post('/api/auth/login').send({
      email: 'user@test.com',
      password: 'UserPass123!',
    });
    userToken = userLogin.body.token;
  };

  beforeEach(async () => {
    await pool.query('TRUNCATE event_seats, events, users RESTART IDENTITY CASCADE');
    await seedUsersAndTokens();
  }, 15000);

  afterAll(async () => {
    await pool.end();
  });

  const validEventPayload = (overrides = {}) => ({
    title: 'Neon Nights Music Festival',
    description: 'An unforgettable night of live synthwave and indie rock.',
    category: 'concert',
    venue: 'Grand Arena',
    city: 'Austin',
    event_date: futureDate(15),
    banner_url: 'https://example.com/banners/neon-nights.jpg',
    base_price: 75.5,
    total_seats: 12,
    ...overrides,
  });

  describe('POST /api/events', () => {
    it('returns 201 when admin creates a valid event, sets available_seats = total_seats, created_by = admin.id, and generates event_seats atomically', async () => {
      const payload = validEventPayload({ total_seats: 10 });

      const res = await request(app)
        .post('/api/events')
        .set('Authorization', `Bearer ${adminToken}`)
        .send(payload);

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.event).toEqual(
        expect.objectContaining({
          id: expect.any(Number),
          title: payload.title,
          category: payload.category,
          venue: payload.venue,
          city: payload.city,
          total_seats: 10,
          available_seats: 10,
          created_by: adminUser.id,
          status: 'upcoming',
        })
      );

      const seatsRes = await pool.query(
        'SELECT COUNT(*)::int AS count FROM event_seats WHERE event_id = $1',
        [res.body.event.id]
      );
      expect(seatsRes.rows[0].count).toBe(10);
    });

    it('returns 403 when a regular user tries to create an event', async () => {
      const res = await request(app)
        .post('/api/events')
        .set('Authorization', `Bearer ${userToken}`)
        .send(validEventPayload());

      expect(res.status).toBe(403);
    });

    it('returns 401 when unauthenticated request tries to create an event', async () => {
      const res = await request(app).post('/api/events').send(validEventPayload());

      expect(res.status).toBe(401);
    });

    it('returns 400 with Zod field errors for invalid payloads', async () => {
      const invalidPayloads = [
        validEventPayload({ event_date: pastDate(2) }),
        validEventPayload({ base_price: -10 }),
        validEventPayload({ total_seats: 0 }),
        validEventPayload({ venue: '' }),
        validEventPayload({ banner_url: 'not-a-valid-url' }),
        validEventPayload({ category: 'invalid-category' }),
      ];

      for (const payload of invalidPayloads) {
        const res = await request(app)
          .post('/api/events')
          .set('Authorization', `Bearer ${adminToken}`)
          .send(payload);

        expect(res.status).toBe(400);
        expect(res.body.errors || res.body.error).toBeDefined();
      }
    });
  });

  describe('GET /api/events', () => {
    it('returns 200 with only upcoming future events sorted by event_date ASC and supports pagination', async () => {
      await pool.query(
        `INSERT INTO events (title, description, category, venue, city, event_date, base_price, total_seats, available_seats, status, created_by)
         VALUES
          ($1, 'Desc', 'concert', 'Venue A', 'Austin', $2, 50, 20, 20, 'upcoming', $6),
          ($3, 'Desc', 'conference', 'Venue B', 'Seattle', $4, 100, 30, 30, 'upcoming', $6),
          ('Cancelled Show', 'Desc', 'theatre', 'Venue C', 'Miami', $5, 40, 15, 15, 'cancelled', $6),
          ('Past Event', 'Desc', 'sports', 'Venue D', 'Boston', $7, 30, 10, 10, 'upcoming', $6)`,
        [
          'Later Event',
          futureDate(20),
          'Earlier Event',
          futureDate(5),
          futureDate(10),
          adminUser.id,
          pastDate(3),
        ]
      );

      const res = await request(app).get('/api/events?page=1&limit=10');

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.total).toBe(2);
      expect(res.body.count).toBe(2);
      expect(res.body.page).toBe(1);
      expect(res.body.totalPages).toBe(1);
      expect(res.body.events.map((e) => e.title)).toEqual(['Earlier Event', 'Later Event']);

      const pagedRes = await request(app).get('/api/events?page=2&limit=1');
      expect(pagedRes.status).toBe(200);
      expect(pagedRes.body.count).toBe(1);
      expect(pagedRes.body.total).toBe(2);
      expect(pagedRes.body.totalPages).toBe(2);
      expect(pagedRes.body.events[0].title).toBe('Later Event');
    });
  });

  describe('GET /api/events/search', () => {
    beforeEach(async () => {
      await pool.query(
        `INSERT INTO events (title, description, category, venue, city, event_date, base_price, total_seats, available_seats, status, created_by)
         VALUES
          ('Rock Concert Live', 'Electric guitars and drums', 'concert', 'Moody Center', 'Austin', $1, 60.00, 50, 50, 'upcoming', $5),
          ('React Summit', 'Frontend engineering conference', 'conference', 'Moscone West', 'San Francisco', $2, 150.00, 100, 100, 'upcoming', $5),
          ('Jazz Evening', 'Smooth acoustic jazz night', 'concert', 'Blue Note', 'New York', $3, 45.00, 40, 40, 'upcoming', $5),
          ('Cancelled Rock', 'Should not match upcoming if filtered or cancelled', 'concert', 'Moody Center', 'Austin', $4, 60.00, 50, 50, 'cancelled', $5)`,
        [futureDate(7), futureDate(14), futureDate(21), futureDate(9), adminUser.id]
      );
    });

    it('filters by name/q (partial case-insensitive), venue/city, category, date range, price range, and combined filters', async () => {
      const byName = await request(app).get('/api/events/search?name=rock');
      expect(byName.status).toBe(200);
      expect(byName.body.events.some((e) => e.title === 'Rock Concert Live')).toBe(true);

      const byVenueCity = await request(app).get('/api/events/search?venue=san francisco');
      expect(byVenueCity.status).toBe(200);
      expect(byVenueCity.body.events).toHaveLength(1);
      expect(byVenueCity.body.events[0].title).toBe('React Summit');

      const byCategory = await request(app).get('/api/events/search?category=CONCERT');
      expect(byCategory.status).toBe(200);
      expect(byCategory.body.events.every((e) => e.category.toLowerCase() === 'concert')).toBe(true);

      const byDateRange = await request(app).get(
        `/api/events/search?startDate=${encodeURIComponent(futureDate(10))}&endDate=${encodeURIComponent(futureDate(18))}`
      );
      expect(byDateRange.status).toBe(200);
      expect(byDateRange.body.events.map((e) => e.title)).toEqual(['React Summit']);

      const byPriceRange = await request(app).get('/api/events/search?minPrice=40&maxPrice=70');
      expect(byPriceRange.status).toBe(200);
      expect(byPriceRange.body.events.every((e) => Number(e.base_price) >= 40 && Number(e.base_price) <= 70)).toBe(true);

      const combined = await request(app).get(
        '/api/events/search?q=guitars&category=concert&venue=Austin&minPrice=50&maxPrice=80'
      );
      expect(combined.status).toBe(200);
      expect(combined.body.events).toHaveLength(1);
      expect(combined.body.events[0].title).toBe('Rock Concert Live');
    });

    it('returns 400 on invalid query parameters (non-numeric minPrice or minPrice > maxPrice)', async () => {
      const badType = await request(app).get('/api/events/search?minPrice=abc');
      expect(badType.status).toBe(400);

      const badRange = await request(app).get('/api/events/search?minPrice=200&maxPrice=50');
      expect(badRange.status).toBe(400);
    });
  });

  describe('PUT /api/events/:id', () => {
    it('returns 200 when admin updates title, base_price, or status', async () => {
      const createRes = await request(app)
        .post('/api/events')
        .set('Authorization', `Bearer ${adminToken}`)
        .send(validEventPayload());

      const eventId = createRes.body.event.id;

      const res = await request(app)
        .put(`/api/events/${eventId}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          title: 'Updated Festival Title',
          base_price: 99.99,
          status: 'ongoing',
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.event.title).toBe('Updated Festival Title');
      expect(Number(res.body.event.base_price)).toBe(99.99);
      expect(res.body.event.status).toBe('ongoing');
    });

    it('returns 400 when trying to reduce total_seats below already booked seats', async () => {
      const insertRes = await pool.query(
        `INSERT INTO events (title, category, venue, city, event_date, base_price, total_seats, available_seats, status, created_by)
         VALUES ('Booked Event', 'concert', 'Arena', 'NYC', $1, 50, 20, 5, 'upcoming', $2)
         RETURNING id`,
        [futureDate(10), adminUser.id]
      );
      const eventId = insertRes.rows[0].id; // 15 booked seats

      const res = await request(app)
        .put(`/api/events/${eventId}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ total_seats: 10 });

      expect(res.status).toBe(400);
    });

    it('returns 403 when non-admin user attempts update', async () => {
      const createRes = await request(app)
        .post('/api/events')
        .set('Authorization', `Bearer ${adminToken}`)
        .send(validEventPayload());

      const res = await request(app)
        .put(`/api/events/${createRes.body.event.id}`)
        .set('Authorization', `Bearer ${userToken}`)
        .send({ title: 'Hacked Title' });

      expect(res.status).toBe(403);
    });

    it('returns 404 for non-existent event ID and 400 for non-numeric :id', async () => {
      const notFoundRes = await request(app)
        .put('/api/events/999999')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ title: 'Does Not Exist' });
      expect(notFoundRes.status).toBe(404);

      const badIdRes = await request(app)
        .put('/api/events/abc')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ title: 'Invalid ID' });
      expect(badIdRes.status).toBe(400);
    });
  });

  describe('DELETE /api/events/:id', () => {
    it('returns 200 when admin deletes an event with no bookings and removes it from GET /api/events', async () => {
      const createRes = await request(app)
        .post('/api/events')
        .set('Authorization', `Bearer ${adminToken}`)
        .send(validEventPayload());

      const eventId = createRes.body.event.id;

      const delRes = await request(app)
        .delete(`/api/events/${eventId}`)
        .set('Authorization', `Bearer ${adminToken}`);

      expect(delRes.status).toBe(200);
      expect(delRes.body).toEqual({
        success: true,
        message: 'Event deleted successfully',
      });

      const listRes = await request(app).get('/api/events');
      expect(listRes.body.events.find((e) => e.id === eventId)).toBeUndefined();
    });

    it('returns 409 Conflict when confirmed bookings already exist for the event', async () => {
      const createRes = await request(app)
        .post('/api/events')
        .set('Authorization', `Bearer ${adminToken}`)
        .send(validEventPayload());
      const eventId = createRes.body.event.id;

      await pool.query(
        `INSERT INTO bookings (user_id, event_id, seats_count, total_amount, payment_status, booking_status)
         VALUES ($1, $2, 2, 151.00, 'paid', 'confirmed')`,
        [regularUser.id, eventId]
      );

      const delRes = await request(app)
        .delete(`/api/events/${eventId}`)
        .set('Authorization', `Bearer ${adminToken}`);

      expect(delRes.status).toBe(409);
      expect(delRes.body.error).toMatch(/cancelled/i);
    });

    it('returns 403 when non-admin user tries to delete an event', async () => {
      const createRes = await request(app)
        .post('/api/events')
        .set('Authorization', `Bearer ${adminToken}`)
        .send(validEventPayload());

      const res = await request(app)
        .delete(`/api/events/${createRes.body.event.id}`)
        .set('Authorization', `Bearer ${userToken}`);

      expect(res.status).toBe(403);
    });

    it('returns 404 for non-existent event ID', async () => {
      const res = await request(app)
        .delete('/api/events/999999')
        .set('Authorization', `Bearer ${adminToken}`);

      expect(res.status).toBe(404);
    });
  });
});
