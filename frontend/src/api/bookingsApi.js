import api from './axios';

export const bookTickets = async (eventId, tickets) => {
  const response = await api.post(`/events/${eventId}/book`, { tickets });
  return response.data;
};

export const addSeats = async (eventId, seats) => {
  const response = await api.post(`/events/${eventId}/add-seats`, { seats });
  return response.data;
};

export const getMyBookings = async () => {
  const response = await api.get('/bookings/me');
  return response.data;
};

export const cancelBooking = async (bookingId) => {
  const response = await api.post(`/bookings/${bookingId}/cancel`);
  return response.data;
};
