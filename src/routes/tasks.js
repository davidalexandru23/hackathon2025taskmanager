import { Router } from "express";
import { prisma } from "../prisma.js";
import { authRequired } from "../mw/auth.js";
import { requireWorkspaceRole } from "../mw/role.js";


export default function taskRoutes(broadcast) {
  const r = Router();


  r.post(
    "/tasks",
    authRequired,
    requireWorkspaceRole("editor"),
    async (req, res) => {
      try {
        const {
          workspaceId,
          boardId,
          parentId = null,
          title,
          description = null,
          priority = "medium",
          dueDate = null,
          labels = [],
        } = req.body || {};


        if (!workspaceId || !boardId || !title) {
          return res.status(400).json({
            error: { code: "BAD_REQUEST", message: "workspaceId, boardId, title required" },
          });
        }

        const due = dueDate ? new Date(dueDate) : null;


        const t = await prisma.task.create({
          data: {
            workspaceId,
            boardId,
            parentId,
            title,
            description,
            priority,
            dueDate: due,
            labels,
            createdById: req.user.id,
          },
        });

        await prisma.activity.create({
          data: { type: "TASK_CREATED", taskId: t.id, userId: req.user.id },
        });

        broadcast?.({ event: "task.created", payload: t, workspaceId });

        return res.status(201).json(t);
      } catch (err) {
        console.error("POST /tasks error:", err);
        return res
          .status(500)
          .json({ error: { code: "INTERNAL", message: "Server error" } });
      }
    }
  );


  r.get("/tasks", authRequired, async (req, res) => {
    try {
      const {
        workspaceId,
        status,
        assignee,
        label,
        from,
        to,
        page = 1,
        limit = 20,
        sort,
      } = req.query;

      if (!workspaceId) {
        return res.status(400).json({
          error: { code: "BAD_REQUEST", message: "workspaceId required" },
        });
      }


      const where = { workspaceId };
      if (status) where.status = status; 
      if (label) where.labels = { has: label }; 
      if (assignee) where.assignees = { some: { userId: assignee } };
      if (from || to)
        where.dueDate = {
          gte: from ? new Date(from) : undefined,
          lte: to ? new Date(to) : undefined,
        };


      const orderBy = sort
        ? String(sort)
            .split(",")
            .map((s) => ({
              [s.replace(/^-/, "")]: s.startsWith("-") ? "desc" : "asc",
            }))
        : [{ dueDate: "asc" }];


      const skip = (Number(page) - 1) * Number(limit);
      const take = Number(limit);


      const [data, total] = await Promise.all([
        prisma.task.findMany({
          where,
          orderBy,
          skip,
          take,
          include: {
            assignees: { include: { user: { select: { id: true, email: true, name: true } } } },
          },
        }),
        prisma.task.count({ where }),
      ]);

      return res.json({
        data,
        page: Number(page),
        limit: Number(limit),
        total,
      });
    } catch (err) {
      console.error("GET /tasks error:", err);
      return res
        .status(500)
        .json({ error: { code: "INTERNAL", message: "Server error" } });
    }
  });


  r.get("/tasks/:taskId", authRequired, async (req, res) => {
    try {
      const { taskId } = req.params;

      const t = await prisma.task.findUnique({
        where: { id: taskId },
        include: {
          assignees: { include: { user: { select: { id: true, email: true, name: true } } } },
          comments: { include: { author: { select: { id: true, name: true, email: true } } } },
          attachments: true,
        },
      });

      if (!t) {
        return res.status(404).json({
          error: { code: "NOT_FOUND", message: "Task not found" },
        });
      }

      return res.json(t);
    } catch (err) {
      console.error("GET /tasks/:taskId error:", err);
      return res
        .status(500)
        .json({ error: { code: "INTERNAL", message: "Server error" } });
    }
  });


  r.patch("/tasks/:taskId", authRequired, async (req, res) => {
    try {
      const { taskId } = req.params;
      const updates = { ...req.body };


      if (updates.dueDate) updates.dueDate = new Date(updates.dueDate);
      if (updates.startDate) updates.startDate = new Date(updates.startDate);
      if (updates.completedAt) updates.completedAt = new Date(updates.completedAt);

      const t = await prisma.task.update({
        where: { id: taskId },
        data: updates,
      });


      await prisma.activity.create({
        data: { type: "TASK_UPDATED", taskId: t.id, userId: req.user.id, meta: updates },
      });

      broadcast?.({
        event: "task.updated",
        payload: { id: t.id, changes: updates },
        workspaceId: t.workspaceId,
      });

      return res.json(t);
    } catch (err) {
    
      if (err?.code === "P2025") {
        return res.status(404).json({ error: { code: "NOT_FOUND", message: "Task not found" } });
      }
      console.error("PATCH /tasks/:taskId error:", err);
      return res
        .status(500)
        .json({ error: { code: "INTERNAL", message: "Server error" } });
    }
  });


  r.delete("/tasks/:taskId", authRequired, async (req, res) => {
    try {
      const { taskId } = req.params;

      const t = await prisma.task.delete({ where: { id: taskId } });

      await prisma.activity.create({
        data: { type: "TASK_DELETED", taskId, userId: req.user.id },
      });

      broadcast?.({
        event: "task.deleted",
        payload: { id: taskId },
        workspaceId: t.workspaceId,
      });

      return res.status(204).send();
    } catch (err) {
      if (err?.code === "P2025") {
        return res.status(404).json({ error: { code: "NOT_FOUND", message: "Task not found" } });
      }
      console.error("DELETE /tasks/:taskId error:", err);
      return res
        .status(500)
        .json({ error: { code: "INTERNAL", message: "Server error" } });
    }
  });


  r.post("/tasks/:taskId/assignees", authRequired, async (req, res) => {
    try {
      const { taskId } = req.params;
      const { userId } = req.body || {};

      if (!userId) {
        return res.status(400).json({
          error: { code: "BAD_REQUEST", message: "userId required" },
        });
      }

      const a = await prisma.taskAssignment.create({
        data: { taskId, userId },
        select: { id: true, taskId: true, userId: true },
      });

      await prisma.activity.create({
        data: { type: "ASSIGNEE_ADDED", taskId, userId: req.user.id, meta: { target: userId } },
      });

      return res.status(201).json(a);
    } catch (err) {

      if (err?.code === "P2002") {
        return res.status(409).json({
          error: { code: "ALREADY_ASSIGNED", message: "User already assigned to task" },
        });
      }
      console.error("POST /tasks/:taskId/assignees error:", err);
      return res
        .status(500)
        .json({ error: { code: "INTERNAL", message: "Server error" } });
    }
  });


  r.delete("/tasks/:taskId/assignees/:userId", authRequired, async (req, res) => {
    try {
      const { taskId, userId } = req.params;
      await prisma.taskAssignment.deleteMany({ where: { taskId, userId } });
      return res.status(204).send();
    } catch (err) {
      console.error("DELETE /tasks/:taskId/assignees/:userId error:", err);
      return res
        .status(500)
        .json({ error: { code: "INTERNAL", message: "Server error" } });
    }
  });


  r.post("/tasks/:taskId/subtasks", authRequired, async (req, res) => {
    try {
      const { taskId } = req.params;
      const { title, priority = "medium" } = req.body || {};
      if (!title) {
        return res.status(400).json({
          error: { code: "BAD_REQUEST", message: "title required" },
        });
      }


      const parent = await prisma.task.findUnique({
        where: { id: taskId },
        select: { id: true, boardId: true, workspaceId: true },
      });
      if (!parent) {
        return res.status(404).json({ error: { code: "NOT_FOUND", message: "Parent task not found" } });
      }

      const st = await prisma.task.create({
        data: {
          title,
          priority,
          parentId: taskId,
          boardId: parent.boardId,
          workspaceId: parent.workspaceId,
          createdById: req.user.id,
        },
      });

      return res.status(201).json(st);
    } catch (err) {
      console.error("POST /tasks/:taskId/subtasks error:", err);
      return res
        .status(500)
        .json({ error: { code: "INTERNAL", message: "Server error" } });
    }
  });


  r.post("/tasks/:taskId/delegate", authRequired, async (req, res) => {
    try {
      const { taskId } = req.params;
      const { toUserId } = req.body || {};
      if (!toUserId) {
        return res.status(400).json({
          error: { code: "BAD_REQUEST", message: "toUserId required" },
        });
      }


      await prisma.taskAssignment.deleteMany({ where: { taskId } });
     
      const a = await prisma.taskAssignment.create({
        data: { taskId, userId: toUserId },
        select: { id: true, taskId: true, userId: true },
      });

      await prisma.activity.create({
        data: { type: "TASK_DELEGATED", taskId, userId: req.user.id, meta: { toUserId } },
      });

      return res.status(201).json(a);
    } catch (err) {
      console.error("POST /tasks/:taskId/delegate error:", err);
      return res
        .status(500)
        .json({ error: { code: "INTERNAL", message: "Server error" } });
    }
  });

  return r;
}
