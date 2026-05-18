# FEATURE_REQUESTS.md - 功能请求记录

记录用户请求的但当前不支持的功能。

## 文件格式

```markdown
## [FEAT-YYYYMMDD-XXX] capability_name

**Logged**: ISO-8601 timestamp
**Priority**: medium
**Status**: pending
**Area**: frontend | backend | infra | tests | docs | config

### Requested Capability
What the user wanted to do

### User Context
Why they needed it, what problem they're solving

### Complexity Estimate
simple | medium | complex

### Suggested Implementation
How this could be built, what it might extend

### Metadata
- Frequency: first_time | recurring
- Related Features: existing_feature_name

---
```

## 触发条件

自动记录以下情况：
- "Can you also..."
- "I wish you could..."
- "Is there a way to..."
- "Why can't you..."
- 用户请求当前不存在的功能

## 优先级

| Priority | 使用场景 |
|----------|----------|
| `critical` | 阻塞核心功能 |
| `high` | 重要功能缺失 |
| `medium` | 一般功能请求 |
| `low` | 锦上添花 |

## 状态

- `pending` - 待处理
- `in_progress` - 正在实现
- `implemented` - 已实现
- `wont_do` - 不会做 (添加原因)
- `promoted` - 已升级为独立技能

---

*此文件由 self-improving-agent 技能管理*
