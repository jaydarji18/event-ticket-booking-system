import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import api from '../api/axios';
import { AuthProvider } from '../context/AuthContext';
import EventsPage from '../pages/EventsPage';
import MyBookingsPage from '../pages/MyBookingsPage';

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
      name: role === 'admin' ? 'Admin User' : 'Alice Buyer',
      email: `${role}@example.com`,
      role,
    })
  );

  vi.spyOn(globalThis, 'fetch').mockResolvedValue({
    ok: true,
    status: 200,
    json: async () => ({
      user: {
        id: role === 'admin' ? 1 : 2,
        name: role === 'admin' ? 'Admin User' : 'Alice Buyer',
        email: `${role}@example.com`,
        role,
      },
    }),
  });
};

const sampleEvent = {
  id: 1,
  title: 'Neon Nights Concert',
  description: 'Live synthwave showcase',
  category: 'concert',
  venue: 'Grand Arena',
  city: 'Austin',
  event_date: '2027-06-15T19:00:00.000Z',
  base_price: '50.00',
  total_seats: 10,
  available_seats: 6,
  status: 'upcoming',
};

describe('Bookings & Seat Management Frontend Tests', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
  });

  describe('Book Tickets Modal / Form', () => {
    it('selects ticket count, shows live calculated total, submits POST /events/:id/book, and displays API errors', async () => {
      seedAuth('user');
      api.get.mockResolvedValueOnce({
        data: {
          success: true,
          count: 1,
          total: 1,
          page: 1,
          totalPages: 1,
          events: [sampleEvent],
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

      await user.click(screen.getByRole('button', { name: /book tickets/i }));

      const ticketInput = await screen.findByLabelText(/number of tickets/i);
      expect(ticketInput).toHaveAttribute('max', '6');

      await user.clear(ticketInput);
      await user.type(ticketInput, '3');

      // Live calculated total: 3 * $50.00 = $150.00
      expect(screen.getByText(/\$150\.00/)).toBeInTheDocument();

      // Sold-out / conflict error test
      api.post.mockRejectedValueOnce({
        response: { data: { error: 'Not enough seats available' } },
      });

      await user.click(screen.getByRole('button', { name: /confirm booking/i }));
      expect(await screen.findByRole('alert')).toHaveTextContent('Not enough seats available');

      // Successful booking
      api.post.mockResolvedValueOnce({
        data: {
          success: true,
          booking: {
            id: 101,
            booking_reference: 'ref-uuid-101',
            seats_count: 3,
            total_amount: '150.00',
          },
          seats: [{ seat_number: 'S-1' }, { seat_number: 'S-2' }, { seat_number: 'S-3' }],
        },
      });

      await user.click(screen.getByRole('button', { name: /confirm booking/i }));

      await waitFor(() => {
        expect(api.post).toHaveBeenCalledWith('/events/1/book', { tickets: 3 });
      });

      expect(await screen.findByText(/booking confirmed/i)).toBeInTheDocument();
      expect(screen.getByText(/3 \/ 10 seats available/i)).toBeInTheDocument();
    });
  });

  describe('My Bookings Page', () => {
    it('renders user bookings with status badges, seat numbers, hides Cancel for cancelled bookings, and cancels confirmed bookings', async () => {
      seedAuth('user');
      api.get.mockResolvedValueOnce({
        data: {
          success: true,
          count: 2,
          bookings: [
            {
              id: 11,
              booking_reference: 'uuid-11',
              event_id: 1,
              title: 'Neon Nights Concert',
              venue: 'Grand Arena',
              city: 'Austin',
              event_date: '2027-06-15T19:00:00.000Z',
              seats_count: 2,
              total_amount: '100.00',
              booking_status: 'confirmed',
              payment_status: 'paid',
              seat_numbers: ['S-1', 'S-2'],
            },
            {
              id: 12,
              booking_reference: 'uuid-12',
              event_id: 2,
              title: 'Past Cancelled Show',
              venue: 'City Hall',
              city: 'Boston',
              event_date: '2027-08-01T19:00:00.000Z',
              seats_count: 1,
              total_amount: '40.00',
              booking_status: 'cancelled',
              payment_status: 'refunded',
              seat_numbers: ['S-5'],
            },
          ],
        },
      });

      api.post.mockResolvedValueOnce({
        data: {
          success: true,
          message: 'Booking cancelled successfully',
          booking: {
            id: 11,
            booking_status: 'cancelled',
            payment_status: 'refunded',
          },
        },
      });

      const user = userEvent.setup();
      render(
        <MemoryRouter initialEntries={['/my-bookings']}>
          <AuthProvider>
            <Routes>
              <Route path="/my-bookings" element={<MyBookingsPage />} />
            </Routes>
          </AuthProvider>
        </MemoryRouter>
      );

      expect(await screen.findByText('Neon Nights Concert')).toBeInTheDocument();
      expect(screen.getByText('Past Cancelled Show')).toBeInTheDocument();
      expect(screen.getByText(/S-1, S-2/)).toBeInTheDocument();
      expect(screen.getByText('confirmed')).toBeInTheDocument();

      // Only 1 Cancel Booking button (for confirmed booking, not cancelled)
      const cancelButtons = screen.getAllByRole('button', { name: /cancel booking/i });
      expect(cancelButtons).toHaveLength(1);

      await user.click(cancelButtons[0]);

      await waitFor(() => {
        expect(api.post).toHaveBeenCalledWith('/bookings/11/cancel');
      });

      await waitFor(() => {
        expect(screen.queryByRole('button', { name: /cancel booking/i })).not.toBeInTheDocument();
      });
    });
  });

  describe('Admin Add Seats Control', () => {
    it('renders Add Seats button only for admin users and submits POST /events/:id/add-seats', async () => {
      seedAuth('user');
      api.get.mockResolvedValueOnce({
        data: {
          success: true,
          count: 1,
          total: 1,
          page: 1,
          totalPages: 1,
          events: [sampleEvent],
        },
      });

      const { unmount } = render(
        <MemoryRouter>
          <AuthProvider>
            <EventsPage />
          </AuthProvider>
        </MemoryRouter>
      );

      expect(await screen.findByText('Neon Nights Concert')).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: /add seats/i })).not.toBeInTheDocument();

      unmount();
      vi.clearAllMocks();
      localStorage.clear();

      seedAuth('admin');
      api.get.mockResolvedValueOnce({
        data: {
          success: true,
          count: 1,
          total: 1,
          page: 1,
          totalPages: 1,
          events: [sampleEvent],
        },
      });
      api.post.mockResolvedValueOnce({
        data: {
          success: true,
          addedSeats: 25,
          event: { ...sampleEvent, total_seats: 35, available_seats: 31 },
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
      await user.click(screen.getByRole('button', { name: /add seats/i }));

      const seatsInput = await screen.findByLabelText(/seats to add/i);
      await user.clear(seatsInput);
      await user.type(seatsInput, '25');
      await user.click(screen.getByRole('button', { name: /confirm add seats/i }));

      await waitFor(() => {
        expect(api.post).toHaveBeenCalledWith('/events/1/add-seats', { seats: 25 });
      });

      expect(await screen.findByText(/31 \/ 35 seats available/i)).toBeInTheDocument();
    });
  });
});
