const fs = require('node:fs')
const path = require('node:path')

// 从 Electron 运行时中剔除本项目用不到的大体积二进制，减小安装包：
// - dxcompiler.dll          仅 WebGPU / Dawn 编译着色器时需要，本项目图表走 Canvas 2D
// - vk_swiftshader.dll 等    软件 Vulkan / WebGL 回退，本项目不使用 WebGL
// 如后续引入 WebGL / WebGPU 能力，需从 PRUNE 列表中移除对应文件。
const PRUNE = ['dxcompiler.dll', 'vk_swiftshader.dll', 'vk_swiftshader_icd.json', 'vulkan-1.dll']

module.exports = async function afterPack(context) {
  if (context.electronPlatformName !== 'win32') return

  for (const name of PRUNE) {
    const target = path.join(context.appOutDir, name)
    if (!fs.existsSync(target)) continue
    const sizeMB = (fs.statSync(target).size / 1024 / 1024).toFixed(1)
    fs.rmSync(target, { force: true })
    console.log(`  • pruned ${name} (${sizeMB} MB)`)
  }
}
