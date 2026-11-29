import { db } from "./_lib/db.js";
import { ensureSchema } from "./_lib/schema.js";

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store, max-age=0, must-revalidate");
  res.setHeader("X-Refrigeracion-Diagnostic", "assignment-v2");

  if (req.method !== "GET") {
    return res.status(405).json({ ok: false, error: "Method not allowed" });
  }

  try {
    await ensureSchema();
    const required = {
      service_orders: ["organization_id", "status", "assigned_to", "assigned_at"],
      order_history: ["order_id", "changed_by", "status", "event_type", "details"],
      users: ["organization_id", "role", "active", "full_name"]
    };
    const rows = await db()`
      select table_name, column_name
      from information_schema.columns
      where table_schema = current_schema()
        and table_name in ('service_orders', 'order_history', 'users')
    `;
    const available = new Set(rows.map(row => row.table_name + "." + row.column_name));
    const missing = Object.entries(required).flatMap(([table, columns]) =>
      columns.filter(column => !available.has(table + "." + column)).map(column => table + "." + column)
    );
    const [workers] = await db()`
      select count(*)::int as active_technicians
      from users where role = 'technician' and active = true
    `;

    if (missing.length) {
      return res.status(503).json({
        ok: false,
        application: "Refrigeración 360",
        database: "connected",
        assignment_schema: "incomplete",
        missing_columns: missing
      });
    }

    return res.status(200).json({
      ok: true,
      application: "Refrigeración 360",
      database: "connected",
      assignment_schema: "ready",
      active_technicians: workers.active_technicians
    });
  } catch (error) {
    console.error("Refrigeración 360 assignment diagnostic failed:", error);
    return res.status(503).json({
      ok: false,
      application: "Refrigeración 360",
      database: "unavailable_or_schema_error",
      diagnostic: error?.code || error?.cause?.code || "ASSIGNMENT_DIAGNOSTIC_FAILED"
    });
  }
}
