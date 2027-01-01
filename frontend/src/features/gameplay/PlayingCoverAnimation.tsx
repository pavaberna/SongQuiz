import { Play } from "lucide-react";

const radioLayers = [
  { className: "song-radio-core", paths: ["M14 12a2 2 0 1 1-4 0 2 2 0 0 1 4 0"] },
  {
    className: "song-radio-inner",
    paths: [
      "M16.247 7.761a6 6 0 0 1 0 8.478",
      "M7.753 16.239a6 6 0 0 1 0-8.478",
    ],
  },
  {
    className: "song-radio-outer",
    paths: [
      "M19.075 4.933a10 10 0 0 1 0 14.134",
      "M4.925 19.067a10 10 0 0 1 0-14.134",
    ],
  },
];

type PlayingCoverAnimationProps = {
  isPaused?: boolean;
  isPlaying: boolean;
  text?: string;
};

export function PlayingCoverAnimation({
  isPaused = false,
  isPlaying,
  text,
}: PlayingCoverAnimationProps) {
  return (
    <div
      className={`relative flex h-full w-full items-center justify-center overflow-hidden bg-black ${
        isPlaying ? "song-radio-playing" : ""
      } ${isPaused ? "song-radio-paused" : ""}`}
    >
      <div className={`song-radio relative ${isPlaying ? "" : "opacity-25"}`}>
        <div className="song-radio-glow absolute -inset-10 rounded-full" />
        <svg
          aria-hidden="true"
          className="song-radio-icon relative h-32 w-32 text-cyan-300 sm:h-40 sm:w-40"
          fill="none"
          stroke="currentColor"
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth={1.75}
          viewBox="0 0 24 24"
        >
          {radioLayers.map(({ className, paths }) => (
            <g className={`song-radio-wave ${className}`} key={className}>
              {paths.map((path) => (
                <path d={path} key={path} />
              ))}
            </g>
          ))}
        </svg>
      </div>

      {!isPlaying && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 px-4 text-center text-white">
          <span className="flex h-16 w-16 items-center justify-center rounded-full bg-white/15">
            <Play size={34} fill="currentColor" />
          </span>

          {text && <p className="text-xl font-semibold">{text}</p>}
        </div>
      )}
    </div>
  );
}
