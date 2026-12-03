export type VideoUploadRef = {
  videoId: string;
  name: string;
  uri: string;
  mimeType: string;
  isBlurry: boolean;
};

export type UploadAttempt =
  | {
      ok: true;
      file: { name: string; uri: string; mimeType: string };
    }
  | { ok: false; name: string | null; error: string };

export type UploadRun =
  | UploadAttempt
  | { ok: false; cancelled: true; name: null; error: string };

const RETRIES = 3;

export function videoIdentity(file: {
  name: string;
  size: number;
  lastModified: number;
}): string {
  return `${file.name}:${file.size}:${file.lastModified}`;
}

export function shouldUploadVideo(
  current: { videoId: string } | null,
  videoId: string,
): boolean {
  return current?.videoId !== videoId;
}

export function onVideoIdentityChange<T extends { videoId: string; name: string }>(
  current: T | null,
  nextVideoId: string | null,
): { ref: T | null; deleteName: string | null } {
  if (current && current.videoId !== nextVideoId) {
    return { ref: null, deleteName: current.name };
  }
  return { ref: current, deleteName: null };
}

export async function runVideoUpload(
  attempt: () => Promise<UploadAttempt>,
  deps: {
    isCancelled: () => boolean;
    deleteFile: (name: string) => Promise<void>;
  },
): Promise<UploadRun> {
  let failures = 0;
  while (failures <= RETRIES) {
    if (deps.isCancelled()) {
      return cancelled();
    }
    const result = await attempt();
    if (deps.isCancelled()) {
      await deleteAttempt(result, deps.deleteFile);
      return cancelled();
    }
    if (result.ok) {
      return result;
    }
    if (result.name) {
      await deps.deleteFile(result.name);
    }
    failures += 1;
    if (failures > RETRIES) {
      return result;
    }
  }
  return { ok: false, name: null, error: "The video failed." };
}

function cancelled(): UploadRun {
  return { ok: false, cancelled: true, name: null, error: "Cancelled." };
}

async function deleteAttempt(
  result: UploadAttempt,
  deleteFile: (name: string) => Promise<void>,
) {
  const name = result.ok ? result.file.name : result.name;
  if (name) {
    await deleteFile(name);
  }
}
