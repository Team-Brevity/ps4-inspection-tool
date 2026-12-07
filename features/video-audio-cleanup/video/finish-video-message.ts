export type FinishVideoRequest = {
  video: ArrayBuffer;
  channels: ArrayBuffer[];
  sampleRate: number;
};

export type FinishVideoSuccess = {
  ok: true;
  isBlurry: boolean;
  variance: number;
  video: ArrayBuffer;
  mimeType: string;
};

export type FinishVideoFailure = {
  ok: false;
  error: string;
};

export type FinishVideoProgress = {
  ok: "progress";
  ratio: number;
};

export type FinishVideoResponse =
  | FinishVideoSuccess
  | FinishVideoFailure
  | FinishVideoProgress;
