import type { PaginationQuery, Room, Student, Tutor } from "@app/shared";
import { notFound } from "../../lib/errors";
import type { DirectoryRepository } from "./directory.repository";

/** Tutors, rooms and students: read-only reference data other modules ask about. */
export interface DirectoryService {
  listTutors(query: PaginationQuery): Promise<{ items: Tutor[]; total: number }>;
  listRooms(query: PaginationQuery): Promise<{ items: Room[]; total: number }>;
  listStudents(query: PaginationQuery): Promise<{ items: Student[]; total: number }>;
  allRooms(): Promise<Room[]>;
  getTutor(id: string): Promise<Tutor>;
  getRoom(id: string): Promise<Room>;
  /** Returns the students in the order of `ids`; 404 if any is unknown. */
  getStudents(ids: string[]): Promise<Student[]>;
}

const pageOf = ({ page, limit }: PaginationQuery) => ({ skip: (page - 1) * limit, take: limit });

export function createDirectoryService(repository: DirectoryRepository): DirectoryService {
  return {
    listTutors: (query) => repository.tutors(pageOf(query)),
    listRooms: (query) => repository.rooms(pageOf(query)),
    listStudents: (query) => repository.students(pageOf(query)),
    allRooms: () => repository.allRooms(),
    async getTutor(id) {
      const tutor = await repository.findTutor(id);
      if (!tutor) throw notFound("Tutor not found");
      return tutor;
    },
    async getRoom(id) {
      const room = await repository.findRoom(id);
      if (!room) throw notFound("Room not found");
      return room;
    },
    async getStudents(ids) {
      const found = await repository.findStudents(ids);
      const byId = new Map(found.map((student) => [student.id, student]));
      return ids.map((id) => {
        const student = byId.get(id);
        if (!student) throw notFound("Student not found");
        return student;
      });
    },
  };
}
