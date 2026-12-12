import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { cancelBooking, getMyBookings } from '../api/bookingsApi';

export default function MyBookingsPage() {
  const [bookings, setBookings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [cancellingId, setCancellingId] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let ignore = false;

    const loadBookings = async () => {
      try {
        const data = await getMyBookings();
        if (!ignore) {
          setBookings(data.bookings || []);
        }
      } catch (err) {
        if (!ignore) {
          setError(err?.response?.data?.error || 'Failed to load your bookings');
        }
      } finally {
        if (!ignore) {
          setLoading(false);
        }
      }
    };

    loadBookings();

    return () => {
      ignore = true;
    };
  }, []);

  const handleCancel = async (bookingId) => {
    setError('');
    setCancellingId(bookingId);
    try {
      const data = await cancelBooking(bookingId);
      setBookings((prev) =>
        prev.map((item) =>
          item.id === bookingId
            ? {
                ...item,
                booking_status: data.booking?.booking_status || 'cancelled',
                payment_status: data.booking?.payment_status || 'refunded',
              }
            : item
        )
      );
    } catch (err) {
      setError(err?.response?.data?.error || 'Failed to cancel booking');
    } finally {
      setCancellingId(null);
    }
  };

  return (
    <section className="events-page">
      <div className="events-header">
        <div>
          <h1>My Bookings</h1>
          <p className="events-subtitle">View your reserved tickets, seat numbers, and cancellation status.</p>
        </div>
        <Link to="/events" className="btn btn-outline">
          Browse Events
        </Link>
      </div>

      {error && (
        <div className="form-error" role="alert">
          {error}
        </div>
      )}

      {loading ? (
        <p className="events-status" role="status">
          Loading bookings...
        </p>
      ) : bookings.length === 0 ? (
        <div className="empty-state">
          <p>You have not booked any tickets yet.</p>
          <Link to="/events" className="btn btn-primary" style={{ marginTop: '1rem' }}>
            Explore Upcoming Events
          </Link>
        </div>
      ) : (
        <div className="bookings-list">
          {bookings.map((booking) => (
            <article key={booking.id} className="booking-card">
              <div className="booking-card-top">
                <div>
                  <h2>{booking.title}</h2>
                  <p className="event-location">
                    {booking.venue}, {booking.city} · {new Date(booking.event_date).toLocaleString()}
                  </p>
                </div>
                <span className={`status-badge status-${booking.booking_status}`}>
                  {booking.booking_status}
                </span>
              </div>

              <div className="booking-details-grid">
                <div>
                  <span className="detail-label">Reference</span>
                  <span className="detail-value">{booking.booking_reference}</span>
                </div>
                <div>
                  <span className="detail-label">Seats ({booking.seats_count})</span>
                  <span className="detail-value">
                    {booking.seat_numbers?.length ? booking.seat_numbers.join(', ') : 'Assigned'}
                  </span>
                </div>
                <div>
                  <span className="detail-label">Total Paid</span>
                  <span className="detail-value">${Number(booking.total_amount).toFixed(2)}</span>
                </div>
                <div>
                  <span className="detail-label">Payment</span>
                  <span className="detail-value">{booking.payment_status}</span>
                </div>
              </div>

              {booking.booking_status === 'confirmed' && (
                <div className="booking-actions">
                  <button
                    type="button"
                    className="btn btn-danger"
                    disabled={cancellingId === booking.id}
                    onClick={() => handleCancel(booking.id)}
                  >
                    {cancellingId === booking.id ? 'Cancelling...' : 'Cancel Booking'}
                  </button>
                </div>
              )}
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
