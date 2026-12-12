import { jest } from '@jest/globals';
import jwt from 'jsonwebtoken';

process.env.JWT_SECRET = 'test-jwt-secret-key';

const { authenticateToken } = await import('../middleware/authMiddleware.js');

describe('authMiddleware - authenticateToken', () => {
  const createMockRes = () => {
    const res = {};
    res.status = jest.fn().mockReturnValue(res);
    res.json = jest.fn().mockReturnValue(res);
    return res;
  };

  it('attaches decoded user (id, role) to req.user and calls next() for a valid Bearer token', () => {
    const token = jwt.sign({ id: 42, role: 'user' }, process.env.JWT_SECRET, {
      expiresIn: '1h',
    });
    const req = {
      headers: {
        authorization: `Bearer ${token}`,
      },
    };
    const res = createMockRes();
    const next = jest.fn();

    authenticateToken(req, res, next);

    expect(next).toHaveBeenCalledTimes(1);
    expect(req.user).toEqual(
      expect.objectContaining({
        id: 42,
        role: 'user',
      })
    );
    expect(res.status).not.toHaveBeenCalled();
  });

  it('returns 401 when Authorization header is missing', () => {
    const req = { headers: {} };
    const res = createMockRes();
    const next = jest.fn();

    authenticateToken(req, res, next);

    expect(res.status).toHaveBeenCalledWith(401);
    expect(res.json).toHaveBeenCalledWith(
      expect.objectContaining({ error: expect.any(String) })
    );
    expect(next).not.toHaveBeenCalled();
  });

  it('returns 401 when Authorization header is malformed (no Bearer prefix)', () => {
    const token = jwt.sign({ id: 42, role: 'user' }, process.env.JWT_SECRET);
    const req = { headers: { authorization: token } };
    const res = createMockRes();
    const next = jest.fn();

    authenticateToken(req, res, next);

    expect(res.status).toHaveBeenCalledWith(401);
    expect(next).not.toHaveBeenCalled();
  });

  it('returns 401 when token is expired', () => {
    const expiredToken = jwt.sign({ id: 42, role: 'user' }, process.env.JWT_SECRET, {
      expiresIn: '-1s',
    });
    const req = { headers: { authorization: `Bearer ${expiredToken}` } };
    const res = createMockRes();
    const next = jest.fn();

    authenticateToken(req, res, next);

    expect(res.status).toHaveBeenCalledWith(401);
    expect(next).not.toHaveBeenCalled();
  });
});
