import express from "express";
import cors from "cors";
import morgan from "morgan";
import dotenv from "dotenv";
import rateLimit from "express-rate-limit";
import path from "node:path";
import { fileURLToPath } from "node:url";


import authRoutes from "./routes/auth.js";
import workspaceRoutes from "./routes/workspaces.js";
import taskRoutes from "./routes/tasks.js";
import commentRoutes from "./routes/comments.js";
import uploadRoutes from "./routes/uploads.js";
import sseRoutes, { broadcast } from "./sse.js";


dotenv.config();


const app = express();
const __dirname = path.dirname(fileURLToPath(import.meta.url));


app.use(cors());
app.use(express.json({ limit: "1mb" }));
app.use(morgan("dev"));
app.use(
  rateLimit({
    windowMs: 60_000,
    max: 120,
    standardHeaders: true,
    legacyHeaders: false,
  })
);


const uploadDir = process.env.UPLOAD_DIR || "uploads";
app.use(
  "/uploads",
  express.static(path.resolve(__dirname, "..", uploadDir), {
    fallthrough: true,
    index: false,
    maxAge: "1h",
  })
);


const API_PREFIX = "/api/v1";


app.use(`${API_PREFIX}/auth`, authRoutes);
app.use(API_PREFIX, workspaceRoutes);
app.use(API_PREFIX, taskRoutes(broadcast));
app.use(API_PREFIX, commentRoutes(broadcast));
app.use(API_PREFIX, uploadRoutes);


app.use(`${API_PREFIX}/realtime`, sseRoutes);


app.use((req, res, next) => {
  if (req.path.startsWith(API_PREFIX)) {
    return res.status(404).json({
      error: { code: "NOT_FOUND", message: "Route not found" },
    });
  }
  next();
});


app.use((err, _req, res, _next) => {
  console.error(err);
  return res.status(err.status || 500).json({
    error: { code: err.code || "INTERNAL", message: err.message || "Server error" },
  });
});

//start
const PORT = process.env.PORT || 4000;
app.listen(PORT, () => {
  console.log(`dam pedale pe  http://localhost:${PORT}`);
  console.log(`static upload la/uploads`);
  console.log(`API prefix: ${API_PREFIX}`);
});
