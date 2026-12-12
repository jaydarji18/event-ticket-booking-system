import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { AuthProvider } from '../context/AuthContext';
import Register from '../pages/Register';

const renderRegister = () => {
  return render(
    <MemoryRouter initialEntries={['/register']}>
      <AuthProvider>
        <Routes>
          <Route path="/register" element={<Register />} />
          <Route path="/" element={<div>Home Dashboard</div>} />
        </Routes>
      </AuthProvider>
    </MemoryRouter>
  );
};

describe('Register Page', () => {
  it('renders name, email, phone, and password inputs and submit button', () => {
    renderRegister();

    expect(screen.getByLabelText(/name/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/email/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/phone/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/password/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /create account|register/i })).toBeInTheDocument();
  });

  it('validates empty required fields without calling the API', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    const user = userEvent.setup();

    renderRegister();

    await user.click(screen.getByRole('button', { name: /create account|register/i }));

    expect(await screen.findByRole('alert')).toHaveTextContent(/required|fill in/i);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('submits valid payload, stores token in localStorage, and navigates to home', async () => {
    const mockUser = {
      id: 1,
      name: 'Alice Johnson',
      email: 'alice@example.com',
      phone: '5551234567',
      role: 'user',
    };

    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce({
      ok: true,
      status: 201,
      json: async () => ({
        user: mockUser,
        token: 'jwt-register-token',
      }),
    });

    const user = userEvent.setup();
    renderRegister();

    await user.type(screen.getByLabelText(/name/i), 'Alice Johnson');
    await user.type(screen.getByLabelText(/email/i), 'alice@example.com');
    await user.type(screen.getByLabelText(/phone/i), '5551234567');
    await user.type(screen.getByLabelText(/password/i), 'Password123!');
    await user.click(screen.getByRole('button', { name: /create account|register/i }));

    await waitFor(() => {
      expect(fetchSpy).toHaveBeenCalledWith(
        '/api/auth/register',
        expect.objectContaining({
          method: 'POST',
          headers: expect.objectContaining({ 'Content-Type': 'application/json' }),
          body: JSON.stringify({
            name: 'Alice Johnson',
            email: 'alice@example.com',
            phone: '5551234567',
            password: 'Password123!',
          }),
        })
      );
    });

    expect(localStorage.getItem('token')).toBe('jwt-register-token');
    expect(await screen.findByText('Home Dashboard')).toBeInTheDocument();
  });

  it('displays API error message when registration fails (e.g., duplicate email)', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce({
      ok: false,
      status: 409,
      json: async () => ({
        error: 'Email is already registered',
      }),
    });

    const user = userEvent.setup();
    renderRegister();

    await user.type(screen.getByLabelText(/name/i), 'Alice Johnson');
    await user.type(screen.getByLabelText(/email/i), 'alice@example.com');
    await user.type(screen.getByLabelText(/password/i), 'Password123!');
    await user.click(screen.getByRole('button', { name: /create account|register/i }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Email is already registered');
    expect(localStorage.getItem('token')).toBeNull();
  });
});
