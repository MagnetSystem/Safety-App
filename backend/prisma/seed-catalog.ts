// The casts are needed by tsc; ESLint's type info for prisma/ disagrees.
/* eslint-disable @typescript-eslint/no-unnecessary-type-assertion */
import { PrismaClient } from '@prisma/client';
import { INDUSTRY_CATALOG } from '../src/common/industry';

/** Upserts the built-in organization types (Education, Corporate, ...). Safe to re-run. */
export async function seedOrganizationTypes(prisma: PrismaClient) {
  for (const catalog of Object.values(INDUSTRY_CATALOG)) {
    await prisma.organizationType.upsert({
      where: { slug: catalog.id },
      update: {},
      create: {
        slug: catalog.id,
        label: catalog.label,
        blurb: catalog.blurb,
        isSystem: true,
        isActive: true,
        features: catalog.features as object,
        categories: catalog.categories as object,
        defaultDepartments: catalog.defaultDepartments as object,
        orgSetupFields: catalog.orgSetupFields as object,
        memberFields: catalog.memberFields as object,
      },
    });
  }
}
