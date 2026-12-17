import { YOUTUBE_API_KEY } from "astro:env/server";
import { cached, nonEmpty } from "./cache";

const YOUTUBE_API_BASE_URL = "https://www.googleapis.com/youtube/v3";
export const YOUTUBE_UPLOADS_PLAYLIST_ID = "UUhvYTafHRgXKb0VbYGeG0nw";
export const YOUTUBE_TALKS_PLAYLIST_ID = "PLIcBJ5O4Mr10rK4Fv4uetG4mzn31Pw2oL";
export const YOUTUBE_APPEARANCES_PLAYLIST_ID =
  "PLIcBJ5O4Mr13bjMp3C8b16J2GoN3FSDVH";

interface YouTubeVideosResponse {
  items?: Array<{
    id?: string;
    snippet?: {
      title?: string;
      description?: string;
      publishedAt?: string;
      liveBroadcastContent?: string;
      thumbnails?: {
        maxres?: { url?: string };
        high?: { url?: string };
        medium?: { url?: string };
        default?: { url?: string };
      };
    };
    liveStreamingDetails?: {
      scheduledStartTime?: string;
      actualStartTime?: string;
      actualEndTime?: string;
    };
    contentDetails?: {
      duration?: string;
    };
  }>;
}

interface YouTubePlaylistItemsResponse {
  nextPageToken?: string;
  items?: Array<{
    snippet?: {
      title?: string;
      description?: string;
      publishedAt?: string;
      resourceId?: {
        videoId?: string;
      };
      thumbnails?: {
        maxres?: { url?: string };
        high?: { url?: string };
        medium?: { url?: string };
        default?: { url?: string };
      };
    };
  }>;
}

export interface YouTubeVideo {
  id: string;
  title: string;
  description: string;
  thumbnail: string;
  publishedAt: string;
  url: string;
  duration: string;
  platform: "YouTube";
}

function getBestThumbnail(
  thumbnails?: {
    maxres?: { url?: string };
    high?: { url?: string };
    medium?: { url?: string };
    default?: { url?: string };
  },
  videoId?: string,
): string {
  return (
    thumbnails?.maxres?.url ||
    thumbnails?.high?.url ||
    thumbnails?.medium?.url ||
    thumbnails?.default?.url ||
    (videoId ? `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg` : "")
  );
}

function formatDuration(isoDuration?: string): string {
  if (!isoDuration) {
    return "";
  }

  const match = isoDuration.match(/PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/);
  if (!match) {
    return "";
  }

  const hours = Number(match[1] || 0);
  const minutes = Number(match[2] || 0);
  const seconds = Number(match[3] || 0);

  if (hours > 0) {
    return `${hours}:${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
  }

  return `${minutes}:${String(seconds).padStart(2, "0")}`;
}

function buildVideoUrl(videoId: string): string {
  return `https://www.youtube.com/watch?v=${videoId}`;
}

function createYouTubeUrl(path: string, apiKey: string): URL {
  const url = new URL(`${YOUTUBE_API_BASE_URL}/${path}`);
  url.searchParams.set("key", apiKey);
  return url;
}

export function getChannelVideos(limit?: number) {
  return getPlaylistVideos(YOUTUBE_UPLOADS_PLAYLIST_ID, limit);
}

/** Fetches playlist videos at request time, cached at the edge for an hour. */
export function getPlaylistVideos(
  playlistId: string,
  limit?: number,
): Promise<YouTubeVideo[]> {
  return cached(
    `youtube:playlist:${playlistId}:${limit ?? "all"}`,
    () => fetchPlaylistVideos(playlistId, limit),
    { ttl: 60 * 60, shouldCache: nonEmpty },
  );
}

async function fetchPlaylistVideos(
  playlistId: string,
  limit?: number,
): Promise<YouTubeVideo[]> {
  const apiKey = YOUTUBE_API_KEY;
  const normalizedLimit =
    typeof limit === "number" && limit > 0 ? Math.floor(limit) : undefined;

  if (!apiKey) {
    return [];
  }

  try {
    const playlistItems: Array<{
      videoId: string;
      title: string;
      description: string;
      publishedAt: string;
      thumbnail: string;
    }> = [];

    let nextPageToken: string | undefined;

    do {
      const playlistUrl = createYouTubeUrl("playlistItems", apiKey);
      playlistUrl.searchParams.set("part", "snippet");
      playlistUrl.searchParams.set("playlistId", playlistId);
      const pageSize = normalizedLimit
        ? Math.min(50, Math.max(1, normalizedLimit - playlistItems.length))
        : 50;
      playlistUrl.searchParams.set("maxResults", String(pageSize));
      if (nextPageToken) {
        playlistUrl.searchParams.set("pageToken", nextPageToken);
      }

      const playlistResponse = await fetch(playlistUrl.toString(), {
        headers: {
          Accept: "application/json",
        },
      });

      if (!playlistResponse.ok) {
        console.error(
          `YouTube playlistItems.list error: ${playlistResponse.status} ${playlistResponse.statusText}`,
        );
        return [];
      }

      const playlistData =
        (await playlistResponse.json()) as YouTubePlaylistItemsResponse;

      const currentItems =
        playlistData.items
          ?.map((item) => {
            const snippet = item.snippet;
            const videoId = snippet?.resourceId?.videoId;

            if (!snippet?.title || !videoId || !snippet.publishedAt) {
              return null;
            }

            return {
              videoId,
              title: snippet.title,
              description: snippet.description || "",
              publishedAt: snippet.publishedAt,
              thumbnail: getBestThumbnail(snippet.thumbnails, videoId),
            };
          })
          .filter(
            (
              item,
            ): item is {
              videoId: string;
              title: string;
              description: string;
              publishedAt: string;
              thumbnail: string;
            } => Boolean(item),
          ) ?? [];

      playlistItems.push(...currentItems);
      if (normalizedLimit && playlistItems.length >= normalizedLimit) {
        break;
      }
      nextPageToken = playlistData.nextPageToken;
    } while (nextPageToken);

    if (playlistItems.length === 0) {
      return [];
    }

    const videosToProcess = normalizedLimit
      ? playlistItems.slice(0, normalizedLimit)
      : playlistItems;

    const durationByVideoId = new Map<string, string>();
    const publishedAtByVideoId = new Map<string, string>();
    for (let index = 0; index < videosToProcess.length; index += 50) {
      const batchIds = videosToProcess
        .slice(index, index + 50)
        .map((item) => item.videoId);

      const videosUrl = createYouTubeUrl("videos", apiKey);
      videosUrl.searchParams.set("part", "contentDetails,snippet");
      videosUrl.searchParams.set("id", batchIds.join(","));

      const videosResponse = await fetch(videosUrl.toString(), {
        headers: {
          Accept: "application/json",
        },
      });

      if (!videosResponse.ok) {
        console.error(
          `YouTube videos.list error: ${videosResponse.status} ${videosResponse.statusText}`,
        );
        continue;
      }

      const videosData = (await videosResponse.json()) as YouTubeVideosResponse;
      for (const item of videosData.items || []) {
        if (item.id) {
          durationByVideoId.set(
            item.id,
            formatDuration(item.contentDetails?.duration),
          );
          if (item.snippet?.publishedAt) {
            publishedAtByVideoId.set(item.id, item.snippet.publishedAt);
          }
        }
      }
    }

    return videosToProcess
      .sort(
        (a, b) =>
          new Date(
            publishedAtByVideoId.get(b.videoId) || b.publishedAt,
          ).getTime() -
          new Date(
            publishedAtByVideoId.get(a.videoId) || a.publishedAt,
          ).getTime(),
      )
      .map((item) => ({
        id: item.videoId,
        title: item.title,
        description:
          item.description.length > 100
            ? item.description.slice(0, 100) + "…"
            : item.description,
        thumbnail: item.thumbnail,
        publishedAt: publishedAtByVideoId.get(item.videoId) || item.publishedAt,
        url: buildVideoUrl(item.videoId),
        duration: durationByVideoId.get(item.videoId) || "",
        platform: "YouTube",
      }));
  } catch (error) {
    console.error("Failed to fetch playlist videos:", error);
    return [];
  }
}
