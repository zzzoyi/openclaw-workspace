# LEARNINGS.md - 学习记录

记录纠正、知识差距、最佳实践等学习内容。

## 文件格式

每个条目使用以下格式：

```markdown
## [LRN-YYYYMMDD-XXX] category

**Logged**: ISO-8601 timestamp
**Priority**: low | medium | high | critical
**Status**: pending
**Area**: frontend | backend | infra | tests | docs | config

### Summary
One-line description of what was learned

### Details
Full context: what happened, what was wrong, what's correct

### Suggested Action
Specific fix or improvement to make

### Metadata
- Source: conversation | error | user_feedback
- Related Files: path/to/file.ext
- Tags: tag1, tag2
- See Also: LRN-20250110-001 (if related to existing entry)
- Pattern-Key: simplify.dead_code | harden.input_validation (optional)
- Recurrence-Count: 1 (optional)
- First-Seen: 2025-01-15 (optional)
- Last-Seen: 2025-01-15 (optional)

---
```

## Category 分类

- `correction` - 用户纠正的情况
- `knowledge_gap` - 知识差距/过时信息
- `best_practice` - 最佳实践
- `workflow` - 工作流改进

## 优先级

| Priority | 使用场景 |
|----------|----------|
| `critical` | 阻塞核心功能、数据丢失风险、安全问题 |
| `high` | 重大影响、影响常见工作流、反复出现的问题 |
| `medium` | 中等影响、有解决方法 |
| `low` | 小麻烦、边缘情况、锦上添花 |

---

*此文件由 self-improving-agent 技能管理*
