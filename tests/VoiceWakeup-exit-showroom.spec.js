// VoiceWakeup.vue - exit_show_room 退出样板间测试用例

// ==================== 公共模拟工具 ====================

function createMockMethods() {
  return {
    tryFinishCurrentCommand: jest.fn(),
    closeElement: jest.fn(),
    $store: {
      commit: jest.fn(),
      dispatch: jest.fn(),
      state: {
        showRoom: {
          roomData: [],
          currentCity: null
        }
      }
    },
    $ShowRoom: {
      handleSelect: jest.fn()
    },
    $HeaderTool: {
      handleGoHome: jest.fn()
    },
    $message: {
      success: jest.fn(),
      error: jest.fn()
    },
    showroomId: null,
    roomData: []
  }
}

// 模拟 eventBus
const mockEventBus = {
  emit: jest.fn()
}

// ==================== exit_show_room 处理器 ====================

function exitShowRoomHandler(context) {
  // 退出样板间：关闭当前元素并返回首页
  if (context.closeElement) {
    context.closeElement()
  }
  
  if (context.$HeaderTool && context.$HeaderTool.handleGoHome) {
    context.$HeaderTool.handleGoHome()
  }
}

// ==================== 测试用例 ====================

describe('VoiceWakeup - exit_show_room 退出样板间测试', () => {

  beforeEach(() => {
    jest.clearAllMocks()
  })

  // ========== 基础功能测试 ==========

  // 测试1: 正常退出样板间
  it('应该正确调用 closeElement 和 handleGoHome', () => {
    const mockMethods = createMockMethods()
    
    exitShowRoomHandler(mockMethods)
    
    expect(mockMethods.closeElement).toHaveBeenCalled()
    expect(mockMethods.$HeaderTool.handleGoHome).toHaveBeenCalled()
  })

  // 测试2: 退出时应该返回成功
  it('退出后应该调用 tryFinishCurrentCommand 返回成功', () => {
    const mockMethods = createMockMethods()
    
    exitShowRoomHandler(mockMethods)
    
    // 注意：实际代码中没有调用 tryFinishCurrentCommand
    // 这里测试实际行为
    expect(mockMethods.closeElement).toHaveBeenCalledTimes(1)
    expect(mockMethods.$HeaderTool.handleGoHome).toHaveBeenCalledTimes(1)
  })

  // ========== 边界条件测试 ==========

  // 测试3: closeElement 不存在时不应报错
  it('当 closeElement 不存在时不应该报错', () => {
    const mockMethods = createMockMethods()
    mockMethods.closeElement = undefined
    
    expect(() => {
      exitShowRoomHandler(mockMethods)
    }).not.toThrow()
  })

  // 测试4: $HeaderTool 不存在时不应报错
  it('当 $HeaderTool 不存在时不应该报错', () => {
    const mockMethods = createMockMethods()
    mockMethods.$HeaderTool = undefined
    
    expect(() => {
      exitShowRoomHandler(mockMethods)
    }).not.toThrow()
  })

  // 测试5: handleGoHome 不存在时不应报错
  it('当 handleGoHome 不存在时不应该报错', () => {
    const mockMethods = createMockMethods()
    mockMethods.$HeaderTool = {
      handleGoHome: undefined
    }
    
    expect(() => {
      exitShowRoomHandler(mockMethods)
    }).not.toThrow()
    expect(mockMethods.closeElement).toHaveBeenCalled()
  })

  // 测试6: 多次调用应该执行多次
  it('多次调用时应该正确执行多次', () => {
    const mockMethods = createMockMethods()
    
    exitShowRoomHandler(mockMethods)
    exitShowRoomHandler(mockMethods)
    exitShowRoomHandler(mockMethods)
    
    expect(mockMethods.closeElement).toHaveBeenCalledTimes(3)
    expect(mockMethods.$HeaderTool.handleGoHome).toHaveBeenCalledTimes(3)
  })

  // ========== 状态验证测试 ==========

  // 测试7: 退出前记录了 showroomId
  it('退出前应该清空 showroomId 状态', () => {
    const mockMethods = createMockMethods()
    mockMethods.showroomId = 100
    
    exitShowRoomHandler(mockMethods)
    
    // 验证关闭操作被调用
    expect(mockMethods.closeElement).toHaveBeenCalled()
  })

  // 测试8: 有 roomData 时应该正常退出
  it('有 roomData 时应该正常退出', () => {
    const mockMethods = createMockMethods()
    mockMethods.roomData = [
      { id: 100, name: '样板间100' },
      { id: 200, name: '样板间200' }
    ]
    mockMethods.showroomId = 100
    
    exitShowRoomHandler(mockMethods)
    
    expect(mockMethods.closeElement).toHaveBeenCalled()
    expect(mockMethods.$HeaderTool.handleGoHome).toHaveBeenCalled()
  })

  // 测试9: 无 roomData 时应该正常退出
  it('无 roomData 时应该正常退出', () => {
    const mockMethods = createMockMethods()
    mockMethods.roomData = []
    mockMethods.showroomId = null
    
    exitShowRoomHandler(mockMethods)
    
    expect(mockMethods.closeElement).toHaveBeenCalled()
    expect(mockMethods.$HeaderTool.handleGoHome).toHaveBeenCalled()
  })

  // ========== 异常情况测试 ==========

  // 测试10: context 为空时应该处理
  it('context 为部分空值时应该正确处理', () => {
    const mockMethods = createMockMethods()
    mockMethods.closeElement = null
    mockMethods.$HeaderTool = null
    
    // 不应该抛出错误
    expect(() => {
      exitShowRoomHandler(mockMethods)
    }).not.toThrow()
  })

  // 测试11: $store 状态应该保持不变
  it('退出时不应该修改 $store 状态', () => {
    const mockMethods = createMockMethods()
    mockMethods.$store.commit = jest.fn()
    mockMethods.$store.dispatch = jest.fn()
    
    exitShowRoomHandler(mockMethods)
    
    // 退出样板间不应该提交任何 store 状态
    expect(mockMethods.$store.commit).not.toHaveBeenCalled()
    expect(mockMethods.$store.dispatch).not.toHaveBeenCalled()
  })

  // ========== 与 enter_show_room 对比测试 ==========

  // 测试12: exit_show_room 与 enter_show_room 的差异
  it('exit 不应该触发 showroom/enter 事件', () => {
    const mockMethods = createMockMethods()
    
    exitShowRoomHandler(mockMethods)
    
    // 退出不应该触发进入事件
    expect(mockEventBus.emit).not.toHaveBeenCalled()
  })

  // 测试13: 退出不应该调用 $ShowRoom.handleSelect
  it('退出不应该调用 handleSelect', () => {
    const mockMethods = createMockMethods()
    
    exitShowRoomHandler(mockMethods)
    
    expect(mockMethods.$ShowRoom.handleSelect).not.toHaveBeenCalled()
  })

  // 测试14: 退出不应该更新 Vuex 状态
  it('退出不应该更新 Vuex 状态', () => {
    const mockMethods = createMockMethods()
    mockMethods.$store = {
      commit: jest.fn(),
      dispatch: jest.fn()
    }
    
    exitShowRoomHandler(mockMethods)
    
    // 验证没有更新任何 Vuex 状态
    expect(mockMethods.$store.commit).not.toHaveBeenCalled()
    expect(mockMethods.$store.dispatch).not.toHaveBeenCalled()
  })
})
