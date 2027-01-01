import { prisma } from "../lib/prisma";

export type StoredLoginPermission = {
  email: string;
  isAllowed: boolean;
};

export async function findLoginPermissions(): Promise<
  StoredLoginPermission[]
> {
  return prisma.loginPermission.findMany({
    select: { email: true, isAllowed: true },
  });
}

export async function storeLoginPermission(
  email: string,
  isAllowed: boolean,
): Promise<void> {
  await prisma.loginPermission.upsert({
    create: { email, isAllowed },
    update: { isAllowed },
    where: { email },
  });
}
