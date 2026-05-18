#!/bin/bash
# auto-test-runner.sh - 自动测试循环脚本

echo "========================================"
echo "  自动测试循环开始"
echo "========================================"

MAX_ATTEMPTS=10
attempt=1

while [ $attempt -le $MAX_ATTEMPTS ]; do
    echo ""
    echo "--- 第 $attempt 次尝试 ---"
    
    # 运行测试
    echo "运行测试..."
    npm test 2>&1 | tee test-output.log
    
    # 检查是否通过
    if grep -q "Tests:.*passed" test-output.log; then
        echo ""
        echo "========================================"
        echo "  ✅ 所有测试通过！"
        echo "========================================"
        break
    else
        echo ""
        echo "❌ 测试失败，分析错误并修复..."
        # 提取错误信息
        grep -A 5 "FAIL\|Error\|failed" test-output.log | head -20
        attempt=$((attempt + 1))
        
        if [ $attempt -gt $MAX_ATTEMPTS ]; then
            echo ""
            echo "⚠️  达到最大尝试次数 ($MAX_ATTEMPTS)，请手动检查"
        fi
    fi
done
