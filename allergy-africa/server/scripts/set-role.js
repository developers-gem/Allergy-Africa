/**
 * Grants a role to an existing account. Used to bootstrap the first super administrator, which no
 * API endpoint can do (only a super admin may grant admin roles).
 *
 *   npm run set-role -w server -- someone@example.com super_admin
 */
import "../src/config/loadEnvFile.js";
import { ROLES } from "../src/config/permissions.js";
import { connectDatabase, disconnectDatabase } from "../src/config/db.js";
import { audit } from "../src/modules/audit/audit.model.js";
import { User } from "../src/modules/users/user.model.js";

const [email, role] = process.argv.slice(2);
if (!email || !ROLES.includes(role)) {
  console.error(`Usage: npm run set-role -w server -- <email> <${ROLES.join("|")}>`);
  process.exit(1);
}
if (!process.env.MONGODB_URI) {
  console.error("MONGODB_URI is not set. Copy server/.env.example to server/.env first.");
  process.exit(1);
}

try {
  await connectDatabase(process.env.MONGODB_URI);
  // tokenVersion bump so existing tokens with the old role stop working.
  const user = await User.findOneAndUpdate({ email: email.trim().toLowerCase() }, { role, $inc: { tokenVersion: 1 } }, { new: true }).lean();
  if (!user) {
    console.error(`No account found for ${email}. Register it in the app first.`);
    process.exitCode = 1;
  } else {
    await audit("cli.role_changed", { target: user._id, details: { to: role } });
    console.log(`${user.email} is now ${role}. They need to sign in again.`);
  }
} finally {
  await disconnectDatabase();
}
