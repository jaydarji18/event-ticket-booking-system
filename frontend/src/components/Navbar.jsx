import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

export default function Navbar() {
  const { user, isAuthenticated, logout } = useAuth();
  const navigate = useNavigate();

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  return (
    <header className="navbar">
      <div className="navbar-inner">
        <Link to="/" className="navbar-brand">
          EventPass
        </Link>

        <nav className="navbar-links" aria-label="Main navigation">
          <Link to="/events" className="nav-link">
            Events
          </Link>
          {isAuthenticated ? (
            <>
              <Link to="/my-bookings" className="nav-link">
                My Bookings
              </Link>
              <Link to="/dashboard" className="nav-link">
                Dashboard
              </Link>
              {user?.role === 'admin' && (
                <Link to="/admin/events/new" className="nav-link">
                  Create Event
                </Link>
              )}
              <span className="nav-user">Hi, {user?.name || 'User'}</span>
              <button type="button" onClick={handleLogout} className="btn btn-outline">
                Logout
              </button>
            </>
          ) : (
            <>
              <Link to="/login" className="nav-link">
                Login
              </Link>
              <Link to="/register" className="btn btn-primary">
                Register
              </Link>
            </>
          )}
        </nav>
      </div>
    </header>
  );
}
