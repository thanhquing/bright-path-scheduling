import { createPrismaClient } from "../src/lib/db";

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) throw new Error("DATABASE_URL is required to seed");

const prisma = createPrismaClient(databaseUrl);

const SAMPLE_NOTES = [
  { title: "Welcome", body: "This note was created by the seed script." },
  { title: "Reference feature", body: "Copy the notes module to build your own feature." },
  { title: "No body", body: null },
];

try {
  // Idempotent: only seed an empty table.
  if ((await prisma.note.count()) === 0) {
    await prisma.note.createMany({ data: SAMPLE_NOTES });
    console.log(`Seeded ${SAMPLE_NOTES.length} notes`);
  } else {
    console.log("Notes already present, skipping seed");
  }
} finally {
  await prisma.$disconnect();
}
