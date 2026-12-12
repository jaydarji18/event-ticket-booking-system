import pool from '../config/db.js';
import AppError from '../utils/AppError.js';
import {
  createEventSchema,
  eventIdParamSchema,
  listEventsQuerySchema,
  searchEventsQuerySchema,
  updateEventSchema,
} from '../validators/eventValidator.js';

const SEAT_INSERT_CHUNK_SIZE = 500;

/**
 * Generates seat rows (`S-1` .. `S-N`) in chunks inside an active transaction.
 */
const generateSeatsForEvent = async (client, eventId, totalSeats, basePrice) => {
  for (let start = 1; start <= totalSeats; start += SEAT_INSERT_CHUNK_SIZE) {
    const end = Math.min(start + SEAT_INSERT_CHUNK_SIZE - 1, totalSeats);
    const placeholders = [];
    const values = [];

    for (let seatIdx = start; seatIdx <= end; seatIdx += 1) {
      const offset = values.length;
      placeholders.push(`($${offset + 1}, $${offset + 2}, $${offset + 3}, $${offset + 4})`);
      values.push(eventId, `S-${seatIdx}`, 'Regular', basePrice);
    }

    await client.query(
      `INSERT INTO event_seats (event_id, seat_number, tier, price)
       VALUES ${placeholders.join(', ')}`,
      values
    );
  }
};

/**
 * POST /api/events (Admin Only)
 */
export const createEvent = async (req, res, next) => {
  const parsed = createEventSchema.safeParse(req.body);
  if (!parsed.success) {
    return next(parsed.error);
  }

  const {
    title,
    description,
    category,
    venue,
    city,
    event_date,
    banner_url,
    base_price,
    total_seats,
  } = parsed.data;

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const eventResult = await client.query(
      `INSERT INTO events (
         title, description, category, venue, city,
         event_date, banner_url, base_price,
         total_seats, available_seats, created_by
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $9, $10)
       RETURNING *`,
      [
        title,
        description ?? null,
        category,
        venue,
        city,
        new Date(event_date).toISOString(),
        banner_url ?? null,
        base_price,
        total_seats,
        req.user.id,
      ]
    );

    const event = eventResult.rows[0];
    await generateSeatsForEvent(client, event.id, total_seats, base_price);

    await client.query('COMMIT');

    return res.status(201).json({
      success: true,
      event,
    });
  } catch (err) {
    await client.query('ROLLBACK');
    return next(err);
  } finally {
    client.release();
  }
};

/**
 * GET /api/events (Public)
 */
export const getUpcomingEvents = async (req, res, next) => {
  const parsed = listEventsQuerySchema.safeParse(req.query);
  if (!parsed.success) {
    return next(parsed.error);
  }

  const { page, limit } = parsed.data;
  const offset = (page - 1) * limit;

  try {
    const countResult = await pool.query(
      `SELECT COUNT(*)::int AS total
       FROM events
       WHERE status = 'upcoming' AND event_date >= NOW()`
    );
    const total = countResult.rows[0].total;
    const totalPages = total === 0 ? 1 : Math.ceil(total / limit);

    const eventsResult = await pool.query(
      `SELECT *
       FROM events
       WHERE status = 'upcoming' AND event_date >= NOW()
       ORDER BY event_date ASC
       LIMIT $1 OFFSET $2`,
      [limit, offset]
    );

    return res.status(200).json({
      success: true,
      count: eventsResult.rows.length,
      total,
      page,
      totalPages,
      events: eventsResult.rows,
    });
  } catch (err) {
    return next(err);
  }
};

/**
 * GET /api/events/search (Public)
 */
export const searchEvents = async (req, res, next) => {
  const parsed = searchEventsQuerySchema.safeParse(req.query);
  if (!parsed.success) {
    return next(parsed.error);
  }

  const { q, name, venue, category, startDate, endDate, minPrice, maxPrice } = parsed.data;
  const keyword = q || name;

  const conditions = [`status = 'upcoming'`];
  const values = [];

  if (keyword) {
    values.push(`%${keyword}%`);
    const idx = values.length;
    conditions.push(`(title ILIKE $${idx} OR COALESCE(description, '') ILIKE $${idx})`);
  }

  if (venue) {
    values.push(`%${venue}%`);
    const idx = values.length;
    conditions.push(`(venue ILIKE $${idx} OR city ILIKE $${idx})`);
  }

  if (category) {
    values.push(category);
    conditions.push(`LOWER(category) = LOWER($${values.length})`);
  }

  if (startDate) {
    values.push(new Date(startDate).toISOString());
    conditions.push(`event_date >= $${values.length}`);
  }

  if (endDate) {
    values.push(new Date(endDate).toISOString());
    conditions.push(`event_date <= $${values.length}`);
  }

  if (minPrice !== undefined) {
    values.push(minPrice);
    conditions.push(`base_price >= $${values.length}`);
  }

  if (maxPrice !== undefined) {
    values.push(maxPrice);
    conditions.push(`base_price <= $${values.length}`);
  }

  try {
    const queryText = `
      SELECT *
      FROM events
      WHERE ${conditions.join(' AND ')}
      ORDER BY event_date ASC
    `;

    const result = await pool.query(queryText, values);

    return res.status(200).json({
      success: true,
      count: result.rows.length,
      events: result.rows,
    });
  } catch (err) {
    return next(err);
  }
};

/**
 * PUT /api/events/:id (Admin Only)
 */
export const updateEvent = async (req, res, next) => {
  const paramParsed = eventIdParamSchema.safeParse(req.params);
  if (!paramParsed.success) {
    return next(paramParsed.error);
  }

  const bodyParsed = updateEventSchema.safeParse(req.body);
  if (!bodyParsed.success) {
    return next(bodyParsed.error);
  }

  const eventId = paramParsed.data.id;
  const updates = { ...bodyParsed.data };

  try {
    const existingResult = await pool.query('SELECT * FROM events WHERE id = $1', [eventId]);
    if (existingResult.rows.length === 0) {
      return next(new AppError('Event not found', 404));
    }

    const existing = existingResult.rows[0];

    if (updates.total_seats !== undefined) {
      const bookedSeats = existing.total_seats - existing.available_seats;
      if (updates.total_seats < bookedSeats) {
        return next(
          new AppError(
            `Cannot reduce total_seats below already booked seats (${bookedSeats})`,
            400
          )
        );
      }
      updates.available_seats = updates.total_seats - bookedSeats;
    }

    if (updates.event_date !== undefined) {
      updates.event_date = new Date(updates.event_date).toISOString();
    }

    const allowedColumns = [
      'title',
      'description',
      'category',
      'venue',
      'city',
      'event_date',
      'banner_url',
      'base_price',
      'total_seats',
      'available_seats',
      'status',
    ];

    const setClauses = [];
    const values = [];

    for (const col of allowedColumns) {
      if (Object.prototype.hasOwnProperty.call(updates, col) && updates[col] !== undefined) {
        values.push(updates[col]);
        setClauses.push(`${col} = $${values.length}`);
      }
    }

    values.push(eventId);
    const updateQuery = `
      UPDATE events
      SET ${setClauses.join(', ')}
      WHERE id = $${values.length}
      RETURNING *
    `;

    const result = await pool.query(updateQuery, values);

    return res.status(200).json({
      success: true,
      event: result.rows[0],
    });
  } catch (err) {
    return next(err);
  }
};

/**
 * DELETE /api/events/:id (Admin Only)
 */
export const deleteEvent = async (req, res, next) => {
  const paramParsed = eventIdParamSchema.safeParse(req.params);
  if (!paramParsed.success) {
    return next(paramParsed.error);
  }

  const eventId = paramParsed.data.id;

  try {
    const existingResult = await pool.query('SELECT id FROM events WHERE id = $1', [eventId]);
    if (existingResult.rows.length === 0) {
      return next(new AppError('Event not found', 404));
    }

    const bookingCheck = await pool.query(
      `SELECT 1 FROM bookings
       WHERE event_id = $1 AND booking_status = 'confirmed'
       LIMIT 1`,
      [eventId]
    );

    if (bookingCheck.rows.length > 0) {
      return next(
        new AppError(
          "Cannot delete event with confirmed bookings. Set status to 'cancelled' instead.",
          409
        )
      );
    }

    await pool.query('DELETE FROM events WHERE id = $1', [eventId]);

    return res.status(200).json({
      success: true,
      message: 'Event deleted successfully',
    });
  } catch (err) {
    return next(err);
  }
};
