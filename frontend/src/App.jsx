import { BrowserRouter, Link, Route, Routes } from 'react-router-dom';
import Navbar from './components/Navbar';
import ProtectedRoute from './components/ProtectedRoute';
import { AuthProvider, useAuth } from './context/AuthContext';
import Login from './pages/Login';
import Register from './pages/Register';

function HomePage() {
  const { user, isAuthenticated } = useAuth();

  return (
    <section className="home-hero">
      <h1>Book Live Events Effortlessly</h1>
      <p>
        {isAuthenticated
          ? `Signed in as ${user?.name || user?.email}. Explore upcoming events or open your dashboard.`
          : 'Create an account or sign in to reserve seats and manage your tickets.'}
      </p>
      <div className="hero-actions">
        {isAuthenticated ? (
          <Link to="/dashboard" className="btn btn-primary">
            Go to Dashboard
          </Link>
        ) : (
          <>
            <Link to="/register" className="btn btn-primary">
              Get Started
            </Link>
            <Link to="/login" className="btn btn-outline">
              Sign In
            </Link>
          </>
        )}
      </div>
    </section>
  );
}

function DashboardPage() {
  const { user } = useAuth();

  return (
    <section className="dashboard-card">
      <h1>My Account</h1>
      <dl className="profile-list">
        <div>
          <dt>Name</dt>
          <dd>{user?.name}</dd>
        </div>
        <div>
          <dt>Email</dt>
          <dd>{user?.email}</dd>
        </div>
        <div>
          <dt>Phone</dt>
          <dd>{user?.phone || 'Not provided'}</dd>
        </div>
        <div>
          <dt>Role</dt>
          <dd>{user?.role}</dd>
        </div>
      </dl>
    </section>
  );
}

function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <div className="app-shell">
          <Navbar />
          <main className="main-content">
            <Routes>
              <Route path="/" element={<HomePage />} />
              <Route path="/login" element={<Login />} />
              <Route path="/register" element={<Register />} />
              <Route
                path="/dashboard"
                element={
                  <ProtectedRoute>
                    <DashboardPage />
                  </ProtectedRoute>
                }
              />
            </Routes>
          </main>
        </div>
      </AuthProvider>
    </BrowserRouter>
  );
}

export default App;
