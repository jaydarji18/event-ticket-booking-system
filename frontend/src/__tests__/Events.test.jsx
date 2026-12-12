import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import api from '../api/axios';
import Navbar from '../components/Navbar';
import { AuthProvider } from '../context/AuthContext';
import AdminEventFormPage from '../pages/AdminEventFormPage';
import EventsPage from '../pages/EventsPage';

vi.mock('../api/axios', () => ({
  default: {
    get: vi.fn(),
    post: vi.fn(),
    put: vi.fn(),
    delete: vi.fn(),
  },
}));

const seedAuth = (role = 'user') => {
  localStorage.setItem('token', `token-${role}`);
  localStorage.setItem(
    'user',
    JSON.stringify({
      id: role === 'admin' ? 1 : 2,
      name: role === 'admin' ? 'Admin User' : 'Regular User',
      email: `${role}@example.com`,
      role,
    })
  );

  // Prevent background /api/auth/me fetch in AuthProvider from failing
  vi.spyOn(globalThis, 'fetch').mockResolvedValue({
    ok: true,
    status: 200,
    json: async () => ({
      user: {
        id: role === 'admin' ? 1 : 2,
        name: role === 'admin' ? 'Admin User' : 'Regular User',
        email: `${role}@example.com`,
        role,
      },
    }),
  });
};

const sampleEvents = [
  {
    id: 1,
    title: 'Neon Nights Concert',
    description: 'Live synthwave showcase',
    category: 'concert',
    venue: 'Grand Arena',
    city: 'Austin',
    event_date: '2027-06-15T19:00:00.000Z',
    base_price: '75.00',
    total_seats: 100,
    available_seats: 80,
    status: 'upcoming',
  },
  {
    id: 2,
    title: 'Tech Builders Summit',
    description: 'Full-stack engineering talks',
    category: 'conference',
    venue: 'Convention Hall',
    city: 'Seattle',
    event_date: '2027-07-20T09:00:00.000Z',
    base_price: '120.00',
    total_seats: 200,
    available_seats: 150,
    status: 'upcoming',
  },
];

describe('Events Frontend Integration & RBAC Tests', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
  });

  describe('Events Listing & Search Bar', () => {
    it('renders upcoming events list, triggers /events/search on filter, and displays empty state when none match', async () => {
      api.get.mockResolvedValueOnce({
        data: {
          success: true,
          count: 2,
          total: 2,
          page: 1,
          totalPages: 1,
          events: sampleEvents,
        },
      });

      const user = userEvent.setup();
      render(
        <MemoryRouter>
          <AuthProvider>
            <EventsPage />
          </AuthProvider>
        </MemoryRouter>
      );

      expect(await screen.findByText('Neon Nights Concert')).toBeInTheDocument();
      expect(screen.getByText('Tech Builders Summit')).toBeInTheDocument();
      expect(api.get).toHaveBeenCalledWith('/events', expect.anything());

      // Search with keyword, category, and price range
      api.get.mockResolvedValueOnce({
        data: {
          success: true,
          count: 1,
          events: [sampleEvents[0]],
        },
      });

      await user.type(screen.getByLabelText(/keyword/i), 'Neon');
      await user.selectOptions(screen.getByLabelText(/category/i), 'concert');
      await user.type(screen.getByLabelText(/min price/i), '50');
      await user.type(screen.getByLabelText(/max price/i), '100');
      await user.click(screen.getByRole('button', { name: /search|filter/i }));

      await waitFor(() => {
        expect(api.get).toHaveBeenCalledWith(
          '/events/search',
          expect.objectContaining({
            params: expect.objectContaining({
              q: 'Neon',
              category: 'concert',
              minPrice: '50',
              maxPrice: '100',
            }),
          })
        );
      });

      // Empty state when no events match
      api.get.mockResolvedValueOnce({
        data: {
          success: true,
          count: 0,
          events: [],
        },
      });

      await user.clear(screen.getByLabelText(/keyword/i));
      await user.type(screen.getByLabelText(/keyword/i), 'NonExistentEvent');
      await user.click(screen.getByRole('button', { name: /search|filter/i }));

      expect(await screen.findByText(/no upcoming events|no events match/i)).toBeInTheDocument();
    });
  });

  describe('Admin Event Form (Create / Edit)', () => {
    it('renders form inputs, validates required fields, submits POST /events, and displays API errors', async () => {
      seedAuth('admin');
      const user = userEvent.setup();

      render(
        <MemoryRouter initialEntries={['/admin/events/new']}>
          <AuthProvider>
            <Routes>
              <Route path="/admin/events/new" element={<AdminEventFormPage />} />
              <Route path="/events" element={<div>Events Home</div>} />
              <Route path="/" element={<div>Events Home</div>} />
            </Routes>
          </AuthProvider>
        </MemoryRouter>
      );

      // Required field validation
      await user.click(screen.getByRole('button', { name: /create event|save event/i }));
      expect(await screen.findByRole('alert')).toHaveTextContent(/required/i);
      expect(api.post).not.toHaveBeenCalled();

      // Fill valid form
      await user.type(screen.getByLabelText(/title/i), 'Jazz Fest');
      await user.type(screen.getByLabelText(/description/i), 'Live jazz showcase');
      await user.selectOptions(screen.getByLabelText(/category/i), 'concert');
      await user.type(screen.getByLabelText(/venue/i), 'Blue Note');
      await user.type(screen.getByLabelText(/city/i), 'New York');
      await user.type(screen.getByLabelText(/event date/i), '2027-08-10T20:00');
      await user.type(screen.getByLabelText(/base price/i), '65');
      await user.type(screen.getByLabelText(/total seats/i), '100');

      // Simulate API error first
      api.post.mockRejectedValueOnce({
        response: { data: { error: 'Event date must be in the future' } },
      });

      await user.click(screen.getByRole('button', { name: /create event|save event/i }));
      expect(await screen.findByRole('alert')).toHaveTextContent('Event date must be in the future');

      // Successful submission
      api.post.mockResolvedValueOnce({
        data: { success: true, event: { id: 10, title: 'Jazz Fest' } },
      });

      await user.click(screen.getByRole('button', { name: /create event|save event/i }));

      await waitFor(() => {
        expect(api.post).toHaveBeenCalledWith(
          '/events',
          expect.objectContaining({
            title: 'Jazz Fest',
            venue: 'Blue Note',
            city: 'New York',
            base_price: 65,
            total_seats: 100,
          })
        );
      });
    });

    it('submits PUT /events/:id when editing an existing event', async () => {
      seedAuth('admin');
      api.get.mockResolvedValueOnce({
        data: {
          success: true,
          events: [sampleEvents[0]],
        },
      });
      api.put.mockResolvedValueOnce({
        data: { success: true, event: { ...sampleEvents[0], title: 'Neon Nights Updated' } },
      });

      const user = userEvent.setup();
      render(
        <MemoryRouter initialEntries={['/admin/events/1/edit']}>
          <AuthProvider>
            <Routes>
              <Route path="/admin/events/:id/edit" element={<AdminEventFormPage />} />
              <Route path="/events" element={<div>Events Home</div>} />
              <Route path="/" element={<div>Events Home</div>} />
            </Routes>
          </AuthProvider>
        </MemoryRouter>
      );

      const titleInput = await screen.findByLabelText(/title/i);
      await waitFor(() => expect(titleInput).toHaveValue('Neon Nights Concert'));

      await user.clear(titleInput);
      await user.type(titleInput, 'Neon Nights Updated');
      await user.click(screen.getByRole('button', { name: /update event|save changes/i }));

      await waitFor(() => {
        expect(api.put).toHaveBeenCalledWith(
          '/events/1',
          expect.objectContaining({ title: 'Neon Nights Updated' })
        );
      });
    });
  });

  describe('Role-Based UI Controls', () => {
    it('shows Create Event, Edit, and Delete controls ONLY for admin users', async () => {
      seedAuth('admin');
      api.get.mockResolvedValueOnce({
        data: { success: true, count: 1, total: 1, page: 1, totalPages: 1, events: [sampleEvents[0]] },
      });

      render(
        <MemoryRouter>
          <AuthProvider>
            <Navbar />
            <EventsPage />
          </AuthProvider>
        </MemoryRouter>
      );

      expect(await screen.findByText('Neon Nights Concert')).toBeInTheDocument();
      expect(screen.getAllByRole('link', { name: /create event/i }).length).toBeGreaterThan(0);
      expect(screen.getByRole('link', { name: /edit/i })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /delete/i })).toBeInTheDocument();
    });

    it('hides Create Event, Edit, and Delete controls for regular users and guests', async () => {
      seedAuth('user');
      api.get.mockResolvedValueOnce({
        data: { success: true, count: 1, total: 1, page: 1, totalPages: 1, events: [sampleEvents[0]] },
      });

      const { unmount } = render(
        <MemoryRouter>
          <AuthProvider>
            <Navbar />
            <EventsPage />
          </AuthProvider>
        </MemoryRouter>
      );

      expect(await screen.findByText('Neon Nights Concert')).toBeInTheDocument();
      expect(screen.queryByRole('link', { name: /create event/i })).not.toBeInTheDocument();
      expect(screen.queryByRole('link', { name: /edit/i })).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: /delete/i })).not.toBeInTheDocument();

      unmount();
      localStorage.clear();
      vi.restoreAllMocks();

      api.get.mockResolvedValueOnce({
        data: { success: true, count: 1, total: 1, page: 1, totalPages: 1, events: [sampleEvents[0]] },
      });

      render(
        <MemoryRouter>
          <AuthProvider>
            <Navbar />
            <EventsPage />
          </AuthProvider>
        </MemoryRouter>
      );

      expect(await screen.findByText('Neon Nights Concert')).toBeInTheDocument();
      expect(screen.queryByRole('link', { name: /create event/i })).not.toBeInTheDocument();
      expect(screen.queryByRole('link', { name: /edit/i })).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: /delete/i })).not.toBeInTheDocument();
    });
  });
});
