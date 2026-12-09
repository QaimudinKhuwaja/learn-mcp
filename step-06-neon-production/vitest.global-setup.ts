import { readD1Migrations } from "@cloudflare/vitest-plugin";

export default async function globalSetup({ provide }: { provide: (key: string, value: any) => void }) {
  // Read D1 migrations on Node side
  const migrations = await readD1Migrations("migrations");

  // Provide migrations to test runtime
  provide("d1Migrations", migrations);
}
