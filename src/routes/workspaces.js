import { Router } from "express";
import { prisma } from "../prisma.js";
import { authRequired } from "../mw/auth.js";
import { requireWorkspaceRole } from "../mw/role.js";

const r = Router();


r.post("/workspaces", authRequired, async (req, res) => {
  try {
    const { name, description } = req.body || {};


    if (!name || typeof name !== "string" || !name.trim()) {
      return res.status(400).json({
        error: { code: "BAD_REQUEST", message: "name is required" },
      });
    }

    
    const ws = await prisma.workspace.create({
      data: {
        name: name.trim(),
        description: description || null,
        ownerId: req.user.id,
        
        members: {
          create: {
            userId: req.user.id,
            role: "owner",
          },
        },
      },
      
      select: {
        id: true,
        name: true,
        description: true,
        ownerId: true,
        createdAt: true,
      },
    });

    return res.status(201).json(ws);
  } catch (err) {
    console.error("POST /workspaces error:", err);
    return res
      .status(500)
      .json({ error: { code: "INTERNAL", message: "Server error" } });
  }
});


r.get("/workspaces", authRequired, async (req, res) => {
  try {
    const data = await prisma.workspace.findMany({
      where: {
        members: { some: { userId: req.user.id } }, // membru în workspace
      },
      select: {
        id: true,
        name: true,
        description: true,
        ownerId: true,
        createdAt: true,
      },
      orderBy: { createdAt: "desc" },
    });

    return res.json({
      data,
      page: 1,
      limit: data.length,
      total: data.length,
    });
  } catch (err) {
    console.error("GET /workspaces error:", err);
    return res
      .status(500)
      .json({ error: { code: "INTERNAL", message: "Server error" } });
  }
});


r.post(
  "/workspaces/:workspaceId/members",
  authRequired,
  requireWorkspaceRole("admin"),
  async (req, res) => {
    try {
      const { workspaceId } = req.params;
      const { userId, role } = req.body || {};


      const allowed = ["viewer", "editor", "admin", "owner"];
      if (!userId || !allowed.includes(role)) {
        return res.status(400).json({
          error: {
            code: "BAD_REQUEST",
            message: "userId and valid role are required",
          },
        });
      }

      
      if (role === "owner") {
        
        const me = await prisma.workspace.findUnique({
          where: { id: workspaceId },
          select: { ownerId: true },
        });
        if (!me || me.ownerId !== req.user.id) {
          return res.status(403).json({
            error: { code: "FORBIDDEN", message: "Only owner can assign owner role" },
          });
        }
      }

      
      const member = await prisma.workspaceMember.upsert({
        where: {
         
          userId_workspaceId: { userId, workspaceId },
        },
        update: { role }, 
        create: { userId, workspaceId, role }, 
        select: { id: true, userId: true, workspaceId: true, role: true },
      });

      return res.status(201).json(member);
    } catch (err) {
      console.error("POST /workspaces/:workspaceId/members error:", err);
      return res
        .status(500)
        .json({ error: { code: "INTERNAL", message: "Server error" } });
    }
  }
);

export default r;
