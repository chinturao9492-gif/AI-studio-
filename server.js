const express = require("express");
const multer = require("multer");
const { spawn } = require("child_process");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const app = express();
const PORT = process.env.PORT || 3000;
const API_KEY = process.env.RENDER_API_KEY;

const uploadDir = "/tmp/storysoul_uploads";
const outputDir = "/tmp/storysoul_outputs";

fs.mkdirSync(uploadDir, { recursive: true });
fs.mkdirSync(outputDir, { recursive: true });

app.use("/outputs", express.static(outputDir));

const storage = multer.diskStorage({
  destination: uploadDir,
  filename: (req, file, cb) => {
    cb(null, crypto.randomUUID() + path.extname(file.originalname));
  }
});

const upload = multer({
  storage,
  limits: {
    fileSize: 500 * 1024 * 1024,
    files: 30
  }
});

const jobs = {};

app.get("/", (req, res) => {
  res.json({
    service: "StorySoul FFmpeg Server",
    status: "running"
  });
});

app.get("/health", (req, res) => {
  res.json({ status: "ok" });
});

app.post(
  "/render",
  (req, res, next) => {
    if (API_KEY && req.headers["x-api-key"] !== API_KEY) {
      return res.status(401).json({ error: "Unauthorized" });
    }
    next();
  },
  upload.fields([
    { name: "videos", maxCount: 20 },
    { name: "voice", maxCount: 1 },
    { name: "music", maxCount: 1 }
  ]),
  (req, res) => {
    const videos = req.files.videos || [];
    const voice = req.files.voice?.[0];
    const music = req.files.music?.[0];

    if (videos.length === 0) {
      return res.status(400).json({ error: "Upload at least one video." });
    }

    const id = crypto.randomUUID();
    const output = path.join(outputDir, id + ".mp4");

    const ratio = req.body.aspectRatio === "16:9"
      ? "landscape"
      : "portrait";

    const width = ratio === "landscape" ? 1920 : 1080;
    const height = ratio === "landscape" ? 1080 : 1920;

    const args = [];

    videos.forEach(video => {
      args.push("-i", video.path);
    });

    if (voice) args.push("-i", voice.path);
    if (music) {
      args.push("-stream_loop", "-1", "-i", music.path);
    }

    const filters = [];

    videos.forEach((video, i) => {
      filters.push(
        `[${i}:v]scale=${width}:${height}:force_original_aspect_ratio=decrease,` +
        `pad=${width}:${height}:(ow-iw)/2:(oh-ih)/2,` +
        `setsar=1,fps=30,format=yuv420p[v${i}]`
      );
    });

    const videoInputs = videos.map((v, i) => `[v${i}]`).join("");

    filters.push(
      `${videoInputs}concat=n=${videos.length}:v=1:a=0[outv]`
    );

    let audioMap = [];

    if (voice && music) {
      const voiceIndex = videos.length;
      const musicIndex = videos.length + 1;

      filters.push(
        `[${voiceIndex}:a]volume=1[voice];` +
        `[${musicIndex}:a]volume=0.15[music];` +
        `[voice][music]amix=inputs=2:duration=first[aout]`
      );

      audioMap = ["-map", "[aout]"];
    } else if (voice) {
      audioMap = ["-map", `${videos.length}:a:0`];
    } else if (music) {
      audioMap = ["-map", `${videos.length}:a:0`];
    } else {
      audioMap = ["-an"];
    }

    args.push(
      "-filter_complex", filters.join(";"),
      "-map", "[outv]",
      ...audioMap,
      "-c:v", "libx264",
      "-preset", "veryfast",
      "-crf", "23",
      "-pix_fmt", "yuv420p",
      "-c:a", "aac",
      "-movflags", "+faststart",
      "-y", output
    );

    jobs[id] = { status: "processing" };

    res.json({
      success: true,
      jobId: id,
      status: "processing"
    });

    const ffmpeg = spawn("ffmpeg", args);

    ffmpeg.on("close", code => {
      if (code === 0) {
        jobs[id] = {
          status: "completed",
          videoUrl: `/outputs/${id}.mp4`
        };
      } else {
        jobs[id] = {
          status: "failed",
          error: "FFmpeg rendering failed."
        };
      }

      videos.forEach(v => fs.rmSync(v.path, { force: true }));
      if (voice) fs.rmSync(voice.path, { force: true });
      if (music) fs.rmSync(music.path, { force: true });
    });

    ffmpeg.on("error", error => {
      jobs[id] = {
        status: "failed",
        error: error.message
      };
    });
  }
);

app.get("/status/:id", (req, res) => {
  res.json(jobs[req.params.id] || { status: "not_found" });
});

app.listen(PORT, () => {
  console.log(`StorySoul server running on port ${PORT}`);
});
