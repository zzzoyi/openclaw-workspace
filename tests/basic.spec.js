// 简单的测试用例，验证 Jest 环境正常工作

describe('基础测试', () => {
  it('should pass a simple test', () => {
    expect(1 + 1).toBe(2)
  })

  it('should handle arrays', () => {
    const arr = [1, 2, 3]
    expect(arr).toContain(2)
    expect(arr.length).toBe(3)
  })

  it('should handle objects', () => {
    const obj = { name: 'test', value: 100 }
    expect(obj.name).toBe('test')
    expect(obj).toHaveProperty('value', 100)
  })
})
