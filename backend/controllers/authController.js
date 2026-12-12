import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import pool from '../config/db.js';

const SALT_ROUNDS = 10;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const generateToken = (user) => {
  const secret = process.env.JWT_SECRET;
  if (!secret) {
    throw new Error('JWT_SECRET is not configured');
  }

  return jwt.sign(
    { id: user.id, role: user.role },
    secret,
    { expiresIn: process.env.JWT_EXPIRES_IN || '7d' }
  );
};

/**
 * POST /api/auth/register
 * Registers a new user, hashes their password, and returns the user + JWT.
 */
export const registerUser = async (req, res, next) => {
  try {
    const { name, email, phone, password } = req.body || {};

    const trimmedName = typeof name === 'string' ? name.trim() : '';
    const normalizedEmail = typeof email === 'string' ? email.trim().toLowerCase() : '';
    const normalizedPhone = typeof phone === 'string' && phone.trim() ? phone.trim() : null;

    if (!trimmedName || !normalizedEmail || typeof password !== 'string' || !password) {
      return res.status(400).json({ error: 'Name, email, and password are required' });
    }

    if (trimmedName.length > 100) {
      return res.status(400).json({ error: 'Name must be at most 100 characters' });
    }

    if (!EMAIL_REGEX.test(normalizedEmail) || normalizedEmail.length > 150) {
      return res.status(400).json({ error: 'Please provide a valid email address' });
    }

    if (password.length < 6) {
      return res.status(400).json({ error: 'Password must be at least 6 characters long' });
    }

    if (normalizedPhone && normalizedPhone.length > 20) {
      return res.status(400).json({ error: 'Phone number must be at most 20 characters' });
    }

    const existingUser = await pool.query(
      'SELECT id FROM users WHERE email = $1',
      [normalizedEmail]
    );

    if (existingUser.rows.length > 0) {
      return res.status(409).json({ error: 'Email is already registered' });
    }

    const passwordHash = await bcrypt.hash(password, SALT_ROUNDS);

    const insertResult = await pool.query(
      `INSERT INTO users (name, email, phone, password_hash)
       VALUES ($1, $2, $3, $4)
       RETURNING id, name, email, phone, role, created_at, updated_at`,
      [trimmedName, normalizedEmail, normalizedPhone, passwordHash]
    );

    const user = insertResult.rows[0];
    const token = generateToken(user);

    return res.status(201).json({ user, token });
  } catch (err) {
    if (err.code === '23505') {
      return res.status(409).json({ error: 'Email is already registered' });
    }
    return next(err);
  }
};

/**
 * POST /api/auth/login
 * Authenticates an existing user and returns the user (without password_hash) + JWT.
 */
export const loginUser = async (req, res, next) => {
  try {
    const { email, password } = req.body || {};

    const normalizedEmail = typeof email === 'string' ? email.trim().toLowerCase() : '';

    if (!normalizedEmail || typeof password !== 'string' || !password) {
      return res.status(400).json({ error: 'Email and password are required' });
    }

    const result = await pool.query(
      `SELECT id, name, email, phone, password_hash, role, created_at, updated_at
       FROM users
       WHERE email = $1`,
      [normalizedEmail]
    );

    if (result.rows.length === 0) {
      return res.status(401).json({ error: 'Invalid email or password' });
    }

    const userRow = result.rows[0];
    const isPasswordValid = await bcrypt.compare(password, userRow.password_hash);

    if (!isPasswordValid) {
      return res.status(401).json({ error: 'Invalid email or password' });
    }

    const { password_hash: _removed, ...user } = userRow;
    const token = generateToken(user);

    return res.status(200).json({ user, token });
  } catch (err) {
    return next(err);
  }
};

/**
 * GET /api/auth/me
 * Returns the authenticated user's profile.
 */
export const getCurrentUser = async (req, res, next) => {
  try {
    const result = await pool.query(
      `SELECT id, name, email, phone, role, created_at, updated_at
       FROM users
       WHERE id = $1`,
      [req.user.id]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'User not found' });
    }

    return res.status(200).json({ user: result.rows[0] });
  } catch (err) {
    return next(err);
  }
};
