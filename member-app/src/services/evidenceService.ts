import { File } from 'expo-file-system';
import { Platform } from 'react-native';
import api, { captureSession, sessionConfig } from './api';
import type { EvidenceItem, EvidenceType } from '../types';

export interface LocalAttachment {
  uri: string;
  name: string;
  mimeType?: string;
  size?: number;
  type: EvidenceType;
}

export function evidenceTypeFromMime(mime?: string | null): EvidenceType {
  if (!mime) return 'DOCUMENT';
  if (mime.startsWith('image/')) return 'IMAGE';
  if (mime.startsWith('video/')) return 'VIDEO';
  if (mime.startsWith('audio/')) return 'AUDIO';
  return 'DOCUMENT';
}

/**
 * Three-step upload: ask the API for a short-lived signed URL, PUT the bytes
 * straight to storage (the backend never sees the file), then confirm so the
 * evidence row is created and the committee is notified.
 */
export async function uploadEvidence(
  complaintId: string,
  att: LocalAttachment,
): Promise<EvidenceItem> {
  const session = await captureSession();
  const config = sessionConfig(session);
  const { data: signed } = await api.post<{
    uploadUrl: string;
    token: string;
    storagePath: string;
  }>(`/incidents/${complaintId}/evidence/upload-url`, {
    fileName: att.name,
    type: att.type,
  }, config);

  const headers = { 'x-upsert': 'true', ...(att.mimeType ? { 'Content-Type': att.mimeType } : {}) };
  const result = Platform.OS === 'web'
    ? await fetch(signed.uploadUrl, { method: 'PUT', headers, body: await (await fetch(att.uri)).blob() })
    : await new File(att.uri).upload(signed.uploadUrl, {
      httpMethod: 'PUT', headers,
    });
  if (result.status < 200 || result.status >= 300) {
    throw new Error(`Upload failed (${result.status})`);
  }

  const { data } = await api.post<EvidenceItem>(`/incidents/${complaintId}/evidence`, {
    storagePath: signed.storagePath,
    fileName: att.name,
    type: att.type,
    mimeType: att.mimeType,
    sizeBytes: att.size,
  }, config);
  return data;
}

/** Best-effort: uploads all attachments in parallel, returns how many succeeded. */
export async function uploadAllEvidence(
  complaintId: string,
  attachments: LocalAttachment[],
): Promise<{ uploaded: number; failed: number }> {
  const results = await Promise.allSettled(
    attachments.map((att) => uploadEvidence(complaintId, att)),
  );
  const uploaded = results.filter((r) => r.status === 'fulfilled').length;
  return { uploaded, failed: results.length - uploaded };
}

export async function getEvidence(complaintId: string): Promise<EvidenceItem[]> {
  const { data } = await api.get<EvidenceItem[]>(`/incidents/${complaintId}/evidence`);
  return data;
}
