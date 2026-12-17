import json
import re
from typing import Any
from urllib.parse import quote_plus
import httpx

from ..config import load_settings


async def search_youtube_async(query: str, max_results: int = 5) -> dict[str, Any]:
    settings = load_settings()
    max_results = max(1, min(10, int(max_results)))

    if settings.youtube_api_key:
        try:
            return await _search_with_api(query, max_results, settings.youtube_api_key)
        except Exception as exc:
            fallback = await _search_without_key(query, max_results)
            fallback["warning"] = f"YouTube Data API fallback used: {exc}"
            return fallback

    return await _search_without_key(query, max_results)


async def _search_with_api(query: str, max_results: int, api_key: str) -> dict[str, Any]:
    async with httpx.AsyncClient(timeout=15.0) as client:
        resp = await client.get(
            "https://www.googleapis.com/youtube/v3/search",
            params={
                "part": "snippet",
                "q": query,
                "type": "video",
                "maxResults": max_results,
                "key": api_key,
            },
        )
        resp.raise_for_status()
        data = resp.json()

        items = data.get("items", [])
        video_ids = [item["id"]["videoId"] for item in items if item.get("id", {}).get("videoId")]
        stats_map: dict[str, dict[str, Any]] = {}

        if video_ids:
            stats_resp = await client.get(
                "https://www.googleapis.com/youtube/v3/videos",
                params={
                    "part": "statistics,contentDetails",
                    "id": ",".join(video_ids),
                    "key": api_key,
                },
            )
            if stats_resp.status_code == 200:
                for v in stats_resp.json().get("items", []):
                    stats_map[v["id"]] = v

        videos = []
        for item in items:
            vid = item.get("id", {}).get("videoId")
            if not vid:
                continue
            snip = item.get("snippet", {})
            st = stats_map.get(vid, {})
            view_count = st.get("statistics", {}).get("viewCount")
            videos.append(
                {
                    "video_id": vid,
                    "title": snip.get("title", "Untitled"),
                    "channel": snip.get("channelTitle", "Unknown"),
                    "description": snip.get("description", ""),
                    "published": snip.get("publishedAt", "")[:10],
                    "thumbnail": snip.get("thumbnails", {}).get("high", {}).get("url")
                    or f"https://i.ytimg.com/vi/{vid}/hqdefault.jpg",
                    "views": f"{int(view_count):,} views" if view_count else "",
                    "duration": st.get("contentDetails", {}).get("duration", ""),
                    "url": f"https://www.youtube.com/watch?v={vid}",
                    "embed_url": f"https://www.youtube.com/embed/{vid}?autoplay=1",
                }
            )

        return {
            "status": "ok",
            "source": "youtube_data_api_v3",
            "query": query,
            "count": len(videos),
            "videos": videos,
        }


async def _search_without_key(query: str, max_results: int) -> dict[str, Any]:
    url = f"https://www.youtube.com/results?search_query={quote_plus(query)}"
    headers = {
        "User-Agent": (
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
            "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
        ),
        "Accept-Language": "en-US,en;q=0.9",
    }

    try:
        async with httpx.AsyncClient(timeout=15.0, follow_redirects=True) as client:
            resp = await client.get(url, headers=headers)
            resp.raise_for_status()
            html = resp.text

        match = re.search(r"var ytInitialData = (\{.*?\});</script>", html)
        if not match:
            match = re.search(r"ytInitialData\s*=\s*(\{.*?\});", html)

        if not match:
            return {
                "status": "partial",
                "source": "youtube_web_link",
                "query": query,
                "count": 0,
                "videos": [],
                "search_url": url,
                "message": "Could not parse YouTube search results; direct search URL returned.",
            }

        data = json.loads(match.group(1))
        videos: list[dict[str, Any]] = []
        _extract_video_renderers(data, videos, max_results)

        return {
            "status": "ok",
            "source": "youtube_public_search",
            "query": query,
            "count": len(videos),
            "videos": videos,
        }
    except Exception as exc:
        return {
            "status": "error",
            "source": "youtube_public_search",
            "query": query,
            "count": 0,
            "videos": [],
            "search_url": url,
            "error": str(exc),
        }


def _extract_video_renderers(node: Any, out: list[dict[str, Any]], limit: int) -> None:
    if len(out) >= limit:
        return
    if isinstance(node, dict):
        if "videoRenderer" in node:
            vr = node["videoRenderer"]
            vid = vr.get("videoId")
            if vid:
                title_runs = vr.get("title", {}).get("runs", [])
                title = "".join(r.get("text", "") for r in title_runs) or "Untitled"
                channel_runs = vr.get("ownerText", {}).get("runs", [])
                channel = "".join(r.get("text", "") for r in channel_runs) or "Unknown"
                length_text = vr.get("lengthText", {}).get("simpleText", "")
                view_text = vr.get("shortViewCountText", {}).get("simpleText", "") or vr.get("viewCountText", {}).get("simpleText", "")
                pub_text = vr.get("publishedTimeText", {}).get("simpleText", "")
                out.append(
                    {
                        "video_id": vid,
                        "title": title,
                        "channel": channel,
                        "description": "",
                        "published": pub_text,
                        "thumbnail": f"https://i.ytimg.com/vi/{vid}/hqdefault.jpg",
                        "views": view_text,
                        "duration": length_text,
                        "url": f"https://www.youtube.com/watch?v={vid}",
                        "embed_url": f"https://www.youtube.com/embed/{vid}?autoplay=1",
                    }
                )
            return
        for val in node.values():
            _extract_video_renderers(val, out, limit)
    elif isinstance(node, list):
        for item in node:
            _extract_video_renderers(item, out, limit)
