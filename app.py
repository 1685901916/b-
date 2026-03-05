"""
B站视频总结 Web 应用
"""
from flask import Flask, render_template, request, jsonify
import asyncio
import re
from bilibili_api import video
import httpx

app = Flask(__name__)


def extract_bvid(url: str) -> str:
    """从B站URL中提取BV号"""
    match = re.search(r'BV[a-zA-Z0-9]+', url)
    if match:
        return match.group(0)
    raise ValueError("无效的B站视频链接")


async def get_video_info_and_subtitle(bvid: str) -> dict:
    """获取视频信息和字幕"""
    try:
        v = video.Video(bvid=bvid)
        info = await v.get_info()
        cid = info['cid']

        subtitle_info = await v.get_subtitle(cid=cid)

        result = {
            "title": info['title'],
            "bvid": bvid,
            "duration": info['duration'],
            "pic": info['pic'],
            "owner": info['owner']['name'],
            "subtitle_items": []
        }

        if subtitle_info and 'subtitles' in subtitle_info and subtitle_info['subtitles']:
            subtitle_url = "https:" + subtitle_info['subtitles'][0]['subtitle_url']

            async with httpx.AsyncClient() as client:
                resp = await client.get(subtitle_url)
                subtitle_data = resp.json()
                result['subtitle_items'] = subtitle_data['body']

        return result
    except Exception as e:
        return {"error": str(e)}


@app.route('/')
def index():
    return render_template('index.html')


@app.route('/api/process', methods=['POST'])
def process_video():
    data = request.json
    url = data.get('url', '')

    try:
        bvid = extract_bvid(url)
        result = asyncio.run(get_video_info_and_subtitle(bvid))
        return jsonify(result)
    except Exception as e:
        return jsonify({"error": str(e)}), 400


if __name__ == '__main__':
    app.run(debug=True, port=5000)
