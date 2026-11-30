import multer from "multer";
import bcrypt from "bcryptjs";
import express from "express";
import cors from "cors";
import path from "path";
import { fileURLToPath } from "url";
import jwt from "jsonwebtoken";
import dotenv from "dotenv";
import { createClient } from "@supabase/supabase-js";
import { randomUUID } from "crypto";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.join(__dirname, ".env") });

const app = express();
const apiKey = process.env.WEATHER_API_KEY;

app.use(cors());
app.use(express.json());

if (!process.env.SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
  throw new Error("В настройках сервера отсутствуют ключи Supabase.");
}

const supabase = createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY
);

// ===== TELEGRAM WEBHOOK & HELPER =====

async function sendTelegramMessage(chatId, text, extra = {}) {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (!token) throw new Error("TELEGRAM_BOT_TOKEN is missing");

  const response = await fetch(
    `https://api.telegram.org/bot${token}/sendMessage`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        chat_id: chatId,
        text,
        ...extra
      })
    }
  );

  const result = await response.json();
  if (!response.ok || !result.ok) {
    throw new Error("Telegram sendMessage failed");
  }
}

// Армянский номер приводим к формату +374XXXXXXXX.
// На сайте желательно также отправлять номер в международном формате.
function normalizePhone(value) {
  let digits = String(value || "").replace(/\D/g, "");

  if (digits.startsWith("374")) return `+${digits}`;
  if (digits.startsWith("0")) return `+374${digits.slice(1)}`;

  return `+${digits}`;
}

app.post("/telegram/webhook", async (req, res) => {
  const expectedSecret = process.env.TELEGRAM_WEBHOOK_SECRET;
  const receivedSecret = req.headers["x-telegram-bot-api-secret-token"];

  // Если секрет не настроен — webhook не принимаем.
  if (!expectedSecret || receivedSecret !== expectedSecret) {
    return res.sendStatus(403);
  }

  // Сразу подтверждаем Telegram получение update, чтобы не было повторных доставок.
  res.sendStatus(200);

  try {
    const msg = req.body?.message;
    if (!msg?.chat?.id || !msg?.from?.id) return;

    const chatId = msg.chat.id;
    const telegramUserId = msg.from.id;

    // 1. Пользователь открыл ссылку /start TOKEN
    if (typeof msg.text === "string" && msg.text.startsWith("/start ")) {
      const verificationToken = msg.text.slice(7).trim();

      const { data: reg, error } = await supabase
        .from("driver_registrations")
        .select("id, phone, verification_token, expires_at")
        .eq("verification_token", verificationToken)
        .maybeSingle();

      if (error) throw error;

      if (!reg || new Date(reg.expires_at).getTime() <= Date.now()) {
        await sendTelegramMessage(
          chatId,
          "Ссылка недействительна или истекла. Начните регистрацию на сайте заново."
        );
        return;
      }

      const { error: updateError } = await supabase
        .from("driver_registrations")
        .update({
          telegram_user_id: telegramUserId,
          telegram_chat_id: chatId
        })
        .eq("id", reg.id);

      if (updateError) throw updateError;

      await sendTelegramMessage(
        chatId,
        `Для подтверждения номера ${reg.phone} нажмите кнопку ниже.`,
        {
          reply_markup: {
            keyboard: [[
              {
                text: "📱 Подтвердить мой номер телефона",
                request_contact: true
              }
            ]],
            resize_keyboard: true,
            one_time_keyboard: true
          }
        }
      );
      return;
    }

    // 2. Пользователь отправил контакт через Telegram
    if (msg.contact) {
      const contact = msg.contact;
console.log("CONTACT RECEIVED:", {
  contactPhone: contact.phone_number,
  contactUserId: contact.user_id,
  telegramUserId: telegramUserId,
  chatId: chatId
});    console.log("CHECKING TELEGRAM USER ID");
      // Проверяем, что отправлен собственный контакт.
      if (contact.user_id !== telegramUserId) {
        await sendTelegramMessage(
          chatId,
          "Отправьте свой номер через кнопку подтверждения."
        );
        return;
      }

      const { data: reg, error } = await supabase
        .from("driver_registrations")
        .select("*")
        .eq("telegram_user_id", telegramUserId)
        .eq("telegram_chat_id", chatId)
        .maybeSingle();

      if (error) throw error;

      if (!reg || new Date(reg.expires_at).getTime() <= Date.now()) {
        await sendTelegramMessage(
          chatId,
          "Заявка не найдена или истекла. Начните регистрацию на сайте заново."
        );
        return;
      }

      if (normalizePhone(reg.phone) !== normalizePhone(contact.phone_number)) {
        await sendTelegramMessage(
          chatId,
          `Номер в Telegram (${normalizePhone(contact.phone_number)}) не совпадает с номером, указанным на сайте (${reg.phone}).`
        );
        return;
      }

      const fullName =
        [msg.from.first_name, msg.from.last_name].filter(Boolean).join(" ") ||
        "Водитель";

      const { error: insertError } = await supabase
        .from("drivers")
        .insert({
          phone: reg.phone,
          password_hash: reg.password_hash,
          telegram_id: telegramUserId,
          name: fullName,
          phone_verified: true
        });

      if (insertError) {
        console.error("DRIVER INSERT ERROR:", insertError.message);
        await sendTelegramMessage(
          chatId,
          "Не удалось создать профиль. Возможно, номер или Telegram уже зарегистрирован."
        );
        return;
      }

      const { error: deleteError } = await supabase
        .from("driver_registrations")
        .delete()
        .eq("id", reg.id);

      if (deleteError) throw deleteError;

      await sendTelegramMessage(
        chatId,
        `Номер ${reg.phone} подтверждён. Теперь можно войти на сайт Nor8yun.`,
        { reply_markup: { remove_keyboard: true } }
      );
    }
  } catch (error) {
    console.error("TELEGRAM WEBHOOK ERROR:", error.message);
  }
});

// ===== DRIVER REGISTRATION =====

app.post("/driver/register", async (req, res) => {
  try {
    const { phone, password } = req.body;

    if (!phone || !password) {
      return res.status(400).json({
        message: "Phone and password required"
      });
    }

    if (password.length < 8) {
      return res.status(400).json({
        message: "Password must contain at least 8 characters"
      });
    }

    const normalizedPhone = normalizePhone(phone);

    // Проверяем, не зарегистрирован ли этот номер уже
    const { data: existingDriver } = await supabase
      .from("drivers")
      .select("id")
      .eq("phone", normalizedPhone)
      .maybeSingle();

    if (existingDriver) {
      return res.status(409).json({
        message: "Этот номер телефона уже зарегистрирован. Перейдите на экран входа."
      });
    }

    const passwordHash = await bcrypt.hash(password, 12);

    const { data, error } = await supabase
      .from("driver_registrations")
      
      .upsert(
        {
          verification_token: randomUUID(),
          telegram_user_id: null,
          telegram_chat_id: null,
          expires_at: new Date(Date.now() + 15 * 60 * 1000).toISOString(),
          phone: normalizedPhone,
          password_hash: passwordHash
        },
        { onConflict: "phone" }
      )
      .select("id, phone, verification_token")
      .single();

    if (error) throw error;

    const botUsername = process.env.TELEGRAM_BOT_USERNAME || "Nor8yunVerifyBot";
    const telegramLink = `https://t.me/${botUsername}?start=${data.verification_token}`;

    res.json({
      message: "Registration started",
      registration_id: data.id,
      verification_token: data.verification_token,
      telegram_link: telegramLink
    });

  } catch (error) {
    console.error("DRIVER REGISTER ERROR:", error.message);

    res.status(500).json({
      message: "Registration failed"
    });
  }
});



 // Вход водителя с замером времени
app.post("/driver/login", async (req, res) => {
  const started = Date.now();

  try {
    const { phone, password } = req.body;

    if (!phone || !password) {
      return res.status(400).json({
        message: "Phone and password required"
      });
    }

    const normalizedPhone = normalizePhone(phone);

    // ===== ПРОВЕРКА SUPABASE =====
    const dbStarted = Date.now();

    const { data: driver, error } = await supabase
      .from("drivers")
      .select("*")
      .eq("phone", normalizedPhone)
      .maybeSingle();

    console.log(
      "SUPABASE LOGIN:",
      Date.now() - dbStarted,
      "ms"
    );

    if (error) throw error;

    if (!driver || !driver.phone_verified) {
      console.log(
        "TOTAL LOGIN:",
        Date.now() - started,
        "ms"
      );

      return res.status(401).json({
        message: "Invalid credentials"
      });
    }

    // ===== ПРОВЕРКА ПАРОЛЯ =====
    const bcryptStarted = Date.now();

    const passwordMatches = await bcrypt.compare(
      password,
      driver.password_hash
    );

    console.log(
      "BCRYPT LOGIN:",
      Date.now() - bcryptStarted,
      "ms"
    );

    if (!passwordMatches) {
      console.log(
        "TOTAL LOGIN:",
        Date.now() - started,
        "ms"
      );

      return res.status(401).json({
        message: "Invalid credentials"
      });
    }

    // ===== СОЗДАНИЕ ТОКЕНА =====
    const token = jwt.sign(
      {
        driver_id: driver.id,
        role: "driver"
      },
      process.env.JWT_SECRET,
      { expiresIn: "7d" }
    );

    console.log(
      "TOTAL LOGIN:",
      Date.now() - started,
      "ms"
    );

    res.json({
      token,
      driver: {
        id: driver.id,
        phone: driver.phone,
        name: driver.name
      }
    });

  } catch (error) {
    console.error("DRIVER LOGIN ERROR:", error.message);

    console.log(
      "TOTAL LOGIN:",
      Date.now() - started,
      "ms"
    );

    res.status(500).json({
      message: "Login failed"
    });
  }
});


// ===== AUTH =====
const auth = (req, res, next) => {
  const header = req.headers.authorization;

  if (!header) {
    return res.status(403).json({ message: "No token" });
  }

  const token = header.split(" ")[1];

  try {
    jwt.verify(token, process.env.JWT_SECRET);
    next();
  } catch {
    return res.status(403).json({ message: "Invalid token" });
  }
};
// ===== DRIVER AUTH =====
const driverAuth = (req, res, next) => {
  const header = req.headers.authorization;

  if (!header || !header.startsWith("Bearer ")) {
    return res.status(401).json({
      message: "Authorization required"
    });
  }

  const token = header.split(" ")[1];

  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET);

    if (decoded.role !== "driver" || !decoded.driver_id) {
      return res.status(403).json({
        message: "Driver access required"
      });
    }

    req.driverId = decoded.driver_id;
    next();

  } catch {
    return res.status(401).json({
      message: "Invalid or expired token"
    });
  }
};

// ===== DRIVER PHOTO UPLOAD =====

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 5 * 1024 * 1024
  },
  fileFilter: (req, file, cb) => {
    const allowedTypes = [
      "image/jpeg",
      "image/png",
      "image/webp"
    ];

    if (!allowedTypes.includes(file.mimetype)) {
      return cb(new Error("Only JPEG, PNG and WEBP images are allowed"));
    }

    cb(null, true);
  }
});

app.post(
  "/driver/profile/photo",
  driverAuth,
  upload.single("photo"),
  async (req, res) => {
    try {
      if (!req.file) {
        return res.status(400).json({
          message: "Photo required"
        });
      }

      const extension = {
        "image/jpeg": "jpg",
        "image/png": "png",
        "image/webp": "webp"
      }[req.file.mimetype];

      const fileName = `${req.driverId}/${randomUUID()}.${extension}`;

      const { error: uploadError } = await supabase.storage
        .from("driver-photos")
        .upload(fileName, req.file.buffer, {
          contentType: req.file.mimetype,
          upsert: false
        });

      if (uploadError) throw uploadError;

      const { data: urlData } = supabase.storage
        .from("driver-photos")
        .getPublicUrl(fileName);

      const photoUrl = urlData.publicUrl;

      const { error: updateError } = await supabase
        .from("drivers")
        .update({ photo_url: photoUrl })
        .eq("id", req.driverId);

      if (updateError) throw updateError;

      res.json({
        message: "Photo uploaded",
        photo_url: photoUrl
      });

    } catch (error) {
      console.error("DRIVER PHOTO ERROR:", error.message);

      res.status(500).json({
        message: "Could not upload photo"
      });
    }
  }
);

// ===== DRIVER PROFILE =====

// Получение своего профиля
app.get("/driver/profile", driverAuth, async (req, res) => {
  try {
    const { data, error } = await supabase
      .from("drivers")
      .select(`
        id,
        phone,
        name,
        phone_verified,
        car_make,
        car_color,
        car_number,
        photo_url,
        created_at
      `)
      .eq("id", req.driverId)
      .maybeSingle();

    if (error) throw error;

    if (!data) {
      return res.status(404).json({
        message: "Driver not found"
      });
    }

    res.json(data);

  } catch (error) {
    console.error("GET DRIVER PROFILE ERROR:", error.message);

    res.status(500).json({
      message: "Could not load driver profile"
    });
  }
});

// Обновление своего профиля
app.put("/driver/profile", driverAuth, async (req, res) => {
  try {
    const allowedFields = [
      "name",
      "car_make",
      "car_color",
      "car_number",
      "photo_url"
    ];

    const updates = {};

    for (const field of allowedFields) {
      if (Object.prototype.hasOwnProperty.call(req.body, field)) {
        updates[field] = req.body[field];
      }
    }

    if (Object.keys(updates).length === 0) {
      return res.status(400).json({
        message: "No profile fields provided"
      });
    }

    const { data, error } = await supabase
      .from("drivers")
      .update(updates)
      .eq("id", req.driverId)
      .select(`
        id,
        phone,
        name,
        phone_verified,
        car_make,
        car_color,
        car_number,
        photo_url,
        created_at
      `)
      .maybeSingle();

    if (error) throw error;

    if (!data) {
      return res.status(404).json({
        message: "Driver not found"
      });
    }

    res.json(data);

  } catch (error) {
    console.error("UPDATE DRIVER PROFILE ERROR:", error.message);

    res.status(500).json({
      message: "Could not update driver profile"
    });
  }
});

// ===== DATABASE HELP =====
async function getNews() {
  const { data, error } = await supabase
    .from("news")
    .select("*")
    .order("position", { ascending: true });

  if (error) throw error;
  return data;
}

// ===== LOGIN =====
app.post("/login", (req, res) => {
  const { username, password } = req.body;

  if (
    username !== process.env.ADMIN_USER ||
    password !== process.env.ADMIN_PASS
  ) {
    return res.status(401).json({ message: "Wrong credentials" });
  }

  const token = jwt.sign(
    { user: username, role: "admin" },
    process.env.JWT_SECRET,
    { expiresIn: "1h" }
  );

  res.json({ token });
});

// ===== NEWS =====

// GET all news
app.get("/news", async (req, res) => {
  try {
    res.json(await getNews());
  } catch (error) {
    console.error("GET NEWS ERROR:", error.message);
    res.status(500).json({ message: "Could not load news" });
  }
});

// GET one news
app.get("/news/:id", async (req, res) => {
  try {
    const id = Number(req.params.id);

    if (!Number.isSafeInteger(id)) {
      return res.status(400).json({ message: "Invalid ID" });
    }

    const { data, error } = await supabase
      .from("news")
      .select("*")
      .eq("id", id)
      .maybeSingle();

    if (error) throw error;
    if (!data) return res.status(404).json({ message: "Not found" });

    res.json(data);
  } catch (error) {
    console.error("GET ONE NEWS ERROR:", error.message);
    res.status(500).json({ message: "Could not load news" });
  }
});

// CREATE news
app.post("/news", auth, async (req, res) => {
  try {
    if (req.body.category === "Գլխավոր") {
      return res.status(403).json({
        message: "Creating news in 'Գլխավոր' is not allowed"
      });
    }

    const news = await getNews();

    // Shift everything except the first (main) news down by one.
    for (let i = 1; i < news.length; i++) {
      const { error } = await supabase
        .from("news")
        .update({ position: i + 1 })
        .eq("id", news[i].id);

      if (error) throw error;
    }

    const newItem = {
      id: Date.now(),
      title: req.body.title ?? null,
      description: req.body.description ?? null,
      image: req.body.image ?? null,
      category: req.body.category ?? null,
      date: req.body.date ?? new Date().toISOString(),
      video: req.body.video ?? null,
      data: req.body.data ?? null,
      position: news.length > 0 ? 1 : 0
    };

    const { data, error } = await supabase
      .from("news")
      .insert(newItem)
      .select()
      .single();

    if (error) throw error;

    res.json(data);
  } catch (error) {
    console.error("CREATE NEWS ERROR:", error.message);
    res.status(500).json({ message: "Could not create news" });
  }
});

// DELETE news
app.delete("/news/:id", auth, async (req, res) => {
  try {
    const id = Number(req.params.id);

    if (!Number.isSafeInteger(id)) {
      return res.status(400).json({ message: "Invalid ID" });
    }

    const news = await getNews();
    const current = news.find(item => item.id === id);

    if (!current) {
      return res.status(404).json({ message: "Not found" });
    }

    if (current.category === "Գլխավոր") {
      return res.status(403).json({
        message: "Deleting the main news is not allowed"
      });
    }

    const { error } = await supabase
      .from("news")
      .delete()
      .eq("id", id);

    if (error) throw error;

    const remaining = news.filter(item => item.id !== id);

    // Restore consecutive positions after deletion.
    for (let i = 0; i < remaining.length; i++) {
      const { error: positionError } = await supabase
        .from("news")
        .update({ position: i })
        .eq("id", remaining[i].id);

      if (positionError) throw positionError;
    }

    res.json({ message: "Deleted" });
  } catch (error) {
    console.error("DELETE NEWS ERROR:", error.message);
    res.status(500).json({ message: "Could not delete news" });
  }
});

// UPDATE news
app.put("/news/:id", auth, async (req, res) => {
  try {
    const id = Number(req.params.id);

    if (!Number.isSafeInteger(id)) {
      return res.status(400).json({ message: "Invalid ID" });
    }

    const { data: current, error: findError } = await supabase
      .from("news")
      .select("*")
      .eq("id", id)
      .maybeSingle();

    if (findError) throw findError;
    if (!current) {
      return res.status(404).json({ message: "Not found" });
    }

    if (
      current.category !== "Գլխավոր" &&
      req.body.category === "Գլխավոր"
    ) {
      return res.status(403).json({
        message: "Cannot move news to 'Գլխավոր'"
      });
    }

    const allowedFields = [
      "title",
      "description",
      "image",
      "category",
      "date",
      "video",
      "data"
    ];

    const updates = {};

    for (const field of allowedFields) {
      if (Object.prototype.hasOwnProperty.call(req.body, field)) {
        updates[field] = req.body[field];
      }
    }

    const { error: updateError } = await supabase
      .from("news")
      .update(updates)
      .eq("id", id);

    if (updateError) throw updateError;

    res.json({ message: "Updated" });
  } catch (error) {
    console.error("UPDATE NEWS ERROR:", error.message);
    res.status(500).json({ message: "Could not update news" });
  }
});

// ===== WEATHER =====
app.get("/weather", async (req, res) => {
  const { lat, lon } = req.query;

  if (!lat || !lon) {
    return res.status(400).json({ message: "lat & lon required" });
  }

  try {
    const response = await fetch(
      `https://api.openweathermap.org/data/2.5/weather?lat=${lat}&lon=${lon}&units=metric&lang=ru&appid=${apiKey}`
    );

    const data = await response.json();
    res.json(data);
  } catch {
    res.status(500).json({ message: "Weather error" });
  }
});

// ===== SITEMAP =====
app.get("/sitemap.xml", async (req, res) => {
  try {
    const news = await getNews();
    const baseUrl = "https://nor8yun.am";

    const urls = [
      `<url>
        <loc>${baseUrl}/</loc>
        <changefreq>daily</changefreq>
        <priority>1.0</priority>
      </url>`,
      ...news.map(item => `<url>
        <loc>${baseUrl}/news/${item.id}</loc>
        <changefreq>daily</changefreq>
        <priority>0.8</priority>
      </url>`)
    ];

    const sitemap = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.join("\n")}
</urlset>`;

    res.type("application/xml");
    res.send(sitemap);
  } catch (error) {
    console.error("SITEMAP ERROR:", error.message);
    res.status(500).send("Could not generate sitemap");
  }
});

const PORT = process.env.PORT || 3000;

app.listen(PORT, () => {
  console.log("Server running on port " + PORT);
});
