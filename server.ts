import express from "express";
import { createServer as createViteServer } from "vite";
import Database from "better-sqlite3";
import path from "path";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const db = new Database("reminders.db");

// Initialize database
db.exec(`
  CREATE TABLE IF NOT EXISTS reminders (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT NOT NULL,
    notes TEXT,
    due_date TEXT NOT NULL,
    repeat_option TEXT DEFAULT 'none',
    completed INTEGER DEFAULT 0,
    completed_at DATETIME,
    last_notified_at DATETIME,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  );
  
  CREATE TABLE IF NOT EXISTS settings (
    key TEXT PRIMARY KEY,
    value TEXT
  );
`);

async function startServer() {
  const app = express();
  const PORT = 3000;

  app.use(express.json());

  // API Routes
  app.get("/api/reminders", (req, res) => {
    const reminders = db.prepare("SELECT * FROM reminders WHERE completed = 0 ORDER BY due_date ASC").all();
    res.json(reminders);
  });

  app.post("/api/reminders", (req, res) => {
    const { title, notes, due_date, repeat_option } = req.body;
    const info = db.prepare("INSERT INTO reminders (title, notes, due_date, repeat_option) VALUES (?, ?, ?, ?)")
      .run(title, notes, due_date, repeat_option);
    res.json({ id: info.lastInsertRowid });
  });

  app.patch("/api/reminders/:id", (req, res) => {
    const { id } = req.params;
    const { completed } = req.body;
    const completedAt = completed ? new Date().toISOString() : null;
    db.prepare("UPDATE reminders SET completed = ?, completed_at = ? WHERE id = ?").run(completed ? 1 : 0, completedAt, id);
    res.json({ success: true });
  });

  app.delete("/api/reminders/:id", (req, res) => {
    const { id } = req.params;
    db.prepare("DELETE FROM reminders WHERE id = ?").run(id);
    res.json({ success: true });
  });

  app.patch("/api/reminders/:id/notified", (req, res) => {
    const { id } = req.params;
    const now = new Date().toISOString();
    db.prepare("UPDATE reminders SET last_notified_at = ? WHERE id = ?").run(now, id);
    res.json({ success: true });
  });

  app.get("/api/analytics", (req, res) => {
    const total = db.prepare("SELECT COUNT(*) as count FROM reminders").get() as any;
    const completed = db.prepare("SELECT COUNT(*) as count FROM reminders WHERE completed = 1").get() as any;
    const rate = total.count > 0 ? (completed.count / total.count) * 100 : 0;
    res.json({ total: total.count, completed: completed.count, rate: Math.round(rate) });
  });

  // Settings API
  app.get("/api/settings", (req, res) => {
    const settings = db.prepare("SELECT * FROM settings").all();
    const settingsObj = settings.reduce((acc: any, curr: any) => {
      acc[curr.key] = curr.value;
      return acc;
    }, {});
    res.json(settingsObj);
  });

  app.post("/api/settings", (req, res) => {
    const { key, value } = req.body;
    db.prepare("INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)").run(key, value);
    res.json({ success: true });
  });

  // Vite middleware for development
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(path.join(__dirname, "dist")));
    app.get("*", (req, res) => {
      res.sendFile(path.join(__dirname, "dist", "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

startServer();
