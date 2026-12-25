import { useEffect, useState } from "react";
import "./App.css";

function renderInline(text) {
  const tokens = text.split(
    /(\[[^\]]+\]\(https?:\/\/[^)\s]+\)|\*\*[^*]+\*\*|__[^_]+__|`[^`]+`|\*[^*\n]+\*|_[^_\n]+_)/g,
  );

  return tokens.map((token, index) => {
    if (token.startsWith("[") && token.includes("](")) {
      const link = token.match(/^\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)$/);
      if (link) {
        return (
          <a key={index} href={link[2]} target="_blank" rel="noreferrer">
            {link[1]}
          </a>
        );
      }
    }

    if (
      (token.startsWith("**") && token.endsWith("**")) ||
      (token.startsWith("__") && token.endsWith("__"))
    ) {
      return <strong key={index}>{token.slice(2, -2)}</strong>;
    }

    if (token.startsWith("`") && token.endsWith("`")) {
      return <code key={index}>{token.slice(1, -1)}</code>;
    }

    if (
      (token.startsWith("*") && token.endsWith("*")) ||
      (token.startsWith("_") && token.endsWith("_"))
    ) {
      return <em key={index}>{token.slice(1, -1)}</em>;
    }

    return token;
  });
}

function MarkdownMessage({ text }) {
  const lines = text.split(/\r?\n/);
  const blocks = [];
  let index = 0;

  const getListItem = (line) => {
    const unordered = line.match(/^\s*[-*+]\s+(.+)/);
    const ordered = line.match(/^\s*\d+[.)]\s+(.+)/);
    if (unordered) return { type: "ul", text: unordered[1] };
    if (ordered) return { type: "ol", text: ordered[1] };
    return null;
  };

  while (index < lines.length) {
    const line = lines[index].trim();

    if (!line) {
      index += 1;
      continue;
    }

    const heading = line.match(/^(#{1,3})\s+(.+)/);
    if (heading) {
      const Heading = `h${heading[1].length}`;
      blocks.push(
        <Heading key={index}>{renderInline(heading[2])}</Heading>,
      );
      index += 1;
      continue;
    }

    const listItem = getListItem(line);
    if (listItem) {
      const items = [];
      const listType = listItem.type;

      while (index < lines.length) {
        const item = getListItem(lines[index]);
        if (!item || item.type !== listType) break;
        items.push(<li key={index}>{renderInline(item.text)}</li>);
        index += 1;
      }

      const List = listType;
      blocks.push(<List key={`list-${index}`}>{items}</List>);
      continue;
    }

    if (/^(---+|\*\*\*+|___+)$/.test(line)) {
      blocks.push(<hr key={index} />);
      index += 1;
      continue;
    }

    if (line.startsWith(">")) {
      const quote = [];
      while (index < lines.length && lines[index].trim().startsWith(">")) {
        quote.push(lines[index].trim().replace(/^>\s?/, ""));
        index += 1;
      }
      blocks.push(
        <blockquote key={`quote-${index}`}>
          {quote.map((quoteLine, quoteIndex) => (
            <span key={quoteIndex}>
              {quoteIndex > 0 && <br />}
              {renderInline(quoteLine)}
            </span>
          ))}
        </blockquote>,
      );
      continue;
    }

    const paragraph = [line];
    index += 1;
    while (
      index < lines.length &&
      lines[index].trim() &&
      !/^(#{1,3})\s+/.test(lines[index].trim()) &&
      !getListItem(lines[index]) &&
      !lines[index].trim().startsWith(">") &&
      !/^(---+|\*\*\*+|___+)$/.test(lines[index].trim())
    ) {
      paragraph.push(lines[index].trim());
      index += 1;
    }
    blocks.push(
      <p key={`paragraph-${index}`}>
        {paragraph.map((paragraphLine, paragraphIndex) => (
          <span key={paragraphIndex}>
            {paragraphIndex > 0 && <br />}
            {renderInline(paragraphLine)}
          </span>
        ))}
      </p>,
    );
  }

  return <div className="markdown-message">{blocks}</div>;
}

function App() {
  const [message, setMessage] = useState("");
  const [chats, setChats] = useState([]);
  const [loading, setLoading] = useState(false);
  const [loadingHistory, setLoadingHistory] = useState(true);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [hasMoreHistory, setHasMoreHistory] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let isMounted = true;

    async function loadChats() {
      try {
        const response = await fetch(
          "http://localhost:5000/api/chat/history",
        );
        const data = await response.json();

        if (!response.ok) {
          throw new Error(data.error || "Unable to load chat history.");
        }
        if (!Array.isArray(data.chats)) {
          throw new Error("The server returned invalid chat history.");
        }

        if (isMounted) setChats(data.chats);
        if (isMounted) setHasMoreHistory(data.hasMore === true);
      } catch (loadError) {
        if (isMounted) {
          setError(loadError.message || "Unable to load chat history.");
        }
      } finally {
        if (isMounted) setLoadingHistory(false);
      }
    }

    loadChats();
    return () => {
      isMounted = false;
    };
  }, []);

  async function loadOlderChats() {
    if (loadingOlder || chats.length === 0 || !chats[0].id) return;

    setError("");
    setLoadingOlder(true);
    try {
      const cursor = encodeURIComponent(chats[0].id);
      const response = await fetch(
        `http://localhost:5000/api/chat/history?before=${cursor}`,
      );
      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || "Unable to load older messages.");
      }
      if (!Array.isArray(data.chats)) {
        throw new Error("The server returned invalid chat history.");
      }

      setChats((prev) => [...data.chats, ...prev]);
      setHasMoreHistory(data.hasMore === true);
    } catch (historyError) {
      setError(historyError.message || "Unable to load older messages.");
    } finally {
      setLoadingOlder(false);
    }
  }

  async function clearChats() {
    setError("");
    setClearing(true);

    try {
      const response = await fetch("http://localhost:5000/api/chat/history", {
        method: "DELETE",
      });
      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || "Unable to clear chat history.");
      }

      setChats([]);
      setHasMoreHistory(false);
    } catch (clearError) {
      setError(clearError.message || "Unable to clear chat history.");
    } finally {
      setClearing(false);
    }
  }

  async function sendMessage(e) {
    e.preventDefault();

    const text = message.trim();

    if (!text || loading || loadingHistory || loadingOlder || clearing) return;

    setError("");
    setMessage("");
    setLoading(true);

    try {
      const response = await fetch("http://localhost:5000/api/chat", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ message: text }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || "Request failed.");
      }

      setChats((prev) => [...prev, ...data.chats]);
    } catch (error) {
      setError(error.message || "Something went wrong.");
      setMessage(text);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="app">
      <div className="chat-container">
        <header>
          <div className="header-content">
            <div className="header-title">
              <h1>My AI Chatbot</h1>
              <p>Your personal AI assistant</p>
            </div>
            <button
              className="clear-button"
              type="button"
              onClick={clearChats}
              disabled={
                chats.length === 0 ||
                loading ||
                loadingHistory ||
                loadingOlder ||
                clearing
              }
            >
              {clearing ? "Clearing..." : "Clear chat"}
            </button>
          </div>
        </header>

        <main className="chat-box">
          {error && (
            <div className="error-message" role="alert">
              {error}
            </div>
          )}

          {loadingHistory && (
            <div className="history-loading">Loading saved chat...</div>
          )}

          {hasMoreHistory && (
            <button
              className="load-older-button"
              type="button"
              onClick={loadOlderChats}
              disabled={loadingOlder || loading || clearing}
            >
              {loadingOlder ? "Loading older messages..." : "Load older messages"}
            </button>
          )}

          {chats.length === 0 && (
            <div className="welcome">
              <h2>Hello! 👋</h2>
              <p>Ask me anything to get started.</p>
            </div>
          )}

          {chats.map((chat, index) => (
            <div
              key={chat.id || `${chat.role}-${index}-${chat.text}`}
              className={`message ${chat.role}`}
            >
              <strong>{chat.role === "user" ? "You" : "AI"}</strong>

              {chat.role === "bot" ? (
                <MarkdownMessage text={chat.text} />
              ) : (
                <p>{chat.text}</p>
              )}
            </div>
          ))}

          {loading && (
            <div className="message bot">
              <strong>AI</strong>
              <p>Thinking...</p>
            </div>
          )}
        </main>

        <form onSubmit={sendMessage}>
          <input
            type="text"
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            placeholder="Ask your question..."
            disabled={loading || loadingHistory || loadingOlder || clearing}
          />

          <button
            type="submit"
            disabled={
              loading ||
              loadingHistory ||
              loadingOlder ||
              clearing ||
              !message.trim()
            }
          >
            Send
          </button>
        </form>
      </div>
    </div>
  );
}

export default App;
