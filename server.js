const express = require("express");
const cors = require("cors");
const fs = require("fs");
const path = require("path");
const jwt = require("jsonwebtoken");
const bcrypt = require("bcryptjs");
const multer = require("multer");
const { v4: uuidv4 } = require("uuid");

const app = express();
const PORT = 4000;
const JWT_SECRET = "change_this_secret_in_production";

// Basic CORS for local dev – allow any local origin for now
app.use(
  cors({
    origin: true,
    credentials: false,
  })
);

app.use(express.json());

// Simple JSON-file storage
const dataDir = path.join(__dirname, "data");
const usersFile = path.join(dataDir, "users.json");
const chatsFile = path.join(dataDir, "chats.json");
const videosFile = path.join(dataDir, "videos.json");

if (!fs.existsSync(dataDir)) {
  fs.mkdirSync(dataDir);
}

function readJson(filePath, defaultValue) {
  try {
    if (!fs.existsSync(filePath)) return defaultValue;
    const raw = fs.readFileSync(filePath, "utf-8");
    return raw ? JSON.parse(raw) : defaultValue;
  } catch (err) {
    console.error("Error reading", filePath, err);
    return defaultValue;
  }
}

function writeJson(filePath, data) {
  try {
    fs.writeFileSync(filePath, JSON.stringify(data, null, 2));
  } catch (err) {
    console.error("Error writing", filePath, err);
  }
}

// Auth middleware
function authMiddleware(req, res, next) {
  const authHeader = req.headers["authorization"];
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return res.status(401).json({ message: "Missing or invalid Authorization header" });
  }
  const token = authHeader.slice("Bearer ".length);
  try {
    const payload = jwt.verify(token, JWT_SECRET);
    req.user = { id: payload.id, email: payload.email };
    next();
  } catch (err) {
    return res.status(401).json({ message: "Invalid or expired token" });
  }
}

// Health check
app.get("/api/health", (req, res) => {
  res.json({ status: "ok", timestamp: new Date().toISOString() });
});

// Auth routes
app.post("/api/auth/signup", async (req, res) => {
  const { name, email, password, company } = req.body || {};
  if (!name || !email || !password) {
    return res.status(400).json({ message: "Name, email, and password are required" });
  }

  const users = readJson(usersFile, []);
  const existing = users.find((u) => u.email.toLowerCase() === email.toLowerCase());
  if (existing) {
    return res.status(409).json({ message: "Email already registered" });
  }

  const passwordHash = await bcrypt.hash(password, 10);
  const newUser = {
    id: uuidv4(),
    name,
    email,
    company: company || null,
    passwordHash,
    createdAt: new Date().toISOString(),
  };
  users.push(newUser);
  writeJson(usersFile, users);

  const token = jwt.sign({ id: newUser.id, email: newUser.email }, JWT_SECRET, {
    expiresIn: "7d",
  });

  res.status(201).json({
    user: { id: newUser.id, name: newUser.name, email: newUser.email, company: newUser.company },
    token,
  });
});

app.post("/api/auth/login", async (req, res) => {
  const { email, password } = req.body || {};
  if (!email || !password) {
    return res.status(400).json({ message: "Email and password are required" });
  }
  const users = readJson(usersFile, []);
  const user = users.find((u) => u.email.toLowerCase() === email.toLowerCase());
  if (!user) {
    return res.status(401).json({ message: "Invalid email or password" });
  }

  const ok = await bcrypt.compare(password, user.passwordHash);
  if (!ok) {
    return res.status(401).json({ message: "Invalid email or password" });
  }

  const token = jwt.sign({ id: user.id, email: user.email }, JWT_SECRET, {
    expiresIn: "7d",
  });

  res.json({
    user: { id: user.id, name: user.name, email: user.email, company: user.company },
    token,
  });
});

// Chat routes
app.get("/api/chat", authMiddleware, (req, res) => {
  const chats = readJson(chatsFile, []);
  const userChats = chats.filter((m) => m.userId === req.user.id);
  res.json({ messages: userChats });
});

app.post("/api/chat", authMiddleware, (req, res) => {
  const { message } = req.body || {};
  if (!message) {
    return res.status(400).json({ message: "Message is required" });
  }
  const chats = readJson(chatsFile, []);

  const userMessage = {
    id: uuidv4(),
    userId: req.user.id,
    role: "user",
    text: message,
    createdAt: new Date().toISOString(),
  };

  // For now, just echo a simple response. Later, integrate your AI model.
  const botMessage = {
    id: uuidv4(),
    userId: req.user.id,
    role: "assistant",
    text: `You said: ${message}`,
    createdAt: new Date().toISOString(),
  };

  chats.push(userMessage, botMessage);
  writeJson(chatsFile, chats);

  res.status(201).json({ messages: [userMessage, botMessage] });
});

// Video upload & analysis
const uploadsDir = path.join(__dirname, "uploads");
if (!fs.existsSync(uploadsDir)) {
  fs.mkdirSync(uploadsDir);
}

const upload = multer({
  storage: multer.diskStorage({
    destination: (req, file, cb) => cb(null, uploadsDir),
    filename: (req, file, cb) => {
      const ext = path.extname(file.originalname) || ".mp4";
      cb(null, `${uuidv4()}${ext}`);
    },
  }),
  limits: { fileSize: 200 * 1024 * 1024 }, // 200MB
});

app.post("/api/videos/upload", authMiddleware, upload.single("video"), (req, res) => {
  if (!req.file) {
    return res.status(400).json({ message: "Video file is required (field name 'video')" });
  }

  // Get analysis result from form data if provided (from frontend)
  let analysis = null;
  if (req.body.analysis) {
    try {
      analysis = typeof req.body.analysis === 'string' 
        ? JSON.parse(req.body.analysis) 
        : req.body.analysis;
    } catch (err) {
      console.warn("Failed to parse analysis data:", err);
    }
  }
  
  const videos = readJson(videosFile, []);
  const record = {
    id: uuidv4(),
    userId: req.user.id,
    filename: req.file.filename,
    originalName: req.file.originalname,
    path: req.file.path,
    uploadedAt: new Date().toISOString(),
    // Use analysis from frontend if provided, otherwise mark as pending
    result: analysis?.label || "pending",
    confidence: analysis?.confidence || null,
  };
  videos.push(record);
  writeJson(videosFile, videos);

  res.status(201).json({
    message: "Video uploaded successfully. Analysis performed on client-side.",
    videoId: record.id,
  });
});

app.get("/api/videos", authMiddleware, (req, res) => {
  const videos = readJson(videosFile, []);
  const userVideos = videos.filter((v) => v.userId === req.user.id);
  res.json({ videos: userVideos });
});

app.listen(PORT, () => {
  console.log(`Backend server listening on http://localhost:${PORT}`);
});
