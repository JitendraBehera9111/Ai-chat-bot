const express = require("express");
const cors = require("cors");
require("dotenv").config();
const { spawn } = require("node:child_process");
// hello
const { MongoClient, ObjectId } = require("mongodb");

const app = express();
const HISTORY_PAGE_SIZE = 50;
const OPENCODE_COMMAND = process.env.OPENCODE_COMMAND || "opencode";
const OPENCODE_MODEL =
  process.env.OPENCODE_MODEL ||
  "openrouter/nvidia/nemotron-3.5-lightning:free";
const PROJECT_ROOT = require("node:path").resolve(__dirname, "..");
const OPENCODE_TIMEOUT_MS = 120_000;

app.use(cors({ origin: "http://localhost:5173" }));
app.use(express.json());

let chatMessages;

function runOpenCode(message) {
  return new Promise((resolve, reject) => {
    const child = spawn(
      OPENCODE_COMMAND,
      [
        "run",
        "--standalone",
        "--model",
        OPENCODE_MODEL,
        "--agent",
        "chatbot",
        "--format",
        "default",
        message,
      ],
      {
        cwd: PROJECT_ROOT,
        stdio: ["ignore", "pipe", "pipe"],
        windowsHide: true,
      },
    );
    let stdout = "";
    let stderr = "";
    let settled = false;

    child.stdout.setEncoding("utf8");
    child.stderr.setEncoding("utf8");
    child.stdout.on("data", (chunk) => {
      stdout += chunk;
    });
    child.stderr.on("data", (chunk) => {
      stderr += chunk;
    });

    const timeout = setTimeout(() => {
      if (settled) return;
      settled = true;
      child.kill();
      const error = new Error("OpenCode request timed out.");
      error.code = "ETIMEDOUT";
      error.stderr = stderr;
      reject(error);
    }, OPENCODE_TIMEOUT_MS);

    child.once("error", (error) => {
      if (settled) return;
      settled = true;
      clearTimeout(timeout);
      reject(error);
    });

    child.once("exit", (code, signal) => {
      if (settled) return;
      settled = true;
      clearTimeout(timeout);
      child.stdout.destroy();
      child.stderr.destroy();

      if (code !== 0) {
        const error = new Error(stderr.trim() || `OpenCode exited with code ${code ?? signal}.`);
        error.stderr = stderr;
        reject(error);
        return;
      }

      resolve(stdout.trim());
    });
  });
}

app.get("/api/chat/history", async (req, res) => {
  try {
    const { before } = req.query;
    if (before !== undefined && (typeof before !== "string" || !ObjectId.isValid(before))) {
      return res.status(400).json({ error: "Invalid history cursor." });
    }

    const filter = before ? { _id: { $lt: new ObjectId(before) } } : {};
    const documents = await chatMessages
      .find(filter, { projection: { role: 1, text: 1 } })
      .sort({ _id: -1 })
      .limit(HISTORY_PAGE_SIZE + 1)
      .toArray();
    const hasMore = documents.length > HISTORY_PAGE_SIZE;
    const page = documents.slice(0, HISTORY_PAGE_SIZE).reverse();

    res.json({
      chats: page.map(({ _id, role, text }) => ({
        id: _id.toString(),
        role,
        text,
      })),
      hasMore,
    });
  } catch (error) {
    console.error("Chat history error:", error.message);
    res.status(500).json({ error: "Unable to load chat history." });
  }
});

app.post("/api/chat", async (req, res) => {
  try {
    const { message } = req.body;

    if (typeof message !== "string" || !message.trim()) {
      return res.status(400).json({
        error: "Please enter a message.",
      });
    }

    const reply = await runOpenCode(message.trim());
    if (!reply) {
      throw new Error("OpenCode CLI returned an empty response.");
    }

    const createdAt = new Date();

    const messages = [
      { role: "user", text: message.trim(), createdAt },
      { role: "bot", text: reply, createdAt },
    ];
    const { insertedIds } = await chatMessages.insertMany(messages);

    res.json({
      reply,
      chats: messages.map((chat, index) => ({
        id: insertedIds[index].toString(),
        role: chat.role,
        text: chat.text,
      })),
    });
  } catch (error) {
    const cliError = [error.stderr, error.message].filter(Boolean).join("\n");
    console.error("OpenCode CLI error:", cliError);

    if (error.code === "ENOENT") {
      return res.status(503).json({
        error: "OpenCode CLI was not found. Install OpenCode or set OPENCODE_COMMAND in backend/.env.",
      });
    }

    if (/getaddrinfo\s+ENOTFOUND\s+openrouter\.ai/i.test(cliError)) {
      return res.status(502).json({
        error:
          "The backend could not resolve openrouter.ai. Check the backend machine's internet connection, DNS, VPN, firewall, or proxy, then try again.",
      });
    }

    if (error.code === "ETIMEDOUT") {
      return res.status(504).json({
        error: "OpenCode took too long to respond. Please try again.",
      });
    }

    if (
      /not authenticated|no provider|no credentials|authentication required|login|free tier can only be used from within opencode/i.test(
        cliError,
      )
    ) {
      return res.status(503).json({
        error:
          "OpenCode is not authenticated with OpenRouter. Run `opencode auth login`, select OpenRouter, then retry.",
      });
    }

    res.status(500).json({
      error: "OpenCode could not generate a response. Check the backend terminal for details.",
    });
  }
});

app.delete("/api/chat/history", async (req, res) => {
  try {
    await chatMessages.deleteMany({});
    res.json({ message: "Chat history cleared." });
  } catch (error) {
    console.error("Clear chat history error:", error.message);
    res.status(500).json({ error: "Unable to clear chat history." });
  }
});

const PORT = process.env.PORT || 5000;

async function startServer() {
  if (!process.env.MONGODB_URI) {
    throw new Error("MONGODB_URI is required to start the backend.");
  }

  const client = new MongoClient(process.env.MONGODB_URI);
  try {
    await client.connect();
    const database = client.db(process.env.MONGODB_DB_NAME || "my_ai_chatbot");
    chatMessages = database.collection("chat_messages");
  } catch (error) {
    await client.close();
    throw error;
  }

  app.listen(PORT, () => {
    console.log(`Backend running on http://localhost:${PORT}`);
  });
}

startServer().catch((error) => {
  console.error("Backend startup error:", error.message);
  process.exitCode = 1;
});
