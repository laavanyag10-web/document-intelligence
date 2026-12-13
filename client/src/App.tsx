import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { Layout } from "./components/Layout";
import { UsersPage } from "./features/admin/UsersPage";
import { AuthProvider } from "./features/auth/AuthContext";
import { LoginPage } from "./features/auth/LoginPage";
import { ProtectedRoute } from "./features/auth/ProtectedRoute";
import { DocumentDetailPage } from "./features/documents/DocumentDetailPage";
import { DocumentsPage } from "./features/documents/DocumentsPage";
import { UploadPage } from "./features/documents/UploadPage";
import { InsightsPage } from "./features/insights/InsightsPage";

export function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/login" element={<LoginPage />} />

          <Route
            element={
              <ProtectedRoute>
                <Layout />
              </ProtectedRoute>
            }
          >
            <Route index element={<Navigate to="/documents" replace />} />
            <Route path="/documents" element={<DocumentsPage />} />
            <Route
              path="/upload"
              element={
                <ProtectedRoute allowedRoles={["Admin", "Reviewer"]}>
                  <UploadPage />
                </ProtectedRoute>
              }
            />
            <Route path="/documents/:id" element={<DocumentDetailPage />} />
            <Route path="/insights" element={<InsightsPage />} />
            <Route
              path="/users"
              element={
                <ProtectedRoute allowedRoles={["Admin"]}>
                  <UsersPage />
                </ProtectedRoute>
              }
            />
          </Route>

          <Route path="*" element={<Navigate to="/documents" replace />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}

export default App;
