import { describe, expect, it } from "vitest";
import { dbConnectionOptions } from "./_core/dbConnection";

const CA = "-----BEGIN CERTIFICATE-----\nabc\n-----END CERTIFICATE-----";

describe("dbConnectionOptions", () => {
  it("passes a plain local URL through unchanged", () => {
    const opts = dbConnectionOptions("mysql://root:pw@localhost:3306/coachos", undefined);
    expect(opts).toEqual({ uri: "mysql://root:pw@localhost:3306/coachos", timezone: "Z", dateStrings: ["DATE"] });
  });

  it("drops DigitalOcean's ssl-mode parameter, which mysql2 doesn't understand", () => {
    const opts = dbConnectionOptions("mysql://u:p@db.example:25060/coachos?ssl-mode=REQUIRED", "");
    expect(opts.uri).toBe("mysql://u:p@db.example:25060/coachos");
    expect(opts.ssl).toBeUndefined();
  });

  it("uses the CA certificate for a verified TLS connection, overriding ssl in the URL", () => {
    const opts = dbConnectionOptions(
      'mysql://u:p@db.example:25060/coachos?ssl-mode=REQUIRED&ssl={"rejectUnauthorized":false}',
      CA,
    );
    expect(opts.uri).toBe("mysql://u:p@db.example:25060/coachos");
    expect(opts.ssl).toEqual({ ca: CA, rejectUnauthorized: true });
  });

  it("accepts a certificate pasted with literal \\n sequences", () => {
    const opts = dbConnectionOptions("mysql://u:p@h:1/d", CA.replace(/\n/g, "\\n"));
    expect(opts.ssl).toEqual({ ca: CA, rejectUnauthorized: true });
  });

  it("keeps special characters in the password intact", () => {
    const opts = dbConnectionOptions("mysql://u:p%40ss%23@h:1/d?ssl-mode=REQUIRED", CA);
    expect(opts.uri).toBe("mysql://u:p%40ss%23@h:1/d");
  });
});
