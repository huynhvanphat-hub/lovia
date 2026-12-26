// Both Chrome and the render worker draw this timeline in seconds, at any output size.
const clamp = (v) => Math.max(0, Math.min(1, v))
function smooth(a, b, t) {
  const x = clamp((t - a) / (b - a))
  return x * x * (3 - 2 * x)
}
const windowAt = (start, end, ramp, t) => smooth(start, start + ramp, t) * (1 - smooth(end - ramp, end, t))
const bell = (t, center, radius) => 1 - smooth(0, radius, Math.abs(t - center))

// Grade once per photo. Retain its original aspect ratio for split-screen crops.
export function preparePhoto(make, image, film, limit) {
  const scale = Math.min(1, limit / Math.max(image.width, image.height))
  const canvas = make(
    Math.max(1, Math.round(image.width * scale)),
    Math.max(1, Math.round(image.height * scale))
  )
  const c = canvas.getContext('2d')
  c.fillStyle = '#08070a'
  c.fillRect(0, 0, canvas.width, canvas.height)
  c.drawImage(image, 0, 0, canvas.width, canvas.height)
  const pixels = c.getImageData(0, 0, canvas.width, canvas.height)
  const d = pixels.data
  const [sat, gain, r, g, b] = {
    split: [0, 1.05, 1, 1, 3],
    dusk: [0.63, 0.82, 6, 3, 9],
    rose: [0.48, 0.9, 7, 0, 4],
    collage: [1.04, 0.99, 6, 0, -4],
    film: [0.82, 0.92, 11, 5, 1],
    quad: [0.94, 1, 1, 0, 1],
    tilt: [0.83, 0.98, 7, 4, 1],
  }[film.layout]
  for (let i = 0; i < d.length; i += 4) {
    const l = 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2]
    const s = film.layout === 'rose' && d[i] > d[i + 1] * 1.32 && d[i + 2] > d[i + 1] * 0.88 ? 1.18 : sat
    const base = (l - 104) * 1.055 * gain + 104 * gain
    d[i] = base + (d[i] - l) * s + r
    d[i + 1] = base + (d[i + 1] - l) * s + g
    d[i + 2] = base + (d[i + 2] - l) * s + b
  }
  c.putImageData(pixels, 0, 0)
  // Leave more of a landscape couple in shot. Extend the sky/floor with soft,
  // feathered colour instead of filling a vertical frame with the middle third.
  if (film.layout === 'split' || canvas.width / canvas.height < 1.05) return canvas
  const width = Math.min(canvas.width, Math.round(limit * 0.5625))
  const height = Math.round((width * 16) / 9)
  const portrait = make(width, height)
  const dest = portrait.getContext('2d')
  const bandHeight = Math.round(height * 0.67)
  const bandWidth = Math.round((bandHeight * canvas.width) / canvas.height)
  const left = (width - bandWidth) / 2
  const top = (height - bandHeight) / 2
  const tiny = make(24, 42)
  const tinyCtx = tiny.getContext('2d')
  tinyCtx.drawImage(canvas, 0, 0, 24, 42)
  dest.drawImage(tiny, 0, 0, width, height)
  dest.fillStyle = 'rgba(13,9,16,.23)'
  dest.fillRect(0, 0, width, height)
  const mask = c.createLinearGradient(0, 0, 0, canvas.height)
  for (const [p, alpha] of [
    [0, 0],
    [0.05, 0.3],
    [0.14, 1],
    [0.86, 1],
    [0.95, 0.3],
    [1, 0],
  ])
    mask.addColorStop(p, 'rgba(0,0,0,' + alpha + ')')
  c.globalCompositeOperation = 'destination-in'
  c.fillStyle = mask
  c.fillRect(0, 0, canvas.width, canvas.height)
  dest.drawImage(canvas, left, top, bandWidth, bandHeight)
  return portrait
}

export function compositor(canvas, photos, film, make) {
  const w = canvas.width,
    h = canvas.height
  const ctx = canvas.getContext('2d')
  const { layout, duration, beat, cut, cuts } = film
  const veil = ctx.createRadialGradient(w * 0.5, h * 0.46, w * 0.16, w * 0.5, h * 0.46, h * 0.65)
  veil.addColorStop(0, 'rgba(10,6,16,0)')
  veil.addColorStop(0.66, 'rgba(10,6,16,.09)')
  veil.addColorStop(1, 'rgba(5,3,10,.48)')
  const soft = make(Math.round(w / 6), Math.round(h / 6))
  const sc = soft.getContext('2d')
  const full = [0, 0, w, h]
  function fill(color, opacity) {
    if (opacity <= 0) return
    ctx.globalAlpha = clamp(opacity)
    ctx.fillStyle = color
    ctx.fillRect(0, 0, w, h)
    ctx.globalAlpha = 1
  }
  function draw(index, box, zoom = 1, dx = 0, dy = 0, alpha = 1, angle = 0) {
    if (alpha <= 0) return
    const image = photos[index % photos.length]
    const [x, y, width, height] = box
    const scale = Math.max(width / image.width, height / image.height) * zoom
    ctx.save()
    if (box !== full) {
      ctx.beginPath()
      ctx.rect(x, y, width, height)
      ctx.clip()
    }
    ctx.translate(x + width * (0.5 + dx), y + height * (0.5 + dy))
    if (angle) ctx.rotate(angle)
    ctx.globalAlpha = clamp(alpha)
    const sw = image.width * scale,
      sh = image.height * scale
    ctx.drawImage(image, -sw / 2, -sh / 2, sw, sh)
    ctx.restore()
  }
  // Successive subframes produce a weighted zoom/diagonal trail without displacing the base frame.
  function expose(index, box, zoom, dx, dy, angle, opacity, blur, dir = 1) {
    draw(index, box, zoom, dx, dy, opacity, angle)
    if (blur < 0.015 || opacity <= 0) return
    const samples = Math.ceil(blur * 7) + 2
    for (let i = 1; i <= samples; i++) {
      const amount = (blur * i) / samples
      draw(
        index,
        box,
        zoom + amount * 0.32,
        dx + dir * amount * 0.096,
        dy - amount * 0.058,
        (opacity * blur * 0.86) / (i + 1),
        angle + dir * amount * 0.027
      )
    }
    draw(
      index,
      box,
      zoom + 0.23 * blur,
      dx - dir * 0.095 * blur,
      dy + 0.033 * blur,
      0.19 * blur * opacity,
      angle
    )
  }
  function diffuse(power) {
    if (power <= 0.015) return
    sc.drawImage(canvas, 0, 0, soft.width, soft.height)
    ctx.globalAlpha = clamp(power)
    ctx.drawImage(soft, 0, 0, w, h)
    ctx.globalAlpha = 1
  }
  function tiles(cols, rows, mix, index) {
    // The first tile tracks the centre continuously as the other tiles enter.
    const a = w / (1 + (cols - 1) * mix),
      b = h / (1 + (rows - 1) * mix)
    for (let j = 0; j < rows; j++)
      for (let i = 0; i < cols; i++) draw(index, [i * a, j * b, a + 0.6, b + 0.6], 1.055)
  }
  function pair(t) {
    const quad = layout === 'quad' || layout === 'tilt'
    const filmstrip = layout === 'film'
    const pink = layout === 'rose'
    const dusk = layout === 'dusk'
    const gate = quad ? windowAt(2.76, 4.38, 0.56, t) : filmstrip ? windowAt(2.88, 5.24, 0.55, t) : 0
    const pulse = (1 - Math.cos(((t - cut) * 2 * Math.PI) / beat)) * 0.5
    const wave = pulse * pulse * (t < cut ? 0.009 : 0.021)
    const cross = smooth(cut - (dusk ? 0.18 : 0.34), cut + (dusk ? 0.23 : 0.31), t)
    const smear = bell(t, cut, dusk ? 0.45 : 0.83)
    const hit = quad
      ? Math.max(...[1.75, 7, 12.85, 15.45, 21.95, 25.5, 29].map((c) => bell(t, c, 0.28)))
      : 0
    const last = filmstrip ? windowAt(24.85, 27.42, 0.58, t) : pink ? smooth(24, 25, t) : 0
    const blur = Math.max(smear, hit * 0.42, last * 0.9)
    const roll = layout === 'tilt' ? 0.022 * Math.sin(t * 1.32) : 0
    if (gate > 0) tiles(2, filmstrip ? 3 : 2, gate, 0)
    else {
      const z = 1.056 + wave + 0.043 * hit + 0.125 * smear + 0.29 * last
      const shift = 0.012 * Math.sin(t * 0.67)
      if (cross < 1)
        expose(0, full, z + 0.085 * (1 - smooth(0, 2, t)) + (0.047 * t) / cut, shift, 0, roll, 1, blur)
      if (cross > 0)
        expose(
          1,
          full,
          z + 0.074 * (1 - smooth(cut, duration, t)),
          -shift,
          0.008 * Math.cos(t * 0.72),
          -roll,
          cross,
          blur,
          -1
        )
    }
    diffuse(0.72 * smear + last * 0.55)
    fill('#fff2da', smear ** 3 * (pink ? 0.08 : 0.24) + 0.06 * hit)
    if (pink) {
      fill('#1b101a', 0.65 * bell(t, 10.74, 0.2))
      const glow = windowAt(7.38, 10.35, 0.48, t)
      fill('#e777a8', glow * 0.105)
      for (let i = 0; i < 26; i++) {
        const x = (i * 0.618 + Math.sin(i + t * 0.45) * 0.012) % 1
        const y = 1 - ((i * 0.237 + t * 0.034) % 1)
        ctx.fillStyle = 'rgba(255,233,204,' + (0.14 + 0.12 * Math.sin(t * 2 + i)) + ')'
        ctx.beginPath()
        ctx.arc(x * w, y * h, w * (0.0009 + 0.0007 * (i % 3)), 0, Math.PI * 2)
        ctx.fill()
      }
    }
  }
  function heart() {
    ctx.save()
    ctx.translate(w * 0.5, h * 0.5)
    ctx.scale(w * 0.067, w * 0.067)
    ctx.rotate(-0.14)
    ctx.lineCap = 'round'
    ctx.lineWidth = 0.064
    ctx.strokeStyle = '#fffaf1'
    ctx.shadowColor = '#35241c'
    ctx.shadowBlur = w * 0.005
    ctx.beginPath()
    ctx.moveTo(0.05, 0.8)
    ctx.bezierCurveTo(-1.81, -0.36, -0.58, -1.34, 0, -0.48)
    ctx.bezierCurveTo(0.58, -1.36, 1.61, -0.45, -0.05, 0.87)
    ctx.stroke()
    ctx.restore()
  }
  function collage(t) {
    if (t < cuts[0]) {
      const first = t < 1.3
      const cols = first ? 3 : 2
      const cw = w / cols,
        ch = h / 4
      for (let i = 0; i < cols * 4; i++) {
        const enter = first ? 0.09 + i * 0.077 : 1.26 + i * 0.202
        const alpha = t < 0.1 ? 1 - smooth(0, 0.1, t) : smooth(enter, enter + 0.085, t)
        const offset = first ? Math.sin((i % cols) * 5) * ch * 0.12 : 0
        const row = Math.floor(i / cols)
        draw(
          first ? i : i + 3,
          [
            cw * (i % cols),
            row === 0 ? 0 : row * ch + offset,
            cw + 0.5,
            ch + 0.6 + (row === 0 ? offset : row === 3 ? -offset : 0),
          ],
          1.03 + 0.052 * (1 - alpha),
          0,
          0,
          alpha
        )
      }
    } else {
      const i = cuts.findLastIndex((mark) => mark <= t)
      const dt = t - cuts[i]
      const shutter = bell(t, 6.18, 0.24)
      const blur = Math.max(0.37 * (1 - smooth(0, 0.1, dt)), bell(t, 6.33, 0.31))
      const zoom = 1.04 + 0.062 * (1 - smooth(0, 0.25, dt))
      expose(i % film.slots.length, full, zoom, 0, 0, 0, 1, blur, i % 2 ? 1 : -1)
      if (i > 0 && dt < 0.09) draw(i - 1, full, 1.13, 0.04, 0, 0.31 * (1 - smooth(0, 0.09, dt)))
      if (shutter > 0) {
        ctx.save()
        ctx.translate(w * 0.5, h * 0.5)
        ctx.rotate(-0.46)
        ctx.fillStyle = '#080709'
        for (const sign of [-1, 1]) ctx.fillRect(-w, sign * h * (1 - shutter) * 0.68, 2 * w, sign * h)
        ctx.restore()
      }
    }
    if (t > 3 || t < 0.09 || t > 1.9) heart()
  }
  function split(t) {
    const [kiss, dip, turn, grid, flash] = cuts
    const join = smooth(kiss - 0.62, kiss + 0.59, t)
    const shift = smooth(turn - 0.45, turn + 0.45, t)
    const transition = Math.max(
      bell(t, kiss, 1),
      bell(t, turn, 0.53),
      bell(t, flash, 0.55),
      1 - smooth(0, 1, t)
    )
    const pulse = (1 - Math.cos((2 * Math.PI * t) / beat)) * 0.5
    const gridMix = windowAt(grid - 0.24, flash + 0.06, 0.22, t)
    const cols = gridMix > 0 ? 2 : 1
    const cw = w / (1 + gridMix),
      ch = h / 2 / (1 + gridMix)
    for (let i = 0; i < cols * cols * 2; i++) {
      const row = Math.floor(i / cols)
      const dir = row % 2 ? -1 : 1
      const box = [(i % cols) * cw, row * ch, cw + 0.5, ch + 0.5]
      const zoom = 1.065 + 0.044 * Math.sin(0.45 * t) ** 2 + transition * 0.076 + pulse * 0.014
      const x = 0.014 * dir * Math.sin(t * 0.72)
      if (join < 1) expose(0, box, zoom, x, 0, 0, 1, transition, dir)
      if (join > 0 && shift < 1) expose(1, box, zoom, -x, 0, 0, join, transition, -dir)
      if (shift > 0) expose(2 + (row % 2), box, zoom, x, 0, 0, shift, transition, dir)
      if (join > 0 && join < 1) draw(0, box, zoom + 0.19, dir * 0.108, -0.04, 0.35 * transition)
    }
    diffuse(transition * 0.52)
    fill('#07070a', 0.95 * windowAt(dip - 0.16, dip + 1.01, 0.19, t))
    fill('#fff', 0.37 * bell(t, flash, 0.24))
  }
  return (time) => {
    const t = Math.max(0, Math.min(duration - 0.001, time))
    fill('#09080a', 1)
    if (layout === 'collage') collage(t)
    else if (layout === 'split') split(t)
    else pair(t)
    fill(veil, 1)
    const fadeIn =
      layout === 'collage' ? 1 : smooth(-0.14, layout === 'dusk' || layout === 'split' ? 0.85 : 1.56, t)
    const fadeOut = smooth(duration - (layout === 'collage' ? 0.15 : 0.79), duration, t)
    fill('#070609', 1 - fadeIn * (1 - fadeOut))
  }
}

export function captionStyle(film, t) {
  const rose = film.layout === 'rose'
  const accent = rose ? windowAt(7.35, 10.36, 0.32, t) : 0
  const opacity = windowAt(film.layout === 'collage' ? 3 : 0.8, film.duration - 0.15, 0.36, t)
  const scale = 1 + accent * (0.24 + 0.67 * (1 - smooth(7.48, 10.16, t)))
  return { opacity, scale }
}
