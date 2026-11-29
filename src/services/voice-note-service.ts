/**
 * Cross-platform Voice Note recording service.
 * Uses native browser MediaRecorder on Web and uploads to Supabase Storage.
 */
import { Platform } from 'react-native';
import { supabase, isSupabaseConfigured } from '@/lib/supabase';

let mediaRecorder: MediaRecorder | null = null;
let recordedChunks: Blob[] = [];
let activeMicStream: MediaStream | null = null;

export const isVoiceNoteRecordingSupported =
  Platform.OS === 'web' &&
  typeof window !== 'undefined' &&
  typeof MediaRecorder !== 'undefined' &&
  Boolean(navigator?.mediaDevices?.getUserMedia);

export async function startVoiceNoteRecording(): Promise<boolean> {
  if (!isVoiceNoteRecordingSupported) {
    return false;
  }

  try {
    activeMicStream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true },
    });
    recordedChunks = [];

    const mimeType = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
      ? 'audio/webm;codecs=opus'
      : MediaRecorder.isTypeSupported('audio/webm')
      ? 'audio/webm'
      : '';

    mediaRecorder = mimeType
      ? new MediaRecorder(activeMicStream, { mimeType })
      : new MediaRecorder(activeMicStream);

    mediaRecorder.ondataavailable = (event) => {
      if (event.data && event.data.size > 0) {
        recordedChunks.push(event.data);
      }
    };

    mediaRecorder.start(200);
    return true;
  } catch (err) {
    console.warn('[voice-note] Failed to start recording:', err);
    cancelVoiceNoteRecording();
    return false;
  }
}

export function cancelVoiceNoteRecording(): void {
  try {
    if (mediaRecorder && mediaRecorder.state !== 'inactive') {
      mediaRecorder.stop();
    }
  } catch {
    // ignore
  }
  mediaRecorder = null;
  recordedChunks = [];
  if (activeMicStream) {
    activeMicStream.getTracks().forEach((t) => t.stop());
    activeMicStream = null;
  }
}

export async function stopAndUploadVoiceNote(userId: string): Promise<string | null> {
  if (!mediaRecorder || Platform.OS !== 'web') {
    cancelVoiceNoteRecording();
    return null;
  }

  const recorder = mediaRecorder;
  const blob = await new Promise<Blob | null>((resolve) => {
    recorder.onstop = () => {
      const mime = recorder.mimeType || 'audio/webm';
      const result = recordedChunks.length > 0 ? new Blob(recordedChunks, { type: mime }) : null;
      resolve(result);
    };
    try {
      if (recorder.state !== 'inactive') {
        recorder.stop();
      } else {
        resolve(null);
      }
    } catch {
      resolve(null);
    }
  });

  if (activeMicStream) {
    activeMicStream.getTracks().forEach((t) => t.stop());
    activeMicStream = null;
  }
  mediaRecorder = null;
  recordedChunks = [];

  if (!blob || blob.size === 0 || !isSupabaseConfigured) {
    return null;
  }

  try {
    const fileName = `voice_${userId}_${Date.now()}.webm`;
    const { data, error } = await supabase.storage.from('stories').upload(fileName, blob, {
      contentType: blob.type || 'audio/webm',
      upsert: true,
    });
    if (error || !data) {
      console.warn('[voice-note] Upload failed:', error?.message || error);
      return null;
    }
    const { data: pub } = supabase.storage.from('stories').getPublicUrl(data.path);
    return pub?.publicUrl || null;
  } catch (err) {
    console.warn('[voice-note] Unexpected upload error:', err);
    return null;
  }
}

export function isAudioMediaUrl(url?: string | null): boolean {
  if (!url) return false;
  return /\.(webm|ogg|mp3|m4a|wav)(\?.*)?$/i.test(url) || url.includes('/voice_');
}
