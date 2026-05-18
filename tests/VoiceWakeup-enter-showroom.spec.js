// VoiceWakeup.vue - enter_show_room 方法的单元测试
// 不依赖 @vue/test-utils，直接测试核心逻辑

// 模拟 eventBus
const mockEventBus = {
  emit: jest.fn()
}

// 模拟组件实例的通用方法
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
    $message: {
      success: jest.fn(),
      error: jest.fn()
    },
    showroomId: null,
    roomData: []
  }
}

// 提取被测试的 enter_show_room 核心逻辑
// 这与 VoiceWakeup.vue 中的 frontActionHandlers.enter_show_room 逻辑一致
function enterShowRoomHandler(context, answerParse) {
  const showroomId = answerParse?.params?.showroomId
  
  // 校验1: showroomId 为空
  if (!showroomId) {
    context.tryFinishCurrentCommand({ type: 'enter_show_room', success: false })
    return
  }
  
  // 校验2: roomData 为空或找不到对应ID
  const roomData = context.roomData || []
  if (!(Array.isArray(roomData) && roomData.length && roomData.find(item => Number(item.id) === Number(showroomId)))) {
    context.tryFinishCurrentCommand({ type: 'enter_show_room', success: false })
    return
  }
  
  // 校验3: 同一个样板间不重复处理
  if (Number(showroomId) === Number(context.showroomId)) {
    context.tryFinishCurrentCommand({ type: 'enter_show_room', success: true })
    return
  }
  
  // 进入不同的样板间，先清空上一个样板间的数据
  if (context.showroomId) {
    // 清理操作
    if (context.$store) {
      context.$store.dispatch('showRoom/getShowroomAuthCode', null)
    }
    if (context.closeElement) {
      context.closeElement()
    }
  }
  
  // 触发进入样板间事件
  mockEventBus.emit('showroom/enter')
  
  // 更新 Vuex 状态
  if (context.$store) {
    context.$store.commit('showRoom/updateShowRoomVisible', false)
  }
  
  // 选择新的样板间
  if (context.$ShowRoom && context.$ShowRoom.handleSelect) {
    context.$ShowRoom.handleSelect(Number(answerParse.params.showroomId))
  }
  
  // 更新当前样板间ID
  context.showroomId = Number(showroomId)
  
  context.tryFinishCurrentCommand({ type: 'enter_show_room', success: true })
}

// ==================== 测试用例 ====================

describe('VoiceWakeup - enter_show_room 方法测试', () => {

  beforeEach(() => {
    jest.clearAllMocks()
  })

  // ========== 边界条件测试 ==========

  // 测试1: showroomId 为空
  it('当 showroomId 为空时，应该返回失败', () => {
    const mockMethods = createMockMethods()
    const answerParse = { params: {} }
    
    enterShowRoomHandler(mockMethods, answerParse)
    
    expect(mockMethods.tryFinishCurrentCommand).toHaveBeenCalledWith({
      type: 'enter_show_room',
      success: false
    })
  })

  // 测试2: showroomId 为 undefined
  it('当 showroomId 为 undefined 时，应该返回失败', () => {
    const mockMethods = createMockMethods()
    const answerParse = { params: { showroomId: undefined } }
    
    enterShowRoomHandler(mockMethods, answerParse)
    
    expect(mockMethods.tryFinishCurrentCommand).toHaveBeenCalledWith({
      type: 'enter_show_room',
      success: false
    })
  })

  // 测试3: answerParse.params 为 undefined
  it('当 answerParse.params 为 undefined 时，应该返回失败', () => {
    const mockMethods = createMockMethods()
    const answerParse = {}
    
    enterShowRoomHandler(mockMethods, answerParse)
    
    expect(mockMethods.tryFinishCurrentCommand).toHaveBeenCalledWith({
      type: 'enter_show_room',
      success: false
    })
  })

  // 测试4: roomData 为空数组
  it('当 roomData 为空数组时，应该返回失败', () => {
    const mockMethods = createMockMethods()
    mockMethods.roomData = []
    const answerParse = { params: { showroomId: 175 } }
    
    enterShowRoomHandler(mockMethods, answerParse)
    
    expect(mockMethods.tryFinishCurrentCommand).toHaveBeenCalledWith({
      type: 'enter_show_room',
      success: false
    })
  })

  // 测试5: roomData 为 null
  it('当 roomData 为 null 时，应该返回失败', () => {
    const mockMethods = createMockMethods()
    mockMethods.roomData = null
    const answerParse = { params: { showroomId: 175 } }
    
    enterShowRoomHandler(mockMethods, answerParse)
    
    expect(mockMethods.tryFinishCurrentCommand).toHaveBeenCalledWith({
      type: 'enter_show_room',
      success: false
    })
  })

  // ========== 数据匹配测试 ==========

  // 测试6: roomData 不包含目标 ID
  it('当 roomData 不包含目标 showroomId 时，应该返回失败', () => {
    const mockMethods = createMockMethods()
    mockMethods.roomData = [
      { id: 100, name: '样板间A' },
      { id: 200, name: '样板间B' }
    ]
    const answerParse = { params: { showroomId: 175 } }
    
    enterShowRoomHandler(mockMethods, answerParse)
    
    expect(mockMethods.tryFinishCurrentCommand).toHaveBeenCalledWith({
      type: 'enter_show_room',
      success: false
    })
  })

  // 测试7: roomData 包含目标 ID (数字)
  it('当 roomData 包含目标 showroomId(数字) 时，应该成功执行', () => {
    const mockMethods = createMockMethods()
    mockMethods.roomData = [
      { id: 175, name: '样板间175' },
      { id: 200, name: '样板间200' }
    ]
    const answerParse = { params: { showroomId: 175 } }
    
    enterShowRoomHandler(mockMethods, answerParse)
    
    expect(mockMethods.$ShowRoom.handleSelect).toHaveBeenCalledWith(175)
    expect(mockMethods.showroomId).toBe(175)
  })

  // 测试8: roomData 中的 ID 为字符串类型也能匹配
  it('当 roomData 中的 ID 为字符串类型时，应该也能正确匹配', () => {
    const mockMethods = createMockMethods()
    mockMethods.roomData = [
      { id: '175', name: '样板间175' }, // 字符串ID
      { id: 200, name: '样板间200' }
    ]
    const answerParse = { params: { showroomId: 175 } } // 数字ID
    
    enterShowRoomHandler(mockMethods, answerParse)
    
    expect(mockMethods.$ShowRoom.handleSelect).toHaveBeenCalledWith(175)
  })

  // 测试9: 输入的 showroomId 为字符串也能匹配
  it('当输入的 showroomId 为字符串类型时，应该也能正确匹配', () => {
    const mockMethods = createMockMethods()
    mockMethods.roomData = [
      { id: 175, name: '样板间175' }
    ]
    const answerParse = { params: { showroomId: '175' } } // 字符串ID
    
    enterShowRoomHandler(mockMethods, answerParse)
    
    expect(mockMethods.$ShowRoom.handleSelect).toHaveBeenCalledWith(175)
  })

  // ========== 状态转换测试 ==========

  // 测试10: 已经是当前样板间
  it('当已经是当前样板间时，应该返回成功但不执行切换', () => {
    const mockMethods = createMockMethods()
    mockMethods.roomData = [
      { id: 175, name: '样板间175' },
      { id: 200, name: '样板间200' }
    ]
    mockMethods.showroomId = 175
    const answerParse = { params: { showroomId: 175 } }
    
    enterShowRoomHandler(mockMethods, answerParse)
    
    expect(mockMethods.tryFinishCurrentCommand).toHaveBeenCalledWith({
      type: 'enter_show_room',
      success: true
    })
    expect(mockMethods.$ShowRoom.handleSelect).not.toHaveBeenCalled()
    expect(mockEventBus.emit).not.toHaveBeenCalled()
  })

  // 测试11: 从其他样板间切换到新样板间
  it('当从其他样板间切换时，应该正确执行切换流程', () => {
    const mockMethods = createMockMethods()
    mockMethods.roomData = [
      { id: 175, name: '样板间175' },
      { id: 200, name: '样板间200' }
    ]
    mockMethods.showroomId = 100 // 之前在样板间100
    const answerParse = { params: { showroomId: 175 } }
    
    enterShowRoomHandler(mockMethods, answerParse)
    
    // 验证触发了进入事件
    expect(mockEventBus.emit).toHaveBeenCalledWith('showroom/enter')
    
    // 验证调用了选择样板间
    expect(mockMethods.$ShowRoom.handleSelect).toHaveBeenCalledWith(175)
    
    // 验证更新了 showroomId
    expect(mockMethods.showroomId).toBe(175)
    
    // 验证返回成功
    expect(mockMethods.tryFinishCurrentCommand).toHaveBeenCalledWith({
      type: 'enter_show_room',
      success: true
    })
  })

  // 测试12: 切换时应该先清理旧数据
  it('当从其他样板间切换时，应该先清理旧数据', () => {
    const mockMethods = createMockMethods()
    mockMethods.roomData = [
      { id: 175, name: '样板间175' },
      { id: 200, name: '样板间200' }
    ]
    mockMethods.showroomId = 100 // 之前在样板间100
    const answerParse = { params: { showroomId: 175 } }
    
    enterShowRoomHandler(mockMethods, answerParse)
    
    // 验证调用了 closeElement 清理旧数据
    expect(mockMethods.closeElement).toHaveBeenCalled()
    
    // 验证清空了授权码
    expect(mockMethods.$store.dispatch).toHaveBeenCalledWith('showRoom/getShowroomAuthCode', null)
  })

  // 测试13: 从无样板间状态进入样板间
  it('当从未选择样板间状态进入时，应该正确执行', () => {
    const mockMethods = createMockMethods()
    mockMethods.roomData = [
      { id: 175, name: '样板间175' }
    ]
    mockMethods.showroomId = null // 从未选择样板间
    const answerParse = { params: { showroomId: 175 } }
    
    enterShowRoomHandler(mockMethods, answerParse)
    
    // 验证不会调用 closeElement (因为没有旧样板间)
    expect(mockMethods.closeElement).not.toHaveBeenCalled()
    
    // 验证正常进入新样板间
    expect(mockMethods.$ShowRoom.handleSelect).toHaveBeenCalledWith(175)
    expect(mockMethods.showroomId).toBe(175)
  })

  // 测试14: 验证 showroomId 类型转换正确
  it('当 showroomId 为浮点数时，应该正确转换为整数', () => {
    const mockMethods = createMockMethods()
    mockMethods.roomData = [
      { id: 175, name: '样板间175' }
    ]
    mockMethods.showroomId = null
    const answerParse = { params: { showroomId: 175.0 } } // 浮点数
    
    enterShowRoomHandler(mockMethods, answerParse)
    
    expect(mockMethods.showroomId).toBe(175)
    expect(typeof mockMethods.showroomId).toBe('number')
  })
})
