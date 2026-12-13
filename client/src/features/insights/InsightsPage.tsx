import { useEffect, useState } from "react";
import { Activity, AlertTriangle, CheckCircle2, Clock } from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis
} from "recharts";
import { extractErrorMessage, httpClient } from "../../api/httpClient";
import {
  DailyTrendItem,
  SummaryInsightsDto,
  TopVendorItem,
  TypeBreakdownItem
} from "../../types/api";

const TYPE_COLORS = ["#0284c7", "#059669", "#64748b"];

export function InsightsPage() {
  const [summary, setSummary] = useState<SummaryInsightsDto | null>(null);
  const [byType, setByType] = useState<TypeBreakdownItem[]>([]);
  const [daily, setDaily] = useState<DailyTrendItem[]>([]);
  const [topVendors, setTopVendors] = useState<TopVendorItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);

    Promise.all([
      httpClient.get<SummaryInsightsDto>("/api/insights/summary"),
      httpClient.get<{ items: TypeBreakdownItem[] }>("/api/insights/by-type"),
      httpClient.get<{ items: DailyTrendItem[] }>("/api/insights/daily"),
      httpClient.get<{ items: TopVendorItem[] }>("/api/insights/top-vendors")
    ])
      .then(([sumRes, typeRes, dailyRes, vendorRes]) => {
        if (cancelled) return;
        setSummary(sumRes.data);
        setByType(typeRes.data.items);
        setDaily(dailyRes.data.items);
        setTopVendors(vendorRes.data.items);
      })
      .catch((err) => {
        if (!cancelled) {
          setError(extractErrorMessage(err, "Failed to load insights"));
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, []);

  if (loading) {
    return (
      <div className="center-state">
        <div className="spinner" />
        <p>Loading platform insights...</p>
      </div>
    );
  }

  return (
    <div className="page">
      <div className="page-header">
        <div>
          <h1>Platform Insights</h1>
          <p className="muted">Processing throughput, document breakdown, and vendor totals.</p>
        </div>
      </div>

      {error && (
        <div className="alert alert-error" role="alert">
          {error}
        </div>
      )}

      {summary && (
        <section className="kpi-grid">
          <div className="kpi-card">
            <div className="kpi-label">
              <Activity size={16} /> Total Documents
            </div>
            <div className="kpi-value">{summary.totalDocuments}</div>
          </div>

          <div className="kpi-card">
            <div className="kpi-label">
              <CheckCircle2 size={16} className="success-text" /> Completed
            </div>
            <div className="kpi-value">{summary.completedDocuments}</div>
          </div>

          <div className="kpi-card">
            <div className="kpi-label">
              <AlertTriangle size={16} className="danger-text" /> Failed
            </div>
            <div className="kpi-value">{summary.failedDocuments}</div>
          </div>

          <div className="kpi-card">
            <div className="kpi-label">
              <Clock size={16} /> Avg Processing Time
            </div>
            <div className="kpi-value">{summary.averageProcessingTimeMs} ms</div>
          </div>
        </section>
      )}

      <div className="charts-grid">
        <section className="card chart-card">
          <h2>Daily Uploads (Last 30 Days)</h2>
          <div className="chart-box">
            <ResponsiveContainer width="100%" height={260}>
              <BarChart data={daily}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="date" tickFormatter={(d: string) => d.slice(5)} fontSize={12} />
                <YAxis allowDecimals={false} fontSize={12} />
                <Tooltip />
                <Legend />
                <Bar dataKey="completed" name="Completed" stackId="a" fill="#10b981" isAnimationActive={false} />
                <Bar dataKey="failed" name="Failed" stackId="a" fill="#ef4444" isAnimationActive={false} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>

        <section className="card chart-card">
          <h2>Documents by Type</h2>
          <div className="chart-box">
            <ResponsiveContainer width="100%" height={260}>
              <PieChart>
                <Pie
                  data={byType}
                  dataKey="count"
                  nameKey="documentType"
                  cx="50%"
                  cy="50%"
                  outerRadius={88}
                  label
                  isAnimationActive={false}
                >
                  {byType.map((entry, idx) => (
                    <Cell
                      key={entry.documentType}
                      fill={TYPE_COLORS[idx % TYPE_COLORS.length]}
                    />
                  ))}
                </Pie>
                <Tooltip />
                <Legend />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </section>
      </div>

      <section className="card chart-card">
        <h2>Top Vendors (Invoice Totals)</h2>
        {topVendors.length === 0 ? (
          <p className="muted">No invoice vendor totals extracted yet.</p>
        ) : (
          <div className="charts-grid">
            <div className="chart-box">
              <ResponsiveContainer width="100%" height={240}>
                <BarChart data={topVendors} layout="vertical" margin={{ left: 20 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis type="number" fontSize={12} />
                  <YAxis type="category" dataKey="vendor" width={150} fontSize={12} />
                  <Tooltip />
                  <Bar dataKey="totalAmount" name="Total Amount" fill="#0284c7" isAnimationActive={false} />
                </BarChart>
              </ResponsiveContainer>
            </div>
            <div className="table-responsive">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Vendor</th>
                    <th>Invoices</th>
                    <th>Total Amount</th>
                  </tr>
                </thead>
                <tbody>
                  {topVendors.map((v) => (
                    <tr key={v.vendor}>
                      <td>{v.vendor}</td>
                      <td>{v.invoiceCount}</td>
                      <td>${v.totalAmount.toFixed(2)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
