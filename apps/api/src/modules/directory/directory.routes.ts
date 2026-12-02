import { type Page, paginationQuerySchema } from "@app/shared";
import { type Request, type Response, Router } from "express";
import { parse } from "../../lib/http";
import type { DirectoryService } from "./directory.service";

/** Mounted at /api/v1: GET /tutors, /rooms, /students (paginated, for the booking form). */
export function createDirectoryRouter(service: DirectoryService): Router {
  const router = Router();

  const list =
    <T>(load: DirectoryService["listTutors" | "listRooms" | "listStudents"]) =>
    async (req: Request, res: Response) => {
      const query = parse(paginationQuerySchema, req.query);
      const { items, total } = await load(query);
      const body: Page<T> = { data: items as T[], page: query.page, limit: query.limit, total };
      res.json(body);
    };

  router.get("/tutors", list(service.listTutors));
  router.get("/rooms", list(service.listRooms));
  router.get("/students", list(service.listStudents));

  return router;
}
