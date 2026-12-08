import type { UploadedVideo } from "./gemini-direct-upload";

export type VideoUploadStart = {
  type: "start";
  blob: Blob;
  mimeType: string;
};

export type VideoUploadCancel = {
  type: "cancel";
};

export type VideoUploadRequest = VideoUploadStart | VideoUploadCancel;

export type VideoUploadSuccess = {
  ok: true;
  file: UploadedVideo;
};

export type VideoUploadFailure = {
  ok: false;
  aborted?: boolean;
  error: string;
};

export type VideoUploadResponse = VideoUploadSuccess | VideoUploadFailure;
