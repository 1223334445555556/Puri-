"use client";

import { FormEvent, KeyboardEvent, useEffect, useMemo, useRef, useState } from "react";
import { renderMarkdown } from "@/lib/markdown";

type ChatMessage = {
  id: string;
  role: "user" | "assistant";
  content: string;
  imageUrl?: string;
  error?: boolean;
};

const STORAGE_KEY = "puri-ai-session";

const STARTERS = [
  {
    label: "रबी फसल, 3 एकड़",
    text: "उत्तर प्रदेश में 3 एकड़ जमीन पर रबी की कौन सी फसल लगाऊँ और कितना बीज चाहिए?",
  },
  {
    label: "Wheat storage tips",
    text: "How can a small farmer in Uttar Pradesh store wheat after harvest to reduce losses?",
  },
  {
    label: "Image: wheat field",
    text: "/image a golden wheat field in rural Uttar Pradesh at sunrise, warm light, realistic photo",
  },
];

function newId() {
  return `${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function loadSession(): ChatMessage[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as ChatMessage[];
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item) =>
        item &&
        (item.role === "user" || item.role === "assistant") &&
        typeof item.content === "string",
    );
  } catch {
    return [];
  }
}

function imageCommand(text: string): string | null {
  const match = text.trim().match(/^\/image(?:\s+([\s\S]+))?$/i);
  if (!match) return null;
  return (match[1] ?? "").trim();
}

async function readError(response: Response): Promise<string> {
  try {
    const payload = (await response.json()) as { error?: unknown };
    if (typeof payload.error === "string" && payload.error.trim()) {
      return payload.error.trim();
    }
  } catch {
    // Fall through to status text.
  }
  return `Request failed with HTTP ${response.status}${response.statusText ? ` (${response.statusText})` : ""}.`;
}

export default function ChatApp() {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState<"chat" | "image" | null>(null);
  const [hydrated, setHydrated] = useState(false);
  const listRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    setMessages(loadSession());
    setHydrated(true);
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    try {
      sessionStorage.setItem(STORAGE_KEY, JSON.stringify(messages));
    } catch {
      // Ignore quota errors; the in-memory session still works.
    }
  }, [messages, hydrated]);

  useEffect(() => {
    const node = listRef.current;
    if (!node) return;
    node.scrollTop = node.scrollHeight;
  }, [messages, busy]);

  const canSend = draft.trim().length > 0 && !busy;

  const historyForApi = useMemo(
    () =>
      messages
        .filter(
          (message) =>
            !message.error &&
            !message.imageUrl &&
            imageCommand(message.content) === null,
        )
        .map((message) => ({ role: message.role, content: message.content })),
    [messages],
  );

  async function sendChat(text: string) {
    const userMessage: ChatMessage = { id: newId(), role: "user", content: text };
    setMessages((current) => [...current, userMessage]);
    setBusy("chat");
    try {
      const response = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json; charset=utf-8" },
        body: JSON.stringify({
          messages: [...historyForApi, { role: "user", content: text }],
        }),
      });
      if (!response.ok) {
        throw new Error(await readError(response));
      }
      const payload = (await response.json()) as { text?: unknown };
      const reply = typeof payload.text === "string" ? payload.text.trim() : "";
      if (!reply) {
        throw new Error("The server returned an empty AI reply.");
      }
      setMessages((current) => [
        ...current,
        { id: newId(), role: "assistant", content: reply },
      ]);
    } catch (error) {
      const message = error instanceof Error ? error.message : "The chat request failed.";
      setMessages((current) => [
        ...current,
        { id: newId(), role: "assistant", content: message, error: true },
      ]);
    } finally {
      setBusy(null);
      inputRef.current?.focus();
    }
  }

  async function sendImage(prompt: string) {
    const userMessage: ChatMessage = {
      id: newId(),
      role: "user",
      content: `/image ${prompt}`,
    };
    setMessages((current) => [...current, userMessage]);
    setBusy("image");
    try {
      const response = await fetch("/api/image", {
        method: "POST",
        headers: { "Content-Type": "application/json; charset=utf-8" },
        body: JSON.stringify({ prompt }),
      });
      if (!response.ok) {
        throw new Error(await readError(response));
      }
      const payload = (await response.json()) as {
        mimeType?: unknown;
        data?: unknown;
        caption?: unknown;
      };
      const imageData = typeof payload.data === "string" ? payload.data : "";
      if (!imageData) {
        throw new Error("The server returned no image data.");
      }
      const mimeType =
        typeof payload.mimeType === "string" && payload.mimeType.startsWith("image/")
          ? payload.mimeType
          : "image/png";
      const caption =
        typeof payload.caption === "string" && payload.caption.trim()
          ? payload.caption.trim()
          : "Here is the image I generated.";
      setMessages((current) => [
        ...current,
        {
          id: newId(),
          role: "assistant",
          content: caption,
          imageUrl: `data:${mimeType};base64,${imageData}`,
        },
      ]);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Image generation failed.";
      setMessages((current) => [
        ...current,
        { id: newId(), role: "assistant", content: message, error: true },
      ]);
    } finally {
      setBusy(null);
      inputRef.current?.focus();
    }
  }

  async function submitText(raw: string) {
    const text = raw.trim();
    if (!text || busy) return;
    setDraft("");
    const prompt = imageCommand(text);
    if (prompt !== null) {
      if (!prompt) {
        setMessages((current) => [
          ...current,
          {
            id: newId(),
            role: "assistant",
            content: "Add a description after /image, for example: /image गेहूँ का खेत सुबह की धूप में",
            error: true,
          },
        ]);
        return;
      }
      await sendImage(prompt);
      return;
    }
    await sendChat(text);
  }

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    void submitText(draft);
  }

  function onKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      void submitText(draft);
    }
  }

  function onImageButton() {
    const text = draft.trim();
    if (!text) {
      inputRef.current?.focus();
      setMessages((current) => [
        ...current,
        {
          id: newId(),
          role: "assistant",
          content: "Type an image description first, or use /image followed by the scene you want.",
          error: true,
        },
      ]);
      return;
    }
    const prompt = imageCommand(text) ?? text;
    setDraft("");
    void sendImage(prompt);
  }

  function resetChat() {
    setMessages([]);
    setDraft("");
    sessionStorage.removeItem(STORAGE_KEY);
    inputRef.current?.focus();
  }

  return (
    <div className="shell">
      <header className="topbar">
        <div className="brand">
          <span className="mark" aria-hidden="true">
            पा
          </span>
          <div>
            <h1>PURI AI</h1>
            <p>हिंदी · English · Hinglish</p>
          </div>
        </div>
        <button type="button" className="ghost" onClick={resetChat} disabled={!!busy}>
          नई बात
        </button>
      </header>

      <div className="thread" ref={listRef}>
        {messages.length === 0 ? (
          <section className="welcome">
            <p className="eyebrow">नमस्ते</p>
            <h2>Ask in Hindi, English, or Hinglish.</h2>
            <p>
              खेती, पढ़ाई या रोज़मर्रा का सवाल लिखें। जवाब उसी भाषा में आएगा। तस्वीर के लिए{" "}
              <code>/image</code> लिखें या नीचे वाला बटन दबाएँ।
            </p>
            <div className="starters">
              {STARTERS.map((starter) => (
                <button
                  key={starter.label}
                  type="button"
                  className="chip"
                  disabled={!!busy}
                  onClick={() => void submitText(starter.text)}
                >
                  <strong>{starter.label}</strong>
                  <span>{starter.text}</span>
                </button>
              ))}
            </div>
          </section>
        ) : (
          <ol className="messages">
            {messages.map((message) => (
              <li
                key={message.id}
                className={`bubble ${message.role}${message.error ? " error" : ""}`}
              >
                {message.role === "assistant" && !message.error ? (
                  <div
                    className="markdown"
                    dangerouslySetInnerHTML={{ __html: renderMarkdown(message.content) }}
                  />
                ) : (
                  <p>{message.content}</p>
                )}
                {message.imageUrl ? (
                  // Generated images are data URLs from our own API.
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={message.imageUrl} alt="Generated by PURI AI" />
                ) : null}
              </li>
            ))}
          </ol>
        )}

        {busy ? (
          <div className="typing" role="status" aria-live="polite">
            <span className="dots" aria-hidden="true">
              <i />
              <i />
              <i />
            </span>
            {busy === "image" ? "तस्वीर बन रही है…" : "PURI AI लिख रहा है…"}
          </div>
        ) : null}
      </div>

      <form className="composer" onSubmit={onSubmit}>
        <button
          type="button"
          className="icon-btn"
          onClick={onImageButton}
          disabled={!!busy}
          aria-label="Generate image"
          title="Generate image"
        >
          <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
            <rect x="3" y="5" width="18" height="14" rx="3" fill="none" stroke="currentColor" strokeWidth="1.8" />
            <circle cx="9" cy="10" r="1.6" fill="currentColor" />
            <path d="M5.5 16.5 10 12l3 3 2.2-2.2 3.3 3.7" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
          </svg>
        </button>
        <textarea
          ref={inputRef}
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={onKeyDown}
          placeholder="यहाँ लिखें…"
          rows={1}
          maxLength={4000}
          disabled={!!busy}
          aria-label="Message"
        />
        <button type="submit" className="send" disabled={!canSend} aria-label="Send">
          भेजें
        </button>
      </form>

      <footer className="foot">Built by Kushal Puri, 17, from rural UP</footer>
    </div>
  );
}
