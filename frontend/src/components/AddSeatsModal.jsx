import { useState } from 'react';
import { addSeats } from '../api/bookingsApi';

export default function AddSeatsModal({ event, onClose, onSuccess }) {
  const [seats, setSeats] = useState(10);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const numericSeats = Number(seats) || 0;

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    if (!Number.isInteger(numericSeats) || numericSeats < 1 || numericSeats > 5000) {
      setError('Please enter a whole number between 1 and 5000');
      return;
    }

    setSubmitting(true);
    try {
      const data = await addSeats(event.id, numericSeats);
      onSuccess(data.event);
    } catch (err) {
      const apiError =
        err?.response?.data?.error ||
        err?.response?.data?.errors?.[0]?.message ||
        err.message ||
        'Failed to add seats';
      setError(apiError);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="add-seats-title">
      <div className="modal-card">
        <h2 id="add-seats-title">Add Seats — {event.title}</h2>
        <p className="auth-subtitle">
          Current capacity: {event.available_seats} / {event.total_seats} seats available
        </p>

        {error && (
          <div className="form-error" role="alert">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} noValidate className="auth-form">
          <div className="form-group">
            <label htmlFor="add-seats-count">Seats to Add</label>
            <input
              id="add-seats-count"
              name="seats"
              type="number"
              min="1"
              max="5000"
              step="1"
              value={seats}
              onChange={(e) => setSeats(e.target.value)}
            />
          </div>

          <div className="search-actions">
            <button type="submit" className="btn btn-primary" disabled={submitting}>
              {submitting ? 'Adding...' : 'Confirm Add Seats'}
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
