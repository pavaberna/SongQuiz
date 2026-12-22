export type SongPlayerProps = {
  clipDuration: number;
  coverText: string;
  isCovered: boolean;
  manualPlayText: string;
  onComplete: (playbackId: string) => void;
  /** Called once when the clip is this close to its end (see SongPlayer). */
  onNearEnd?: (playbackId: string) => void;
  onError: (message: string) => void;
  playbackId: string;
  startOffset: number;
  youtubeId: string;
  isPaused: boolean;
};
