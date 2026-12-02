import type { Room, Student, Tutor } from "@app/shared";
import type { PrismaClient } from "../../lib/db";

export interface DirectoryRepository {
  tutors(params: { skip: number; take: number }): Promise<{ items: Tutor[]; total: number }>;
  rooms(params: { skip: number; take: number }): Promise<{ items: Room[]; total: number }>;
  students(params: { skip: number; take: number }): Promise<{ items: Student[]; total: number }>;
  allRooms(): Promise<Room[]>;
  findTutor(id: string): Promise<Tutor | null>;
  findRoom(id: string): Promise<Room | null>;
  findStudents(ids: string[]): Promise<Student[]>;
}

const tutorSelect = { id: true, code: true, name: true, subject: true } as const;
const roomSelect = { id: true, code: true } as const;
const studentSelect = { id: true, fullName: true } as const;

export function createDirectoryRepository(prisma: PrismaClient): DirectoryRepository {
  return {
    async tutors({ skip, take }) {
      const [items, total] = await prisma.$transaction([
        prisma.tutor.findMany({ select: tutorSelect, orderBy: { code: "asc" }, skip, take }),
        prisma.tutor.count(),
      ]);
      return { items, total };
    },
    async rooms({ skip, take }) {
      const [items, total] = await prisma.$transaction([
        prisma.room.findMany({ select: roomSelect, orderBy: { code: "asc" }, skip, take }),
        prisma.room.count(),
      ]);
      return { items, total };
    },
    async students({ skip, take }) {
      const [items, total] = await prisma.$transaction([
        prisma.student.findMany({
          select: studentSelect,
          orderBy: { fullName: "asc" },
          skip,
          take,
        }),
        prisma.student.count(),
      ]);
      return { items, total };
    },
    allRooms: () => prisma.room.findMany({ select: roomSelect, orderBy: { code: "asc" } }),
    findTutor: (id) => prisma.tutor.findUnique({ where: { id }, select: tutorSelect }),
    findRoom: (id) => prisma.room.findUnique({ where: { id }, select: roomSelect }),
    findStudents: (ids) =>
      prisma.student.findMany({ where: { id: { in: ids } }, select: studentSelect }),
  };
}
