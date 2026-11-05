import type { PoolOptions } from "mysql2";

/**
 * Connection options for mysql2, built from DATABASE_URL and (optionally) DATABASE_CA_CERT.
 *
 * Managed databases such as DigitalOcean sign their TLS certificates with their own CA, so
 * `rejectUnauthorized: true` only works when that CA is supplied. With DATABASE_CA_CERT set,
 * any `ssl` / `ssl-mode` in the URL is replaced by a verified TLS connection using that CA.
 * (mysql2 lets URL parameters override explicit options, so they must be removed from the URL.)
 *
 * Keep in sync with scripts/migrate.mjs, which runs before the bundled server exists.
 */
export function dbConnectionOptions(
  databaseUrl: string,
  caCert: string | undefined = process.env.DATABASE_CA_CERT,
): PoolOptions {
  const url = new URL(databaseUrl);
  // mysql2 doesn't understand ssl-mode (it's what DigitalOcean puts in its connection strings).
  url.searchParams.delete("ssl-mode");
  const ca = caCert?.trim().replace(/\\n/g, "\n");
  if (!ca) return { uri: url.toString(), ...UTC_OPTIONS };
  url.searchParams.delete("ssl");
  return { uri: url.toString(), ssl: { ca, rejectUnauthorized: true }, ...UTC_OPTIONS };
}

/**
 * Times travel to and from the database in UTC, whatever TZ the app or the
 * database server runs in (DigitalOcean's MySQL is UTC; the app's TZ is the
 * coaches' local day). Together with SESSION_TIME_ZONE_SQL on every new
 * connection, a moment stored by the app and one stamped by the database
 * (DEFAULT CURRENT_TIMESTAMP) read back as the same instant. Calendar days
 * (DATE columns) stay plain "YYYY-MM-DD" text so they never shift a day.
 */
const UTC_OPTIONS = { timezone: "Z", dateStrings: ["DATE"] } satisfies Partial<PoolOptions>;

/** Run on every new connection so the database's own timestamps are in UTC too. */
export const SESSION_TIME_ZONE_SQL = "SET time_zone = '+00:00'";
