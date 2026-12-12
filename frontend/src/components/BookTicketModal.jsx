import { useState } from 'react';
import { bookTickets } from '../api/bookingsApi';

export default function BookTicketModal({ event, onClose, onSuccess }) {
  const maxTickets = Math.min(10, event.available_seats);
  const [tickets, setTickets] = useState(1);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const numericTickets = Number(tickets) || 0;
  const totalPrice = (numericTickets * Number(event.base_price)).toFixed(2);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    if (!Number.isInteger(numericTickets) || numericTickets < 1 || numericTickets > maxTickets) {
      setError(`Please select between 1 and ${maxTickets} tickets`);
      return;
    }

    setSubmitting(true);
    try {
      const data = await bookTickets(event.id, numericTickets);
      onSuccess(data, numericTickets);
    } catch (err) {
      const apiError =
        err?.response?.data?.error ||
        err?.response?.data?.errors?.[0]?.message ||
        err.message ||
        'Booking failed';
      setError(apiError);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="book-modal-title">
      <div className="modal-card">
        <h2 id="book-modal-title">Book Tickets — {event.title}</h2>
        <p className="auth-subtitle">
          ${Number(event.base_price).toFixed(2)} per ticket · {event.available_seats} seats available
        </p>

        {error && (
          <div className="form-error" role="alert">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} noValidate className="auth-form">
          <div className="form-group">
            <label htmlFor="book-tickets-count">Number of Tickets</label>
            <input
              id="book-tickets-count"
              name="tickets"
              type="number"
              min="1"
              max={maxTickets}
              step="1"
              value={tickets}
              onChange={(e) => setTickets(e.target.value)}
            />
          </div>

          <div className="booking-total">
            <span>Total</span>
            <strong>${totalPrice}</strong>
          </div>

          <div className="search-actions">
            <button type="submit" className="btn btn-primary" disabled={submitting || maxTickets < 1}>
              {submitting ? 'Booking...' : 'Confirm Booking'}
            </button>
            <button type="button" className="btn btn-outline" onClick={onClose}>
              Cancel
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
