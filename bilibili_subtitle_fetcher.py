"""
B站视频字幕获取器
"""
import asyncio
import re
from bilibili_api import video
import httpx


def extract_bvid(url: str) -> str:
    """从B站URL中提取BV号"""
    match = re.search(r'BV[a-zA-Z0-9]+', url)
    if match:
        return match.group(0)
    raise ValueError("无效的B站视频链接")


async def get_video_subtitle(bvid: str) -> dict:
    """获取视频字幕"""
    v = video.Video(bvid=bvid)

    # 获取视频信息
    info = await v.get_info()
    cid = info['cid']

    # 获取字幕信息
    subtitle_info = await v.get_subtitle(cid=cid)

    if not subtitle_info or 'subtitles' not in subtitle_info:
        return {"error": "该视频没有字幕"}

    # 获取第一个字幕（通常是中文）
    subtitle_list = subtitle_info['subtitles']
    if not subtitle_list:
        return {"error": "字幕列表为空"}

    subtitle_url = "https:" + subtitle_list[0]['subtitle_url']

    # 下载字幕内容
    async with httpx.AsyncClient() as client:
        resp = await client.get(subtitle_url)
        subtitle_data = resp.json()

    return {
        "title": info['title'],
        "bvid": bvid,
        "subtitle": subtitle_data['body']
    }


async def main():
    # 测试
    url = "https://www.bilibili.com/video/BV1xx411c7mD"
    bvid = extract_bvid(url)
    result = await get_video_subtitle(bvid)

    print(f"标题: {result['title']}")
    print(f"\n字幕内容:")
    for item in result['subtitle'][:5]:  # 只显示前5条
        print(f"{item['from']:.2f}s - {item['to']:.2f}s: {item['content']}")


if __name__ == "__main__":
    asyncio.run(main())
