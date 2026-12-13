import { ReactNode } from "react";
import { Navigate, useLocation } from "react-router-dom";
import { RoleName } from "../../types/api";
import { useAuth } from "./AuthContext";

interface ProtectedRouteProps {
  children: ReactNode;
  allowedRoles?: RoleName[];
}

export function ProtectedRoute({ children, allowedRoles }: ProtectedRouteProps) {
  const { user, isLoading } = useAuth();
  const location = useLocation();

  if (isLoading) {
    return (
      <div className="center-state">
        <div className="spinner" aria-label="Loading session" />
        <p>Loading your workspace...</p>
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  if (allowedRoles && !allowedRoles.includes(user.role)) {
    return (
      <div className="card error-card">
        <h2>Access Restricted</h2>
        <p>
          Your current role (<strong>{user.role}</strong>) does not have permission to view this
          page.
        </p>
      </div>
    );
  }

  return <>{children}</>;
}
