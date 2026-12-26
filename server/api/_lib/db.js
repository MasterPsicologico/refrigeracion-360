import postgres from 'postgres';

let sql;

export function db() {
  // The migration branch must never silently fall back to Prisma Postgres.
  // Configure this with the Supabase PostgreSQL connection string in Vercel.
  const connectionString = process.env.SUPABASE_DATABASE_URL;

  if (!connectionString) {
    throw new Error('Falta configurar SUPABASE_DATABASE_URL (conexión PostgreSQL de Supabase) en Vercel');
  }

  if (!sql) {
    sql = postgres(connectionString, {
      ssl: 'require',
      max: 5,
      idle_timeout: 20,
      connect_timeout: 10,
      prepare: false
    });
  }

  return sql;
}
