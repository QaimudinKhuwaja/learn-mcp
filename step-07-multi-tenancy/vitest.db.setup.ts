import { readFileSync, existsSync } from "fs";
import { join, dirname } from "path";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

/**
 * Load environment variables from .dev.vars for database tests.
 * Parses KEY=VALUE lines, strips optional quotes, doesn't override existing env vars.
 */

function loadDevVars() {
  const devVarsPath = join(__dirname, ".dev.vars");

  if (!existsSync(devVarsPath)) {
    return; // .dev.vars doesn't exist, skip
  }

  const content = readFileSync(devVarsPath, "utf-8");
  const lines = content.split("\n");

  for (const line of lines) {
    const trimmed = line.trim();

    // Skip empty lines and comments
    if (!trimmed || trimmed.startsWith("#")) {
      continue;
    }

    // Parse KEY=VALUE
    const equalsIndex = trimmed.indexOf("=");
    if (equalsIndex === -1) {
      continue; // No = sign, skip
    }

    const key = trimmed.substring(0, equalsIndex).trim();
    let value = trimmed.substring(equalsIndex + 1).trim();

    // Strip optional quotes (single or double)
    if ((value.startsWith('"') && value.endsWith('"')) ||
        (value.startsWith("'") && value.endsWith("'"))) {
      value = value.substring(1, value.length - 1);
    }

    // Don't override existing environment variables
    if (!process.env[key]) {
      process.env[key] = value;
    }
  }
}

// Load .dev.vars before tests run
loadDevVars();

// Verify required variables are present
const required = ["TEST_DATABASE_URL", "TEST_CONNECTOR_URL", "ENTERPRISE_TEST_CONNECTOR_URL", "ENTERPRISE_TEST_DATABASE_URL"];
for (const varName of required) {
  if (!process.env[varName]) {
    throw new Error(`${varName} environment variable not set. Add it to .dev.vars`);
  }
}
