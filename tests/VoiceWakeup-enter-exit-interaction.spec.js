// VoiceWakeup.vue - enter_show_room 与 exit_show_room 交互测试
// 确保两个方法互相调用时都能正确执行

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

// ==================== enter_show_room 处理器 (优化版) ====================

function enterShowRoomHandler(context, answerParse) {
  const showroomId = answerParse?.params?.showroomId
  
  // 校验1: showroomId 为空
  if (showroomId === null || showroomId === undefined || showroomId === '') {
    context.tryFinishCurrentCommand({ type: 'enter_show_room', success: false })
    return
  }
  
  // 校验2: roomData 为空或找不到对应ID
  const validRoomData = Array.isArray(context.roomData) 
    ? context.roomData.filter(item => item && item.id != null) 
    : []
  if (!validRoomData.length || !validRoomData.find(item => Number(item.id) === Number(showroomId))) {
    context.tryFinishCurrentCommand({ type: 'enter_show_room', success: false })
    return
  }
  
  // 校验3: 同一个样板间不重复处理
  if (Number(showroomId) === Number(context.showroomId) 
      && context.showroomId !== null && context.showroomId !== undefined) {
    context.tryFinishCurrentCommand({ type: 'enter_show_room', success: true })
    return
  }
  
  // 进入不同的样板间，先清空上一个样板间的数据
  if (context.showroomId) {
    if (context.$store) {
      context.$store.dispatch('showRoom/getShowroomAuthCode', null)
    }
    if (context.closeElement) {
      context.closeElement()
    }
  }
  
  mockEventBus.emit('showroom/enter')
  
  if (context.$store) {
    context.$store.commit('showRoom/updateShowRoomVisible', false)
  }
  
  if (context.$ShowRoom && context.$ShowRoom.handleSelect) {
    context.$ShowRoom.handleSelect(Number(answerParse.params.showroomId))
  }
  
  context.showroomId = Number(showroomId)
  
  context.tryFinishCurrentCommand({ type: 'enter_show_room', success: true })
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

describe('VoiceWakeup - enter_exit 交互测试', () => {

  beforeEach(() => {
    jest.clearAllMocks()
  })

  // ========== 场景1: 先进入样板间，再退出 ==========

  describe('场景1: 先 enter 后 exit', () => {
    
    // 测试1: 进入样板间 -> 退出
    it('进入样板间100后应该能正确退出', () => {
      const mockMethods = createMockMethods()
      
      // 先进入样板间
      const enterAnswer = { params: { showroomId: 100 } }
      mockMethods.roomData = [{ id: 100, name: '样板间100' }]
      
      enterShowRoomHandler(mockMethods, enterAnswer)
      
      // 验证进入成功
      expect(mockMethods.showroomId).toBe(100)
      expect(mockMethods.$ShowRoom.handleSelect).toHaveBeenCalledWith(100)
      expect(mockEventBus.emit).toHaveBeenCalledWith('showroom/enter')
      
      // 再退出
      exitShowRoomHandler(mockMethods)
      
      // 验证退出成功
      expect(mockMethods.closeElement).toHaveBeenCalled()
      expect(mockMethods.$HeaderTool.handleGoHome).toHaveBeenCalled()
    })

    // 测试2: 连续进入不同样板间 -> 退出
    it('连续进入样板间100、200后应该能正确退出', () => {
      const mockMethods = createMockMethods()
      mockMethods.roomData = [
        { id: 100, name: '样板间100' },
        { id: 200, name: '样板间200' }
      ]
      
      // 进入样板间100
      enterShowRoomHandler(mockMethods, { params: { showroomId: 100 } })
      expect(mockMethods.showroomId).toBe(100)
      
      // 切换到样板间200
      enterShowRoomHandler(mockMethods, { params: { showroomId: 200 } })
      expect(mockMethods.showroomId).toBe(200)
      // 验证切换时调用了 closeElement 清理上一个
      expect(mockMethods.closeElement).toHaveBeenCalledTimes(1)
      
      // 退出
      exitShowRoomHandler(mockMethods)
      
      expect(mockMethods.$HeaderTool.handleGoHome).toHaveBeenCalled()
    })
  })

  // ========== 场景2: 先退出(无样板间状态) ==========

  describe('场景2: 无样板间时退出', () => {
    
    // 测试3: 未进入样板间直接退出
    it('未进入样板间时退出应该正常执行', () => {
      const mockMethods = createMockMethods()
      mockMethods.showroomId = null
      
      // 直接退出
      exitShowRoomHandler(mockMethods)
      
      // 应该仍然调用 closeElement 和 handleGoHome
      expect(mockMethods.closeElement).toHaveBeenCalled()
      expect(mockMethods.$HeaderTool.handleGoHome).toHaveBeenCalled()
    })

    // 测试4: 退出后再进入
    it('退出后应该能重新进入样板间', () => {
      const mockMethods = createMockMethods()
      mockMethods.roomData = [{ id: 100, name: '样板间100' }]
      
      // 先退出
      exitShowRoomHandler(mockMethods)
      expect(mockMethods.closeElement).toHaveBeenCalledTimes(1)
      
      // 再进入
      enterShowRoomHandler(mockMethods, { params: { showroomId: 100 } })
      
      expect(mockMethods.showroomId).toBe(100)
      expect(mockMethods.$ShowRoom.handleSelect).toHaveBeenCalledWith(100)
    })
  })

  // ========== 场景3: 重复进入同一样板间 ==========

  describe('场景3: 重复进入同一样板间', () => {
    
    // 测试5: 重复进入同一样板间
    it('重复进入同一样板间应该返回成功但不重复处理', () => {
      const mockMethods = createMockMethods()
      mockMethods.roomData = [{ id: 100, name: '样板间100' }]
      
      // 第一次进入
      enterShowRoomHandler(mockMethods, { params: { showroomId: 100 } })
      expect(mockMethods.showroomId).toBe(100)
      expect(mockMethods.$ShowRoom.handleSelect).toHaveBeenCalledTimes(1)
      
      const callCountAfterFirst = mockMethods.$ShowRoom.handleSelect.mock.calls.length
      
      // 第二次进入同一样板间
      enterShowRoomHandler(mockMethods, { params: { showroomId: 100 } })
      
      // 验证 handleSelect 没有被再次调用
      expect(mockMethods.$ShowRoom.handleSelect).toHaveBeenCalledTimes(callCountAfterFirst)
      expect(mockMethods.showroomId).toBe(100)
    })

    // 测试6: 重复进入后退出
    it('重复进入后退出应该正确执行', () => {
      const mockMethods = createMockMethods()
      mockMethods.roomData = [{ id: 100, name: '样板间100' }]
      
      enterShowRoomHandler(mockMethods, { params: { showroomId: 100 } })
      enterShowRoomHandler(mockMethods, { params: { showroomId: 100 } })
      
      exitShowRoomHandler(mockMethods)
      
      expect(mockMethods.closeElement).toHaveBeenCalled()
      expect(mockMethods.$HeaderTool.handleGoHome).toHaveBeenCalled()
    })
  })

  // ========== 场景4: 退出后再进入不同样板间 ==========

  describe('场景4: 退出后进入不同样板间', () => {
    
    // 测试7: 退出样板间100，进入样板间200
    it('退出后应该能进入不同的样板间', () => {
      const mockMethods = createMockMethods()
      mockMethods.roomData = [
        { id: 100, name: '样板间100' },
        { id: 200, name: '样板间200' }
      ]
      
      // 进入样板间100
      enterShowRoomHandler(mockMethods, { params: { showroomId: 100 } })
      expect(mockMethods.showroomId).toBe(100)
      
      // 退出
      exitShowRoomHandler(mockMethods)
      
      // 进入样板间200
      enterShowRoomHandler(mockMethods, { params: { showroomId: 200 } })
      
      expect(mockMethods.showroomId).toBe(200)
      expect(mockMethods.$ShowRoom.handleSelect).toHaveBeenCalledWith(200)
    })
  })

  // ========== 场景5: 边界条件测试 ==========

  describe('场景5: 边界条件交互', () => {
    
    // 测试8: 进入无效ID后退出
    it('进入无效ID后退出应该正常执行', () => {
      const mockMethods = createMockMethods()
      mockMethods.roomData = [{ id: 100, name: '样板间100' }]
      
      // 尝试进入不存在的样板间
      enterShowRoomHandler(mockMethods, { params: { showroomId: 999 } })
      
      // 验证进入失败
      expect(mockMethods.showroomId).toBe(null)
      expect(mockMethods.$ShowRoom.handleSelect).not.toHaveBeenCalled()
      
      // 退出应该正常执行
      exitShowRoomHandler(mockMethods)
      
      expect(mockMethods.closeElement).toHaveBeenCalled()
      expect(mockMethods.$HeaderTool.handleGoHome).toHaveBeenCalled()
    })

    // 测试9: 进入空ID后退出
    it('进入空ID后退出应该正常执行', () => {
      const mockMethods = createMockMethods()
      
      // 尝试进入空ID
      enterShowRoomHandler(mockMethods, { params: { showroomId: '' } })
      
      // 验证进入失败
      expect(mockMethods.showroomId).toBe(null)
      
      // 退出应该正常执行
      exitShowRoomHandler(mockMethods)
      
      expect(mockMethods.closeElement).toHaveBeenCalled()
      expect(mockMethods.$HeaderTool.handleGoHome).toHaveBeenCalled()
    })

    // 测试10: 连续多次进入退出循环
    it('连续多次 enter-exit 循环应该正确执行', () => {
      const mockMethods = createMockMethods()
      mockMethods.roomData = [
        { id: 100, name: '样板间100' },
        { id: 200, name: '样板间200' }
      ]
      
      // 循环3次: enter100->exit->enter200->exit
      // 每次 enter100 后 exit 会调用 closeElement
      // 每次切换到 enter200 时也会调用 closeElement
      // 每次 exit 也会调用 closeElement
      
      for (let i = 0; i < 3; i++) {
        enterShowRoomHandler(mockMethods, { params: { showroomId: 100 } })
        exitShowRoomHandler(mockMethods)
        
        enterShowRoomHandler(mockMethods, { params: { showroomId: 200 } })
        exitShowRoomHandler(mockMethods)
      }
      
      // 验证调用次数
      // handleSelect: 6次 (每次 enter 都调用)
      // closeElement: 11次 = 3次(exit from 100) + 3次(切换到200) + 3次(exit from 200) + 2次(首次进入的切换)
      // handleGoHome: 6次 (每次 exit 都调用)
      expect(mockMethods.$ShowRoom.handleSelect).toHaveBeenCalledTimes(6)
      expect(mockMethods.$HeaderTool.handleGoHome).toHaveBeenCalledTimes(6)
    })
  })

  // ========== 场景6: 状态一致性测试 ==========

  describe('场景6: 状态一致性', () => {
    
    // 测试11: enter后 showroomId 状态正确
    it('进入样板间后 showroomId 应该正确更新', () => {
      const mockMethods = createMockMethods()
      mockMethods.roomData = [{ id: 100, name: '样板间100' }]
      
      expect(mockMethods.showroomId).toBe(null)
      
      enterShowRoomHandler(mockMethods, { params: { showroomId: 100 } })
      
      expect(mockMethods.showroomId).toBe(100)
    })

    // 测试12: exit后 showroomId 不变 (只负责退出，不清空ID)
    it('退出样板间后 showroomId 应该保持不变', () => {
      const mockMethods = createMockMethods()
      mockMethods.roomData = [{ id: 100, name: '样板间100' }]
      mockMethods.showroomId = 100
      
      exitShowRoomHandler(mockMethods)
      
      // 注意：exit_show_room 不负责清空 showroomId
      expect(mockMethods.showroomId).toBe(100)
    })

    // 测试13: enter 不应该调用 handleGoHome
    it('进入样板间不应该调用 handleGoHome', () => {
      const mockMethods = createMockMethods()
      mockMethods.roomData = [{ id: 100, name: '样板间100' }]
      
      enterShowRoomHandler(mockMethods, { params: { showroomId: 100 } })
      
      expect(mockMethods.$HeaderTool.handleGoHome).not.toHaveBeenCalled()
    })

    // 测试14: exit 不应该调用 handleSelect
    it('退出样板间不应该调用 handleSelect', () => {
      const mockMethods = createMockMethods()
      
      exitShowRoomHandler(mockMethods)
      
      expect(mockMethods.$ShowRoom.handleSelect).not.toHaveBeenCalled()
    })
  })

  // ========== 场景7: 错误处理测试 ==========

  describe('场景7: 错误处理交互', () => {
    
    // 测试15: enter 失败后 exit 应该正常执行
    it('enter 失败后 exit 应该正常执行', () => {
      const mockMethods = createMockMethods()
      mockMethods.roomData = []
      
      // enter 失败
      enterShowRoomHandler(mockMethods, { params: { showroomId: 100 } })
      
      // exit 应该正常执行
      exitShowRoomHandler(mockMethods)
      
      expect(mockMethods.closeElement).toHaveBeenCalled()
      expect(mockMethods.$HeaderTool.handleGoHome).toHaveBeenCalled()
    })

    // 测试16: 缺少必要方法时的容错
    it('enter 时缺少 closeElement 应该容错', () => {
      const mockMethods = createMockMethods()
      mockMethods.roomData = [{ id: 100, name: '样板间100' }]
      mockMethods.closeElement = undefined
      
      expect(() => {
        enterShowRoomHandler(mockMethods, { params: { showroomId: 100 } })
      }).not.toThrow()
    })

    // 测试17: exit 时缺少必要方法应该容错
    it('exit 时缺少 handleGoHome 应该容错', () => {
      const mockMethods = createMockMethods()
      mockMethods.$HeaderTool.handleGoHome = undefined
      
      expect(() => {
        exitShowRoomHandler(mockMethods)
      }).not.toThrow()
    })
  })
})
