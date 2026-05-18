# MEMORY.md - 长期记忆

记录重要信息、偏好、工作流程等。

---

## Windows Node 版本切换

### 方法

```powershell
# 1. 自动在进入目录时切换 Node 版本
fnm env --use-on-cd | Out-String | Invoke-Expression

# 2. 手动切换到指定版本
fnm use <版本号>
# 示例: fnm use v14
```

### 示例

```powershell
# 切换到 Node v14
fnm use v14

# 切换到 Node v18
fnm use v18

# 查看已安装版本
fnm list
```

### 注意事项

- 需要先安装 [fnm](https://github.com/Schniz/fnm) (Fast Node Manager)
- `--use-on-cd` 会在进入目录时自动根据 `.node-version` 或 `package.json` 切换版本

---

## 代码修改标记规范

修改代码时添加标记注释：

```javascript
// [新增] xxx - 新增的代码
// [修改] xxx - 修改的代码
// [删除] xxx - 删除的代码
// [修复] xxx - 修复的问题
```

示例：
```javascript
// [新增] 添加公共错误回调方法
sendErrorCallback() {
  // ...
}

// [修改] 修复重复回调问题
drone_action: function (answerParse) {
  // ...
}
```

---

## 用户偏好

- **禁止安装任何 skills**：未经用户明确同意，永远不要尝试安装任何 skill
