import { PrismaClient, UserRole } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import { createBypassRlsClient } from './script-client';
import { seedOrganizationTypes } from './seed-catalog';

/**
 * Production seed: the built-in organization types and the super-admin (SUPPORT) account.
 * No demo organizations, users or incidents — those live in seed.ts for local development.
 * Safe to re-run: an existing super-admin keeps its current password.
 */
let prisma: PrismaClient;

async function main() {
  const email = process.env.SEED_SUPER_ADMIN_EMAIL;
  const password = process.env.SEED_SUPER_ADMIN_PASSWORD;
  if (!email || !password) {
    throw new Error(
      'Set SEED_SUPER_ADMIN_EMAIL and SEED_SUPER_ADMIN_PASSWORD to seed production.',
    );
  }

  prisma = await createBypassRlsClient();

  await seedOrganizationTypes(prisma);
  console.log('Organization types ready');

  const existing = await prisma.user.findUnique({ where: { email } });
  if (existing) {
    await prisma.user.update({
      where: { email },
      data: { role: UserRole.SUPPORT },
    });
    console.log(`Super-admin already exists: ${email} (password unchanged)`);
  } else {
    await prisma.user.create({
      data: {
        email,
        passwordHash: await bcrypt.hash(password, 10),
        role: UserRole.SUPPORT,
      },
    });
    console.log(`Super-admin created: ${email}`);
  }
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(() => prisma?.$disconnect());
