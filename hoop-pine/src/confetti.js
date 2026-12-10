// A burst of confetti (and tiny cones) from a point on screen.
const COLORS = ['#ff6a13', '#ff4f9a', '#ffc21a', '#22cf9c', '#3a9dff', '#9466ff', '#ffffff']
export function makeConfetti(canvas) {
  const ctx = canvas.getContext('2d')
  let parts = [], raf = 0
  const fit = () => { const d = Math.min(devicePixelRatio, 2); canvas.width = innerWidth * d; canvas.height = innerHeight * d; ctx.setTransform(d, 0, 0, d, 0, 0) }
  addEventListener('resize', fit); fit()
  function frame() {
    ctx.clearRect(0, 0, innerWidth, innerHeight)
    parts = parts.filter(p => p.life > 0)
    for (const p of parts) {
      p.vy += 0.32; p.vx *= 0.985; p.vy *= 0.985; p.x += p.vx; p.y += p.vy; p.r += p.vr; p.life -= 1
      ctx.save(); ctx.globalAlpha = Math.min(1, p.life / 30); ctx.translate(p.x, p.y); ctx.rotate(p.r)
      ctx.fillStyle = p.c
      if (p.cone) { ctx.beginPath(); ctx.moveTo(0, -7); ctx.lineTo(5, 6); ctx.lineTo(-5, 6); ctx.fill(); ctx.fillStyle = '#fff'; ctx.fillRect(-3, 0, 6, 2) }
      else ctx.fillRect(-p.s / 2, -p.s / 4, p.s, p.s / 2)
      ctx.restore()
    }
    raf = parts.length ? requestAnimationFrame(frame) : 0
  }
  return (x, y, n = 90) => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) n = 20
    for (let i = 0; i < n; i++) {
      const a = -Math.PI / 2 + (Math.random() - 0.5) * 2.4, v = 6 + Math.random() * 9
      parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, r: Math.random() * 6, vr: (Math.random() - .5) * .4,
        s: 7 + Math.random() * 7, c: COLORS[i % COLORS.length], life: 70 + Math.random() * 50, cone: i % 9 === 0 })
    }
    if (!raf) raf = requestAnimationFrame(frame)
  }
}
