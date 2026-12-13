import { useState } from "react";
import { BarChart3, FileText, LogOut, Menu, UploadCloud, Users, X } from "lucide-react";
import { NavLink, Outlet, useNavigate } from "react-router-dom";
import { useAuth } from "../features/auth/AuthContext";

export function Layout() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [mobileOpen, setMobileOpen] = useState(false);

  const canUpload = user?.role === "Admin" || user?.role === "Reviewer";
  const isAdmin = user?.role === "Admin";

  function handleLogout() {
    logout();
    navigate("/login", { replace: true });
  }

  return (
    <div className="app-shell">
      <header className="mobile-header">
        <button
          type="button"
          className="icon-btn"
          aria-label="Toggle navigation menu"
          onClick={() => setMobileOpen((prev) => !prev)}
        >
          {mobileOpen ? <X size={20} /> : <Menu size={20} />}
        </button>
        <span className="brand-title">DocIntel AI</span>
        {user && <span className="role-pill">{user.role}</span>}
      </header>

      <aside className={`sidebar ${mobileOpen ? "open" : ""}`}>
        <div className="sidebar-brand">
          <div className="brand-mark">DI</div>
          <div>
            <div className="brand-title">DocIntel AI</div>
            <div className="brand-sub">Document Intelligence</div>
          </div>
        </div>

        <nav className="sidebar-nav" aria-label="Main navigation">
          <NavLink
            to="/documents"
            className={({ isActive }) => `nav-link ${isActive ? "active" : ""}`}
            onClick={() => setMobileOpen(false)}
          >
            <FileText size={18} />
            <span>Documents</span>
          </NavLink>

          {canUpload && (
            <NavLink
              to="/upload"
              className={({ isActive }) => `nav-link ${isActive ? "active" : ""}`}
              onClick={() => setMobileOpen(false)}
            >
              <UploadCloud size={18} />
              <span>Upload</span>
            </NavLink>
          )}

          <NavLink
            to="/insights"
            className={({ isActive }) => `nav-link ${isActive ? "active" : ""}`}
            onClick={() => setMobileOpen(false)}
          >
            <BarChart3 size={18} />
            <span>Insights</span>
          </NavLink>

          {isAdmin && (
            <NavLink
              to="/users"
              className={({ isActive }) => `nav-link ${isActive ? "active" : ""}`}
              onClick={() => setMobileOpen(false)}
            >
              <Users size={18} />
              <span>Users</span>
            </NavLink>
          )}
        </nav>

        {user && (
          <div className="sidebar-footer">
            <div className="user-card">
              <div className="user-name">{user.fullName}</div>
              <div className="user-meta">
                <span>{user.email}</span>
                <span className="role-pill">{user.role}</span>
              </div>
            </div>
            <button type="button" className="btn btn-secondary btn-full" onClick={handleLogout}>
              <LogOut size={16} />
              <span>Sign Out</span>
            </button>
          </div>
        )}
      </aside>

      {mobileOpen && (
        <div
          className="mobile-backdrop"
          onClick={() => setMobileOpen(false)}
          aria-hidden="true"
        />
      )}

      <main className="main-content">
        <Outlet />
      </main>
    </div>
  );
}
