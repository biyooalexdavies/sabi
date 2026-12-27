"use client";

import { useCallback, useEffect, useRef, useState } from "react";

export const CLIENT_VOICE_MAX_SECONDS = 60;
const OPTIMAL_AUDIO_BITS_PER_SECOND = 24000;

function pickSupportedAudioMimeType(): string | undefined {
  if (typeof MediaRecorder === "undefined" || typeof MediaRecorder.isTypeSupported !== "function") {
    return undefined;
  }
  const candidates = ["audio/webm;codecs=opus", "audio/webm", "audio/ogg;codecs=opus", "audio/mp4"];
  return candidates.find((type) => MediaRecorder.isTypeSupported(type));
}

function stopMediaStream(stream: MediaStream | null) {
  if (!stream) return;
  for (const track of stream.getTracks()) {
    track.stop();
  }
}

export interface UseVoiceRecorderOptions {
  onTranscript: (text: string) => void;
  onError: (message: string) => void;
  onStatus?: (message: string | null) => void;
}

export function useVoiceRecorder(options: UseVoiceRecorderOptions) {
  const [recording, setRecording] = useState(false);
  const [transcribing, setTranscribing] = useState(false);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);

  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const startedAtRef = useRef<number>(0);

  const clearTimer = useCallback(() => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const stopRecording = useCallback(() => {
    clearTimer();
    const recorder = recorderRef.current;
    if (recorder && recorder.state !== "inactive") {
      recorder.stop();
    } else {
      stopMediaStream(streamRef.current);
      streamRef.current = null;
      setRecording(false);
    }
  }, [clearTimer]);

  useEffect(() => {
    return () => {
      clearTimer();
      stopMediaStream(streamRef.current);
    };
  }, [clearTimer]);

  const uploadForTranscription = useCallback(
    async (blob: Blob, durationSeconds: number, mimeType: string) => {
      if (blob.size === 0 || durationSeconds <= 0) {
        options.onError("Recording was empty. Please speak clearly and try again.");
        options.onStatus?.(null);
        return;
      }

      setTranscribing(true);
      options.onStatus?.("Transcribing voice prompt...");
      try {
        const ext = mimeType.includes("ogg") ? "ogg" : mimeType.includes("mp4") ? "m4a" : "webm";
        const file = new File([blob], `voice-prompt.${ext}`, { type: mimeType });
        const form = new FormData();
        form.append("file", file);
        form.append("durationSeconds", String(durationSeconds));

        const res = await fetch("/api/voice/transcribe", { method: "POST", body: form });
        const data = (await res.json().catch(() => null)) as {
          ok?: boolean;
          transcript?: string;
          quota?: { usedToday: number; dailyLimit: number; remainingToday: number };
          error?: string;
        } | null;

        if (!res.ok || !data?.ok || !data.transcript?.trim()) {
          options.onError(data?.error ?? "Could not transcribe recording. Please try again.");
          options.onStatus?.(null);
          return;
        }

        options.onTranscript(data.transcript.trim());
        const quotaLabel = data.quota
          ? ` (${data.quota.usedToday}/${data.quota.dailyLimit} used today)`
          : "";
        options.onStatus?.(`Voice transcribed${quotaLabel}. Review your prompt and press Send.`);
      } catch {
        options.onError("Network error while transcribing voice prompt.");
        options.onStatus?.(null);
      } finally {
        setTranscribing(false);
      }
    },
    [options],
  );

  const startRecording = useCallback(async () => {
    if (recording || transcribing) return;
    if (
      typeof navigator === "undefined" ||
      !navigator.mediaDevices ||
      typeof navigator.mediaDevices.getUserMedia !== "function" ||
      typeof MediaRecorder === "undefined"
    ) {
      options.onError("Voice recording is not supported in this browser.");
      return;
    }

    options.onStatus?.("Requesting microphone permission...");
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          channelCount: 1,
        },
      });
    } catch {
      options.onError("Microphone permission denied. Please allow mic access to record.");
      options.onStatus?.(null);
      return;
    }

    const mimeType = pickSupportedAudioMimeType();
    let recorder: MediaRecorder;
    try {
      recorder = new MediaRecorder(stream, {
        ...(mimeType ? { mimeType } : {}),
        audioBitsPerSecond: OPTIMAL_AUDIO_BITS_PER_SECOND,
      });
    } catch {
      stopMediaStream(stream);
      options.onError("Could not initialize audio recorder in this browser.");
      options.onStatus?.(null);
      return;
    }

    streamRef.current = stream;
    recorderRef.current = recorder;
    chunksRef.current = [];
    startedAtRef.current = Date.now();
    setElapsedSeconds(0);
    setRecording(true);
    options.onStatus?.(`Recording (0s / ${CLIENT_VOICE_MAX_SECONDS}s) — tap mic to stop`);

    recorder.ondataavailable = (event) => {
      if (event.data && event.data.size > 0) {
        chunksRef.current.push(event.data);
      }
    };

    recorder.onstop = () => {
      clearTimer();
      stopMediaStream(streamRef.current);
      streamRef.current = null;
      recorderRef.current = null;
      setRecording(false);

      const finalMime = recorder.mimeType || mimeType || "audio/webm";
      const blob = new Blob(chunksRef.current, { type: finalMime });
      chunksRef.current = [];
      const durationSeconds = Math.max(0, Math.round((Date.now() - startedAtRef.current) / 1000));
      void uploadForTranscription(blob, durationSeconds, finalMime);
    };

    recorder.start(250);
    timerRef.current = setInterval(() => {
      const next = Math.floor((Date.now() - startedAtRef.current) / 1000);
      setElapsedSeconds(next);
      options.onStatus?.(
        `Recording (${Math.min(next, CLIENT_VOICE_MAX_SECONDS)}s / ${CLIENT_VOICE_MAX_SECONDS}s) — tap mic to stop`,
      );
      if (next >= CLIENT_VOICE_MAX_SECONDS) {
        stopRecording();
      }
    }, 1000);
  }, [clearTimer, options, recording, stopRecording, transcribing, uploadForTranscription]);

  const toggleRecording = useCallback(() => {
    if (recording) stopRecording();
    else void startRecording();
  }, [recording, startRecording, stopRecording]);

  return {
    recording,
    transcribing,
    elapsedSeconds,
    toggleRecording,
  };
}
