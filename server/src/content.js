import { getContentVersion } from "./db.js";

function parseJson(text, fallback) {
  try {
    return JSON.parse(text);
  } catch {
    return fallback;
  }
}

function rowToWork(row) {
  const data = parseJson(row.data, {});
  return {
    ...data,
    id: row.id,
    slug: row.slug,
    title: row.title,
    sortOrder: row.sort_order,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function readContent(db) {
  const version = getContentVersion(db);

  const profileRow = db
    .prepare("SELECT data, updated_at FROM profile WHERE id = 1")
    .get();
  const profile = profileRow
    ? { ...parseJson(profileRow.data, {}), updatedAt: profileRow.updated_at }
    : null;

  const works = db
    .prepare(
      "SELECT id, slug, title, sort_order, data, created_at, updated_at FROM works ORDER BY sort_order, created_at"
    )
    .all()
    .map(rowToWork);

  return { version, profile, works };
}
