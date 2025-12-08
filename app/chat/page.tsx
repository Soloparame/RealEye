"use client";

import { useEffect, useState, FormEvent } from "react";
import { useRouter } from "next/navigation";

interface ChatMessage {
  id: string;
  userId: string;
  role: "user" | "assistant";
  text: string;
  createdAt: string;
}

export default function ChatPage() {
  const router = useRouter();
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Load history on mount
  useEffect(() => {
    const token = window.localStorage.getItem("realeye_token");
    if (!token) {
      router.push("/signin");
      return;
    }

    const loadHistory = async () => {
      try {
        const res = await fetch("http://localhost:4000/api/chat", {
          headers: {
            Authorization: `Bearer ${token}`,
          },
        });
        if (res.status === 401) {
          router.push("/signin");
          return;
        }
        const data = await res.json();
        setMessages(data.messages || []);
      } catch (err) {
        console.error(err);
        setError("Failed to load chat history.");
      }
    };

    loadHistory();
  }, [router]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    const trimmed = input.trim();
    if (!trimmed) return;

    const token = window.localStorage.getItem("realeye_token");
    if (!token) {
      router.push("/signin");
      return;
    }

    setLoading(true);
    try {
      const res = await fetch("http://localhost:4000/api/chat", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ message: trimmed }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.message || "Failed to send message");
      }
      const data = await res.json();
      if (data.messages) {
        setMessages((prev) => [...prev, ...data.messages]);
      }
      setInput("");
    } catch (err: any) {
      console.error(err);
      setError(err.message || "Failed to send message.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <section className="flex min-h-[70vh]">
      {/* Sidebar like ChatGPT */}
      <aside className="hidden w-64 flex-shrink-0 flex-col border-r border-gray-800 bg-gray-950/80 p-4 md:flex">
        <button
          type="button"
          onClick={() => setMessages([])}
          className="mb-4 w-full rounded-xl bg-gray-800 px-3 py-2 text-left text-sm text-gray-100 hover:bg-gray-700"
        >
          + New chat
        </button>
        <div className="mb-2 text-xs font-semibold uppercase tracking-wide text-gray-500">
          History
        </div>
        <div className="flex-1 space-y-2 overflow-y-auto text-sm text-gray-400">
          {messages.length === 0 ? (
            <p className="text-xs text-gray-600">
              Your conversations will appear here.
            </p>
          ) : (
            <p className="truncate text-xs text-gray-300">
              Current conversation ({messages.length} messages)
            </p>
          )}
        </div>
      </aside>

      {/* Main chat area */}
      <div className="mx-auto flex w-full max-w-4xl flex-1 flex-col px-4 sm:px-6">
        <div className="py-6 md:py-10">
          <div className="pb-4 text-center md:text-left">
            <h1 className="font-nacelle text-2xl font-semibold md:text-3xl">
              Personal Chat
            </h1>
            <p className="mt-2 text-sm text-indigo-200/65">
              Ask questions about deepfake detection and keep your conversation history.
            </p>
          </div>

          <div className="flex h-[60vh] flex-col rounded-2xl bg-gray-900/80 p-4 shadow-lg">
            <div className="mb-3 flex-1 space-y-3 overflow-y-auto rounded-xl bg-gray-950/70 p-3 text-sm">
              {messages.length === 0 && (
                <p className="text-center text-gray-500">
                  No messages yet. Start the conversation below.
                </p>
              )}
              {messages.map((m) => (
                <div
                  key={m.id}
                  className={`flex ${
                    m.role === "user" ? "justify-end" : "justify-start"
                  }`}
                >
                  <div
                    className={`max-w-[80%] rounded-xl px-3 py-2 text-sm ${
                      m.role === "user"
                        ? "bg-indigo-600 text-white"
                        : "bg-gray-800 text-gray-100"
                    }`}
                  >
                    <p>{m.text}</p>
                    <p className="mt-1 text-[10px] text-gray-300/70">
                      {new Date(m.createdAt).toLocaleTimeString()}
                    </p>
                  </div>
                </div>
              ))}
            </div>

            <form onSubmit={handleSubmit} className="space-y-2 border-t border-gray-800 pt-3">
              {error && (
                <p className="text-sm text-red-400">
                  {error}
                </p>
              )}
              <textarea
                className="form-input h-20 w-full resize-none"
                placeholder="Type your question here..."
                value={input}
                onChange={(e) => setInput(e.target.value)}
              />
              <div className="flex justify-end">
                <button
                  type="submit"
                  className="btn bg-linear-to-t from-indigo-600 to-indigo-500 text-white disabled:opacity-60"
                  disabled={loading}
                >
                  {loading ? "Sending..." : "Send"}
                </button>
              </div>
            </form>
          </div>
        </div>
      </div>
    </section>
  );
}
