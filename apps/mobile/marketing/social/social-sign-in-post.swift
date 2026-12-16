// Facebook post image announcing "Continue with Apple" / "Continue with Google" sign-in.
// Usage: swift social-sign-in-post.swift <logo_png> <out_png>
// 1080x1350 (4:5, Facebook feed portrait), opaque RGB, same palette as the App Store screenshots.
// Button art follows each provider's branding: Apple's logo from SF Symbols, Google's full-colour "G"
// (the same paths as components/GoogleSignInButton.js).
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
    goldMuted = hex("#8F7440"), cream = hex("#F5EFE7")

func serif(_ size: CGFloat, _ weight: NSFont.Weight = .medium, italic: Bool = false) -> NSFont {
    let base = NSFont.systemFont(ofSize: size, weight: weight)
    var d = base.fontDescriptor.withDesign(.serif) ?? base.fontDescriptor
    if italic { d = d.withSymbolicTraits(.italic) }
    return NSFont(descriptor: d, size: size) ?? base
}

func attr(_ text: String, _ font: NSFont, _ color: NSColor, kern: CGFloat = 0, lineHeight: CGFloat? = nil,
          align: NSTextAlignment = .center) -> NSAttributedString {
    let p = NSMutableParagraphStyle()
    p.alignment = align
    if let lh = lineHeight { p.minimumLineHeight = lh; p.maximumLineHeight = lh }
    return NSAttributedString(string: text, attributes: [.font: font, .foregroundColor: color, .kern: kern, .paragraphStyle: p])
}

func drawCentered(_ text: String, font: NSFont, color: NSColor, centerY: CGFloat, kern: CGFloat = 0,
                  lineHeight: CGFloat? = nil) {
    let str = attr(text, font, color, kern: kern, lineHeight: lineHeight)
    let size = str.boundingRect(with: NSSize(width: Wf - 120, height: 4000), options: [.usesLineFragmentOrigin]).size
    str.draw(with: CGRect(x: 60, y: centerY - size.height / 2, width: Wf - 120, height: size.height),
             options: [.usesLineFragmentOrigin])
}

let googleSVG = """
<svg xmlns="http://www.w3.org/2000/svg" width="48" height="48" viewBox="0 0 48 48">
<path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/>
<path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/>
<path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/>
<path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/>
</svg>
"""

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
func draw(_ img: NSImage, _ r: CGRect) {
    img.draw(in: r, from: .zero, operation: .sourceOver, fraction: 1, respectFlipped: true,
             hints: [.interpolation: NSImageInterpolation.high.rawValue])
}

// Background
c.setFillColor(bg.cgColor); c.fill(CGRect(x: 0, y: 0, width: Wf, height: Hf))
radial(glow, Wf / 2, 330, 900, 0.95)
radial(glow, Wf / 2, Hf + 120, 800, 0.5)

// Logo
if let logo = NSImage(contentsOfFile: logoPath), let r = logo.representations.first {
    let lw: CGFloat = 210, lh = lw * CGFloat(r.pixelsHigh) / CGFloat(r.pixelsWide)
    draw(logo, CGRect(x: (Wf - lw) / 2, y: 64, width: lw, height: lh))
}

// Copy
drawCentered("NEW IN CAVARO", font: NSFont.systemFont(ofSize: 30, weight: .semibold), color: gold, centerY: 305, kern: 7)
c.setFillColor(goldMuted.withAlphaComponent(0.8).cgColor)
c.fill(CGRect(x: Wf / 2 - 36, y: 343, width: 72, height: 3))
drawCentered("Your humidor is\none tap away.", font: serif(84), color: cream, centerY: 465, lineHeight: 100)
drawCentered("No passwords to remember.", font: serif(44, .regular, italic: true), color: gold, centerY: 610)

// Login card
let card = CGRect(x: 160, y: 690, width: Wf - 320, height: 480)
let cardPath = CGPath(roundedRect: card, cornerWidth: 36, cornerHeight: 36, transform: nil)
c.saveGState()
c.setShadow(offset: CGSize(width: 0, height: 26), blur: 70, color: NSColor.black.withAlphaComponent(0.7).cgColor)
c.addPath(cardPath); c.setFillColor(hex("#1A1512").cgColor); c.fillPath()
c.restoreGState()
c.addPath(cardPath); c.setStrokeColor(goldMuted.withAlphaComponent(0.75).cgColor); c.setLineWidth(2.5); c.strokePath()
drawCentered("Welcome back", font: serif(40), color: cream, centerY: 765)

let bx = card.minX + 50, bw = card.width - 100, bh: CGFloat = 96
func button(y: CGFloat, fill: NSColor, stroke: NSColor?, icon: NSImage, iconSize: CGFloat, label: String, text: NSColor) {
    let r = CGRect(x: bx, y: y, width: bw, height: bh)
    let p = CGPath(roundedRect: r, cornerWidth: 18, cornerHeight: 18, transform: nil)
    c.addPath(p); c.setFillColor(fill.cgColor); c.fillPath()
    if let s = stroke { c.addPath(p); c.setStrokeColor(s.cgColor); c.setLineWidth(2); c.strokePath() }
    let t = attr(label, NSFont.systemFont(ofSize: 34, weight: .semibold), text, align: .left)
    let ts = t.size()
    let gap: CGFloat = 20, total = iconSize + gap + ts.width
    let x0 = r.midX - total / 2
    draw(icon, CGRect(x: x0, y: r.midY - iconSize / 2, width: iconSize, height: iconSize))
    t.draw(at: CGPoint(x: x0 + iconSize + gap, y: r.midY - ts.height / 2))
}

let appleCfg = NSImage.SymbolConfiguration(pointSize: 40, weight: .medium)
    .applying(NSImage.SymbolConfiguration(paletteColors: [.white]))
let apple = NSImage(systemSymbolName: "apple.logo", accessibilityDescription: nil)!.withSymbolConfiguration(appleCfg)!
let aSize = apple.size
let google = NSImage(data: googleSVG.data(using: .utf8)!)!

button(y: 820, fill: .black, stroke: cream.withAlphaComponent(0.35), icon: apple, iconSize: 40 * max(aSize.width, aSize.height) / aSize.height,
       label: "Continue with Apple", text: .white)
button(y: 940, fill: .white, stroke: nil, icon: google, iconSize: 38, label: "Continue with Google", text: hex("#1F1F1F"))

// Tap ripple on the Google button
let tap = CGPoint(x: bx + bw - 46, y: 940 + bh / 2 + 4)
for (r, a) in [(40.0, 0.2), (26.0, 0.4)] {
    c.setStrokeColor(gold.withAlphaComponent(a).cgColor); c.setLineWidth(3)
    c.strokeEllipse(in: CGRect(x: tap.x - r, y: tap.y - r, width: r * 2, height: r * 2))
}
c.setFillColor(gold.withAlphaComponent(0.55).cgColor)
c.fillEllipse(in: CGRect(x: tap.x - 13, y: tap.y - 13, width: 26, height: 26))

drawCentered("or sign in with email", font: NSFont.systemFont(ofSize: 26, weight: .regular),
             color: cream.withAlphaComponent(0.45), centerY: 1100)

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
