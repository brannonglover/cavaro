// Composes captioned App Store screenshots from raw simulator captures,
// in the same style as the App Store preview video (../app-preview).
//
// Usage: swift compose.swift <raw_dir> <out_dir> <iphone|ipad>
//   raw_dir holds 1.png ... 7.png (simctl screenshots, order = captions below)
//   iphone -> 1320x2868 (6.9" display), ipad -> 2064x2752 (13" display)
import AppKit

let rawDir = CommandLine.arguments[1]
let outDir = CommandLine.arguments[2]
let device = CommandLine.arguments[3]
let isPad = device == "ipad"

let W = isPad ? 2064 : 1320, H = isPad ? 2752 : 2868
// Layout scales off the iPhone canvas width
let s = CGFloat(W) / 1320 * (isPad ? 0.78 : 1)

let captions: [(String, String)] = [
    ("YOUR CIGAR COMPANION", "Your humidor,\nrefined."),
    ("INVENTORY", "Every cigar.\nEvery humidor."),
    ("CIGAR DETAILS", "Know exactly\nwhat you own."),
    ("PALATE MATCH", "Will you love it?\nKnow before you light."),
    ("SMOKE JOURNAL", "Remember\nevery smoke."),
    ("MY TASTE", "An app that learns\nyour palate."),
    ("MY COLLECTION", "Your lifetime\ncigar journey."),
]

func hex(_ str: String, _ a: CGFloat = 1) -> NSColor {
    var v: UInt64 = 0
    Scanner(string: str.replacingOccurrences(of: "#", with: "")).scanHexInt64(&v)
    return NSColor(srgbRed: CGFloat((v >> 16) & 0xff) / 255, green: CGFloat((v >> 8) & 0xff) / 255,
                   blue: CGFloat(v & 0xff) / 255, alpha: a)
}
let bgColor = hex("#0D0B09"), glow = hex("#3A2918"), gold = hex("#C8A45D"),
    goldMuted = hex("#8F7440"), cream = hex("#F5EFE7")

func serif(_ size: CGFloat) -> NSFont {
    let base = NSFont.systemFont(ofSize: size, weight: .medium)
    if let d = base.fontDescriptor.withDesign(.serif) { return NSFont(descriptor: d, size: size)! }
    return base
}

func drawCentered(_ text: String, font: NSFont, color: NSColor, centerY: CGFloat, kern: CGFloat = 0,
                  lineHeight: CGFloat? = nil) {
    let p = NSMutableParagraphStyle()
    p.alignment = .center
    if let lh = lineHeight { p.minimumLineHeight = lh; p.maximumLineHeight = lh }
    let attrs: [NSAttributedString.Key: Any] = [.font: font, .foregroundColor: color, .kern: kern, .paragraphStyle: p]
    let str = NSAttributedString(string: text, attributes: attrs)
    let size = str.boundingRect(with: NSSize(width: CGFloat(W), height: 4000), options: [.usesLineFragmentOrigin]).size
    str.draw(with: CGRect(x: 0, y: centerY - size.height / 2, width: CGFloat(W), height: size.height),
             options: [.usesLineFragmentOrigin])
}

for (i, cap) in captions.enumerated() {
    let path = "\(rawDir)/\(i + 1).png"
    guard let shot = NSImage(contentsOfFile: path),
          let shotRep = shot.representations.first else { print("skip \(path)"); continue }
    let sw = CGFloat(shotRep.pixelsWide), sh = CGFloat(shotRep.pixelsHigh)

    let rep = NSBitmapImageRep(bitmapDataPlanes: nil, pixelsWide: W, pixelsHigh: H, bitsPerSample: 8,
                               samplesPerPixel: 4, hasAlpha: true, isPlanar: false,
                               colorSpaceName: .deviceRGB, bytesPerRow: 0, bitsPerPixel: 0)!
    NSGraphicsContext.saveGraphicsState()
    let ctx = NSGraphicsContext(bitmapImageRep: rep)!
    let c = ctx.cgContext
    // y grows downward
    c.translateBy(x: 0, y: CGFloat(H)); c.scaleBy(x: 1, y: -1)
    NSGraphicsContext.current = NSGraphicsContext(cgContext: c, flipped: true)

    // Background with warm glows
    c.setFillColor(bgColor.cgColor); c.fill(CGRect(x: 0, y: 0, width: W, height: H))
    let space = CGColorSpaceCreateDeviceRGB()
    for (cy, r, a) in [(CGFloat(380) * s, CGFloat(1150) * s, CGFloat(0.9)),
                       (CGFloat(H) + 150 * s, CGFloat(1050) * s, CGFloat(0.45))] {
        let g = CGGradient(colorsSpace: space, colors: [glow.withAlphaComponent(a).cgColor,
                                                         glow.withAlphaComponent(0).cgColor] as CFArray,
                           locations: [0, 1])!
        c.drawRadialGradient(g, startCenter: CGPoint(x: CGFloat(W) / 2, y: cy), startRadius: 0,
                             endCenter: CGPoint(x: CGFloat(W) / 2, y: cy), endRadius: r, options: [])
    }

    // Caption
    drawCentered(cap.0, font: NSFont.systemFont(ofSize: 38 * s, weight: .semibold), color: gold,
                 centerY: 250 * s, kern: 7.5 * s)
    c.setFillColor(goldMuted.withAlphaComponent(0.8).cgColor)
    c.fill(CGRect(x: CGFloat(W) / 2 - 42 * s, y: 295 * s, width: 84 * s, height: 3 * s))
    drawCentered(cap.1, font: serif(98 * s), color: cream, centerY: 470 * s, lineHeight: 118 * s)

    // Screenshot window: fill the remaining height, bleeding off the bottom edge
    let top = 690 * s
    let fw = isPad ? CGFloat(W) * 0.80 : CGFloat(W) * 0.80
    let fh = fw * sh / sw
    let frame = CGRect(x: (CGFloat(W) - fw) / 2, y: top, width: fw, height: fh)
    let radius = fw * (isPad ? 0.035 : 0.13)
    let clip = CGPath(roundedRect: frame, cornerWidth: radius, cornerHeight: radius, transform: nil)

    c.saveGState()
    c.setShadow(offset: CGSize(width: 0, height: 30 * s), blur: 90 * s, color: NSColor.black.withAlphaComponent(0.7).cgColor)
    c.addPath(clip); c.setFillColor(bgColor.cgColor); c.fillPath()
    c.restoreGState()

    c.saveGState()
    c.addPath(clip); c.clip()
    shot.draw(in: frame, from: .zero, operation: .sourceOver, fraction: 1, respectFlipped: true, hints: [.interpolation: NSImageInterpolation.high.rawValue])
    c.restoreGState()

    let ring = CGPath(roundedRect: frame.insetBy(dx: -2 * s, dy: -2 * s), cornerWidth: radius + 2 * s,
                      cornerHeight: radius + 2 * s, transform: nil)
    c.addPath(ring); c.setStrokeColor(goldMuted.withAlphaComponent(0.75).cgColor)
    c.setLineWidth(4 * s); c.strokePath()

    NSGraphicsContext.restoreGraphicsState()

    // App Store Connect rejects alpha: flatten to opaque RGB
    let cg = rep.cgImage!
    let opaque = CGContext(data: nil, width: W, height: H, bitsPerComponent: 8, bytesPerRow: 0, space: space,
                           bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue)!
    opaque.draw(cg, in: CGRect(x: 0, y: 0, width: W, height: H))
    let out = NSBitmapImageRep(cgImage: opaque.makeImage()!)
    let name = String(format: "%02d-%@.png", i + 1,
                      cap.0.lowercased().replacingOccurrences(of: " ", with: "-"))
    try! out.representation(using: .png, properties: [:])!.write(to: URL(fileURLWithPath: "\(outDir)/\(name)"))
    print("wrote \(name)")
}
