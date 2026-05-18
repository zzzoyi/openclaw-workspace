# ERRORS.md - 错误记录

记录命令失败、异常、意外行为等错误。

## 文件格式

```markdown
## [ERR-YYYYMMDD-XXX] skill_or_command_name

**Logged**: ISO-8601 timestamp
**Priority**: high
**Status**: pending
**Area**: frontend | backend | infra | tests | docs | config

### Summary
Brief description of what failed

### Error
```
Actual error message or output
```

### Context
- Command/operation attempted
- Input or parameters used
- Environment details if relevant

### Suggested Fix
If identifiable, what might resolve this

### Metadata
- Reproducible: yes | no | unknown
- Related Files: path/to/file.ext
- See Also: ERR-20250110-001 (if recurring)

---
```

## 触发条件

自动记录以下情况：
- 命令返回非零退出码
- 异常或堆栈跟踪
- 意外输出或行为
- 超时或连接失败

## 优先级

| Priority | 使用场景 |
|----------|----------|
| `critical` | 阻塞核心功能、数据丢失风险、安全问题 |
| `high` | 重大影响、影响常见工作流、反复出现的问题 |
| `medium` | 中等影响、有解决方法 |
| `low` | 小麻烦、边缘情况 |

## 状态

- `pending` - 待处理
- `in_progress` - 正在处理
- `resolved` - 已解决 (添加 Resolution 说明)
- `wont_fix` - 不修复 (添加原因)
- `promoted` - 已升级到 CLAUDE.md/AGENTS.md

---

*此文件由 self-improving-agent 技能管理*
