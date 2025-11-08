// src/mw/role.js
import { prisma } from "../prisma.js";

const roles = { viewer: 0, editor: 1, admin: 2, owner: 3 };

export function requireWorkspaceRole(minRole = "viewer") {
  if (!(minRole in roles)) {
    throw new Error(
      `Invalid minRole "${minRole}". Allowed: ${Object.keys(roles).join(", ")}`
    );
  }

  return async (req, res, next) => {
    try {
      const workspaceId =
        req.params?.workspaceId ||
        req.body?.workspaceId ||
        req.query?.workspaceId;

      if (!workspaceId) {
        return res
          .status(400)
          .json({ error: { code: "BAD_REQUEST", message: "workspaceId required" } });
      }

      const userId = req.user?.id;
      if (!userId) {
        return res
          .status(401)
          .json({ error: { code: "UNAUTHORIZED", message: "Missing authenticated user" } });
      }

      const member = await prisma.workspaceMember.findFirst({
        where: { userId, workspaceId },
        select: { role: true },
      });

      if (!member) {
        return res
          .status(403)
          .json({ error: { code: "FORBIDDEN", message: "Not a member of this workspace" } });
      }

      if (roles[member.role] < roles[minRole]) {
        return res
          .status(403)
          .json({ error: { code: "FORBIDDEN", message: "Insufficient role" } });
      }

      return next();
    } catch (err) {
      console.error("requireWorkspaceRole error:", err);
      return res
        .status(500)
        .json({ error: { code: "INTERNAL", message: "Server error while checking role" } });
    }
  };
}
