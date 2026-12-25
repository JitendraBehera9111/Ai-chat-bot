# My AI Chatbot

A ChatGPT-style chatbot built with:

- **React (Vite)** — chat interface
- **Node.js + Express** — backend API
- **MongoDB** — persistent chat history
- **OpenCode CLI + OpenRouter** — AI responses using a free OpenRouter model

The backend invokes the locally installed OpenCode CLI, which uses your OpenRouter login; provider credentials are not sent from the browser or stored in this project.

## Project structure

```
my-ai-chatbot/
├── frontend/               # React (Vite) app
│   └── src/
│       ├── App.jsx
│       ├── App.css
│       └── main.jsx
└── backend/                # Express server
    ├── server.js
    ├── .env                # runtime settings and MongoDB URI (NOT committed)
    ├── .env.example        # configuration template
    └── package.json
```

## Setup

### 1. Connect OpenRouter in OpenCode

Run `opencode auth login` in a terminal and select **OpenRouter**. The OpenCode CLI must be available on the backend's `PATH`. OpenRouter free models may have rate limits or availability changes; this project defaults to `openrouter/nvidia/nemotron-3.5-lightning:free`.

If the backend reports `getaddrinfo ENOTFOUND openrouter.ai`, the machine running the backend cannot resolve OpenRouter's hostname. Check its internet connection and DNS settings, and whether a VPN, firewall, or proxy is blocking access. This is a network-resolution failure, not an authentication or model-selection error.

### 2. Configure the backend

Add these settings to `backend/.env` (create the file from `backend/.env.example` if it does not exist), then set your MongoDB connection URI:

```
OPENCODE_COMMAND=opencode
OPENCODE_MODEL=openrouter/nvidia/nemotron-3.5-lightning:free
MONGODB_URI=mongodb+srv://<username>:<password>@<cluster-url>/?retryWrites=true&w=majority
MONGODB_DB_NAME=my_ai_chatbot
PORT=5000
```

The MongoDB URI can come from MongoDB Atlas or a local MongoDB server, for example `mongodb://127.0.0.1:27017`. Replace the example URI placeholders with your actual connection details. The backend will not start until it can connect to MongoDB.

> Never commit `.env` or expose the database URI in the frontend.

### 3. Install dependencies

```bash
# Backend
cd backend
npm install

# Frontend
cd ../frontend
npm install
```

## Run (two terminals)

**Terminal 1 — backend**

```bash
cd backend
npm run dev        # or: npm start
# -> Backend running on http://localhost:5000
```

**Terminal 2 — frontend**

```bash
cd frontend
npm run dev
# -> open http://localhost:5173
```

Open the Vite URL, type a message, and the backend will call OpenCode with your OpenRouter provider and save the conversation in MongoDB. Chat history is loaded from MongoDB when the app starts, and **Clear chat** deletes the saved history.

## API

`POST /api/chat`

Request body:

```json
{ "message": "Hello!" }
```

Response:

```json
{ "reply": "Hi! How can I help?" }
```

`GET /api/chat/history` loads the latest 50 saved messages. Use `?before=<message-id>` to load an older page; the response includes `hasMore` and message IDs for pagination. `DELETE /api/chat/history` clears all saved messages.

## Notes

- The default model is `openrouter/nvidia/nemotron-3.5-lightning:free`. Set `OPENCODE_MODEL` to another model ID available in your OpenCode CLI if desired.
- CORS is restricted to `http://localhost:5173` in `backend/server.js` — update it if you change the frontend port or deploy.
