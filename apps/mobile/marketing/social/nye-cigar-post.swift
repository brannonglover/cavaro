// Facebook post image: "The last cigar of 2026" fill-in-the-blank prompt.
// Usage: swift nye-cigar-post.swift <logo_png> <out_png>
// 1080x1350 (4:5, Facebook feed portrait), opaque RGB, same palette as the App Store screenshots.
import AppKit

let logoPath = CommandLine.arguments[1]
let outPath = CommandLine.arguments[2]
let W = 1080, H = 1350
let Wf = CGFloat(W), Hf = CGFloat(H)

func hex(_ str: String, _ a: CGFloat = 1) -> NSColor {
    var v: UInt64 = 0
    Scanner(string: str.replacingOccurrences(of: "#", with: "")).scanHexInt64(&v)
    return NSColor(srgbRed: CGFloat((v >> 16) & 0xff) / 255, green: CGFloat((v >> 8) & 0xff) / 255,
                   blue: CGFloat(v & 0xff) / 255, alpha: a)
}
let bg = hex("#0D0B09"), glow = hex("#3A2918"), gold = hex("#C8A45D"),
    goldMuted = hex("#8F7440"), cream = hex("#F5EFE7"), ember = hex("#E0622B")

func serif(_ size: CGFloat, _ weight: NSFont.Weight = .medium, italic: Bool = false) -> NSFont {
    let base = NSFont.systemFont(ofSize: size, weight: weight)
    var d = base.fontDescriptor.withDesign(.serif) ?? base.fontDescriptor
    if italic { d = d.withSymbolicTraits(.italic) }
    return NSFont(descriptor: d, size: size) ?? base
}

func drawCentered(_ text: String, font: NSFont, color: NSColor, centerY: CGFloat, kern: CGFloat = 0,
                  lineHeight: CGFloat? = nil) {
    let p = NSMutableParagraphStyle()
    p.alignment = .center
    if let lh = lineHeight { p.minimumLineHeight = lh; p.maximumLineHeight = lh }
    let str = NSAttributedString(string: text, attributes: [.font: font, .foregroundColor: color,
                                                             .kern: kern, .paragraphStyle: p])
    let size = str.boundingRect(with: NSSize(width: Wf - 120, height: 4000), options: [.usesLineFragmentOrigin]).size
    str.draw(with: CGRect(x: 60, y: centerY - size.height / 2, width: Wf - 120, height: size.height),
             options: [.usesLineFragmentOrigin])
}

let rep = NSBitmapImageRep(bitmapDataPlanes: nil, pixelsWide: W, pixelsHigh: H, bitsPerSample: 8,
                           samplesPerPixel: 4, hasAlpha: true, isPlanar: false,
                           colorSpaceName: .deviceRGB, bytesPerRow: 0, bitsPerPixel: 0)!
NSGraphicsContext.saveGraphicsState()
let c = NSGraphicsContext(bitmapImageRep: rep)!.cgContext
c.translateBy(x: 0, y: Hf); c.scaleBy(x: 1, y: -1)   // y grows downward
NSGraphicsContext.current = NSGraphicsContext(cgContext: c, flipped: true)
let space = CGColorSpaceCreateDeviceRGB()

func radial(_ color: NSColor, _ x: CGFloat, _ y: CGFloat, _ r: CGFloat, _ a: CGFloat) {
    let g = CGGradient(colorsSpace: space, colors: [color.withAlphaComponent(a).cgColor,
                                                     color.withAlphaComponent(0).cgColor] as CFArray, locations: [0, 1])!
    c.drawRadialGradient(g, startCenter: CGPoint(x: x, y: y), startRadius: 0,
                         endCenter: CGPoint(x: x, y: y), endRadius: r, options: [])
}

// Background: lounge-dark with warm glows
c.setFillColor(bg.cgColor); c.fill(CGRect(x: 0, y: 0, width: Wf, height: Hf))
radial(glow, Wf / 2, 330, 900, 0.95)
radial(glow, Wf / 2, Hf + 120, 800, 0.5)

// Logo
if let logo = NSImage(contentsOfFile: logoPath), let r = logo.representations.first {
    let lw: CGFloat = 230, lh = lw * CGFloat(r.pixelsHigh) / CGFloat(r.pixelsWide)
    logo.draw(in: CGRect(x: (Wf - lw) / 2, y: 70, width: lw, height: lh), from: .zero, operation: .sourceOver,
              fraction: 1, respectFlipped: true, hints: [.interpolation: NSImageInterpolation.high.rawValue])
}

// Eyebrow + rule
drawCentered("DECEMBER 31  ·  11:59 PM", font: NSFont.systemFont(ofSize: 30, weight: .semibold),
             color: gold, centerY: 330, kern: 6)
c.setFillColor(goldMuted.withAlphaComponent(0.8).cgColor)
c.fill(CGRect(x: Wf / 2 - 36, y: 368, width: 72, height: 3))

// Headline
drawCentered("One cigar left\nto close out 2026.", font: serif(82), color: cream, centerY: 500, lineHeight: 98)
drawCentered("Which one are you lighting?", font: serif(46, .regular, italic: true), color: gold, centerY: 650)

// Cigar illustration
let cx: CGFloat = 150, cy: CGFloat = 800, len: CGFloat = 760, th: CGFloat = 64
let body = CGRect(x: cx, y: cy - th / 2, width: len, height: th)
c.saveGState()
c.setShadow(offset: CGSize(width: 0, height: 18), blur: 40, color: NSColor.black.withAlphaComponent(0.75).cgColor)
c.addPath(CGPath(roundedRect: body, cornerWidth: th / 2, cornerHeight: th / 2, transform: nil))
c.setFillColor(hex("#5A3A22").cgColor); c.fillPath()
c.restoreGState()
// wrapper shading
c.saveGState()
c.addPath(CGPath(roundedRect: body, cornerWidth: th / 2, cornerHeight: th / 2, transform: nil)); c.clip()
let shade = CGGradient(colorsSpace: space, colors: [hex("#8A5E3A").cgColor, hex("#6B4428").cgColor,
                                                     hex("#3E2716").cgColor] as CFArray, locations: [0, 0.45, 1])!
c.drawLinearGradient(shade, start: CGPoint(x: 0, y: cy - th / 2), end: CGPoint(x: 0, y: cy + th / 2), options: [])
// faint veins
c.setStrokeColor(hex("#2E1C10", 0.35).cgColor); c.setLineWidth(1.5)
for i in 0..<9 {
    let x0 = cx + 60 + CGFloat(i) * 80
    c.move(to: CGPoint(x: x0, y: cy - th / 2)); c.addLine(to: CGPoint(x: x0 + 60, y: cy + th / 2))
}
c.strokePath()
// lit foot: ash + ember
let footW: CGFloat = 46
c.setFillColor(hex("#8C8680").cgColor); c.fill(CGRect(x: cx, y: cy - th / 2, width: footW, height: th))
c.setFillColor(hex("#B5AFA8", 0.6).cgColor); c.fill(CGRect(x: cx, y: cy - th / 2, width: footW, height: th * 0.35))
let emberG = CGGradient(colorsSpace: space, colors: [ember.cgColor, ember.withAlphaComponent(0).cgColor] as CFArray,
                        locations: [0, 1])!
c.drawLinearGradient(emberG, start: CGPoint(x: cx + footW, y: 0), end: CGPoint(x: cx + footW + 26, y: 0), options: [])
c.restoreGState()
radial(ember, cx + footW, cy, 70, 0.35)
// band
let bandX = cx + len - 220
c.setFillColor(gold.cgColor); c.fill(CGRect(x: bandX, y: cy - th / 2, width: 70, height: th))
c.setFillColor(hex("#2A1E14").cgColor); c.fill(CGRect(x: bandX + 10, y: cy - th / 2, width: 50, height: th))
c.setFillColor(gold.cgColor)
c.fillEllipse(in: CGRect(x: bandX + 22, y: cy - 13, width: 26, height: 26))
// smoke wisps
c.setLineCap(.round)
for (i, a) in [(0, 0.28), (1, 0.18), (2, 0.12)] {
    let p = CGMutablePath()
    let ox = cx + 10 + CGFloat(i) * 14
    p.move(to: CGPoint(x: ox, y: cy - th / 2 - 4))
    p.addCurve(to: CGPoint(x: ox + 30, y: cy - 95), control1: CGPoint(x: ox - 40, y: cy - 50),
               control2: CGPoint(x: ox + 70, y: cy - 65))
    p.addCurve(to: CGPoint(x: ox + 5, y: cy - 135 + CGFloat(i) * 10), control1: CGPoint(x: ox - 5, y: cy - 115),
               control2: CGPoint(x: ox + 40, y: cy - 125))
    c.addPath(p); c.setStrokeColor(cream.withAlphaComponent(a).cgColor); c.setLineWidth(5 - CGFloat(i)); c.strokePath()
}

// Fill-in-the-blank card
let card = CGRect(x: 110, y: 960, width: Wf - 220, height: 230)
let cardPath = CGPath(roundedRect: card, cornerWidth: 28, cornerHeight: 28, transform: nil)
c.addPath(cardPath); c.setFillColor(hex("#1A1512", 0.9).cgColor); c.fillPath()
c.addPath(cardPath); c.setStrokeColor(goldMuted.withAlphaComponent(0.8).cgColor); c.setLineWidth(2.5); c.strokePath()
drawCentered("MY LAST SMOKE OF THE YEAR", font: NSFont.systemFont(ofSize: 24, weight: .semibold),
             color: gold, centerY: 1020, kern: 5)
c.setFillColor(cream.withAlphaComponent(0.55).cgColor)
c.fill(CGRect(x: 190, y: 1100, width: Wf - 380, height: 3))
drawCentered("drop it in the comments", font: serif(30, .regular, italic: true),
             color: cream.withAlphaComponent(0.5), centerY: 1145)

// Footer
drawCentered("cavaro  ·  your humidor, refined", font: NSFont.systemFont(ofSize: 24, weight: .medium),
             color: goldMuted, centerY: 1270, kern: 3)

NSGraphicsContext.restoreGraphicsState()
let opaque = CGContext(data: nil, width: W, height: H, bitsPerComponent: 8, bytesPerRow: 0, space: space,
                       bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue)!
opaque.draw(rep.cgImage!, in: CGRect(x: 0, y: 0, width: Wf, height: Hf))
try! NSBitmapImageRep(cgImage: opaque.makeImage()!).representation(using: .png, properties: [:])!
    .write(to: URL(fileURLWithPath: outPath))
print("wrote \(outPath)")
