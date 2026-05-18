---
name: crowd-detection-patrol
description: 人员聚集巡检指令下发。当用户说"去某巡视区识别人员聚集"、"检查某区域人员聚集"、"某巡视区人员聚集情况"等包含具体巡视区名称的请求时触发。该 skill 直接调用 execute_command 工具下发指令，然后查询可用机库并传递机库信息。
---

# 人员聚集巡检 Skill

## 触发条件

用户提到以下关键词**且**明确提及巡视区名称：

- "识别人员聚集"
- "人员聚集"
- "有没有人聚集"
- "有多少人"
- "人多人少"

**必须**同时包含具体巡视区名称（如"天津后院"、"国能测试"、"东山风动石"、"法库"等）。

## 巡视区参数映射

| 巡视区 | longitude | latitude | altitude | showroomId |
|--------|-----------|----------|----------|-----------|
| 天津后院 | 117.XXX | 39.XXX | XX | 17 |
| 国能测试 | XXX | XXX | XXX | XXX |
| 东山风动石 | 117.2XXX | 24.5XXX | XX | XXX |
| 法库 | 123.4339481 | 42.4978896 | 200 | 197 |

## 执行逻辑（8步）

### 1. 提取巡视区名称

从用户输入中解析巡视区名称（如"法库"、"天津后院"等）。

### 2. 查找对应参数

根据巡视区名称查找对应的：
- `longitude`
- `latitude`
- `altitude`
- `showroomId`

### 3. 查询可用机库

根据巡视区参数调用机库查询接口：

```python
import requests
import json

url = "https://api-test.ikingtec.com/station-web/api/v2/open/available/dock/list"
headers = {
    "x-showroom-id": str(showroomId),
    "Authorization": "Bearer <token>",
    "Content-Type": "application/json"
}
data = {
    "latitude": latitude,
    "longitude": longitude,
    "withinRang": 3000,
    "podType": 1
}

# 打印请求参数
print("=== [available/dock/list] 请求参数 ===")
print(json.dumps({
    "url": url,
    "headers": {k: v for k, v in headers.items() if k != "Authorization"},
    "body": data
}, indent=2, ensure_ascii=False))

response = requests.post(url, headers=headers, json=data)
result = response.json()

# 打印响应
print("=== [available/dock/list] 响应 ===")
print(json.dumps(result, indent=2, ensure_ascii=False))

dock = result["data"][0]
```

### 4. 创建任务（调用 mission/save_update）

从查询结果获取第一个机库的信息，使用 SN 创建任务：

```python
import requests
import json

url = "https://api-test.ikingtec.com/station-web/api/v1/open/mission/save_update"
headers = {
    "Authorization": "Bearer <token>",
    "Content-Type": "application/json"
}
data = {
    "name": "<巡视区>巡检人员聚集任务1",
    "takeOffDockId": "<机库SN>",
    "landDockId": "<机库SN>",
    "takeOffDroneId": "<飞机SN>",
    "podType": 1,
    "routeId": 276181
}

# 打印请求参数
print("=== [mission/save_update] 请求参数 ===")
print(json.dumps(data, indent=2, ensure_ascii=False))

response = requests.post(url, headers=headers, json=data)
result = response.json()

# 打印响应
print("=== [mission/save_update] 响应 ===")
print(json.dumps(result, indent=2, ensure_ascii=False))

mission_id = result["data"]["id"]
```

**参数映射**（从可用机库接口获取）：
- `takeOffDockId` / `landDockId`: 机库的 `sn` 字段
- `takeOffDroneId`: 机库的 `pairedDevice` 字段
- `podType`: 1
- `routeId`: 276181（人员聚集巡检航线）

### 5. 确认执行（需要用户明确确认）

返回任务创建结果给用户，**等待用户明确确认后再执行任务**。

**返回给用户的信息**：
- 任务名称
- 任务ID
- 机库信息
- 航线信息
- 警告信息（如有）

**用户确认后**，再执行 Step 6。

### 6. 执行任务（调用 mission/execute）

```python
execute_url = "https://api-test.ikingtec.com/station-web/api/v1/open/mission/execute"
execute_data = {
    "missionId": mission_id
}

# 打印请求参数
print("=== [mission/execute] 请求参数 ===")
print(json.dumps(execute_data, indent=2, ensure_ascii=False))

exec_response = requests.post(execute_url, headers=headers, json=execute_data)
exec_result = exec_response.json()

# 打印响应
print("=== [mission/execute] 响应 ===")
print(json.dumps(exec_result, indent=2, ensure_ascii=False))
```

### 7. 自动启动 MQ 监听

任务执行成功后，**自动后台启动监听器**（参考 `mission_rabbitmq_watcher.py`）：

```python
import subprocess

# 后台启动监听脚本
watcher_cmd = [
    sys.executable,
    str(Path(__file__).parent / "scripts" / "crowd_mission_watcher.py"),
    "--mission-id", str(mission_id),
    "--device-id", dock_sn,
    "--stream-device-id", plane_sn,
    "--config", str(Path(__file__).parent / "scripts" / "config.json"),
    "--yolo-model", "yolov8n.pt",
    "--use-vlm",  # 可选：启用 VLM 辅助分析
    "--edge-ai",  # 默认开启端侧 AI
]

# 后台运行（不阻塞）
subprocess.Popen(watcher_cmd)

print(f"[监听已启动] missionId={mission_id}，等待图片上传...")
```

### 8. 端侧 AI 控制

监听器自动控制端侧 AI：

| 任务阶段 | 动作 |
|---------|------|
| **起飞事件** | 下发 `edge_ai_ctrl enabled=true` + target_class=person |
| **图片上传** | YOLO 检测统计人数（与端侧互补） |
| **降落事件** | 下发 `edge_ai_ctrl enabled=false` 关闭端侧 AI |

### 9. 监听输出标签

监听器会打印以下标签供 Agent 捕获：

| 标签 | 说明 |
|------|------|
| `[EVENT takeoff]` | 飞机起飞事件 |
| `[CROWD_STATUS]` | 检测到人数 + 状态（如：检测到 5 人 - ⚠️ 聚集） |
| `[CROWD_RESULT]` | 完整检测结果（JSON） |
| `[VLM_ANALYSIS]` | VLM 大模型分析结果（如果启用） |
| `[EVENT land]` | 任务结束事件 |
| `[EVENT finished]` | 监听结束标记 |

### 9. 返回执行结果

告知用户指令已下发，并展示机库信息。

## MQ 监听脚本（可选）

任务执行后，可启动 MQ 监听器实时获取上传的图片并进行人员聚集检测：

```bash
python scripts/crowd_mission_watcher.py \
    --mission-id 462144 \
    --device-id BLZSHENG001 \
    --stream-device-id TJYSS1PR0001 \
    --config scripts/config.json \
    --yolo-model yolov8n.pt \
    --use-vlm
```

### 参数说明

| 参数 | 必填 | 说明 |
|------|------|------|
| --mission-id | ✅ | 任务 ID |
| --device-id | ✅ | 机库 SN |
| --stream-device-id | - | 飞机 SN，默认与 device-id 相同 |
| --config | - | 配置文件路径 |
| --yolo-model | - | YOLO 模型路径，默认 yolov8n.pt |
| --use-vlm | - | 启用 VLM 辅助分析（YOLO 检测到 >=3 人时调用） |

### 监听输出

- `MissionSingleImageUploadedEvent`：下载图片 → YOLO 检测 → 打印 JSON 结果
- `[CROWD_RESULT]`：人员聚集检测结果（JSON）
- `[EVENT land]`：任务结束事件

### 配置文件示例 (config.json)

```json
{
  "base_url": "https://api-test.ikingtec.com",
  "token": "Bearer xxx",
  "yolo_model": "yolov8n.pt",
  "yolo_conf": 0.25,
  "vlm_api": "http://111.47.157.230:30012/v1",
  "vlm_key": "ikingtec-xxx",
  "vlm_model": "4DIOS-VLM",
  "rabbitmq": {
    "host": "10.33.217.139",
    "port": 5672,
    "username": "rabbitmq",
    "password": "rabbitmq",
    "exchange": "groupEventTopic"
  },
  "telemetry_file": "/tmp/hermes-safety-patrol/telemetry.json"
}
```

## 示例

| 用户输入 | 触发 |
|---------|------|
| "去天津后院识别人员聚集" | ✅ |
| "去法库识别人员聚集情况" | ✅ |
| "识别人员聚集" | ❌ (无区域名称) |