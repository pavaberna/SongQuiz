CREATE TABLE "LoginPermission" (
    "email" TEXT NOT NULL,
    "isAllowed" BOOLEAN NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "LoginPermission_pkey" PRIMARY KEY ("email")
);
