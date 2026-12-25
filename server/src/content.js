import { getContentVersion } from "./db.js";

export function parseJson(text, fallback) {
  try {
    return JSON.parse(text);
  } catch {
    return fallback;
  }
}

export function rowToWork(row) {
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

export function readProfile(db) {
  const profileRow = db
    .prepare("SELECT data, updated_at FROM profile WHERE id = 1")
    .get();
  return profileRow
    ? { ...parseJson(profileRow.data, {}), updatedAt: profileRow.updated_at }
    : null;
}

export function rowToPost(row) {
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

export function readWorks(db) {
  return db
    .prepare(
      "SELECT id, slug, title, sort_order, data, created_at, updated_at FROM works ORDER BY sort_order, created_at"
    )
    .all()
    .map(rowToWork);
}

export function readPosts(db) {
  return db
    .prepare(
      "SELECT id, slug, title, sort_order, data, created_at, updated_at FROM posts ORDER BY sort_order, created_at DESC"
    )
    .all()
    .map(rowToPost);
}

export function readContent(db) {
  return {
    version: getContentVersion(db),
    profile: readProfile(db),
    works: readWorks(db),
    posts: readPosts(db),
  };
}

export function exportAllData(db) {
  const content = readContent(db);
  const media = db
    .prepare(
      "SELECT id, filename, mime, width, height, bytes, alt, created_at FROM media ORDER BY created_at"
    )
    .all()
    .map((m) => ({
      id: m.id,
      filename: m.filename,
      url: `/uploads/${m.filename}`,
      mime: m.mime,
      width: m.width,
      height: m.height,
      bytes: m.bytes,
      alt: m.alt,
      createdAt: m.created_at,
    }));

  return {
    exportedAt: new Date().toISOString(),
    ...content,
    media,
  };
}
