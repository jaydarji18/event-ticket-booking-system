import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { createEvent, getUpcomingEvents, updateEvent } from '../api/eventsApi';

const CATEGORIES = [
  { value: 'concert', label: 'Concert' },
  { value: 'conference', label: 'Conference' },
  { value: 'sports', label: 'Sports' },
  { value: 'theatre', label: 'Theatre' },
];
const STATUSES = ['upcoming', 'ongoing', 'completed', 'cancelled'];

const toDateTimeLocal = (isoString) => {
  if (!isoString) return '';
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return '';
  const pad = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
};

export default function AdminEventFormPage() {
  const { id } = useParams();
  const isEdit = Boolean(id);
  const navigate = useNavigate();
  const location = useLocation();

  const [formData, setFormData] = useState({
    title: '',
    description: '',
    category: 'concert',
    venue: '',
    city: '',
    event_date: '',
    banner_url: '',
    base_price: '',
    total_seats: '',
    status: 'upcoming',
  });
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!isEdit) return;

    const populate = (evt) => {
      if (!evt) return;
      setFormData({
        title: evt.title || '',
        description: evt.description || '',
        category: evt.category || 'concert',
        venue: evt.venue || '',
        city: evt.city || '',
        event_date: toDateTimeLocal(evt.event_date),
        banner_url: evt.banner_url || '',
        base_price: evt.base_price !== undefined ? String(evt.base_price) : '',
        total_seats: evt.total_seats !== undefined ? String(evt.total_seats) : '',
        status: evt.status || 'upcoming',
      });
    };

    if (location.state?.event) {
      populate(location.state.event);
      return;
    }

    let ignore = false;
    const fetchEventForEdit = async () => {
      try {
        const data = await getUpcomingEvents({ limit: 100 });
        if (ignore) return;
        const found = (data.events || []).find((item) => String(item.id) === String(id));
        if (found) {
          populate(found);
        } else {
          setError('Event not found');
        }
      } catch (err) {
        if (!ignore) {
          setError(err?.response?.data?.error || 'Failed to load event details');
        }
      }
    };

    fetchEventForEdit();
    return () => {
      ignore = true;
    };
  }, [id, isEdit, location.state]);

  const handleChange = (e) => {
    const { name, value } = e.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    if (
      !formData.title.trim() ||
      !formData.venue.trim() ||
      !formData.city.trim() ||
      !formData.event_date ||
      formData.base_price === '' ||
      formData.total_seats === ''
    ) {
      setError('Please fill in all required fields');
      return;
    }

    const parsedPrice = Number(formData.base_price);
    const parsedSeats = Number(formData.total_seats);

    if (Number.isNaN(parsedPrice) || parsedPrice < 0) {
      setError('Base price must be 0 or greater');
      return;
    }

    if (!Number.isInteger(parsedSeats) || parsedSeats <= 0) {
      setError('Total seats must be a positive whole number');
      return;
    }

    const payload = {
      title: formData.title.trim(),
      description: formData.description.trim() || null,
      category: formData.category,
      venue: formData.venue.trim(),
      city: formData.city.trim(),
      event_date: new Date(formData.event_date).toISOString(),
      banner_url: formData.banner_url.trim() || null,
      base_price: parsedPrice,
      total_seats: parsedSeats,
      ...(isEdit ? { status: formData.status } : {}),
    };

    setSubmitting(true);
    try {
      if (isEdit) {
        await updateEvent(id, payload);
      } else {
        await createEvent(payload);
      }
      navigate('/events');
    } catch (err) {
      const apiError =
        err?.response?.data?.error ||
        err?.response?.data?.errors?.[0]?.message ||
        err.message ||
        'Failed to save event';
      setError(apiError);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section className="auth-page">
      <div className="auth-card admin-form-card">
        <h1>{isEdit ? 'Edit Event' : 'Create New Event'}</h1>
        <p className="auth-subtitle">
          {isEdit
            ? 'Update event details, pricing, or availability.'
            : 'Publish a new event and automatically generate its seat map.'}
        </p>

        {error && (
          <div className="form-error" role="alert">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} noValidate className="auth-form">
          <div className="form-group">
            <label htmlFor="title">Title</label>
            <input
              id="title"
              name="title"
              type="text"
              value={formData.title}
              onChange={handleChange}
              placeholder="Neon Nights Concert"
              required
            />
          </div>

          <div className="form-group">
            <label htmlFor="description">Description</label>
            <textarea
              id="description"
              name="description"
              rows="3"
              value={formData.description}
              onChange={handleChange}
              placeholder="Describe the event..."
            />
          </div>

          <div className="form-row">
            <div className="form-group">
              <label htmlFor="category">Category</label>
              <select
                id="category"
                name="category"
                value={formData.category}
                onChange={handleChange}
              >
                {CATEGORIES.map((cat) => (
                  <option key={cat.value} value={cat.value}>
                    {cat.label}
                  </option>
                ))}
              </select>
            </div>

            {isEdit && (
              <div className="form-group">
                <label htmlFor="status">Status</label>
                <select
                  id="status"
                  name="status"
                  value={formData.status}
                  onChange={handleChange}
                >
                  {STATUSES.map((st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          <div className="form-row">
            <div className="form-group">
              <label htmlFor="venue">Venue</label>
              <input
                id="venue"
                name="venue"
                type="text"
                value={formData.venue}
                onChange={handleChange}
                placeholder="Grand Arena"
                required
              />
            </div>

            <div className="form-group">
              <label htmlFor="city">City</label>
              <input
                id="city"
                name="city"
                type="text"
                value={formData.city}
                onChange={handleChange}
                placeholder="Austin"
                required
              />
            </div>
          </div>

          <div className="form-group">
            <label htmlFor="event_date">Event Date</label>
            <input
              id="event_date"
              name="event_date"
              type="datetime-local"
              value={formData.event_date}
              onChange={handleChange}
              required
            />
          </div>

          <div className="form-group">
            <label htmlFor="banner_url">Banner URL (optional)</label>
            <input
              id="banner_url"
              name="banner_url"
              type="url"
              value={formData.banner_url}
              onChange={handleChange}
              placeholder="https://example.com/banner.jpg"
            />
          </div>

          <div className="form-row">
            <div className="form-group">
              <label htmlFor="base_price">Base Price ($)</label>
              <input
                id="base_price"
                name="base_price"
                type="number"
                min="0"
                step="0.01"
                value={formData.base_price}
                onChange={handleChange}
                required
              />
            </div>

            <div className="form-group">
              <label htmlFor="total_seats">Total Seats</label>
              <input
                id="total_seats"
                name="total_seats"
                type="number"
                min="1"
                step="1"
                value={formData.total_seats}
                onChange={handleChange}
                required
              />
            </div>
          </div>

          <div className="search-actions">
            <button type="submit" className="btn btn-primary" disabled={submitting}>
              {submitting
                ? 'Saving...'
                : isEdit
                  ? 'Save Changes'
                  : 'Create Event'}
            </button>
            <Link to="/events" className="btn btn-outline">
              Cancel
            </Link>
          </div>
        </form>
      </div>
    </section>
  );
}
