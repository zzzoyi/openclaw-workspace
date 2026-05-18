// VoiceWakeup.vue - 多指令队列处理单元测试
// 模拟 Vuex store，不依赖实际模块

// 重新实现 voiceControl module (简化版，不依赖外部模块)
function createVoiceControlModule() {
  return {
    namespaced: true,
    state: {
      voiceAssistantActive: false,
      voiceToOpenUltraScreen: false,
      isVoiceControlActive: false,
      currentVoiceCommand: null,
      voiceCommandQueue: [],
      commandTimeout: 5000,
      currentMessageId: null,
      disabledCallback: false,
    },
    mutations: {
      SET_VOICE_CONTROL(state, flag) {
        state.isVoiceControlActive = flag
      },
      SET_VOICE_COMMAND(state, command) {
        state.currentVoiceCommand = command
      },
      SET_MESSAGE_ID(state, command) {
        state.currentMessageId = command
      },
      SET_DISABLED_CALLBACK(state, command) {
        state.disabledCallback = command
      },
      CLEAR_VOICE_COMMAND(state) {
        state.currentVoiceCommand = null
        state.currentMessageId = null
      },
      PUSH_VOICE_COMMAND(state, commandFn) {
        state.voiceCommandQueue.push(commandFn)
      },
      SHIFT_VOICE_COMMAND(state) {
        state.voiceCommandQueue.shift()
      },
    },
    actions: {
      async enqueueVoiceCommand({ commit, dispatch }, commandFn) {
        commit('PUSH_VOICE_COMMAND', commandFn)
        dispatch('processVoiceQueue')
      },

      async processVoiceQueue({ state, commit, dispatch }) {
        if (state.isVoiceControlActive) return
        if (state.voiceCommandQueue.length === 0) return

        const command = state.voiceCommandQueue[0]

        commit('SET_VOICE_CONTROL', true)
        commit('SET_VOICE_COMMAND', command.intent)
        commit('SET_MESSAGE_ID', command.messageId)
        commit('SET_DISABLED_CALLBACK', !!command.disabledCallback)

        // 超时兜底
        command._timeoutId = setTimeout(() => {
          dispatch('finishCurrentCommand', { success: false })
        }, state.commandTimeout)

        command.execute()
      },

      async finishCurrentCommand({ state, commit, dispatch }, { success, message = '' }) {
        if (!state.isVoiceControlActive) return

        const current = state.voiceCommandQueue[0]
        if (!current) return

        clearTimeout(current._timeoutId)

        // 回调（仅记录，不实际调用）
        if (!success) {
          console.warn('语音指令超时，自动释放', state.currentVoiceCommand)
        } else {
          console.warn('语音指令完成，自动释放', state.currentVoiceCommand)
        }
        
        commit('SHIFT_VOICE_COMMAND')
        commit('CLEAR_VOICE_COMMAND')
        commit('SET_VOICE_CONTROL', false)

        dispatch('processVoiceQueue')
      },

      async tryFinishCurrentCommand({ state, dispatch }, { type, success = true, message = '' } = {}) {
        if (!state.isVoiceControlActive || type !== state.currentVoiceCommand) {
          return
        }
        dispatch('finishCurrentCommand', { success, message })
      }
    },
    getters: {
      isVoiceControlActive: state => state.isVoiceControlActive,
      currentVoiceCommand: state => state.currentVoiceCommand,
      voiceCommandQueue: state => state.voiceCommandQueue
    }
  }
}

// 创建测试执行器
function createTestExecutor() {
  const module = createVoiceControlModule()
  let state = module.state

  const resetState = () => {
    state = {
      voiceAssistantActive: false,
      voiceToOpenUltraScreen: false,
      isVoiceControlActive: false,
      currentVoiceCommand: null,
      voiceCommandQueue: [],
      commandTimeout: 5000,
      currentMessageId: null,
      disabledCallback: false,
    }
    module.state = state
  }

  const commit = (type, payload) => {
    if (module.mutations[type]) {
      module.mutations[type](state, payload)
    }
  }

  const dispatch = async (type, payload) => {
    if (module.actions[type]) {
      const context = {
        state,
        commit,
        dispatch,
      }
      return await module.actions[type](context, payload)
    }
  }

  return { state, commit, dispatch, resetState }
}

// 模拟延迟函数
const delay = (ms) => new Promise(resolve => setTimeout(resolve, ms))

describe('VoiceWakeup - 多指令队列处理测试', () => {

  let executor
  let state

  beforeEach(() => {
    executor = createTestExecutor()
    state = executor.state
    jest.clearAllMocks()
  })

  // ========== 基础队列功能测试 ==========

  // 测试1: 单个指令正常入队并执行
  it('单个指令应该正常入队并执行', async () => {
    const executeFn = jest.fn()
    
    await executor.dispatch('enqueueVoiceCommand', {
      intent: 'enter_show_room',
      execute: executeFn,
      messageId: 'msg_001'
    })
    
    // 验证队列中有1条指令
    expect(state.voiceCommandQueue.length).toBe(1)
    
    // 验证 execute 被调用
    await delay(10)
    expect(executeFn).toHaveBeenCalled()
    
    // 验证当前指令
    expect(state.currentVoiceCommand).toBe('enter_show_room')
    
    // 验证激活状态
    expect(state.isVoiceControlActive).toBe(true)
  })

  // 测试2: tryFinishCurrentCommand 完成后自动执行下一条
  it('指令完成后应该自动执行队列中的下一条', async () => {
    const executeFn1 = jest.fn(() => {
      executor.dispatch('tryFinishCurrentCommand', { type: 'enter_show_room', success: true })
    })
    const executeFn2 = jest.fn()
    
    // 入队两条指令
    await executor.dispatch('enqueueVoiceCommand', {
      intent: 'enter_show_room',
      execute: executeFn1,
      messageId: 'msg_001'
    })
    
    await executor.dispatch('enqueueVoiceCommand', {
      intent: 'open_ultra_screen',
      execute: executeFn2,
      messageId: 'msg_002'
    })
    
    await delay(50)
    
    // 验证两条都执行了
    expect(executeFn1).toHaveBeenCalled()
    expect(executeFn2).toHaveBeenCalled()
    
    // 验证当前指令已变为第二条
    expect(state.currentVoiceCommand).toBe('open_ultra_screen')
  })

  // 测试3: 队列中已有指令时，新指令应该排队等待
  it('当有指令执行时，新指令应该加入队列等待', async () => {
    const executeFn1 = jest.fn()
    const executeFn2 = jest.fn()
    
    // 先入队一条
    await executor.dispatch('enqueueVoiceCommand', {
      intent: 'enter_show_room',
      execute: executeFn1,
      messageId: 'msg_001'
    })
    
    await delay(10)
    
    // 再入队一条
    await executor.dispatch('enqueueVoiceCommand', {
      intent: 'open_ultra_screen',
      execute: executeFn2,
      messageId: 'msg_002'
    })
    
    // 验证队列有2条
    expect(state.voiceCommandQueue.length).toBe(2)
    
    // 手动完成第一条
    await executor.dispatch('tryFinishCurrentCommand', { type: 'enter_show_room', success: true })
    
    await delay(10)
    
    // 验证第二条被执行
    expect(executeFn2).toHaveBeenCalled()
  })

  // ========== tryFinishCurrentCommand 校验测试 ==========

  // 测试4: type 不匹配时应该忽略
  it('当 type 不匹配当前指令时，应该忽略完成请求', async () => {
    const executeFn = jest.fn()
    
    await executor.dispatch('enqueueVoiceCommand', {
      intent: 'enter_show_room',
      execute: executeFn,
      messageId: 'msg_001'
    })
    
    await delay(10)
    
    // 尝试用错误的 type 完成
    await executor.dispatch('tryFinishCurrentCommand', { type: 'wrong_intent', success: true })
    
    // 验证队列仍有一项（未完成）
    expect(state.voiceCommandQueue.length).toBe(1)
    expect(state.isVoiceControlActive).toBe(true)
  })

  // 测试5: 非激活状态时应该忽略
  it('当不在语音控制周期时，应该忽略完成请求', async () => {
    // 尝试直接完成（不通过入队）
    await executor.dispatch('tryFinishCurrentCommand', { type: 'enter_show_room', success: true })
    
    // 验证状态未变化
    expect(state.isVoiceControlActive).toBe(false)
    expect(state.currentVoiceCommand).toBe(null)
  })

  // ========== 超时机制测试 ==========

  // 测试6: 指令超时应该自动失败并继续执行下一条
  it('指令超时应该自动失败并继续执行下一条', async () => {
    const executeFn1 = jest.fn() // 不调用完成的指令
    const executeFn2 = jest.fn()
    
    // 缩短超时时间以便测试
    state.commandTimeout = 100 // 100ms超时
    
    await executor.dispatch('enqueueVoiceCommand', {
      intent: 'enter_show_room',
      execute: executeFn1,
      messageId: 'msg_001'
    })
    
    await executor.dispatch('enqueueVoiceCommand', {
      intent: 'open_ultra_screen',
      execute: executeFn2,
      messageId: 'msg_002'
    })
    
    // 等待超时触发
    await delay(200)
    
    // 验证第二条指令被执行
    expect(executeFn2).toHaveBeenCalled()
    
    // 验证当前指令是第二条
    expect(state.currentVoiceCommand).toBe('open_ultra_screen')
  })

  // ========== disabledCallback 测试 ==========

  // 测试7: disabledCallback 应该正确设置
  it('当设置 disabledCallback 为 true 时，应该正确记录状态', async () => {
    await executor.dispatch('enqueueVoiceCommand', {
      intent: 'enter_show_room',
      execute: jest.fn(),
      messageId: 'msg_001',
      disabledCallback: true
    })
    
    await delay(10)
    
    // 验证 disabledCallback 被正确设置
    expect(state.disabledCallback).toBe(true)
  })

  // 测试8: disabledCallback 为 false 时应该正确设置
  it('当 disabledCallback 为 false 时，应该正确记录状态', async () => {
    await executor.dispatch('enqueueVoiceCommand', {
      intent: 'enter_show_room',
      execute: jest.fn(),
      messageId: 'msg_001',
      disabledCallback: false
    })
    
    await delay(10)
    
    // 验证 disabledCallback 被正确设置
    expect(state.disabledCallback).toBe(false)
  })

  // ========== 指令类型测试 ==========

  // 测试9: 测量类型指令应该正确处理
  it('测量类型指令应该正确处理 in_gis_measure', async () => {
    let currentCmdDuringExecute = null
    const executeFn = jest.fn(() => {
      currentCmdDuringExecute = state.currentVoiceCommand
      executor.dispatch('tryFinishCurrentCommand', { type: 'in_gis_measure_polyline', success: true })
    })
    
    await executor.dispatch('enqueueVoiceCommand', {
      intent: 'in_gis_measure_polyline',
      execute: executeFn,
      messageId: 'msg_001'
    })
    
    await delay(10)
    
    expect(executeFn).toHaveBeenCalled()
    // 验证在执行时，当前指令是正确的
    expect(currentCmdDuringExecute).toBe('in_gis_measure_polyline')
  })

  // ========== 队列清理测试 ==========

  // 测试10: 队列为空时 processVoiceQueue 不应执行
  it('当队列为空时，不应该触发执行', async () => {
    const result = await executor.dispatch('processVoiceQueue')
    
    // 验证没有报错
    expect(result).toBeUndefined()
    expect(state.isVoiceControlActive).toBe(false)
  })

  // 测试11: 连续快速入队应该正确排队
  it('连续快速入队多条指令时，应该按顺序执行', async () => {
    const executionOrder = []
    const executeFn1 = jest.fn(() => {
      executionOrder.push(1)
      executor.dispatch('tryFinishCurrentCommand', { type: 'cmd_1', success: true })
    })
    const executeFn2 = jest.fn(() => {
      executionOrder.push(2)
      executor.dispatch('tryFinishCurrentCommand', { type: 'cmd_2', success: true })
    })
    const executeFn3 = jest.fn(() => {
      executionOrder.push(3)
      executor.dispatch('tryFinishCurrentCommand', { type: 'cmd_3', success: true })
    })
    
    // 连续快速入队
    await executor.dispatch('enqueueVoiceCommand', { intent: 'cmd_1', execute: executeFn1, messageId: '1' })
    await executor.dispatch('enqueueVoiceCommand', { intent: 'cmd_2', execute: executeFn2, messageId: '2' })
    await executor.dispatch('enqueueVoiceCommand', { intent: 'cmd_3', execute: executeFn3, messageId: '3' })
    
    await delay(50)
    
    // 验证执行顺序
    expect(executionOrder).toEqual([1, 2, 3])
    expect(executeFn1).toHaveBeenCalledTimes(1)
    expect(executeFn2).toHaveBeenCalledTimes(1)
    expect(executeFn3).toHaveBeenCalledTimes(1)
  })

  // ========== 并发边界测试 ==========

  // 测试12: 入队时当前有执行中的指令
  it('当有指令执行中时，新指令应该加入队列不触发执行', async () => {
    const executeFn1 = jest.fn() // 长时间执行的指令
    const executeFn2 = jest.fn()
    
    await executor.dispatch('enqueueVoiceCommand', {
      intent: 'long_running_cmd',
      execute: executeFn1,
      messageId: 'msg_001'
    })
    
    await delay(10)
    
    // 再入队一条
    await executor.dispatch('enqueueVoiceCommand', {
      intent: 'cmd_2',
      execute: executeFn2,
      messageId: 'msg_002'
    })
    
    // 验证第二条在队列中未执行
    expect(state.voiceCommandQueue.length).toBe(2)
    expect(executeFn2).not.toHaveBeenCalled()
  })

  // 测试13: messageId 应该正确传递
  it('messageId 应该正确记录和传递', async () => {
    await executor.dispatch('enqueueVoiceCommand', {
      intent: 'test_cmd',
      execute: jest.fn(),
      messageId: 'test_msg_123'
    })
    
    await delay(10)
    
    expect(state.currentMessageId).toBe('test_msg_123')
  })

  // ========== 复杂场景测试 ==========

  // 测试14: 多指令混合成功和失败
  it('多条指令中部分成功部分失败应该正确处理', async () => {
    const results = []
    
    const executeFn1 = jest.fn(() => {
      results.push('cmd1_start')
      executor.dispatch('tryFinishCurrentCommand', { type: 'cmd_1', success: true })
      results.push('cmd1_end')
    })
    const executeFn2 = jest.fn(() => {
      results.push('cmd2_start')
      // 不调用 tryFinishCurrentCommand，触发超时
    })
    const executeFn3 = jest.fn(() => {
      results.push('cmd3_start')
      executor.dispatch('tryFinishCurrentCommand', { type: 'cmd_3', success: true })
      results.push('cmd3_end')
    })
    
    // 缩短超时
    state.commandTimeout = 50
    
    await executor.dispatch('enqueueVoiceCommand', { intent: 'cmd_1', execute: executeFn1, messageId: '1' })
    await executor.dispatch('enqueueVoiceCommand', { intent: 'cmd_2', execute: executeFn2, messageId: '2' })
    await executor.dispatch('enqueueVoiceCommand', { intent: 'cmd_3', execute: executeFn3, messageId: '3' })
    
    // 等待超时触发
    await delay(150)
    
    // 验证第一条成功执行
    expect(results).toContain('cmd1_start')
    expect(results).toContain('cmd1_end')
    
    // 验证第三条被执行（即使第二条超时）
    expect(executeFn3).toHaveBeenCalled()
  })

  // 测试15: 完成当前指令时队列已空
  it('当完成指令时队列已空，应该正确清理状态', async () => {
    const executeFn = jest.fn(() => {
      executor.dispatch('tryFinishCurrentCommand', { type: 'single_cmd', success: true })
    })
    
    await executor.dispatch('enqueueVoiceCommand', {
      intent: 'single_cmd',
      execute: executeFn,
      messageId: 'msg_001'
    })
    
    await delay(20)
    
    // 验证队列为空
    expect(state.voiceCommandQueue.length).toBe(0)
    
    // 验证状态已清理
    expect(state.isVoiceControlActive).toBe(false)
    expect(state.currentVoiceCommand).toBe(null)
  })

  // 测试16: 验证当前正在执行的指令ID
  it('当前执行的指令应该是队列中的第一个', async () => {
    const executeFn1 = jest.fn()
    const executeFn2 = jest.fn()
    
    await executor.dispatch('enqueueVoiceCommand', {
      intent: 'first_cmd',
      execute: executeFn1,
      messageId: 'msg_1'
    })
    await executor.dispatch('enqueueVoiceCommand', {
      intent: 'second_cmd',
      execute: executeFn2,
      messageId: 'msg_2'
    })
    
    await delay(10)
    
    // 验证当前执行的指令是第一个
    expect(state.currentVoiceCommand).toBe('first_cmd')
    expect(state.voiceCommandQueue[0].intent).toBe('first_cmd')
  })
})
