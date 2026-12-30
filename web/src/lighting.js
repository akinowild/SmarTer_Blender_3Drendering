const fallback = {
  name: '车间日光',
  window: 100,
  exposure: 0,
  contrast: 100,
  angle: -110,
}
const fields = {
  window: ['窗光占比', 0, 100, 1, '%'],
  exposure: ['曝光补偿', -1, 1, 0.05, ' EV'],
  contrast: ['对比度', 75, 125, 1, '%'],
  angle: ['主光方位', -180, 180, 1, '°'],
}
export function normalizeLighting(source, defaults = fallback) {
  const values = {}
  for (const [id, [, min, max, step]] of Object.entries(fields)) {
    const n = Number.isFinite(source?.[id]) ? source[id] : defaults[id]
    values[id] = Number(
      (Math.round(Math.min(max, Math.max(min, n)) / step) * step).toFixed(2),
    )
  }
  return values
}
export function lightingControls(config, apply) {
  const panel = document.querySelector('#lighting')
  const presets = Object.entries(config?.presets ?? {}).filter(
    ([, v]) => typeof v?.name === 'string',
  )
  if (!presets.length) presets.push(['day', fallback])
  const initial = normalizeLighting(
    (presets.find(([k]) => k === config?.default) ?? presets[0])[1],
  )
  const storage = 'smarter.wash.lighting.v1'
  const buttons = [],
    sliders = []
  function render(value, save = true) {
    const result = normalizeLighting(value, initial)
    for (const [id, input, out, unit] of sliders) {
      input.value = result[id]
      out.value =
        (id === 'exposure' ? result[id].toFixed(2) : result[id]) + unit
    }
    for (const [button, preset] of buttons) {
      const active = Object.keys(result).every((k) => result[k] === preset[k])
      button.classList.toggle('on', active)
      button.setAttribute('aria-pressed', String(active))
    }
    apply(result)
    if (save)
      try {
        localStorage.setItem(storage, JSON.stringify(result))
      } catch {}
  }
  for (const [, preset] of presets) {
    const button = document.createElement('button')
    button.textContent = preset.name
    button.onclick = () => render(preset)
    buttons.push([button, normalizeLighting(preset, initial)])
    panel.querySelector('.lightPresets').append(button)
  }
  for (const [id, [name, min, max, step, unit]] of Object.entries(fields)) {
    const label = document.createElement('label'),
      slider = document.createElement('input'),
      out = document.createElement('output')
    label.dataset.light = id
    Object.assign(slider, { type: 'range', min, max, step })
    slider.setAttribute('aria-label', name)
    slider.oninput = () =>
      render(
        Object.fromEntries(
          sliders.map(([k, input]) => [k, Number(input.value)]),
        ),
      )
    label.append(name, out, slider)
    panel.querySelector('.sliders').append(label)
    sliders.push([id, slider, out, unit])
  }
  panel.querySelector('#resetLight').onclick = () => {
    try {
      localStorage.removeItem(storage)
    } catch {}
    render(initial, false)
  }
  let local
  try {
    local = JSON.parse(localStorage.getItem(storage))
  } catch {}
  render(local, false)
}
