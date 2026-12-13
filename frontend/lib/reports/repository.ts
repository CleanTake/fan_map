import type { AuthStore } from "../auth/database.ts";
import type { AuthUser } from "../auth/types.ts";
import type { LocationFeature } from "../place-types.ts";
import type { LocationReport, ReportFilter, ReportPage, ReportStatus } from "./types.ts";

const PAGE_SIZE = 25;
const columns = `id, location_id AS locationId, location_name AS locationName, message,
  reporter_type AS reporterType, status, created_at AS createdAt, updated_at AS updatedAt`;

export async function createReport(store: AuthStore, location: LocationFeature, message: string, user: AuthUser | null): Promise<number> {
  const now = Date.now();
  const result = await (await store.database()).execute({
    sql: `INSERT INTO location_reports (location_id, location_name, message, reporter_type, reporter_user_id, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)`,
    args: [location.properties.id, location.properties.name, message, user ? "registered" : "guest", user?.id ?? null, now, now],
  });
  return Number(result.lastInsertRowid);
}

export async function listReports(store: AuthStore, filter: ReportFilter, requestedPage: number): Promise<ReportPage> {
  const where = filter === "all" ? "" : "WHERE status = ?";
  const filterArgs = filter === "all" ? [] : [filter];
  // Count and read the page in the same snapshot, including when the requested page is now empty.
  const [summary, result] = await (await store.database()).batch([
    "SELECT status, COUNT(*) AS count FROM location_reports GROUP BY status",
    {
      sql: `SELECT ${columns} FROM location_reports ${where} ORDER BY id DESC LIMIT ?
        OFFSET MIN(?, (SELECT MAX(COUNT(*) - 1, 0) / ? FROM location_reports ${where})) * ?`,
      args: [...filterArgs, PAGE_SIZE, requestedPage - 1, PAGE_SIZE, ...filterArgs, PAGE_SIZE],
    },
  ], "read");
  const counts = { open: 0, resolved: 0 };
  for (const row of summary.rows) counts[row.status as ReportStatus] = Number(row.count);
  const total = filter === "all" ? counts.open + counts.resolved : counts[filter];
  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const reports = (result.rows as unknown as LocationReport[]).map((row) => ({ ...row }));
  return { reports, page: Math.min(requestedPage, pageCount), pageCount, total, counts };
}

export async function setReportStatus(store: AuthStore, id: number, status: ReportStatus, adminId: string): Promise<LocationReport | null> {
  const [, result] = await (await store.database()).batch([
    {
      sql: "UPDATE location_reports SET status = ?, reviewed_by = ?, updated_at = ? WHERE id = ? AND status != ?",
      args: [status, adminId, Date.now(), id, status],
    },
    { sql: `SELECT ${columns} FROM location_reports WHERE id = ?`, args: [id] },
  ], "write");
  const row = result.rows[0] as unknown as LocationReport | undefined;
  return row ? { ...row } : null;
}
