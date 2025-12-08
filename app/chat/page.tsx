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
    <section className="relative flex h-[calc(100vh-80px)] overflow-hidden pt-4">
      {/* Background glow for chat */}
      <div className="absolute right-0 top-10 -z-10 h-96 w-96 rounded-full bg-indigo-500/10 blur-[120px]"></div>

      {/* Sidebar like ChatGPT */}
      <aside className="hidden w-72 flex-shrink-0 flex-col border-r border-white/5 bg-gray-900/40 backdrop-blur-md p-4 md:flex">
        <button
          type="button"
          onClick={() => setMessages([])}
          className="group mb-6 flex w-full items-center gap-2 rounded-xl bg-indigo-600 px-4 py-3 text-left text-sm font-medium text-white shadow-lg shadow-indigo-500/20 transition-all hover:bg-indigo-500"
        >
          <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
          </svg>
          New Chat
        </button>

        <div className="mb-3 px-2 text-xs font-semibold uppercase tracking-wider text-gray-500">
          Recent History
        </div>

        <div className="flex-1 space-y-2 overflow-y-auto pr-2 custom-scrollbar">
          {messages.length === 0 ? (
            <div className="rounded-lg border border-dashed border-white/5 p-4 text-center">
              <p className="text-xs text-gray-500">No recent conversations.</p>
            </div>
          ) : (
            <div className="group flex cursor-pointer items-center gap-3 rounded-lg bg-white/5 p-3 transition-colors hover:bg-white/10">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-indigo-500/20 text-indigo-400">
                <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 10h.01M12 10h.01M16 10h.01M9 16H5a2 2 0 01-2-2V6a2 2 0 012-2h14a2 2 0 012 2v8a2 2 0 01-2 2h-5l-5 5v-5z" />
                </svg>
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm text-gray-300">Analysis Discussion</p>
                <p className="text-[10px] text-gray-500">{messages.length} messages</p>
              </div>
            </div>
          )}
        </div>

        <div className="mt-4 border-t border-white/5 pt-4">
          <div className="flex items-center gap-3 rounded-xl bg-gray-950/50 p-3">
            <div className="h-8 w-8 rounded-full bg-gradient-to-tr from-indigo-500 to-purple-500"></div>
            <div className="text-xs">
              <p className="font-medium text-white">Pro Plan</p>
              <p className="text-gray-500">Active</p>
            </div>
          </div>
        </div>
      </aside>

      {/* Main chat area */}
      <div className="relative mx-auto flex w-full max-w-5xl flex-1 flex-col px-4 sm:px-6">
        <div className="py-6 flex-1 flex flex-col">
          {/* Header */}
          <div className="mb-6 flex items-center justify-between border-b border-white/5 pb-4">
            <div>
              <h1 className="font-nacelle text-2xl font-semibold text-white">
                Deepfake Detective AI
              </h1>
              <p className="text-sm text-gray-400">Powered by advanced computer vision models</p>
            </div>
          </div>

          <div className="flex flex-1 flex-col overflow-hidden rounded-3xl border border-white/5 bg-gray-900/40 backdrop-blur-sm shadow-2xl">
            {/* Messages Area */}
            <div className="flex-1 space-y-6 overflow-y-auto p-6 scroll-smooth">
              {messages.length === 0 && (
                <div className="flex h-full flex-col items-center justify-center text-center opacity-60">
                  <div className="mb-4 flex h-20 w-20 items-center justify-center rounded-3xl bg-indigo-500/10 text-indigo-400">
                    <svg className="h-10 w-10" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M19.428 15.428a2 2 0 00-1.022-.547l-2.384-.477a6 6 0 00-3.86.517l-.318.158a6 6 0 01-3.86.517L6.05 15.21a2 2 0 00-1.806.547M8 4h8l-1 1v5.172a2 2 0 00.586 1.414l5 5c1.26 1.26.367 3.414-1.415 3.414H4.828c-1.782 0-2.674-2.154-1.414-3.414l5-5A2 2 0 009 10.172V5L8 4z" />
                    </svg>
                  </div>
                  <h3 className="text-xl font-medium text-white">How can I help you detect deepfakes?</h3>
                  <p className="mt-2 max-w-md text-sm text-gray-400">
                    Ask about artifacts, upload guidance, or technical details about the detection architecture.
                  </p>
                </div>
              )}
              {messages.map((m) => (
                <div
                  key={m.id}
                  className={`flex ${m.role === "user" ? "justify-end" : "justify-start"
                    }`}
                >
                  <div className={`flex max-w-[80%] gap-3 ${m.role === "user" ? "flex-row-reverse" : "flex-row"}`}>
                    <div className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${m.role === "user" ? "bg-indigo-600" : "bg-gray-700"}`}>
                      {m.role === "user" ? (
                        <svg className="h-4 w-4 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
                        </svg>
                      ) : (
                        <svg className="h-4 w-4 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 10V3L4 14h7v7l9-11h-7z" />
                        </svg>
                      )}
                    </div>

                    <div
                      className={`rounded-2xl px-5 py-3 text-sm shadow-md transition-all hover:shadow-lg ${m.role === "user"
                          ? "bg-gradient-to-br from-indigo-600 to-violet-600 text-white rounded-br-none"
                          : "bg-gray-800 text-gray-100 rounded-bl-none border border-white/5"
                        }`}
                    >
                      <p className="leading-relaxed">{m.text}</p>
                      <p className={`mt-1 text-[10px] ${m.role === "user" ? "text-indigo-200" : "text-gray-500"}`}>
                        {new Date(m.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                      </p>
                    </div>
                  </div>
                </div>
              ))}
            </div>

            {/* Input Area */}
            <div className="border-t border-white/5 bg-gray-900/60 p-4 backdrop-blur-lg">
              <form onSubmit={handleSubmit} className="relative flex items-end gap-2 text-sm">
                <div className="relative flex-1">
                  <textarea
                    className="form-input min-h-[50px] w-full resize-none rounded-xl border border-white/10 bg-gray-950/50 py-3 pr-12 pl-4 text-gray-200 placeholder:text-gray-600 focus:border-indigo-500/50 focus:bg-gray-950/80 focus:ring-0"
                    placeholder="Ask about your video analysis..."
                    value={input}
                    onChange={(e) => setInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && !e.shiftKey) {
                        e.preventDefault();
                        handleSubmit(e);
                      }
                    }}
                    rows={1}
                  />
                </div>
                <button
                  type="submit"
                  className="flex h-[46px] w-[46px] items-center justify-center rounded-xl bg-indigo-600 text-white shadow-lg shadow-indigo-500/20 transition-all hover:bg-indigo-500 disabled:opacity-50 disabled:hover:bg-indigo-600"
                  disabled={loading || !input.trim()}
                >
                  {loading ? (
                    <svg className="h-5 w-5 animate-spin" viewBox="0 0 24 24">
                      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" fill="none"></circle>
                      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                    </svg>
                  ) : (
                    <svg className="h-5 w-5 translate-x-0.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 19l9 2-9-18-9 18 9-2zm0 0v-8" />
                    </svg>
                  )}
                </button>
              </form>
              <div className="mt-2 text-center text-[10px] text-gray-600">
                RealEye AI can make mistakes. Verify important information.
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
