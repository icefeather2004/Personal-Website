import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { ValidationError, cleanText } from "./sanitize.js";

// Memory safety on 1 GB server: disable libvips persistent cache and cap concurrency
sharp.cache(false);
sharp.concurrency(1);

export const MAX_UPLOAD_BYTES = 5 * 1024 * 1024; // 5 MB
const MAX_INPUT_PIXELS = 6400 * 6400; // ~40 MP anti-bomb limit
const MAX_ANIMATED_INPUT_PIXELS = 2048 * 2048 * 20;
const DEFAULT_MAX_DIMENSION = 4096;

export class PayloadTooLargeError extends Error {
  constructor(message = "图片大小不能超过 5MB") {
    super(message);
    this.name = "PayloadTooLargeError";
    this.statusCode = 413;
  }
}

/**
 * Inspect file header magic bytes.
 * Only accepts JPEG, PNG, GIF87a/GIF89a, and RIFF WEBP. Rejects SVG/HTML/etc.
 */
export function detectImageMime(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 12) return "";

  // JPEG: FF D8 FF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return "image/jpeg";
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  ) {
    return "image/png";
  }

  // GIF87a or GIF89a
  if (
    buf[0] === 0x47 &&
    buf[1] === 0x49 &&
    buf[2] === 0x46 &&
    buf[3] === 0x38 &&
    (buf[4] === 0x37 || buf[4] === 0x39) &&
    buf[5] === 0x61
  ) {
    return "image/gif";
  }

  // WebP: "RIFF" .... "WEBP"
  if (
    buf[0] === 0x52 &&
    buf[1] === 0x49 &&
    buf[2] === 0x46 &&
    buf[3] === 0x46 &&
    buf[8] === 0x57 &&
    buf[9] === 0x45 &&
    buf[10] === 0x42 &&
    buf[11] === 0x50
  ) {
    return "image/webp";
  }

  return "";
}

// Serialize image re-encoding so multiple uploads cannot spike RSS concurrently
let encodeQueue = Promise.resolve();
function runSerialized(task) {
  const next = encodeQueue.then(task, task);
  encodeQueue = next.catch(() => {});
  return next;
}

export async function processAndSaveImage(
  db,
  {
    buffer,
    uploadsDir,
    alt = "",
    deterministicStem = "",
    maxDimension = DEFAULT_MAX_DIMENSION,
    quality = 86,
  }
) {
  if (!Buffer.isBuffer(buffer) || buffer.byteLength === 0) {
    throw new ValidationError("未收到有效的图片数据", "file");
  }
  if (buffer.byteLength > MAX_UPLOAD_BYTES) {
    throw new PayloadTooLargeError("图片大小不能超过 5MB");
  }

  const detectedMime = detectImageMime(buffer);
  if (!detectedMime) {
    throw new ValidationError(
      "仅支持 JPG、PNG、WebP、GIF 图片（不支持 SVG 或其他格式）",
      "file"
    );
  }

  const cleanAlt = cleanText(alt, 200);
  const stem =
    deterministicStem && /^[a-z0-9_-]{6,40}$/i.test(deterministicStem)
      ? deterministicStem.toLowerCase()
      : crypto.randomBytes(8).toString("hex");
  const filename = `${stem}.webp`;

  // Idempotent fast-path when deterministicStem is used by migrate.js
  if (deterministicStem) {
    const existing = db
      .prepare(
        "SELECT id, filename, mime, width, height, bytes, alt FROM media WHERE filename = ?"
      )
      .get(filename);
    const targetPath = path.join(uploadsDir, filename);
    if (existing && fs.existsSync(targetPath)) {
      return {
        id: existing.id,
        filename: existing.filename,
        url: `/uploads/${existing.filename}`,
        mime: existing.mime,
        width: existing.width,
        height: existing.height,
        bytes: existing.bytes,
        alt: existing.alt,
      };
    }
  }

  const isAnimatedCandidate =
    detectedMime === "image/gif" || detectedMime === "image/webp";

  const { data: outBuffer, info } = await runSerialized(async () => {
    try {
      const meta = await sharp(buffer, {
        limitInputPixels: MAX_INPUT_PIXELS,
        failOn: "error",
      }).metadata();

      const pages = Number(meta.pages || 1);
      const animated = isAnimatedCandidate && pages > 1;

      const pipeline = sharp(buffer, {
        animated,
        limitInputPixels: animated ? MAX_ANIMATED_INPUT_PIXELS : MAX_INPUT_PIXELS,
        failOn: "error",
      })
        .rotate() // Apply EXIF orientation before metadata is stripped
        .resize({
          width: maxDimension,
          height: maxDimension,
          fit: "inside",
          withoutEnlargement: true,
        })
        .webp({ quality });

      return await pipeline.toBuffer({ resolveWithObject: true });
    } catch (err) {
      throw new ValidationError("图片解析或编码失败，文件可能已损坏或像素超限", "file");
    }
  });

  fs.mkdirSync(uploadsDir, { recursive: true });
  const finalPath = path.join(uploadsDir, filename);
  const tmpPath = `${finalPath}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmpPath, outBuffer);
  fs.renameSync(tmpPath, finalPath);

  const id = deterministicStem
    ? `m_${stem}`
    : `m_${crypto.randomBytes(8).toString("hex")}`;
  const createdAt = new Date().toISOString();
  const pageHeight =
    info.pageHeight && Number.isFinite(info.pageHeight)
      ? info.pageHeight
      : info.height;

  db.prepare(
    `INSERT INTO media (id, filename, mime, width, height, bytes, alt, created_at)
     VALUES (?, ?, 'image/webp', ?, ?, ?, ?, ?)
     ON CONFLICT(filename) DO UPDATE SET
       width = excluded.width,
       height = excluded.height,
       bytes = excluded.bytes,
       alt = excluded.alt`
  ).run(id, filename, info.width, pageHeight, info.size, cleanAlt, createdAt);

  return {
    id,
    filename,
    url: `/uploads/${filename}`,
    mime: "image/webp",
    width: info.width,
    height: pageHeight,
    bytes: info.size,
    alt: cleanAlt,
  };
}

export async function parseMultipartUpload(rawBuffer, contentType) {
  if (!Buffer.isBuffer(rawBuffer) || rawBuffer.byteLength === 0) {
    throw new ValidationError("上传内容为空", "file");
  }
  let formData;
  try {
    const res = new Response(rawBuffer, {
      headers: { "content-type": contentType },
    });
    formData = await res.formData();
  } catch {
    throw new ValidationError("无法解析 multipart 表单数据", "file");
  }

  const file = formData.get("file");
  if (!file || typeof file === "string" || typeof file.arrayBuffer !== "function") {
    throw new ValidationError("缺少上传文件字段 file", "file");
  }

  if (file.size > MAX_UPLOAD_BYTES) {
    throw new PayloadTooLargeError("图片大小不能超过 5MB");
  }

  const arrayBuf = await file.arrayBuffer();
  const altRaw = formData.get("alt");
  return {
    buffer: Buffer.from(arrayBuf),
    alt: typeof altRaw === "string" ? altRaw : "",
    originalName: file.name || "",
  };
}
