"use client";

import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";

interface AnalysisResult {
  label: string;
  confidence: number;
}

export default function UploadPage() {
  const router = useRouter();
  const [file, setFile] = useState<File | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<AnalysisResult | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setResult(null);

    if (!file) {
      setError("Please select a video file first.");
      return;
    }

    const token = window.localStorage.getItem("realeye_token");
    if (!token) {
      router.push("/signin");
      return;
    }

    const formData = new FormData();
    formData.append("video", file);

    setLoading(true);
    try {
      const res = await fetch("http://localhost:4000/api/videos/upload", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
        },
        body: formData,
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.message || "Upload failed");
      }

      if (data.analysis) {
        setResult({ label: data.analysis.label, confidence: data.analysis.confidence });
      }
    } catch (err: any) {
      console.error(err);
      setError(err.message || "Upload failed.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <section>
      <div className="mx-auto max-w-3xl px-4 sm:px-6">
        <div className="py-12 md:py-20">
          <div className="pb-6 text-center">
            <h1 className="font-nacelle text-3xl font-semibold md:text-4xl">
              Deepfake Video Analysis
            </h1>
            <p className="mt-2 text-sm text-indigo-200/65">
              Upload a short video to check if it is likely Real or Fake.
            </p>
          </div>

          <div className="rounded-2xl bg-gray-900/80 p-6 shadow-lg">
            <form onSubmit={handleSubmit} className="space-y-4">
              {error && <p className="text-sm text-red-400">{error}</p>}

              <div>
                <label className="mb-1 block text-sm font-medium text-indigo-200/65">
                  Video file
                </label>
                <input
                  type="file"
                  accept="video/*"
                  className="form-input w-full bg-gray-950/80"
                  onChange={(e) => {
                    const f = e.target.files?.[0] ?? null;
                    setFile(f);
                  }}
                />
                <p className="mt-1 text-xs text-gray-500">
                  Supported: any common video format (MP4, MOV, AVI...). Max ~200MB for now.
                </p>
              </div>

              <button
                type="submit"
                className="btn bg-linear-to-t from-indigo-600 to-indigo-500 text-white disabled:opacity-60"
                disabled={loading}
              >
                {loading ? "Analyzing..." : "Upload & Analyze"}
              </button>
            </form>

            {result && (
              <div className="mt-6 rounded-xl bg-gray-950/70 p-4 text-sm">
                <h2 className="font-semibold text-indigo-200/80">Result</h2>
                <p className="mt-2">
                  Predicted label: <span className="font-semibold capitalize">{result.label}</span>
                </p>
                <p>
                  Confidence: <span className="font-mono">{(result.confidence * 100).toFixed(1)}%</span>
                </p>
                <p className="mt-2 text-xs text-gray-500">
                  This is a demo result from the Node backend. Later you can replace the stubbed logic
                  with your trained Kaggle deepfake detection model.
                </p>
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
