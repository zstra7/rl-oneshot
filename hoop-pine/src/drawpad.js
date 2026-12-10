// A finger drawing pad: chunky crayons, undo, clear. Exports a small image.

export const INKS = ['#2b2340', '#ff6a13', '#ff4f9a', '#ffc21a', '#22cf9c', '#3a9dff', '#9466ff']

export class DrawPad {
  constructor(canvas) {
    this.c = canvas
    this.ctx = canvas.getContext('2d')
    this.strokes = []
    this.ink = INKS[0]
    this.width = 8
    this.cur = null
    this.onchange = () => {}
    const ro = new ResizeObserver(() => this.resize())
    ro.observe(canvas)
    canvas.addEventListener('pointerdown', e => this.down(e))
    canvas.addEventListener('pointermove', e => this.move(e))
    for (const t of ['pointerup', 'pointercancel', 'pointerleave']) canvas.addEventListener(t, () => this.up())
  }
  resize() {
    const r = this.c.getBoundingClientRect()
    if (!r.width) return
    const d = Math.min(devicePixelRatio, 2)
    this.c.width = Math.round(r.width * d); this.c.height = Math.round(r.height * d)
    this.scale = r.width
    this.redraw()
  }
  pt(e) { const r = this.c.getBoundingClientRect(); return [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height] }
  down(e) {
    this.c.setPointerCapture(e.pointerId)
    this.cur = { ink: this.ink, w: this.width, pts: [this.pt(e)] }
    this.strokes.push(this.cur)
    this.redraw(); this.onchange()
  }
  move(e) {
    if (!this.cur) return
    for (const ev of e.getCoalescedEvents ? e.getCoalescedEvents() : [e]) this.cur.pts.push(this.pt(ev))
    this.redraw()
  }
  up() { this.cur = null }
  undo() { this.strokes.pop(); this.redraw(); this.onchange() }
  clear() { this.strokes = []; this.redraw(); this.onchange() }
  get empty() { return this.strokes.length === 0 }
  paint(ctx, W, H) {
    ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, W, H)
    ctx.lineCap = ctx.lineJoin = 'round'
    for (const s of this.strokes) {
      ctx.strokeStyle = s.ink; ctx.fillStyle = s.ink
      ctx.lineWidth = s.w * W / 300
      const p = s.pts
      if (p.length === 1) { ctx.beginPath(); ctx.arc(p[0][0] * W, p[0][1] * H, ctx.lineWidth / 2, 0, 7); ctx.fill(); continue }
      ctx.beginPath(); ctx.moveTo(p[0][0] * W, p[0][1] * H)
      for (let i = 1; i < p.length - 1; i++) {
        const mx = (p[i][0] + p[i + 1][0]) / 2, my = (p[i][1] + p[i + 1][1]) / 2
        ctx.quadraticCurveTo(p[i][0] * W, p[i][1] * H, mx * W, my * H)
      }
      const l = p[p.length - 1]; ctx.lineTo(l[0] * W, l[1] * H)
      ctx.stroke()
    }
  }
  redraw() { this.paint(this.ctx, this.c.width, this.c.height) }
  toDataURL(size = 320) {
    const c = document.createElement('canvas'); c.width = c.height = size
    this.paint(c.getContext('2d'), size, size)
    const webp = c.toDataURL('image/webp', 0.82)
    return webp.startsWith('data:image/webp') ? webp : c.toDataURL('image/png')
  }
}
