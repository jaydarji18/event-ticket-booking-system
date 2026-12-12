import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { deleteEvent, getUpcomingEvents, searchEvents } from '../api/eventsApi';
import AddSeatsModal from '../components/AddSeatsModal';
import BookTicketModal from '../components/BookTicketModal';
import { useAuth } from '../context/AuthContext';

const CATEGORIES = [
  { value: 'concert', label: 'Concert' },
  { value: 'conference', label: 'Conference' },
  { value: 'sports', label: 'Sports' },
  { value: 'theatre', label: 'Theatre' },
];

const initialFilters = {
  q: '',
  venue: '',
  category: '',
  startDate: '',
  endDate: '',
  minPrice: '',
  maxPrice: '',
};

export default function EventsPage() {
  const { user, isAuthenticated } = useAuth();
  const isAdmin = user?.role === 'admin';
  const navigate = useNavigate();

  const [events, setEvents] = useState([]);
  const [filters, setFilters] = useState(initialFilters);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [isSearching, setIsSearching] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [bookingEvent, setBookingEvent] = useState(null);
  const [addSeatsEvent, setAddSeatsEvent] = useState(null);

  const loadUpcoming = useCallback(async (targetPage = 1) => {
    setLoading(true);
    setError('');
    try {
      const data = await getUpcomingEvents({ page: targetPage, limit: 10 });
      setEvents(data.events || []);
      setPage(data.page || 1);
      setTotalPages(data.totalPages || 1);
      setIsSearching(false);
    } catch (err) {
      setError(err?.response?.data?.error || 'Failed to load events');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let ignore = false;

    const fetchInitial = async () => {
      try {
        const data = await getUpcomingEvents({ page: 1, limit: 10 });
        if (ignore) return;
        setEvents(data.events || []);
        setPage(data.page || 1);
        setTotalPages(data.totalPages || 1);
        setIsSearching(false);
      } catch (err) {
        if (!ignore) {
          setError(err?.response?.data?.error || 'Failed to load events');
        }
      } finally {
        if (!ignore) {
          setLoading(false);
        }
      }
    };

    fetchInitial();

    return () => {
      ignore = true;
    };
  }, []);

  const handleFilterChange = (e) => {
    const { name, value } = e.target;
    setFilters((prev) => ({ ...prev, [name]: value }));
  };

  const handleSearch = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError('');

    try {
      const hasAnyFilter = Object.values(filters).some((v) => String(v).trim() !== '');
      if (!hasAnyFilter) {
        await loadUpcoming(1);
        return;
      }

      const data = await searchEvents(filters);
      setEvents(data.events || []);
      setIsSearching(true);
      setTotalPages(1);
    } catch (err) {
      setError(err?.response?.data?.error || 'Search failed');
    } finally {
      setLoading(false);
    }
  };

  const handleReset = () => {
    setFilters(initialFilters);
    loadUpcoming(1);
  };

  const handleDelete = async (eventId) => {
    setError('');
    try {
      await deleteEvent(eventId);
      setEvents((prev) => prev.filter((item) => item.id !== eventId));
    } catch (err) {
      setError(err?.response?.data?.error || 'Failed to delete event');
    }
  };

  return (
    <section className="events-page">
      <div className="events-header">
        <div>
          <h1>Upcoming Events</h1>
          <p className="events-subtitle">Discover concerts, conferences, sports, and theatre events near you.</p>
        </div>
        {isAdmin && (
          <Link to="/admin/events/new" className="btn btn-primary">
            Create Event
          </Link>
        )}
      </div>

      <form onSubmit={handleSearch} className="search-bar">
        <div className="search-grid">
          <div className="form-group">
            <label htmlFor="search-q">Keyword</label>
            <input
              id="search-q"
              name="q"
              type="text"
              placeholder="Search by name or description..."
              value={filters.q}
              onChange={handleFilterChange}
            />
          </div>

          <div className="form-group">
            <label htmlFor="search-venue">Venue or City</label>
            <input
              id="search-venue"
              name="venue"
              type="text"
              placeholder="e.g. Austin or Grand Arena"
              value={filters.venue}
              onChange={handleFilterChange}
            />
          </div>

          <div className="form-group">
            <label htmlFor="search-category">Category</label>
            <select
              id="search-category"
              name="category"
              value={filters.category}
              onChange={handleFilterChange}
            >
              <option value="">All Categories</option>
              {CATEGORIES.map((cat) => (
                <option key={cat.value} value={cat.value}>
                  {cat.label}
                </option>
              ))}
            </select>
          </div>

          <div className="form-group">
            <label htmlFor="search-start">Start Date</label>
            <input
              id="search-start"
              name="startDate"
              type="date"
              value={filters.startDate}
              onChange={handleFilterChange}
            />
          </div>

          <div className="form-group">
            <label htmlFor="search-end">End Date</label>
            <input
              id="search-end"
              name="endDate"
              type="date"
              value={filters.endDate}
              onChange={handleFilterChange}
            />
          </div>

          <div className="form-group">
            <label htmlFor="search-min-price">Min Price</label>
            <input
              id="search-min-price"
              name="minPrice"
              type="number"
              min="0"
              placeholder="0"
              value={filters.minPrice}
              onChange={handleFilterChange}
            />
          </div>

          <div className="form-group">
            <label htmlFor="search-max-price">Max Price</label>
            <input
              id="search-max-price"
              name="maxPrice"
              type="number"
              min="0"
              placeholder="500"
              value={filters.maxPrice}
              onChange={handleFilterChange}
            />
          </div>
        </div>

        <div className="search-actions">
          <button type="submit" className="btn btn-primary">
            Search
          </button>
          <button type="button" onClick={handleReset} className="btn btn-outline">
            Reset
          </button>
        </div>
      </form>

      {error && (
        <div className="form-error" role="alert">
          {error}
        </div>
      )}

      {confirmation && (
        <div className="form-success" role="status">
          {confirmation}
        </div>
      )}

      {loading ? (
        <p className="events-status" role="status">
          Loading events...
        </p>
      ) : events.length === 0 ? (
        <div className="empty-state">
          <p>No upcoming events match your search.</p>
        </div>
      ) : (
        <div className="events-grid">
          {events.map((event) => (
            <article key={event.id} className="event-card">
              {event.banner_url && (
                <img
                  src={event.banner_url}
                  alt={event.title}
                  className="event-banner"
                />
              )}
              <div className="event-body">
                <div className="event-meta-top">
                  <span className="event-badge">{event.category}</span>
                  <span className="event-price">${Number(event.base_price).toFixed(2)}</span>
                </div>
                <h2>{event.title}</h2>
                {event.description && <p className="event-desc">{event.description}</p>}
                <p className="event-location">
                  {event.venue}, {event.city}
                </p>
                <p className="event-date">
                  {new Date(event.event_date).toLocaleString()}
                </p>
                <p className="event-seats">
                  {event.available_seats} / {event.total_seats} seats available
                </p>

                <div className="event-card-actions">
                  <button
                    type="button"
                    className="btn btn-primary"
                    disabled={event.available_seats <= 0}
                    onClick={() => {
                      if (!isAuthenticated) {
                        navigate('/login');
                        return;
                      }
                      setConfirmation('');
                      setBookingEvent(event);
                    }}
                  >
                    {event.available_seats > 0 ? 'Book Tickets' : 'Sold Out'}
                  </button>
                </div>

                {isAdmin && (
                  <div className="event-admin-actions">
                    <button
                      type="button"
                      onClick={() => setAddSeatsEvent(event)}
                      className="btn btn-outline"
                    >
                      Add Seats
                    </button>
                    <Link
                      to={`/admin/events/${event.id}/edit`}
                      state={{ event }}
                      className="btn btn-outline"
                    >
                      Edit
                    </Link>
                    <button
                      type="button"
                      onClick={() => handleDelete(event.id)}
                      className="btn btn-danger"
                    >
                      Delete
                    </button>
                  </div>
                )}
              </div>
            </article>
          ))}
        </div>
      )}

      {!isSearching && totalPages > 1 && (
        <div className="pagination">
          <button
            type="button"
            className="btn btn-outline"
            disabled={page <= 1}
            onClick={() => loadUpcoming(page - 1)}
          >
            Previous
          </button>
          <span>
            Page {page} of {totalPages}
          </span>
          <button
            type="button"
            className="btn btn-outline"
            disabled={page >= totalPages}
            onClick={() => loadUpcoming(page + 1)}
          >
            Next
          </button>
        </div>
      )}
      {bookingEvent && (
        <BookTicketModal
          event={bookingEvent}
          onClose={() => setBookingEvent(null)}
          onSuccess={(data, bookedCount) => {
            setEvents((prev) =>
              prev.map((item) =>
                item.id === bookingEvent.id
                  ? { ...item, available_seats: item.available_seats - bookedCount }
                  : item
              )
            );
            setConfirmation(
              `Booking confirmed! Reference: ${data.booking?.booking_reference || ''}`
            );
            setBookingEvent(null);
          }}
        />
      )}

      {addSeatsEvent && (
        <AddSeatsModal
          event={addSeatsEvent}
          onClose={() => setAddSeatsEvent(null)}
          onSuccess={(updatedEvent) => {
            setEvents((prev) =>
              prev.map((item) => (item.id === updatedEvent.id ? updatedEvent : item))
            );
            setAddSeatsEvent(null);
          }}
        />
      )}
    </section>
  );
}
