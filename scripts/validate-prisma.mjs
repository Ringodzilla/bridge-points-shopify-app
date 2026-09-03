import { spawnSync } from "node:child_process";

function run(args, env = process.env) {
  const result = spawnSync("npm", ["exec", "--", "prisma", ...args], {
    env,
    stdio: "inherit",
  });

  if (result.status !== 0) {
    process.exit(result.status ?? 1);
  }
}

run(["generate"]);
run(["validate"]);

const postgresValidationEnv = {
  ...process.env,
  DATABASE_URL:
    process.env.DATABASE_URL ??
    "postgresql://schema_validation:schema_validation@localhost:5432/schema_validation",
  DIRECT_URL:
    process.env.DIRECT_URL ??
    "postgresql://schema_validation:schema_validation@localhost:5432/schema_validation",
};

run(["validate", "--schema", "prisma-postgres/schema.prisma"], postgresValidationEnv);
