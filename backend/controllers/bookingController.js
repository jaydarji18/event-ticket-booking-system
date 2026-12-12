import pool from '../config/db.js';
import AppError from '../utils/AppError.js';
import {
  addSeatsSchema,
  bookTicketsSchema,
  idParamSchema,
} from '../validators/bookingValidator.js';

const SEAT_INSERT_CHUNK_SIZE = 500;

/**
 * POST /api/events/:id/book (Authenticated Users)
 * Books `tickets` seats inside an ACID transaction with row-level locks (`FOR UPDATE`).
 */
export const bookEventTickets = async (req, res, next) => {
  const paramParsed = idParamSchema.safeParse(req.params);
  if (!paramParsed.success) {
    return next(paramParsed.error);
  }

  const bodyParsed = bookTicketsSchema.safeParse(req.body);
  if (!bodyParsed.success) {
    return next(bodyParsed.error);
  }

  const eventId = paramParsed.data.id;
  const { tickets } = bodyParsed.data;

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const eventResult = await client.query(
      'SELECT * FROM events WHERE id = $1 FOR UPDATE',
      [eventId]
    );

    if (eventResult.rows.length === 0) {
      await client.query('ROLLBACK');
      return next(new AppError('Event not found', 404));
    }

    const event = eventResult.rows[0];

    if (event.status !== 'upcoming' || new Date(event.event_date).getTime() <= Date.now()) {
      await client.query('ROLLBACK');
      return next(new AppError('Event is not open for booking', 400));
    }

    if (event.available_seats < tickets) {
      await client.query('ROLLBACK');
      return next(new AppError('Not enough seats available', 409));
    }

    const seatsResult = await client.query(
      `SELECT id, seat_number, tier, price
       FROM event_seats
       WHERE event_id = $1 AND is_booked = FALSE
       ORDER BY id ASC
       LIMIT $2
       FOR UPDATE`,
      [eventId, tickets]
    );

    if (seatsResult.rows.length < tickets) {
      await client.query('ROLLBACK');
      return next(new AppError('Not enough seats available', 409));
    }

    const selectedSeats = seatsResult.rows;
    const seatIds = selectedSeats.map((s) => s.id);

    await client.query(
      'UPDATE event_seats SET is_booked = TRUE WHERE id = ANY($1::int[])',
      [seatIds]
    );

    const unitPrice = Number(event.base_price);
    const totalAmount = Number((tickets * unitPrice).toFixed(2));

    const bookingResult = await client.query(
      `INSERT INTO bookings (
         user_id, event_id, seats_count, total_amount, payment_status, booking_status
       )
       VALUES ($1, $2, $3, $4, 'paid', 'confirmed')
       RETURNING *`,
      [req.user.id, eventId, tickets, totalAmount]
    );

    const booking = bookingResult.rows[0];

    const itemPlaceholders = [];
    const itemValues = [];
    for (const seat of selectedSeats) {
      const offset = itemValues.length;
      itemPlaceholders.push(`($${offset + 1}, $${offset + 2}, $${offset + 3})`);
      itemValues.push(booking.id, seat.id, Number(seat.price ?? unitPrice));
    }

    await client.query(
      `INSERT INTO booking_items (booking_id, seat_id, price_paid)
       VALUES ${itemPlaceholders.join(', ')}`,
      itemValues
    );

    await client.query(
      'UPDATE events SET available_seats = available_seats - $1 WHERE id = $2',
      [tickets, eventId]
    );

    await client.query('COMMIT');

    return res.status(201).json({
      success: true,
      booking,
      seats: selectedSeats,
    });
  } catch (err) {
    await client.query('ROLLBACK');
    return next(err);
  } finally {
    client.release();
  }
};

/**
 * POST /api/events/:id/add-seats (Admin Only)
 * Atomically expands event capacity and creates sequential `event_seats` rows.
 */
export const addEventSeats = async (req, res, next) => {
  const paramParsed = idParamSchema.safeParse(req.params);
  if (!paramParsed.success) {
    return next(paramParsed.error);
  }

  const bodyParsed = addSeatsSchema.safeParse(req.body);
  if (!bodyParsed.success) {
    return next(bodyParsed.error);
  }

  const eventId = paramParsed.data.id;
  const { seats } = bodyParsed.data;

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const eventResult = await client.query(
      'SELECT * FROM events WHERE id = $1 FOR UPDATE',
      [eventId]
    );

    if (eventResult.rows.length === 0) {
      await client.query('ROLLBACK');
      return next(new AppError('Event not found', 404));
    }

    const event = eventResult.rows[0];

    if (event.status === 'cancelled' || event.status === 'completed') {
      await client.query('ROLLBACK');
      return next(new AppError(`Cannot add seats to a ${event.status} event`, 400));
    }

    const maxRes = await client.query(
      `SELECT COALESCE(
         MAX(
           CASE
             WHEN seat_number ~ '^S-[0-9]+$' THEN SUBSTRING(seat_number FROM 3)::int
             ELSE 0
           END
         ),
         0
       )::int AS max_num
       FROM event_seats
       WHERE event_id = $1`,
      [eventId]
    );

    const startNumber = maxRes.rows[0].max_num + 1;
    const endNumber = maxRes.rows[0].max_num + seats;

    for (let chunkStart = startNumber; chunkStart <= endNumber; chunkStart += SEAT_INSERT_CHUNK_SIZE) {
      const chunkEnd = Math.min(chunkStart + SEAT_INSERT_CHUNK_SIZE - 1, endNumber);
      const placeholders = [];
      const values = [];

      for (let seatNum = chunkStart; seatNum <= chunkEnd; seatNum += 1) {
        const offset = values.length;
        placeholders.push(`($${offset + 1}, $${offset + 2}, $${offset + 3}, $${offset + 4})`);
        values.push(eventId, `S-${seatNum}`, 'Regular', event.base_price);
      }

      await client.query(
        `INSERT INTO event_seats (event_id, seat_number, tier, price)
         VALUES ${placeholders.join(', ')}`,
        values
      );
    }

    const updatedEventRes = await client.query(
      `UPDATE events
       SET total_seats = total_seats + $1,
           available_seats = available_seats + $1
       WHERE id = $2
       RETURNING *`,
      [seats, eventId]
    );

    await client.query('COMMIT');

    return res.status(200).json({
      success: true,
      event: updatedEventRes.rows[0],
      addedSeats: seats,
    });
  } catch (err) {
    await client.query('ROLLBACK');
    return next(err);
  } finally {
    client.release();
  }
};

/**
 * GET /api/bookings/me (Authenticated Users)
 * Returns the authenticated user's bookings with event metadata and seat numbers.
 */
export const getMyBookings = async (req, res, next) => {
  try {
    const result = await pool.query(
      `SELECT
         b.id,
         b.booking_reference,
         b.user_id,
         b.event_id,
         b.seats_count,
         b.total_amount,
         b.payment_status,
         b.booking_status,
         b.booked_at,
         b.updated_at,
         e.title,
         e.venue,
         e.city,
         e.event_date,
         e.banner_url,
         e.status,
         COALESCE(
           ARRAY_AGG(es.seat_number ORDER BY es.id ASC) FILTER (WHERE es.seat_number IS NOT NULL),
           '{}'
         ) AS seat_numbers
       FROM bookings b
       JOIN events e ON e.id = b.event_id
       LEFT JOIN booking_items bi ON bi.booking_id = b.id
       LEFT JOIN event_seats es ON es.id = bi.seat_id
       WHERE b.user_id = $1
       GROUP BY b.id, e.id
       ORDER BY b.booked_at DESC`,
      [req.user.id]
    );

    return res.status(200).json({
      success: true,
      count: result.rows.length,
      bookings: result.rows,
    });
  } catch (err) {
    return next(err);
  }
};

/**
 * POST /api/bookings/:id/cancel (Authenticated Users — Owner Only)
 * Atomically cancels a booking, refunds payment_status, frees seats, and restores availability.
 */
export const cancelBooking = async (req, res, next) => {
  const paramParsed = idParamSchema.safeParse(req.params);
  if (!paramParsed.success) {
    return next(paramParsed.error);
  }

  const bookingId = paramParsed.data.id;

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const bookingResult = await client.query(
      'SELECT * FROM bookings WHERE id = $1 FOR UPDATE',
      [bookingId]
    );

    if (bookingResult.rows.length === 0) {
      await client.query('ROLLBACK');
      return next(new AppError('Booking not found', 404));
    }

    const booking = bookingResult.rows[0];

    if (booking.user_id !== req.user.id) {
      await client.query('ROLLBACK');
      return next(new AppError('Forbidden: you can only cancel your own bookings', 403));
    }

    if (booking.booking_status === 'cancelled') {
      await client.query('ROLLBACK');
      return next(new AppError('Booking is already cancelled', 400));
    }

    const eventResult = await client.query(
      'SELECT * FROM events WHERE id = $1 FOR UPDATE',
      [booking.event_id]
    );

    const event = eventResult.rows[0];
    if (!event || new Date(event.event_date).getTime() <= Date.now()) {
      await client.query('ROLLBACK');
      return next(new AppError('Cannot cancel booking for an event that has already started', 400));
    }

    const updatedBookingRes = await client.query(
      `UPDATE bookings
       SET booking_status = 'cancelled',
           payment_status = 'refunded'
       WHERE id = $1
       RETURNING *`,
      [bookingId]
    );

    await client.query(
      `UPDATE event_seats
       SET is_booked = FALSE
       WHERE id IN (
         SELECT seat_id FROM booking_items WHERE booking_id = $1
       )`,
      [bookingId]
    );

    await client.query(
      'UPDATE events SET available_seats = available_seats + $1 WHERE id = $2',
      [booking.seats_count, booking.event_id]
    );

    await client.query('COMMIT');

    return res.status(200).json({
      success: true,
      message: 'Booking cancelled successfully',
      booking: updatedBookingRes.rows[0],
    });
  } catch (err) {
    await client.query('ROLLBACK');
    return next(err);
  } finally {
    client.release();
  }
};
