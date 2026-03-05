"""
B站视频AI总结器 - VideoSeek复刻版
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
    info = await v.get_info()
    cid = info['cid']

    subtitle_info = await v.get_subtitle(cid=cid)

    if not subtitle_info or 'subtitles' not in subtitle_info:
        return {"error": "该视频没有字幕"}

    subtitle_list = subtitle_info['subtitles']
    if not subtitle_list:
        return {"error": "字幕列表为空"}

    subtitle_url = "https:" + subtitle_list[0]['subtitle_url']

    async with httpx.AsyncClient() as client:
        resp = await client.get(subtitle_url)
        subtitle_data = resp.json()

    # 合并字幕文本
    full_text = " ".join([item['content'] for item in subtitle_data['body']])

    return {
        "title": info['title'],
        "bvid": bvid,
        "duration": info['duration'],
        "subtitle_items": subtitle_data['body'],
        "full_text": full_text
    }


async def summarize_with_ai(text: str, api_key: str = None) -> str:
    """
    使用AI总结文本
    需要配置 OpenAI API Key 或其他AI服务
    """
    if not api_key:
        return "请配置 API Key 以使用AI总结功能"

    # 这里可以接入 OpenAI/Claude/通义千问等API
    # 示例代码（需要安装 openai 库）
    """
    from openai import AsyncOpenAI
    client = AsyncOpenAI(api_key=api_key)

    response = await client.chat.completions.create(
        model="gpt-3.5-turbo",
        messages=[
            {"role": "system", "content": "你是一个专业的视频内容总结助手"},
            {"role": "user", "content": f"请总结以下视频字幕内容：\n\n{text[:4000]}"}
        ]
    )
    return response.choices[0].message.content
    """

    return "AI总结功能待接入"


async def main():
    url = input("请输入B站视频链接: ")

    try:
        bvid = extract_bvid(url)
        print(f"\n正在获取视频 {bvid} 的字幕...")

        result = await get_video_subtitle(bvid)

        if "error" in result:
            print(f"错误: {result['error']}")
            return

        print(f"\n标题: {result['title']}")
        print(f"时长: {result['duration']}秒")
        print(f"字幕条数: {len(result['subtitle_items'])}")
        print(f"\n前5条字幕:")

        for item in result['subtitle_items'][:5]:
            print(f"  {item['from']:.1f}s: {item['content']}")

        print(f"\n完整文本长度: {len(result['full_text'])} 字符")

    except Exception as e:
        print(f"发生错误: {e}")


if __name__ == "__main__":
    asyncio.run(main())
