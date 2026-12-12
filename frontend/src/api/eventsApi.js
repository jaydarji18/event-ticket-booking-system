import api from './axios';

const cleanParams = (params = {}) => {
  return Object.fromEntries(
    Object.entries(params).filter(([, value]) => value !== '' && value !== undefined && value !== null)
  );
};

export const getUpcomingEvents = async (params = {}) => {
  const response = await api.get('/events', { params: cleanParams(params) });
  return response.data;
};

export const searchEvents = async (params = {}) => {
  const response = await api.get('/events/search', { params: cleanParams(params) });
  return response.data;
};

export const createEvent = async (payload) => {
  const response = await api.post('/events', payload);
  return response.data;
};

export const updateEvent = async (id, payload) => {
  const response = await api.put(`/events/${id}`, payload);
  return response.data;
};

export const deleteEvent = async (id) => {
  const response = await api.delete(`/events/${id}`);
  return response.data;
};
