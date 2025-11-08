import { Router } from "express";
import { authRequired } from "./mw/auth.js";
import { requireWorkspaceRole } from "./mw/role.js";

const clients = new Map();



function writeEvent(res,{event, data})
{
    if(event)
    {
        res.write(`event: ${event}\n`);
        res.write(`data: ${JSON.stringify(data)}\n\n`);
    }
}


export function broadcast({event,payload,workspaceId})
    {
        const set = clients.get(workspaceId);
        if(!set) return;
        for (const res of set) {
            try {
                writeEvent(res,{event,data:payload});
            } catch{

            }
    }
    }

    const r = Router();
    r.get("/", authRequired,requireWorkspaceRole("viewer"),(req,res)=>{
        const workspaceId=req.workspace.id;
        if (!workspaceId) {
            return res.status(400).json({error:"workspaceId is required"});
        }
    res.setHeader("Content-Type","text/event-stream");
    res.setHeader("Cache-Control","no-cache");
    res.setHeader("Connection","keep-alive");
    res.flushHeaders?.();


    writeEvent(res,{event:"connected",data:{ok:true,workspaceId}});

    if (!clients.has(workspaceId)) clients.set(workspaceId,new Set());
    clients.get(workspaceId).add(res);
    const hb=setInterval(()=>{
        try{
            res.write(`:hb\n\n`);
        } catch {
            clearInterval(hb);
        }
    },25_000);
    req.on("close", () => {
    clearInterval(hb);
    const set = clients.get(workspaceId);
    if (set) {
      set.delete(res);
      if (set.size === 0) clients.delete(workspaceId);
    }
  });
});

export default r;

