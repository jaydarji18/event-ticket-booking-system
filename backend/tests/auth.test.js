import { jest } from '@jest/globals';
import request from 'supertest';
import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';

process.env.JWT_SECRET = 'test-jwt-secret-key';

const mockQuery = jest.fn();

await jest.unstable_mockModule('../config/db.js', () => ({
  default: {
    query: mockQuery,
    connect: jest.fn(),
  },
}));

const { default: app } = await import('../app.js');

describe('Auth API Endpoints', () => {
  beforeEach(() => {
    mockQuery.mockReset();
  });

  describe('POST /api/auth/register', () => {
    const validPayload = {
      name: 'Alice Johnson',
      email: 'alice@example.com',
      phone: '+15551234567',
      password: 'Password123!',
    };

    it('registers a new user, hashes password, returns 201 with user (no password_hash) and JWT token', async () => {
      let insertedPasswordHash = '';

      mockQuery.mockImplementation(async (sql, params) => {
        if (sql.toLowerCase().includes('select') && sql.toLowerCase().includes('from users')) {
          return { rows: [] };
        }
        if (sql.toLowerCase().includes('insert into users')) {
          insertedPasswordHash = params[3];
          return {
            rows: [
              {
                id: 1,
                name: params[0],
                email: params[1],
                phone: params[2],
                role: 'user',
                created_at: '2026-12-12T00:00:00.000Z',
              },
            ],
          };
        }
        return { rows: [] };
      });

      const res = await request(app).post('/api/auth/register').send(validPayload);

      expect(res.status).toBe(201);
      expect(res.body.token).toEqual(expect.any(String));
      expect(res.body.user).toEqual(
        expect.objectContaining({
          id: 1,
          name: 'Alice Johnson',
          email: 'alice@example.com',
          phone: '+15551234567',
          role: 'user',
        })
      );
      expect(res.body.user.password_hash).toBeUndefined();
      expect(res.body.user.password).toBeUndefined();

      // Verify password was hashed with bcrypt before DB insert
      expect(insertedPasswordHash).not.toBe(validPayload.password);
      const isBcryptHash = await bcrypt.compare(validPayload.password, insertedPasswordHash);
      expect(isBcryptHash).toBe(true);

      // Verify JWT payload contains id and role
      const decoded = jwt.verify(res.body.token, process.env.JWT_SECRET);
      expect(decoded).toEqual(expect.objectContaining({ id: 1, role: 'user' }));

      // Verify parameterized SQL queries were used
      for (const [sql] of mockQuery.mock.calls) {
        expect(sql).toContain('$1');
      }
    });

    it('fails with 400 when required fields (name, email, password) are missing or invalid', async () => {
      const invalidPayloads = [
        { email: 'alice@example.com', password: 'Password123!' }, // missing name
        { name: 'Alice', email: 'not-an-email', password: 'Password123!' }, // invalid email
        { name: 'Alice', email: 'alice@example.com', password: '123' }, // too short password
        { name: '', email: '', password: '' }, // all empty
      ];

      for (const payload of invalidPayloads) {
        const res = await request(app).post('/api/auth/register').send(payload);
        expect(res.status).toBe(400);
        expect(res.body.error).toEqual(expect.any(String));
      }

      expect(mockQuery).not.toHaveBeenCalled();
    });

    it('fails with 409 when email is already registered', async () => {
      mockQuery.mockResolvedValueOnce({
        rows: [{ id: 99 }],
      });

      const res = await request(app).post('/api/auth/register').send(validPayload);

      expect(res.status).toBe(409);
      expect(res.body.error).toMatch(/already/i);
    });
  });

  describe('POST /api/auth/login', () => {
    it('logs in with valid credentials and returns 200 with user info (no password_hash) and JWT token', async () => {
      const passwordHash = await bcrypt.hash('SecretPass123!', 10);

      mockQuery.mockResolvedValueOnce({
        rows: [
          {
            id: 7,
            name: 'Bob Smith',
            email: 'bob@example.com',
            phone: '555-0100',
            password_hash: passwordHash,
            role: 'user',
            created_at: '2026-12-12T00:00:00.000Z',
          },
        ],
      });

      const res = await request(app).post('/api/auth/login').send({
        email: 'bob@example.com',
        password: 'SecretPass123!',
      });

      expect(res.status).toBe(200);
      expect(res.body.token).toEqual(expect.any(String));
      expect(res.body.user).toEqual(
        expect.objectContaining({
          id: 7,
          name: 'Bob Smith',
          email: 'bob@example.com',
          phone: '555-0100',
          role: 'user',
        })
      );
      expect(res.body.user.password_hash).toBeUndefined();

      const decoded = jwt.verify(res.body.token, process.env.JWT_SECRET);
      expect(decoded).toEqual(expect.objectContaining({ id: 7, role: 'user' }));
    });

    it('fails with 401 on wrong password', async () => {
      const passwordHash = await bcrypt.hash('CorrectPassword!', 10);

      mockQuery.mockResolvedValueOnce({
        rows: [
          {
            id: 7,
            name: 'Bob Smith',
            email: 'bob@example.com',
            password_hash: passwordHash,
            role: 'user',
          },
        ],
      });

      const res = await request(app).post('/api/auth/login').send({
        email: 'bob@example.com',
        password: 'WrongPassword!',
      });

      expect(res.status).toBe(401);
      expect(res.body.error).toEqual(expect.any(String));
    });

    it('fails with 401 on non-existent email', async () => {
      mockQuery.mockResolvedValueOnce({ rows: [] });

      const res = await request(app).post('/api/auth/login').send({
        email: 'nobody@example.com',
        password: 'Password123!',
      });

      expect(res.status).toBe(401);
      expect(res.body.error).toEqual(expect.any(String));
    });

    it('fails with 400 when email or password is missing', async () => {
      const res = await request(app).post('/api/auth/login').send({
        email: 'bob@example.com',
      });

      expect(res.status).toBe(400);
      expect(res.body.error).toEqual(expect.any(String));
    });
  });

  describe('GET /api/auth/me', () => {
    it('returns 200 and current user profile when valid Authorization Bearer token is provided', async () => {
      const token = jwt.sign({ id: 7, role: 'user' }, process.env.JWT_SECRET, {
        expiresIn: '1h',
      });

      mockQuery.mockResolvedValueOnce({
        rows: [
          {
            id: 7,
            name: 'Bob Smith',
            email: 'bob@example.com',
            phone: '555-0100',
            role: 'user',
            created_at: '2026-12-12T00:00:00.000Z',
          },
        ],
      });

      const res = await request(app)
        .get('/api/auth/me')
        .set('Authorization', `Bearer ${token}`);

      expect(res.status).toBe(200);
      expect(res.body.user).toEqual(
        expect.objectContaining({
          id: 7,
          name: 'Bob Smith',
          email: 'bob@example.com',
          role: 'user',
        })
      );
      expect(res.body.user.password_hash).toBeUndefined();
      expect(mockQuery).toHaveBeenCalledWith(expect.stringContaining('$1'), [7]);
    });

    it('fails with 401 if token is missing', async () => {
      const res = await request(app).get('/api/auth/me');
      expect(res.status).toBe(401);
    });

    it('fails with 401 if token is malformed', async () => {
      const res = await request(app)
        .get('/api/auth/me')
        .set('Authorization', 'Bearer not-a-valid-jwt');
      expect(res.status).toBe(401);
    });

    it('fails with 401 if token is expired', async () => {
      const expiredToken = jwt.sign({ id: 7, role: 'user' }, process.env.JWT_SECRET, {
        expiresIn: '-10s',
      });

      const res = await request(app)
        .get('/api/auth/me')
        .set('Authorization', `Bearer ${expiredToken}`);
      expect(res.status).toBe(401);
    });
  });
});
