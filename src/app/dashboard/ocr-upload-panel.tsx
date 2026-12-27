"use client";

import { useEffect, useState, type ChangeEvent } from "react";
import { shrinkImageForOcr } from "./image-shrink";
import styles from "./dashboard.module.css";

interface OcrQuotaView {
  tier: "free" | "paid";
  dailyLimit: number;
  usedToday: number;
  remainingToday: number;
}

export interface UploadedImageItem {
  id: string;
  url: string;
  fileName: string;
  extractedText: string;
}

interface OcrPanelProps {
  onUseExtractedItems: (items: UploadedImageItem[]) => void;
  onClose: () => void;
}

export function OcrUploadPanel(props: OcrPanelProps) {
  const [quota, setQuota] = useState<OcrQuotaView | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [uploadedImages, setUploadedImages] = useState<UploadedImageItem[]>([]);
  const [statusNote, setStatusNote] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/ocr")
      .then(async (res) => {
        const data = (await res.json().catch(() => null)) as {
          ok?: boolean;
          quota?: OcrQuotaView;
        } | null;
        if (res.ok && data?.ok && data.quota) setQuota(data.quota);
      })
      .catch(() => undefined);
  }, []);

  const handleFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files ? Array.from(e.target.files) : [];
    e.target.value = "";
    if (files.length === 0) return;

    setError(null);
    setBusy(true);
    let addedCount = 0;

    try {
      for (let i = 0; i < files.length; i += 1) {
        const file = files[i];
        setStatusNote(
          `Shrinking image ${i + 1} of ${files.length} in browser (max 2000px, 2MB)...`,
        );
        const shrunk = await shrinkImageForOcr(file);
        if (!shrunk.ok) {
          setError(shrunk.error);
          break;
        }

        const kb = Math.max(1, Math.round(shrunk.sizeBytes / 1024));
        setStatusNote(
          `Extracting lecture notes (${i + 1}/${files.length}: ${shrunk.width}px, ${kb} KB)...`,
        );

        const form = new FormData();
        form.append("file", shrunk.file);

        const res = await fetch("/api/ocr", { method: "POST", body: form });
        const data = (await res.json().catch(() => null)) as {
          ok?: boolean;
          image?: { id: string; fileName: string };
          extractedText?: string;
          quota?: OcrQuotaView;
          error?: string;
        } | null;

        if (data?.quota) setQuota(data.quota);
        if (!res.ok || !data?.ok || !data.image?.id) {
          setError(data?.error ?? `Could not extract text from ${file.name}.`);
          break;
        }

        const item: UploadedImageItem = {
          id: data.image.id,
          url: `/api/ocr/${encodeURIComponent(data.image.id)}`,
          fileName: data.image.fileName,
          extractedText: data.extractedText ?? "",
        };
        setUploadedImages((prev) => [...prev, item]);
        addedCount += 1;
      }

      setStatusNote(
        addedCount > 0
          ? `Uploaded ${addedCount} image${addedCount === 1 ? "" : "s"}. You can add more or post to chat.`
          : null,
      );
    } catch {
      setError("Network error while uploading image for OCR.");
      setStatusNote(null);
    } finally {
      setBusy(false);
    }
  };

  return (
    <section
      aria-label="Lecture note OCR upload"
      style={{
        border: "var(--border-width-thin) solid var(--color-border)",
        padding: "var(--space-3)",
        display: "flex",
        flexDirection: "column",
        gap: "var(--space-2)",
      }}
    >
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          gap: "var(--space-2)",
        }}
      >
        <strong style={{ fontSize: "var(--typography-body-medium-font-size)" }}>
          Upload Lecture Notes (PNG, WEBP, JPG)
        </strong>
        <button type="button" className={styles.modeBtn} onClick={props.onClose}>
          Close
        </button>
      </div>

      {quota && (
        <p style={{ fontSize: "var(--typography-body-small-font-size)" }}>
          {quota.tier === "paid" ? "Sabi Plus" : "Free plan"}: {quota.usedToday} /{" "}
          {quota.dailyLimit} images used in 24h ({quota.remainingToday} remaining).
        </p>
      )}

      <input
        type="file"
        multiple
        accept="image/png,image/webp,image/jpeg"
        aria-label="Upload lecture note images"
        disabled={busy || (quota !== null && quota.remainingToday <= 0)}
        onChange={(e) => void handleFileChange(e)}
      />

      {statusNote && (
        <p role="status" className={styles.banner}>
          {statusNote}
        </p>
      )}
      {error && (
        <p role="alert" className={styles.banner}>
          {error}
        </p>
      )}

      {uploadedImages.length > 0 && (
        <div style={{ display: "flex", flexDirection: "column", gap: "var(--space-2)" }}>
          <strong style={{ fontSize: "var(--typography-body-small-font-size)" }}>
            Uploaded images ({uploadedImages.length})
          </strong>
          <ul
            style={{
              listStyle: "none",
              padding: 0,
              margin: 0,
              display: "grid",
              gridTemplateColumns: "repeat(auto-fill, minmax(140px, 1fr))",
              gap: "var(--space-2)",
            }}
          >
            {uploadedImages.map((item) => (
              <li
                key={item.id}
                style={{
                  border: "var(--border-width-thin) solid var(--color-border)",
                  padding: "var(--space-2)",
                  display: "flex",
                  flexDirection: "column",
                  gap: "var(--space-1)",
                }}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={item.url}
                  alt={item.fileName}
                  style={{ width: "100%", height: "96px", objectFit: "cover" }}
                />
                <span
                  style={{
                    fontSize: "var(--typography-body-small-font-size)",
                    wordBreak: "break-word",
                  }}
                >
                  {item.fileName}
                </span>
                <button
                  type="button"
                  className={styles.modeBtn}
                  onClick={() =>
                    setUploadedImages((prev) => prev.filter((entry) => entry.id !== item.id))
                  }
                >
                  Remove
                </button>
              </li>
            ))}
          </ul>
          <button
            type="button"
            className="button-primary"
            onClick={() => {
              props.onUseExtractedItems(uploadedImages);
              setUploadedImages([]);
            }}
          >
            Attach {uploadedImages.length} image{uploadedImages.length === 1 ? "" : "s"} & notes to
            chat
          </button>
        </div>
      )}
    </section>
  );
}
