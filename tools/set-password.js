import fs from "node:fs";
import path from "node:path";
import readline from "node:readline";
import { fileURLToPath } from "node:url";
import { openDb } from "../server/src/db.js";
import { hashPassword } from "../server/src/auth.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, "..");
const MIN_PASSWORD_LENGTH = 8;

export async function setAdminPassword({
  password,
  dataDir = path.join(repoRoot, "server", "data"),
  dbPath = "",
  authFile = "",
}) {
  if (typeof password !== "string" || password.length < MIN_PASSWORD_LENGTH) {
    throw new Error(`密码长度至少需要 ${MIN_PASSWORD_LENGTH} 位`);
  }

  const resolvedAuthFile =
    authFile || process.env.AUTH_FILE || path.join(dataDir, "auth.json");
  const resolvedDbPath =
    dbPath || process.env.DATABASE_PATH || path.join(dataDir, "site.db");

  const passwordHash = await hashPassword(password);
  const updatedAt = new Date().toISOString();

  fs.mkdirSync(path.dirname(resolvedAuthFile), { recursive: true });
  const tmpFile = `${resolvedAuthFile}.${process.pid}.tmp`;
  fs.writeFileSync(
    tmpFile,
    JSON.stringify({ passwordHash, updatedAt }, null, 2) + "\n",
    { mode: 0o600 }
  );
  try {
    fs.chmodSync(tmpFile, 0o600);
  } catch {
    // Windows chmod is best-effort; Linux enforces 0600
  }
  fs.renameSync(tmpFile, resolvedAuthFile);

  let revokedSessions = 0;
  const db = openDb(resolvedDbPath);
  try {
    revokedSessions = db.prepare("DELETE FROM sessions").run().changes;
    db.prepare("DELETE FROM login_attempts").run();
  } finally {
    db.close();
  }

  return {
    authFile: resolvedAuthFile,
    dbPath: resolvedDbPath,
    revokedSessions,
    updatedAt,
  };
}

function readLineHidden(promptText) {
  return new Promise((resolve, reject) => {
    if (!process.stdin.isTTY) {
      reject(new Error("当前终端不是交互式 TTY，请使用 --stdin 通过管道传入密码"));
      return;
    }

    process.stderr.write(promptText);
    const stdin = process.stdin;
    const wasRaw = stdin.isRaw;
    stdin.setRawMode(true);
    stdin.resume();
    stdin.setEncoding("utf8");

    let value = "";
    function onData(ch) {
      for (const c of ch) {
        if (c === "\r" || c === "\n") {
          stdin.removeListener("data", onData);
          stdin.setRawMode(Boolean(wasRaw));
          stdin.pause();
          process.stderr.write("\n");
          resolve(value);
          return;
        }
        if (c === "\u0003") {
          stdin.removeListener("data", onData);
          stdin.setRawMode(Boolean(wasRaw));
          stdin.pause();
          process.stderr.write("\n");
          reject(new Error("已取消"));
          return;
        }
        if (c === "\u007f" || c === "\b") {
          value = value.slice(0, -1);
        } else if (c >= " ") {
          value += c;
        }
      }
    }

    stdin.on("data", onData);
  });
}

async function readFromStdin() {
  const chunks = [];
  for await (const chunk of process.stdin) {
    chunks.push(Buffer.from(chunk));
  }
  return Buffer.concat(chunks).toString("utf8").replace(/[\r\n]+$/, "");
}

const isMain =
  process.argv[1] &&
  path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));

if (isMain) {
  const useStdin =
    process.argv.includes("--stdin") ||
    process.argv.includes("--password-stdin");

  const dataDir =
    process.env.DATA_DIR || path.join(repoRoot, "server", "data");

  try {
    let password = "";
    if (useStdin) {
      password = await readFromStdin();
    } else {
      const first = await readLineHidden("请输入新管理员密码（至少 8 位）：");
      const second = await readLineHidden("请再次输入确认密码：");
      if (first !== second) {
        throw new Error("两次输入的密码不一致");
      }
      password = first;
    }

    const res = await setAdminPassword({ password, dataDir });
    console.log(
      `密码已更新（Argon2id）：${res.authFile}\n已吊销旧登录会话：${res.revokedSessions} 个`
    );
  } catch (err) {
    console.error(`设密失败：${err.message}`);
    process.exit(1);
  }
}
