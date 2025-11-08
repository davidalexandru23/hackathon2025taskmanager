import { Router } from "express";
import { prisma } from "../prisma.js";
import { authRequired } from "../mw/auth.js";

export default function commentRoutes(broadcast) {
  const r = Router();

  async function getTaskIfMember(req, res) {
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

  r.get("/tasks/:taskId/comments", authRequired, async (req, res) => {
    try {
      const task = await getTaskIfMember(req, res);
      if (!task) return;
      const page = Number(req.query.page || 1);
      const limit = Number(req.query.limit || 20);
      const sort = String(req.query.sort || "asc").toLowerCase() === "desc" ? "desc" : "asc";
      const skip = (page - 1) * limit;
      const take = limit;
      const [data, total] = await Promise.all([
        prisma.comment.findMany({
          where: { taskId: task.id },
          orderBy: { createdAt: sort },
          skip,
          take,
          include: {
            author: { select: { id: true, name: true, email: true } },
          },
        }),
        prisma.comment.count({ where: { taskId: task.id } }),
      ]);
      return res.json({ data, page, limit, total });
    } catch (err) {
      console.error("GET /tasks/:taskId/comments error:", err);
      return res.status(500).json({
        error: { code: "INTERNAL", message: "Server error" },
      });
    }
  });

  r.post("/tasks/:taskId/comments", authRequired, async (req, res) => {
    try {
      const task = await getTaskIfMember(req, res);
      if (!task) return;
      const { body } = req.body || {};
      if (!body || typeof body !== "string" || !body.trim()) {
        return res.status(400).json({
          error: { code: "BAD_REQUEST", message: "body is required" },
        });
      }
      const c = await prisma.comment.create({
        data: {
          taskId: task.id,
          authorId: req.user.id,
          body: body.trim(),
        },
        include: {
          author: { select: { id: true, name: true, email: true } },
        },
      });
      await prisma.activity.create({
        data: { type: "COMMENT_CREATED", taskId: task.id, userId: req.user.id, meta: { commentId: c.id } },
      });
      broadcast?.({
        event: "comment.created",
        payload: c,
        workspaceId: task.workspaceId,
      });
      return res.status(201).json(c);
    } catch (err) {
      console.error("POST /tasks/:taskId/comments error:", err);
      return res.status(500).json({
        error: { code: "INTERNAL", message: "Server error" },
      });
    }
  });

  return r;
}
