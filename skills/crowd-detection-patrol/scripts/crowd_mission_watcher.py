#!/usr/bin/env python3
"""
人员聚集巡检 MQ 监听器

功能：
  - 订阅 RabbitMQ，按 missionId 过滤
  - 监听任务事件（起飞/图片上传/降落）
  - 起飞时开启端侧 AI（person 检测）
  - 图片上传后自动下载 → YOLO 检测 → 统计人数 → 打印结果
  - 降落事件后自动关闭端侧 AI 并停止监听

Usage（SKILL 自动调用 ）:
    python scripts/crowd_mission_watcher.py \
        --mission-id 462144 \
        --device-id BLZSHENG001 \
        --stream-device-id TJYSS1PR0001 \
        --config scripts/config.json

或手动执行:
    python scripts/crowd_mission_watcher.py --mission-id 462144 --device-id 机库SN
"""

import argparse
import datetime
import json
import os
import signal
import subprocess
import sys
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

# 禁用代理
for _v in ("HTTP_PROXY", "HTTPS_PROXY", "http_proxy", "https_proxy", "ALL_PROXY", "all_proxy"):
    os.environ.pop(_v, None)


def _ts():
    return datetime.datetime.now().strftime("%Y-%m-%d %H:%M:%S")


def _wlog(msg: str, *, end: str = "\n", flush: bool = False):
    print(f"{_ts()} {msg}", file=sys.stderr, end=end, flush=flush)


def load_config(config_path: str) -> dict:
    p = Path(config_path)
    if not p.is_file():
        p = Path(__file__).parent / "config.json"
    if not p.is_file():
        return {}
    return json.loads(p.read_text(encoding="utf-8"))


def normalize_mission_id(value) -> int | None:
    if value is None:
        return None
    if isinstance(value, bool):
        return None
    if isinstance(value, int):
        return value
    if isinstance(value, float):
        return int(value)
    if isinstance(value, str):
        s = value.strip()
        if not s:
            return None
        try:
            return int(float(s))
        except ValueError:
            return None
    try:
        return int(value)
    except (TypeError, ValueError):
        return None


def extract_mission_id_from_message(msg: dict) -> int | None:
    for key in ("missionId", "mission_id"):
        if key in msg:
            mid = normalize_mission_id(msg.get(key))
            if mid is not None:
                return mid
    mid = normalize_mission_id(msg.get("id"))
    if mid is not None:
        return mid
    data = msg.get("data")
    if isinstance(data, dict):
        for key in ("missionId", "mission_id"):
            if key in data:
                mid = normalize_mission_id(data.get(key))
                if mid is not None:
                    return mid
        mid = normalize_mission_id(data.get("id"))
        if mid is not None:
            return mid
    return None


def event_type_indicates_mission_land(event_type: str) -> bool:
    if not event_type:
        return False
    if "MissionLandEvent" in event_type:
        return True
    for m in ("MissionFinishedEvent", "MissionCompleteEvent", "MissionCompletedEvent", "MissionEndedEvent", "MissionFinishEvent", "MissionOverEvent"):
        if m in event_type:
            return True
    return False


def event_type_indicates_takeoff(event_type: str) -> bool:
    if not event_type:
        return False
    return "MissionTakeOffEvent" in event_type


# ─── 端侧 AI 控制 ─────────────────────────────────────────────────────────

def send_edge_ai_ctrl(drone_device_id: str, cfg: dict, enabled: bool = True, track_mode: str = "evidence") -> bool:
    """
    向飞机下发端侧 AI 控制指令（edgeAiCtrl）
    
    enabled=True: 开启端侧 person 检测
    enabled=False: 关闭端侧 AI
    """
    if not cfg.get("edge_ai_enabled", True):
        _wlog("[watcher] edge_ai: 配置中未启用端侧 AI，跳过")
        return False
    
    drone_device_id = (drone_device_id or "").strip()
    if not drone_device_id:
        _wlog("[watcher] edge_ai: 缺少飞机 device_id，跳过")
        return False
    
    try:
        # 尝试导入 drone_raw_command
        scripts_dir = Path(__file__).parent
        drone_script = scripts_dir / "drone_raw_command.py"
        
        if not drone_script.is_file():
            # 尝试从 construction-safety-patrol 复制或使用系统路径
            alt_paths = [
                Path(__file__).parent.parent / "construction-safety-patrol" / "scripts" / "drone_raw_command.py",
                Path.home() / ".hermes" / "skills" / "drone-raw-command" / "scripts" / "drone_raw_command.py",
            ]
            for alt_path in alt_paths:
                if alt_path.is_file():
                    drone_script = alt_path
                    break
        
        if not drone_script.is_file():
            _wlog("[watcher] edge_ai: 找不到 drone_raw_command.py，跳过端侧控制")
            return False
        
        # 构建命令
        cmd = [
            sys.executable,
            str(drone_script),
            "--action", "edge_ai_ctrl",
            "--device-id", drone_device_id,
            "--enabled", str(enabled).lower(),
        ]
        
        if enabled:
            cmd.extend(["--target-class", "person"])
            if track_mode:
                cmd.extend(["--track-mode", track_mode])
        
        # 添加配置参数
        api_url = cfg.get("api_url", "")
        token = cfg.get("token", "")
        if api_url:
            cmd.extend(["--api-url", api_url])
        if token:
            cmd.extend(["--token", token])
        
        _wlog(f"[watcher] edge_ai: {'开启' if enabled else '关闭'} 端侧 AI, device={drone_device_id}")
        
        result = subprocess.run(cmd, capture_output=True, text=True, timeout=30)
        
        if result.returncode == 0:
            _wlog(f"[watcher] edge_ai: {'开启' if enabled else '关闭'} 成功")
            return True
        else:
            _wlog(f"[watcher] edge_ai: 命令失败 rc={result.returncode}, stderr={result.stderr[:200]}")
            return False
            
    except subprocess.TimeoutExpired:
        _wlog("[watcher] edge_ai: 命令超时")
        return False
    except Exception as e:
        _wlog(f"[watcher] edge_ai: 异常 {e}")
        return False


# ─── 写入进度文件 ─────────────────────────────────────────────────────

def write_progress(mission_dir: Path, event: str, message: str, **extra):
    entry = {"ts": _ts(), "event": event, "message": message, **extra}
    progress_file = mission_dir / "progress.jsonl"
    try:
        with open(progress_file, "a", encoding="utf-8") as f:
            f.write(json.dumps(entry, ensure_ascii=False) + "\n")
            f.flush()
            try:
                os.fsync(f.fileno())
            except OSError:
                pass
    except OSError as e:
        _wlog(f"[watcher] 写 progress 失败: {e}")


# ─── 图片下载 ───────────────────────���─��──────────────────────────────────────

def download_image(image_id: int, base_url: str, token: str, dest_dir: Path) -> Path | None:
    url = f"{base_url.rstrip('/')}/api/v1/mission/image/stream/{image_id}"
    try:
        import requests
        resp = requests.get(url, headers={"Authorization": token}, timeout=30)
        resp.raise_for_status()
        dest = dest_dir / f"uploaded_{image_id}.jpg"
        dest.write_bytes(resp.content)
        _wlog(f"[watcher] 图片已下载: {dest}")
        return dest
    except Exception as e:
        _wlog(f"[watcher] 图片下载失败 {url}: {e}")
        return None


# ─── 人员聚集检测 ────────────────────────────────────────────────────────────────

def detect_crowd(image_path: str, yolo_model: str, conf: float = 0.25) -> dict:
    """使用 YOLO 检测人员并统计人数。"""
    import cv2
    import numpy as np
    from ultralytics import YOLO

    model = YOLO(yolo_model)
    img_bytes = np.frombuffer(open(image_path, "rb").read(), dtype=np.uint8)
    img = cv2.imdecode(img_bytes, cv2.IMREAD_COLOR)
    if img is None:
        raise FileNotFoundError(f"无法读取图片: {image_path}")
    img_h, img_w = img.shape[:2]

    results = model(img, classes=[0], conf=conf, verbose=False)

    persons = []
    for r in results:
        for box in r.boxes:
            x1, y1, x2, y2 = box.xyxy[0].tolist()
            persons.append({
                "bbox": [round(x1, 1), round(y1, 1), round(x2, 1), round(y2, 1)],
                "confidence": round(float(box.conf[0]), 4),
            })

    total_persons = len(persons)
    is_crowded = total_persons >= 5  # 聚集阈值

    return {
        "image_path": str(image_path),
        "image_width": img_w,
        "image_height": img_h,
        "total_persons": total_persons,
        "is_crowded": is_crowded,
        "min_crowd_threshold": 5,
        "person_detections": persons,
    }


def detect_crowd_with_vlm(image_path: str, yolo_model: str, vlm_api: str, vlm_key: str, vlm_model: str, conf: float = 0.25) -> dict:
    """使用 YOLO + VLM 进行人员聚集检测。"""
    import cv2
    import numpy as np
    from ultralytics import YOLO
    import base64
    from io import BytesIO
    from PIL import Image
    import requests
    import re

    # Step 1: YOLO 人员检测
    model = YOLO(yolo_model)
    img_bytes = np.frombuffer(open(image_path, "rb").read(), dtype=np.uint8)
    img = cv2.imdecode(img_bytes, cv2.IMREAD_COLOR)
    if img is None:
        raise FileNotFoundError(f"无法读取图片: {image_path}")
    img_h, img_w = img.shape[:2]

    results = model(img, classes=[0], conf=conf, verbose=False)

    yolo_persons = []
    for r in results:
        for box in r.boxes:
            x1, y1, x2, y2 = box.xyxy[0].tolist()
            yolo_persons.append({
                "bbox": [round(x1, 1), round(y1, 1), round(x2, 1), round(y2, 1)],
                "confidence": round(float(box.conf[0]), 4),
            })

    yolo_count = len(yolo_persons)

    # Step 2: 如果 YOLO 检测到 >= 3 人，用 VLM 进一步分析
    vlm_analysis = None
    if yolo_count >= 3:
        try:
            pil_img = Image.open(image_path).convert("RGB")
            buf = BytesIO()
            pil_img.save(buf, format="JPEG", quality=85)
            b64 = base64.b64encode(buf.getvalue()).decode("utf-8")

            vlm_prompt = (
                "分析图片中的人员数量，统计场景中所有可见的人数。"
                "只返回 JSON 格式："
                '{"total_persons": 人数(数字), "is_crowded": true/false, "analysis": "分析说明"}'
                "如果人数 >= 5 人则 is_crowded 为 true。"
            )

            payload = {
                "model": vlm_model,
                "messages": [
                    {"role": "system", "content": "你是一个安全监控助手，统计人员数量。"},
                    {"role": "user", "content": [
                        {"type": "text", "text": vlm_prompt},
                        {"type": "image_url", "image_url": {"url": f"data:image/jpeg;base64,{b64}"}},
                    ]},
                ],
                "max_tokens": 512,
                "temperature": 0.1,
            }

            headers = {"Content-Type": "application/json", "Authorization": f"Bearer {vlm_key}"}
            resp = requests.post(f"{vlm_api}/chat/completions", json=payload, headers=headers, timeout=60)
            resp.raise_for_status()

            raw_text = resp.json()["choices"][0]["message"]["content"].strip()
            raw_text = re.sub(r"<\|begin_of_box\|>", "", raw_text)
            raw_text = re.sub(r"<\|end_of_box\|>", "", raw_text)
            raw_text = raw_text.strip()
            if raw_text.startswith("```"):
                lines = raw_text.splitlines()
                raw_text = "\n".join(l for l in lines if not l.startswith("```")).strip()

            vlm_analysis = json.loads(raw_text)
            _wlog(f"[watcher] VLM 分析结果: {vlm_analysis}")
        except Exception as e:
            _wlog(f"[watcher] VLM 分析失败: {e}")
            vlm_analysis = {"error": str(e)}

    total_persons = vlm_analysis.get("total_persons", yolo_count) if vlm_analysis else yolo_count
    is_crowded = vlm_analysis.get("is_crowded", total_persons >= 5) if vlm_analysis else total_persons >= 5
    vlm_text = vlm_analysis.get("analysis", "") if vlm_analysis else ""

    return {
        "image_path": str(image_path),
        "image_width": img_w,
        "image_height": img_h,
        "total_persons": total_persons,
        "is_crowded": is_crowded,
        "min_crowd_threshold": 5,
        "yolo_detected_count": yolo_count,
        "person_detections": yolo_persons,
        "vlm_analysis": vlm_analysis,
    }


# ─── 图片上传事件处理 ───────────────────────────────────────────────────────────

def handle_image_uploaded(msg: dict, cfg: dict, mission_dir: Path, yolo_model: str, use_vlm: bool):
    is_infrared = msg.get("isInfrared", 0)
    if is_infrared == 1:
        _wlog("[watcher] 红外图片，跳过")
        return None

    image_id = msg.get("imageId")
    mission_id = msg.get("missionId")
    drone_sn = msg.get("droneSn", "")

    if not image_id:
        _wlog("[watcher] 缺少 imageId，跳过")
        return None

    _wlog(f"[watcher] 处理图片 imageId={image_id} missionId={mission_id}")

    base_url = cfg.get("base_url", "")
    token = cfg.get("token", "")
    mission_dir.mkdir(parents=True, exist_ok=True)
    image_path = download_image(image_id, base_url, token, mission_dir)
    if image_path is None:
        return None

    # 人员聚集检测（端侧检测后用 YOLO 确认）
    if use_vlm:
        result = detect_crowd_with_vlm(
            image_path,
            yolo_model,
            cfg.get("vlm_api", "http://111.47.157.230:30012/v1"),
            cfg.get("vlm_key", "ikingtec-jfkFt6SHgfqsvLU5xzNNtrGbYDqnDEnW"),
            cfg.get("vlm_model", "4DIOS-VLM"),
            conf=cfg.get("yolo_conf", 0.25),
        )
    else:
        result = detect_crowd(
            image_path,
            yolo_model,
            conf=cfg.get("yolo_conf", 0.25),
        )

    # 打印结果（供 Agent 捕获）
    result_json = json.dumps(result, ensure_ascii=False)
    _wlog(f"[watcher] 聚集检测结果: {result_json}")
    print(f"[CROWD_RESULT] {result_json}", flush=True)

    # 打印 VLM 分析结果
    vlm_analysis = result.get("vlm_analysis")
    if vlm_analysis and not vlm_analysis.get("error"):
        vlm_text = vlm_analysis.get("analysis", "")
        if vlm_text:
            print(f"[VLM_ANALYSIS] {vlm_text}", flush=True)

    # 打印人数摘要（供 Agent 实时展示）
    total = result.get("total_persons", 0)
    is_crowded = result.get("is_crowded", False)
    status = "⚠️ 聚集" if is_crowded else "✅ 正常"
    print(f"[CROWD_STATUS] 检测到 {total} 人 - {status}", flush=True)

    # 写入进度
    write_progress(
        mission_dir, "image_detected",
        f"检测到 {total} 人{'（聚集）' if is_crowded else ''}",
        image_id=image_id, total_persons=total, is_crowded=is_crowded,
    )

    return result


# ─── 消息处理回调 ─────────────────────────────────────────────────────────────────

def make_callback(mission_id: int, cfg: dict, mission_dir: Path, yolo_model: str, use_vlm: bool, 
                stop_flag: list, executor: ThreadPoolExecutor, 
                stream_device_id: str = "", edge_ai_enabled: bool = True):
    watch_mid = normalize_mission_id(mission_id)
    takeoff_handled = [False]  # 用列表绕过 nonlocal

    def on_message(ch, method, properties, body):
        try:
            msg = json.loads(body)
        except Exception as e:
            _wlog(f"[watcher] JSON 解析失败: {e}")
            return

        event_type = msg.get("@type", "")
        body_mid = extract_mission_id_from_message(msg)

        _wlog(f"[RMQ] @type={event_type} missionId={body_mid}")

        if body_mid is None or body_mid != watch_mid:
            return

        _wlog(f"[watcher] 收到事件: {event_type}")

        # 起飞事件：开启端侧 AI
        if event_type_indicates_takeoff(event_type):
            if not takeoff_handled[0]:
                takeoff_handled[0] = True
                _wlog("[watcher] 飞机已起飞，开始监听图片...")
                write_progress(mission_dir, "takeoff", "飞机已起飞，开始人员聚集巡检")
                print(f"[EVENT takeoff] {_ts()} 飞机已起飞", flush=True)
                
                # 开启端侧 AI（如果启用）
                if edge_ai_enabled and stream_device_id:
                    _wlog(f"[watcher] 准备开启端侧 AI，device={stream_device_id}")
                    # 延迟 2 秒确保飞机已起飞
                    time.sleep(2)
                    edge_ok = send_edge_ai_ctrl(stream_device_id, cfg, enabled=True, track_mode="evidence")
                    if edge_ok:
                        _wlog("[watcher] 端侧 AI 已开启")
                        print(f"[EDGE_AI] 端侧 AI 已开启", flush=True)
                    else:
                        _wlog("[watcher] 端侧 AI 开启失败，继续使用图片检测")

        # 图片上传事件
        elif "MissionSingleImageUploadedEvent" in event_type:
            executor.submit(handle_image_uploaded, msg, cfg, mission_dir, yolo_model, use_vlm)

        # 降落事件：关闭端侧 AI
        elif event_type_indicates_mission_land(event_type):
            _wlog("[watcher] 任务结束，关闭端侧 AI")
            
            # 关闭端侧 AI
            if edge_ai_enabled and stream_device_id:
                edge_ok = send_edge_ai_ctrl(stream_device_id, cfg, enabled=False)
                if edge_ok:
                    _wlog("[watcher] 端侧 AI 已关闭")
                    print(f"[EDGE_AI] 端侧 AI 已关闭", flush=True)
            
            write_progress(mission_dir, "land", "任务结束")
            print(f"[EVENT land] {_ts()} 任务结束", flush=True)
            print(f"[EVENT finished]", flush=True)
            stop_flag[0] = True
            ch.stop_consuming()

    return on_message


# ─── 主程序 ─────────────────────────────────────────────────────────────────

def run_watcher(mission_id: int, dock_device_id: str, stream_device_id: str, cfg: dict, 
               yolo_model: str, use_vlm: bool = False, edge_ai_enabled: bool = True):
    try:
        import pika
    except ImportError:
        _wlog("[watcher] 缺少 pika，请执行: pip install pika")
        sys.exit(1)

    base_dir = Path(cfg.get("telemetry_file", "/tmp/hermes-safety-patrol/telemetry.json")).parent
    watch_mid = normalize_mission_id(mission_id)
    mid_key = str(watch_mid if watch_mid is not None else mission_id)
    mission_dir = base_dir / f"mission_{mid_key}"
    mission_dir.mkdir(parents=True, exist_ok=True)
    _wlog(f"[watcher] 任务目录: {mission_dir}")
    _wlog(f"[watcher] 监听 missionId={watch_mid}")
    _wlog(f"[watcher] 端侧 AI: {'开启' if edge_ai_enabled else '关闭'}")

    rmq = cfg.get("rabbitmq", {})
    host = rmq.get("host", "10.33.217.139")
    port = int(rmq.get("port", 5672))
    username = rmq.get("username", "rabbitmq")
    password = rmq.get("password", "rabbitmq")
    exchange = rmq.get("exchange", "groupEventTopic")

    stop_flag = [False]
    executor = ThreadPoolExecutor(max_workers=4, thread_name_prefix="crowd")

    credentials = pika.PlainCredentials(username, password)
    params = pika.ConnectionParameters(
        host=host, port=port,
        credentials=credentials,
        heartbeat=60,
        blocked_connection_timeout=30,
    )

    _wlog(f"[watcher] 连接 RabbitMQ {host}:{port}")
    connection = pika.BlockingConnection(params)
    channel = connection.channel()

    channel.exchange_declare(exchange=exchange, exchange_type="topic", durable=True)
    result = channel.queue_declare(queue="", exclusive=True, auto_delete=True)
    queue_name = result.method.queue
    channel.queue_bind(exchange=exchange, queue=queue_name, routing_key="#")
    _wlog(f"[watcher] 已绑定队列 {queue_name}，等待事件...")

    callback = make_callback(
        mission_id, cfg, mission_dir, yolo_model, use_vlm, 
        stop_flag, executor, stream_device_id, edge_ai_enabled
    )
    channel.basic_consume(queue=queue_name, on_message_callback=callback, auto_ack=True)

    def _on_signal(sig, frame):
        _wlog(f"[watcher] 收到信号 {sig}，退出")
        # 尝试关闭端侧 AI
        if edge_ai_enabled and stream_device_id:
            send_edge_ai_ctrl(stream_device_id, cfg, enabled=False)
        stop_flag[0] = True
        try:
            channel.stop_consuming()
        except Exception:
            pass

    signal.signal(signal.SIGINT, _on_signal)
    signal.signal(signal.SIGTERM, _on_signal)

    try:
        channel.start_consuming()
    finally:
        executor.shutdown(wait=False)
        try:
            connection.close()
        except Exception:
            pass

    _wlog("[watcher] 监听退出")


def main():
    parser = argparse.ArgumentParser(description="人员聚集巡检 MQ 监听器")
    parser.add_argument("--mission-id", required=True, type=int, help="任务ID")
    parser.add_argument("--device-id", required=True, help="机库 SN")
    parser.add_argument("--stream-device-id", default="", help="飞机 SN（端侧 AI 用）")
    parser.add_argument("--config", default=str(Path(__file__).parent / "config.json"))
    parser.add_argument("--yolo-model", default="", help="YOLO 模型路径")
    parser.add_argument("--use-vlm", action="store_true", help="启用 VLM 分析")
    parser.add_argument("--edge-ai", action="store_true", default=True, help="启用端侧 AI（默认开启）")
    parser.add_argument("--no-edge-ai", action="store_true", help="禁用端侧 AI")
    args = parser.parse_args()

    cfg = load_config(args.config)

    # YOLO 模型
    yolo_model = args.yolo_model or cfg.get("yolo_model", "yolov8n.pt")
    _wlog(f"[watcher] 使用 YOLO 模型: {yolo_model}")
    
    # 端侧 AI 配置
    edge_ai_enabled = args.edge_ai and not args.no_edge_ai
    if cfg.get("edge_ai_enabled") is False:
        edge_ai_enabled = False

    # 飞机 SN
    stream_device_id = args.stream_device_id or cfg.get("paired_drone_id", "")
    
    _wlog(f"[watcher] {'开启' if edge_ai_enabled else '关闭'} 端侧 AI")

    run_watcher(
        args.mission_id,
        args.device_id,
        stream_device_id,
        cfg,
        yolo_model,
        use_vlm=args.use_vlm,
        edge_ai_enabled=edge_ai_enabled,
    )


if __name__ == "__main__":
    main()