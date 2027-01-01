import { afterEach, describe, expect, it, vi } from "vitest";
import {
  getRecordingFileName,
  getRecordingMimeType,
} from "../src/audio/recordingFormat";
import { isInAppBrowser } from "../src/utils/inAppBrowser";

function supportRecording(...mimeTypes: string[]): void {
  vi.stubGlobal("MediaRecorder", {
    isTypeSupported: (mimeType: string) => mimeTypes.includes(mimeType),
  });
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("the recording format", () => {
  it("is WebM where possible and MP4 on an older iPhone", () => {
    supportRecording("audio/webm", "audio/mp4");
    expect(getRecordingMimeType()).toBe("audio/webm");

    supportRecording("audio/mp4");
    expect(getRecordingMimeType()).toBe("audio/mp4");
  });

  it("is missing when the browser cannot record", () => {
    supportRecording();
    expect(getRecordingMimeType()).toBeNull();

    vi.stubGlobal("MediaRecorder", undefined);
    expect(getRecordingMimeType()).toBeNull();
  });

  it("gives the matching file name", () => {
    expect(getRecordingFileName(new Blob([], { type: "audio/mp4" }))).toBe(
      "recording.mp4",
    );
    expect(getRecordingFileName(new Blob([], { type: "audio/webm" }))).toBe(
      "recording.webm",
    );
  });
});

describe("isInAppBrowser", () => {
  const iPhone = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko)";

  it.each([
    `${iPhone} Mobile/15E148 [FBAN/MessengerForiOS;FBAV/500.0.0;FBDV/iPhone15,2]`,
    `${iPhone} Mobile/15E148 Instagram 350.0.0`,
    "Mozilla/5.0 (Linux; Android 15; SM-S921B; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/140.0 Mobile Safari/537.36 [FB_IAB/Orca-Android;FBAV/500.0]",
  ])("recognizes the browser of an app: %s", (userAgent) => {
    expect(isInAppBrowser(userAgent)).toBe(true);
  });

  it.each([
    `${iPhone} Version/18.5 Mobile/15E148 Safari/604.1`,
    `${iPhone} CriOS/140.0 Mobile/15E148 Safari/604.1`,
    "Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Mobile Safari/537.36",
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36",
  ])("leaves a real browser alone: %s", (userAgent) => {
    expect(isInAppBrowser(userAgent)).toBe(false);
  });
});
