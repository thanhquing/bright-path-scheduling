import { createBrowserRouter, Link } from "react-router";
import { NotesPage } from "../features/notes/NotesPage";
import { Layout } from "./Layout";

function NotFoundPage() {
  return (
    <div className="py-16 text-center">
      <h1 className="text-xl font-semibold">Page not found</h1>
      <Link to="/" className="mt-4 inline-block text-slate-700 underline">
        Back to notes
      </Link>
    </div>
  );
}

export const router = createBrowserRouter([
  {
    element: <Layout />,
    children: [
      { index: true, element: <NotesPage /> },
      { path: "*", element: <NotFoundPage /> },
    ],
  },
]);
