import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { AuthProvider } from '../context/AuthContext';
import Navbar from '../components/Navbar';

describe('Navbar Component', () => {
  it('shows Login and Register links when logged out', () => {
    render(
      <MemoryRouter>
        <AuthProvider>
          <Navbar />
        </AuthProvider>
      </MemoryRouter>
    );

    expect(screen.getByRole('link', { name: /login/i })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /register/i })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /logout/i })).not.toBeInTheDocument();
  });

  it('shows user name and Logout button when logged in, and logs out on click', async () => {
    localStorage.setItem('token', 'valid-token');
    localStorage.setItem(
      'user',
      JSON.stringify({ id: 1, name: 'Alice Johnson', email: 'alice@example.com', role: 'user' })
    );

    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => ({
        user: { id: 1, name: 'Alice Johnson', email: 'alice@example.com', role: 'user' },
      }),
    });

    const user = userEvent.setup();

    render(
      <MemoryRouter>
        <AuthProvider>
          <Navbar />
        </AuthProvider>
      </MemoryRouter>
    );

    expect(screen.getByText(/Alice Johnson/i)).toBeInTheDocument();
    const logoutBtn = screen.getByRole('button', { name: /logout/i });
    expect(logoutBtn).toBeInTheDocument();

    await user.click(logoutBtn);

    expect(localStorage.getItem('token')).toBeNull();
    expect(screen.getByRole('link', { name: /login/i })).toBeInTheDocument();
  });
});
