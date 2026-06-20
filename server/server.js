import express from "express";
import cors from "cors";
import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";

dotenv.config();

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.join(__dirname, "..", "public");

const {
  TELEGRAM_BOT_TOKEN,
  TELEGRAM_CHAT_ID,
  PORT = 3000,
  CORS_ORIGIN = "*",
} = process.env;

if (!TELEGRAM_BOT_TOKEN || !TELEGRAM_CHAT_ID) {
  console.warn(
    "⚠️  TELEGRAM_BOT_TOKEN / TELEGRAM_CHAT_ID не заданы — проверь файл .env"
  );
}

const app = express();
app.use(cors({ origin: CORS_ORIGIN }));
app.use(express.json({ limit: "20kb" }));
app.use(express.static(PUBLIC_DIR));

// --- Very small in-memory rate limiter: 1 request per 30s per IP. ---
// Good enough for a small landing page; swap for a Redis-backed limiter
// if this ever needs to handle real traffic at scale.
const lastSubmission = new Map();
const RATE_LIMIT_MS = 30_000;

function isRateLimited(ip) {
  const last = lastSubmission.get(ip);
  const now = Date.now();
  if (last && now - last < RATE_LIMIT_MS) return true;
  lastSubmission.set(ip, now);
  return false;
}

// Occasionally clear old entries so the Map doesn't grow forever.
setInterval(() => {
  const cutoff = Date.now() - RATE_LIMIT_MS;
  for (const [ip, ts] of lastSubmission) {
    if (ts < cutoff) lastSubmission.delete(ip);
  }
}, 5 * 60_000);

const EVENT_TYPE_LABELS = {
  birthday: "День рождения",
  wedding: "Свадьба",
  corporate: "Корпоратив",
  other: "Другое",
};

function escapePlainText(value) {
  // We send plain text (no parse_mode) to Telegram, so no HTML escaping
  // is required — this just trims and caps length defensively.
  return String(value || "").trim().slice(0, 500);
}

app.post("/api/booking", async (req, res) => {
  try {
    const ip = req.headers["x-forwarded-for"]?.split(",")[0]?.trim() || req.ip;

    if (isRateLimited(ip)) {
      return res.status(429).json({
        ok: false,
        error: "Слишком часто. Подождите немного и попробуйте снова.",
      });
    }

    const { name, phone, eventType, date, message, website } = req.body || {};

    // Honeypot: a hidden field real visitors never fill in. If it has a
    // value, a bot filled the form — pretend success, drop the message.
    if (website) {
      return res.json({ ok: true });
    }

    const cleanName = escapePlainText(name);
    const cleanPhone = escapePlainText(phone);
    const cleanMessage = escapePlainText(message);
    const cleanDate = escapePlainText(date);

    if (!cleanName || cleanName.length < 2) {
      return res.status(400).json({ ok: false, error: "Укажите имя." });
    }
    if (!cleanPhone || cleanPhone.replace(/\D/g, "").length < 7) {
      return res.status(400).json({ ok: false, error: "Укажите корректный телефон." });
    }

    const eventLabel = EVENT_TYPE_LABELS[eventType] || "Не указано";

    const lines = [
      "🎉 Новая заявка с сайта FourFriends Events",
      "",
      `👤 Имя: ${cleanName}`,
      `📞 Телефон: ${cleanPhone}`,
      `🎊 Тип мероприятия: ${eventLabel}`,
    ];
    if (cleanDate) lines.push(`📅 Дата: ${cleanDate}`);
    if (cleanMessage) lines.push(`💬 Сообщение: ${cleanMessage}`);
    lines.push("", `🕒 ${new Date().toLocaleString("ru-RU")}`);

    const text = lines.join("\n");

    if (TELEGRAM_BOT_TOKEN && TELEGRAM_CHAT_ID) {
      const tgResponse = await fetch(
        `https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/sendMessage`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            chat_id: TELEGRAM_CHAT_ID,
            text,
          }),
        }
      );

      if (!tgResponse.ok) {
        const errBody = await tgResponse.text();
        console.error("Telegram API error:", tgResponse.status, errBody);
        return res.status(502).json({
          ok: false,
          error: "Не удалось отправить уведомление. Попробуйте позже.",
        });
      }
    } else {
      console.log("Telegram не настроен, сообщение было бы таким:\n", text);
    }

    return res.json({ ok: true });
  } catch (err) {
    console.error("Ошибка при обработке заявки:", err);
    return res.status(500).json({ ok: false, error: "Внутренняя ошибка сервера." });
  }
});

app.get("/api/health", (_req, res) => {
  res.json({ ok: true, time: new Date().toISOString() });
});

// Friendly fallback for any other GET route that isn't a static asset.
app.get("*", (req, res, next) => {
  if (req.path.startsWith("/api/")) return next();
  res.sendFile(path.join(PUBLIC_DIR, "index.html"));
});

app.listen(PORT, () => {
  console.log(`✅ Сервер запущен: http://localhost:${PORT}`);
});
