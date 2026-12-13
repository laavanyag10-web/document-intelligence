import { FormEvent, useCallback, useEffect, useState } from "react";
import { UserPlus } from "lucide-react";
import { extractErrorMessage, httpClient } from "../../api/httpClient";
import { PublicUserDto, RoleName } from "../../types/api";

export function UsersPage() {
  const [users, setUsers] = useState<PublicUserDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const [email, setEmail] = useState("");
  const [fullName, setFullName] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState<RoleName>("Reviewer");
  const [submitting, setSubmitting] = useState(false);

  const loadUsers = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await httpClient.get<{ users: PublicUserDto[] }>("/api/auth/users");
      setUsers(res.data.users);
    } catch (err) {
      setError(extractErrorMessage(err, "Failed to load users"));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadUsers();
  }, [loadUsers]);

  async function handleCreate(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    setSubmitting(true);
    try {
      const res = await httpClient.post<{ user: PublicUserDto }>("/api/auth/register", {
        email,
        fullName,
        password,
        role
      });
      setSuccess(`Created ${res.data.user.role} user: ${res.data.user.email}`);
      setEmail("");
      setFullName("");
      setPassword("");
      await loadUsers();
    } catch (err) {
      setError(extractErrorMessage(err, "Failed to create user"));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="page">
      <div className="page-header">
        <div>
          <h1>User Management</h1>
          <p className="muted">Manage platform accounts and RBAC role assignments.</p>
        </div>
      </div>

      {error && (
        <div className="alert alert-error" role="alert">
          {error}
        </div>
      )}
      {success && (
        <div className="alert alert-success" role="status">
          {success}
        </div>
      )}

      <div className="detail-grid">
        <section className="card">
          <h2>Create User</h2>
          <form onSubmit={handleCreate} className="stack">
            <div className="form-group">
              <label htmlFor="new-full-name">Full Name</label>
              <input
                id="new-full-name"
                type="text"
                required
                minLength={2}
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
              />
            </div>

            <div className="form-group">
              <label htmlFor="new-email">Email</label>
              <input
                id="new-email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </div>

            <div className="form-group">
              <label htmlFor="new-password">Password</label>
              <input
                id="new-password"
                type="password"
                required
                minLength={8}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </div>

            <div className="form-group">
              <label htmlFor="new-role">Role</label>
              <select
                id="new-role"
                value={role}
                onChange={(e) => setRole(e.target.value as RoleName)}
              >
                <option value="Admin">Admin</option>
                <option value="Reviewer">Reviewer</option>
                <option value="Viewer">Viewer</option>
              </select>
            </div>

            <button type="submit" className="btn btn-primary" disabled={submitting}>
              <UserPlus size={16} />
              <span>{submitting ? "Creating..." : "Create User"}</span>
            </button>
          </form>
        </section>

        <section className="card">
          <h2>Registered Users ({users.length})</h2>
          {loading ? (
            <div className="center-state">
              <div className="spinner" />
            </div>
          ) : (
            <div className="table-responsive">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Name</th>
                    <th>Email</th>
                    <th>Role</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {users.map((u) => (
                    <tr key={u.id}>
                      <td>{u.fullName}</td>
                      <td>{u.email}</td>
                      <td>
                        <span className="role-pill">{u.role}</span>
                      </td>
                      <td>{u.isActive ? "Active" : "Inactive"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
