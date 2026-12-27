// Draws scene.metal on the graphics chip. Usage: render <shot.json> <out.png>
import CoreGraphics
import Foundation
import ImageIO
import Metal

struct Shot: Decodable {
  var width: Int, height: Int, mode: Int, samples: Int
  var cam: [Float], view: [Float], at: [[Float]]?, lamps: [[Float]]?, poses: [[Float]]?, columns: Int?
  var crop: [Int]?
}
func fail(_ text: String) -> Never { FileHandle.standardError.write((text + "\n").data(using: .utf8)!); exit(1) }

let started = Date()
let folder = URL(fileURLWithPath: CommandLine.arguments[0]).deletingLastPathComponent()
let shot = try JSONDecoder().decode(Shot.self, from: Data(contentsOf: URL(fileURLWithPath: CommandLine.arguments[1])))
guard let gpu = MTLCreateSystemDefaultDevice(), let queue = gpu.makeCommandQueue() else { fail("No graphics chip") }
let source = try String(contentsOf: URL(fileURLWithPath: ProcessInfo.processInfo.environment["SCENE"] ?? folder.appendingPathComponent("scene.metal").path), encoding: .utf8)
let options = MTLCompileOptions()
let library: MTLLibrary
do { library = try gpu.makeLibrary(source: source, options: options) } catch { fail("\(error)") }
let stages = try ["aim", "hit", "shade", "reach", "keep"].map { try gpu.makeComputePipelineState(function: library.makeFunction(name: $0)!) }
print("ready in \(Int(Date().timeIntervalSince(started))) s"); fflush(stdout)
let side = 128
let paths = gpu.makeBuffer(length: side * side * 256, options: .storageModePrivate)!

let (W, H) = (shot.width, shot.height)
let poses = shot.poses ?? [[0, 0, 0, 0]]
let columns = shot.columns ?? 1, rows = (poses.count + columns - 1) / columns
var sheet = [UInt8](repeating: 0, count: W * columns * H * rows * 4)

func film(_ x: Float) -> Float { max(0, min(1, (x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14))) }

for (n, pose) in poses.enumerated() {
  let buffer = gpu.makeBuffer(length: W * H * 16, options: .storageModeShared)!
  memset(buffer.contents(), 0, W * H * 16)
  let crop = shot.crop ?? [0, 0, W, H]
  let perPass = 1, passes = shot.samples
  for pass in 0..<passes {
    for y in stride(from: crop[1], to: crop[3], by: side) {
      for x in stride(from: crop[0], to: crop[2], by: side) {
        var f = shot.cam + shot.view
        for i in 0..<8 { f += i < (shot.at?.count ?? 0) ? shot.at![i] : [0, 0, 0, 1] }
        for i in 0..<6 { f += i < (shot.lamps?.count ?? 0) ? shot.lamps![i] + [1, 0] : [0, 0, 0, 0] }
        f += pose
        let command = queue.makeCommandBuffer()!, encoder = command.makeComputeCommandEncoder()!
        encoder.setBuffer(paths, offset: 0, index: 0)
        encoder.setBuffer(buffer, offset: 0, index: 2)
        for (stage, depth) in [(0, 0), (1, 0), (2, 0), (3, 0), (1, 1), (2, 1), (3, 1), (4, 0)] {
          var data = f.withUnsafeBytes { Data($0) }
          let ints: [Int32] = [Int32(W), Int32(H), Int32(shot.mode), Int32(perPass), Int32(x), Int32(y), Int32(pass + n * 101), Int32(depth)]
          data.append(ints.withUnsafeBytes { Data($0) })
          encoder.setComputePipelineState(stages[stage])
          data.withUnsafeBytes { encoder.setBytes($0.baseAddress!, length: data.count, index: 1) }
          encoder.dispatchThreads(MTLSize(width: min(side, crop[2] - x), height: min(side, crop[3] - y), depth: 1), threadsPerThreadgroup: MTLSize(width: 8, height: 8, depth: 1))
          encoder.memoryBarrier(scope: .buffers)
        }
        encoder.endEncoding()
        command.commit()
        command.waitUntilCompleted()
        if let error = command.error { fail("Drawing failed: \(error)") }
      }
    }
    if pass % 8 == 0 { print("pass \(pass + 1)/\(passes), \(Int(Date().timeIntervalSince(started))) s"); fflush(stdout) }
  }
  let light = buffer.contents().bindMemory(to: Float.self, capacity: W * H * 4), exposure = shot.view[1], count = Float(passes * perPass)
  for y in 0..<H { for x in 0..<W {
    let i = (y * W + x) * 4, o = ((n / columns * H + y) * W * columns + n % columns * W + x) * 4, alpha = light[i + 3] / count
    for c in 0..<3 { sheet[o + c] = UInt8(pow(film(light[i + c] / max(light[i + 3], 1e-6) * exposure), 1 / 2.2) * min(alpha, 1) * 255 + 0.5) }
    sheet[o + 3] = UInt8(min(alpha, 1) * 255 + 0.5)
  } }
}
if shot.mode == 0 { // smooth away the last grain without touching edges
  let a = UnsafeMutablePointer<UInt8>.allocate(capacity: sheet.count), b = UnsafeMutablePointer<UInt8>.allocate(capacity: sheet.count)
  a.initialize(from: sheet, count: sheet.count); b.initialize(from: sheet, count: sheet.count)
  DispatchQueue.concurrentPerform(iterations: H) { y in
      for x in 0..<W {
        let i = (y * W + x) * 4; var sum = SIMD3<Float>(), total: Float = 0
        let c = SIMD3<Float>(Float(a[i]), Float(a[i + 1]), Float(a[i + 2]))
        for v in max(0, y - 2)...min(H - 1, y + 2) { for u in max(0, x - 2)...min(W - 1, x + 2) {
          let j = (v * W + u) * 4, d = SIMD3<Float>(Float(a[j]), Float(a[j + 1]), Float(a[j + 2])), e = d - c
          let w = exp(-(e * e).sum() / 620 - Float((u - x) * (u - x) + (v - y) * (v - y)) * 0.22); sum += d * w; total += w
        } }
        for k in 0..<3 { b[i + k] = UInt8(sum[k] / total + 0.5) }
      }
  }
  sheet = Array(UnsafeBufferPointer(start: b, count: sheet.count))
}
let provider = CGDataProvider(data: Data(sheet) as CFData)!
let image = CGImage(width: W * columns, height: H * rows, bitsPerComponent: 8, bitsPerPixel: 32, bytesPerRow: W * columns * 4, space: CGColorSpace(name: CGColorSpace.sRGB)!,
  bitmapInfo: CGBitmapInfo(rawValue: CGImageAlphaInfo.premultipliedLast.rawValue), provider: provider, decode: nil, shouldInterpolate: false, intent: .defaultIntent)!
let file = CGImageDestinationCreateWithURL(URL(fileURLWithPath: CommandLine.arguments[2]) as CFURL, "public.png" as CFString, 1, nil)!
CGImageDestinationAddImage(file, image, nil)
if !CGImageDestinationFinalize(file) { fail("Could not save the picture") }
print("saved \(W * columns)x\(H * rows) in \(Int(Date().timeIntervalSince(started))) s")
