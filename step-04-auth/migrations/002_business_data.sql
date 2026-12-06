-- Business data schema for database analysis tools

-- Normalized design: separate tables with foreign keys

create table "customer" (
  "id" text not null primary key,
  "organizationId" text not null,
  "name" text not null,
  "email" text not null,
  "region" text not null,
  "createdAt" date not null
);

create index "customer_organizationId_idx" on "customer" ("organizationId");

create table "product" (
  "id" text not null primary key,
  "organizationId" text not null,
  "name" text not null,
  "category" text not null,
  "unitPrice" real not null,
  "createdAt" date not null
);

create index "product_organizationId_idx" on "product" ("organizationId");

create table "sale" (
  "id" text not null primary key,
  "organizationId" text not null,
  "customerId" text not null references "customer" ("id") on delete cascade,
  "productId" text not null references "product" ("id") on delete cascade,
  "quantity" integer not null,
  "saleDate" date not null,
  "totalAmount" real not null,
  "createdAt" date not null
);

create index "sale_organizationId_idx" on "sale" ("organizationId");
create index "sale_customerId_idx" on "sale" ("customerId");
create index "sale_productId_idx" on "sale" ("productId");
create index "sale_saleDate_idx" on "sale" ("saleDate");

-- Staging: flat denormalized table (intentionally redundant for comparison)

create table "flat_sales" (
  "id" text not null primary key,
  "organizationId" text not null,
  "saleDate" date not null,
  "customerName" text not null,
  "customerEmail" text not null,
  "customerRegion" text not null,
  "productName" text not null,
  "productCategory" text not null,
  "unitPrice" real not null,
  "quantity" integer not null,
  "totalAmount" real not null,
  "createdAt" date not null
);

create index "flat_sales_organizationId_idx" on "flat_sales" ("organizationId");
create index "flat_sales_saleDate_idx" on "flat_sales" ("saleDate");
