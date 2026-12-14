import { describe, expect, it } from "vitest";
import { normalizeYoutubeFeed, parseChannelPage, parseShortsFeed, parseYoutubeInput, youtubeAdapter } from "../src/adapters/youtube.ts";
import { ResolveError } from "../src/adapters/util.ts";
import { assertValidItems, fakeFetch, fixture } from "./helpers.ts";

const NOW = Date.parse("2026-12-14T00:00:00Z");
const CH = "UCK8sQmJBp8GCxrOtXWBpyEA";

describe("youtube", () => {
  it("normalizes the channel Atom feed (real sample)", () => {
    const items = normalizeYoutubeFeed(fixture("youtube-channel.xml"), "s", NOW);
    expect(items.length).toBe(15);
    assertValidItems(items);
    const first = items[0]!;
    expect(first).toMatchObject({
      id: "youtube:5shykyfmb28",
      kind: "youtube",
      url: "https://www.youtube.com/watch?v=5shykyfmb28",
      title: "The Google app: Questions Title",
      publishedAt: "2015-05-04T00:01:27.000Z",
      kindData: { kind: "youtube", videoId: "5shykyfmb28" },
    });
    expect(first.media[0]).toMatchObject({ type: "video", thumbUrl: "https://i2.ytimg.com/vi/5shykyfmb28/hqdefault.jpg", width: 480, height: 360 });
    expect(first.text).toMatch(/^A question is/);
    expect(typeof (first.kindData as { viewCount?: number }).viewCount).toBe("number");
  });

  it("marks Shorts using the UUSH playlist feed", () => {
    const shorts = parseShortsFeed(fixture("youtube-shorts.xml"), NOW);
    const items = normalizeYoutubeFeed(fixture("youtube-channel.xml"), "s", NOW, shorts);
    const s = items.find((i) => i.id === "youtube:5shykyfmb28")!;
    expect(s.kindData).toMatchObject({ isShort: true });
    expect(s.url).toBe("https://www.youtube.com/shorts/5shykyfmb28");
    expect(items.filter((i) => (i.kindData as { isShort?: boolean }).isShort === false).length).toBe(14);
  });

  it("leaves isShort undefined when Shorts info is unavailable", () => {
    const items = normalizeYoutubeFeed(fixture("youtube-channel.xml"), "s", NOW);
    expect(items.every((i) => (i.kindData as { isShort?: boolean }).isShort === undefined)).toBe(true);
  });

  it("parses inputs", () => {
    expect(parseYoutubeInput(CH)).toEqual({ channelId: CH });
    expect(parseYoutubeInput(`https://www.youtube.com/channel/${CH}/videos`)).toEqual({ channelId: CH });
    expect(parseYoutubeInput("@mkbhd")).toEqual({ pageUrl: "https://www.youtube.com/@mkbhd" });
    expect(parseYoutubeInput("youtube.com/@mkbhd")).toEqual({ pageUrl: "https://www.youtube.com/@mkbhd" });
    expect(() => parseYoutubeInput("https://evil.example/@x")).toThrow(ResolveError);
  });

  it("reads channel id + avatar from the canonical link, not page scripts", () => {
    expect(parseChannelPage(fixture("youtube-channel-page.html"))).toEqual({
      channelId: CH,
      avatarUrl: "https://yt3.googleusercontent.com/avatar=s900-c-k",
      title: "Google",
    });
  });

  it("resolves an @handle via the channel page + RSS", async () => {
    const fetch = fakeFetch({
      "https://www.youtube.com/@google": { body: fixture("youtube-channel-page.html"), contentType: "text/html" },
      "https://www.youtube.com/feeds/videos.xml?channel_id=": { body: fixture("youtube-channel.xml"), contentType: "application/atom+xml" },
    });
    const p = await youtubeAdapter.resolve("@google", { fetch, now: () => NOW });
    expect(p).toEqual({ kind: "youtube", identifier: CH, displayName: "Google", avatarUrl: "https://yt3.googleusercontent.com/avatar=s900-c-k", homeUrl: `https://www.youtube.com/channel/${CH}` });
  });

  it("fetchItems treats a 404 Shorts playlist as 'no shorts'", async () => {
    const fetch = fakeFetch({ [`https://www.youtube.com/feeds/videos.xml?channel_id=${CH}`]: { body: fixture("youtube-channel.xml"), contentType: "application/atom+xml" } });
    const items = await youtubeAdapter.fetchItems({ id: "s", kind: "youtube", identifier: CH, displayName: "G" }, { fetch, now: () => NOW });
    expect(items.every((i) => (i.kindData as { isShort?: boolean }).isShort === false)).toBe(true);
  });
});
