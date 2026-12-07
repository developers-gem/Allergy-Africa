import "../src/config/loadEnvFile.js";
import { connectDatabase, disconnectDatabase } from "../src/config/db.js";
import { seedDatabase } from "../seed/index.js";

const uri = process.env.MONGODB_URI;
if (!uri) {
  console.error("MONGODB_URI is not set. Copy server/.env.example to server/.env first.");
  process.exit(1);
}

try {
  await connectDatabase(uri);
  // --reset replaces seeded records with the seed files (discarding editors' changes to them).
  const reset = process.argv.includes("--reset");
  const counts = await seedDatabase({ reset });
  console.log(reset ? "Reset and seeded reference content:" : "Seeded reference content (existing records left unchanged):", counts);
} catch (err) {
  console.error("Seeding failed:", err.message);
  process.exitCode = 1;
} finally {
  await disconnectDatabase();
}
