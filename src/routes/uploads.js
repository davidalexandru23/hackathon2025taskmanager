import { Router } from "express";
import multer from "multer";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { prisma } from "../prisma.js";
import { authRequired } from "../mw/auth.js";

const r = Router();

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const UPLOAD_DIR = path.resolve(__dirname, "..", "..", process.env.UPLOAD_DIR || "uploads");
fs.mkdirSync(UPLOAD_DIR, { recursive: true });

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, UPLOAD_DIR),
  filename: (_req, file, cb) => {
    const ts = Date.now();
    const safeBase = (file.originalname || "file").replace(/[^a-zA-Z0-9._-]+/g, "_");
    cb(null, `${ts}_${safeBase}`);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: 10 * 1024 * 1024 }, 
});

async function ensureTaskMembership(req, res) {
  const { taskId } = req.params;
  const task = await prisma.task.findUnique({
    where: { id: taskId },
    select: { id: true, workspaceId: true },
  });
  if (!task) {
    res.status(404).json({ error: { code: "NOT_FOUND", message: "Task not found" } });
    return null;
  }
  const member = await prisma.workspaceMember.findFirst({
    where: { userId: req.user.id, workspaceId: task.workspaceId },
    select: { role: true },
  });
  if (!member) {
    res.status(403).json({ error: { code: "FORBIDDEN", message: "Not a member of this workspace" } });
    return null;
  }
  return task;
}


r.get("/tasks/:taskId/attachments", authRequired, async (req, res) => {
  try {
    const task = await ensureTaskMembership(req, res);
    if (!task) return;

    const files = await prisma.attachment.findMany({
      where: { taskId: task.id },
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        filename: true,
        path: true,
        size: true,
        contentType: true,
        uploadedBy: true,
        createdAt: true,
      },
    });

    res.json({ data: files });
  } catch (err) {
    console.error("GET /tasks/:taskId/attachments error:", err);
    res.status(500).json({ error: { code: "INTERNAL", message: "Server error" } });
  }
});


r.post(
  "/tasks/:taskId/attachments",
  authRequired,
  upload.array("files", 5),
  async (req, res) => {
    try {
      const task = await ensureTaskMembership(req, res);
      if (!task) {
      
        for (const f of req.files || []) {
          try { fs.unlinkSync(f.path); } catch {}
        }
        return;
      }

      const files = req.files || [];
      if (!files.length) {
        return res.status(400).json({
          error: { code: "BAD_REQUEST", message: "No files uploaded (use form-data 'files')" },
        });
      }

      const created = await prisma.$transaction(
        files.map((f) =>
          prisma.attachment.create({
            data: {
              taskId: task.id,
              filename: f.originalname,
              path: path.relative(path.resolve(__dirname, "..", ".."), f.path),
              size: f.size,
              contentType: f.mimetype,
              uploadedBy: req.user.id,
            },
            select: {
              id: true,
              filename: true,
              path: true,
              size: true,
              contentType: true,
              uploadedBy: true,
              createdAt: true,
            },
          })
        )
      );

      res.status(201).json({ data: created });
    } catch (err) {
      console.error("POST /tasks/:taskId/attachments error:", err);
      res.status(500).json({ error: { code: "INTERNAL", message: "Server error" } });
    }
  }
);


r.get("/attachments/:id", authRequired, async (req, res) => {
  try {
    const a = await prisma.attachment.findUnique({
      where: { id: req.params.id },
      select: {
        id: true,
        filename: true,
        path: true,
        contentType: true,
        task: { select: { workspaceId: true } },
      },
    });
    if (!a) {
      return res.status(404).json({ error: { code: "NOT_FOUND", message: "Attachment not found" } });
    }
    const member = await prisma.workspaceMember.findFirst({
      where: { userId: req.user.id, workspaceId: a.task.workspaceId },
      select: { role: true },
    });
    if (!member) {
      return res.status(403).json({ error: { code: "FORBIDDEN", message: "Not a member" } });
    }

    const absPath = path.resolve(__dirname, "..", "..", a.path);
    if (!fs.existsSync(absPath)) {
      return res.status(410).json({ error: { code: "GONE", message: "File missing on server" } });
    }

    if (a.contentType) res.setHeader("Content-Type", a.contentType);
    res.setHeader("Content-Disposition", `inline; filename="${encodeURIComponent(a.filename)}"`);
    res.sendFile(absPath);
  } catch (err) {
    console.error("GET /attachments/:id error:", err);
    res.status(500).json({ error: { code: "INTERNAL", message: "Server error" } });
  }
});


r.delete("/attachments/:id", authRequired, async (req, res) => {
  try {
    const a = await prisma.attachment.findUnique({
      where: { id: req.params.id },
      select: {
        id: true,
        path: true,
        task: { select: { workspaceId: true } },
      },
    });
    if (!a) {
      return res.status(404).json({ error: { code: "NOT_FOUND", message: "Attachment not found" } });
    }
    const member = await prisma.workspaceMember.findFirst({
      where: { userId: req.user.id, workspaceId: a.task.workspaceId },
      select: { role: true },
    });
    if (!member) {
      return res.status(403).json({ error: { code: "FORBIDDEN", message: "Not a member" } });
    }

    await prisma.attachment.delete({ where: { id: a.id } });
    const absPath = path.resolve(__dirname, "..", "..", a.path);
    try { fs.unlinkSync(absPath); } catch {}

    res.status(204).send();
  } catch (err) {
    console.error("DELETE /attachments/:id error:", err);
    res.status(500).json({ error: { code: "INTERNAL", message: "Server error" } });
  }
});

export default r;
