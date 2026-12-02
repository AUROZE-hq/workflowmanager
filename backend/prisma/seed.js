import "dotenv/config";
import bcrypt from "bcryptjs";
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient(
  process.env.Direct_DB_URL
    ? { datasources: { db: { url: process.env.Direct_DB_URL } } }
    : {}
);

async function main() {
  if (process.env.NODE_ENV === "production" && !process.env.ADMIN_PASSWORD) {
    throw new Error("ADMIN_PASSWORD must be set in production.");
  }

  const password = process.env.ADMIN_PASSWORD || "Admin@12345";
  const username = process.env.ADMIN_USERNAME || "admin";
  const fullName = process.env.ADMIN_FULL_NAME || "ROS Admin";
  const passwordHash = await bcrypt.hash(password, 12);

  await prisma.companySettings.upsert({
    where: { id: "default" },
    update: {},
    create: {
      id: "default",
      companyName: "ROS WORKSPACE",
      timezone: "Asia/Colombo",
      standardDailyHours: 8,
    },
  });

  await prisma.user.upsert({
    where: { username },
    update: {},
    create: {
      username,
      passwordHash,
      fullName,
      role: "ADMIN",
      jobTitle: "Administrator",
      email: "admin@rosworkspace.local",
    },
  });

  console.log(`Seeded admin user "${username}". Change the password after first login.`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
