import { closeDatabase } from "../infrastructure/database/db.js";
import { audit } from "../infrastructure/logging/audit.service.js";
import { issuePasswordSetupLink } from "../modules/authentication/authentication.service.js";
import { userService } from "../modules/identity/user.service.js";

const email = process.argv[2];
if (!email) {
  console.error("usage: npm run admin:create -- <email>");
  process.exit(1);
}

try {
  const existing = await userService.findByEmail(email);
  const user =
    existing ?? (await userService.create({ email, role: "admin", emailVerified: true }));
  if (existing && existing.role !== "admin") await userService.setRole(existing.id, "admin");
  await audit("admin.bootstrapped", {}, { subjectType: "user", subjectId: user.id });
  console.log(
    `Admin ready. Set the password within 30 minutes:\n${await issuePasswordSetupLink(user.id)}`,
  );
} finally {
  await closeDatabase();
}
