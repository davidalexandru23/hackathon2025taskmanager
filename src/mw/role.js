import {prisma} from "../prisma/client.js";

const roles = { viewer: 0 ,editor: 1, admin: 2, owner: 3    };

export function requireWorkspaceRole(minRole = "viewer") {
    if (!(minRole in roles)) {
        throw new Error(`Unknown role: "${minRole}" .Allowed ${Object.keys(roles).join(", ")}`);
        
    }}

    return async (req,res ,next) => {
        try {
            const worskspaceId= req.params.workspaceId || req.body.workspaceId || req.query?.workspaceId;
        

        if (!worskspaceId) {
            return res.status(400).json({error:"workspaceId is required"});
        }
    

    const userId=req.user?.id;
    if (!userId) {
        return res.status(401).json({error:"user authentication required"});
    }
    const member=await prisma.workspaceMember.findFirst({
        where:{
            userId, workspaceId},
            select: {role:true}
    });

    if(!member)
    {
        return res.status(403).json({error:"Access denied"});
    }

    const hasEnoughRole=roles[member.role]>=roles[minRole];
    if (!hasEnoughRole) {
        return res.status(403).json({error:"Insufficient permissions"});
    }
    return next();
        }
 catch (err) {
    console.error("reuireWorkspaceRole error:", err);
    return res.status(500).json({error:" server error while checking role"});
}

    }

    
