import express from "express";
import cors from "cors";
import morgan from "morgan";
import dotenv from "dotenv";
import rateLimit from "express-rate-limit";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { port } from "effect/Config";




dotenv.config();

const app=express();
const __dirname=path.dirname(fileURLToPath(import.meta.url));

// middlewares

app.use(cors());
app.use(express.json({limit:"1mb"}));
app.use(morgan("dev"));
app.use(rateLimit({windowMs:60_000,max:120}));
app.use("/uploads",express.static(path.resolve(__dirname,"..",process.env.UPLOAD_DIR||"uploads")));

//rute

app.use("/api/v1/auth",authRoles);
app.use("/api/v1",workspaceRoutes);
app.use("/api/v1", taskRoutes(broadcast));
app.use("/api/v1", commentRoutes(broadcast));
app.use("/api/v1", analyticsRoutes);
app.use("/api/v1", uploadRoutes);

//endpoint live update
app.use("/api/v1/realtime",sseRoutes);

// error handle

app.use((err,req,res,next)=>{
    console.error(err);
    res.status(err.status||500).json({error:err.message||"Internal server error"});
});

// start server

const PORT=process.env.PORT||4000;
app.listen(port,()=>{
    console.log(`dam pedale ${PORT}`);
});
