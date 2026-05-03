;(function () {
  function readCheckoutPayload() {
    try {
      const raw = sessionStorage.getItem('perinova_checkout')
      if (!raw) return null
      return JSON.parse(raw)
    } catch {
      return null
    }
  }

  const payload = readCheckoutPayload()
  let subtotalTRY =
    payload && typeof payload.subtotalTRY === 'number' && Number.isFinite(payload.subtotalTRY)
      ? Math.max(0, Math.round(payload.subtotalTRY))
      : 29900

  let vatTRY = Math.round(subtotalTRY * 0.18)
  let currentShippingTRY = 49
  let currentCarbonTRY = 0
  let selectedCurrency = 'TRY'
  let selectedCO2Currency = 'USD'

  let exchangeRates = { TRY: 1 }
  const currencySymbols = {
    TRY: '₺',
    USD: '$',
    EUR: '€',
    GBP: '£',
  }

  const BACKEND = 'http://localhost:5000'
  const ORDER_WEIGHT_KG = 3.0
  let globalDistanceKm = null
  let currentShipMode = 'kara'
  let globalCPos = null
  let globalSPos = null
  let leafletMap = null
  let routeLayer = null

  const EMISSION_FACTORS = {
    hava: { label: '✈️ Hava Kargo', factor: 0.5 },
    kara: { label: '🚛 Kara (TIR)', factor: 0.1 },
  }

  function $(id) {
    const el = document.getElementById(id)
    if (!el) throw new Error('#' + id + ' eksik')
    return el
  }

  function getCurrencySymbol(code) {
    return currencySymbols[code] || code
  }

  function convertPrice(priceTRY, currency) {
    if (currency === 'TRY') return priceTRY
    const rate = exchangeRates[currency]
    if (!rate || !Number.isFinite(rate)) return priceTRY
    return priceTRY / rate
  }

  function formatPrice(priceTRY, currency) {
    const val = convertPrice(priceTRY, currency)
    const sym = getCurrencySymbol(currency)
    return `${sym}${val.toLocaleString('tr-TR', {
      minimumFractionDigits: currency === 'TRY' ? 0 : 2,
      maximumFractionDigits: currency === 'TRY' ? 0 : 2,
    })}`
  }

  function ingestRatesText(text, kvOut) {
    text.split('\n').forEach((line) => {
      const ix = line.indexOf('=')
      if (ix < 0) return
      const k = line.slice(0, ix).trim()
      const v = line.slice(ix + 1).trim()
      if (k) kvOut[k] = v
    })
  }

  function ingestRatesFromKv(obj) {
    exchangeRates['TRY'] = 1
    if (obj.EUR_TRY) exchangeRates['EUR'] = parseFloat(obj.EUR_TRY)
    if (obj.USD_TRY) exchangeRates['USD'] = parseFloat(obj.USD_TRY)

    Object.keys(obj).forEach((code) => {
      const v = obj[code]
      const num = parseFloat(v)
      if (!Number.isFinite(num) || !/^[A-Z]{3}$/.test(code.trim())) return
      if (code.trim() === 'TRY') return
      exchangeRates[code.trim()] = num
      if (!(code in currencySymbols)) currencySymbols[code] = code
    })
  }

  /** `exchange-rates.txt` içindeki son_guncelleme veya dosya Last-Modified → TR saat dilimi */
  function formatKurSonGuncelleme(rawFromFile, lastModifiedHeader) {
    const opts = {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
      timeZone: 'Europe/Istanbul',
    }

    const r = rawFromFile ? String(rawFromFile).trim() : ''
    if (r) {
      const isoMs = Date.parse(r)
      if (!Number.isNaN(isoMs)) return new Date(isoMs).toLocaleString('tr-TR', opts)
      const loose = new Date(r)
      if (!Number.isNaN(loose.getTime())) return loose.toLocaleString('tr-TR', opts)
      return r
    }

    const h = lastModifiedHeader ? String(lastModifiedHeader).trim() : ''
    if (!h) return ''

    const hdr = new Date(h)
    if (!Number.isNaN(hdr.getTime())) return hdr.toLocaleString('tr-TR', opts)

    return ''
  }

  let populateCurrenciesRan = false
  function populateCurrencyDropdown() {
    if (populateCurrenciesRan) return
    const select = document.getElementById('currency-select')
    const selectCO2 = document.getElementById('co2-currency-select')
    if (!select) return
    const existing = new Set(Array.from(select.options).map((o) => o.value))
    Object.keys(exchangeRates).forEach((code) => {
      if (code === 'TRY' || existing.has(code)) return
      const option = document.createElement('option')
      option.value = code
      option.textContent = `${code} (${getCurrencySymbol(code)})`
      select.appendChild(option)

      if (selectCO2) {
        const o2 = document.createElement('option')
        o2.value = code
        o2.textContent = code
        selectCO2.appendChild(o2)
      }
      existing.add(code)
    })
    populateCurrenciesRan = true
  }

  function updatePrices() {
    vatTRY = Math.round(subtotalTRY * 0.18)

    const totalTRY = subtotalTRY + vatTRY + currentShippingTRY + currentCarbonTRY
    $('display-subtotal').textContent = formatPrice(subtotalTRY, selectedCurrency)
    $('display-shipping').textContent = formatPrice(currentShippingTRY, selectedCurrency)
    $('display-vat').textContent = formatPrice(vatTRY, selectedCurrency)
    $('display-carbon').textContent = formatPrice(currentCarbonTRY, selectedCurrency)
    $('display-total').textContent = formatPrice(totalTRY, selectedCurrency)
    $('btn-total').textContent = formatPrice(totalTRY, selectedCurrency)

    $('btn-breakdown').innerHTML =
      `<span style="opacity:.7">${formatPrice(subtotalTRY, selectedCurrency)} (Ürün)</span> <span style="color:#34d399">+</span>` +
      `<span style="opacity:.7">${formatPrice(currentShippingTRY, selectedCurrency)} (Kargo)</span> <span style="color:#34d399">+</span>` +
      `<span style="opacity:.7">${formatPrice(vatTRY, selectedCurrency)} (KDV)</span> <span style="color:#34d399">+</span>` +
      `<span style="color:#fbbf24">${formatPrice(currentCarbonTRY, selectedCurrency)} (Karbon)</span>`

    const line = document.getElementById('order-line-price')
    if (line) line.textContent = formatPrice(subtotalTRY, selectedCurrency)
  }

  function changeCurrency(currency) {
    selectedCurrency = currency
    updatePrices()
  }

  function changeCO2Currency(currency) {
    selectedCO2Currency = currency
    updateCO2()
  }

  function selectShipping(el, cost, name, mode) {
    document.querySelectorAll('.shipping-card').forEach((c) => c.classList.remove('active'))
    el.classList.add('active')
    currentShippingTRY = cost
    $('shipping-name').textContent = name
    currentShipMode = mode || 'kara'
    updatePrices()
    void updateRouteAndDistance()
  }

  function updateCO2() {
    const block = $('co2-block')
    if (globalDistanceKm === null || !Number.isFinite(globalDistanceKm)) return

    const info = EMISSION_FACTORS[currentShipMode] || EMISSION_FACTORS.kara
    const weightTon = ORDER_WEIGHT_KG / 1000
    const totalCO2 = globalDistanceKm * weightTon * info.factor
    const displayCO2 = totalCO2 < 0.01 ? totalCO2.toFixed(4) : totalCO2.toFixed(3)

    $('co2-mode').textContent = info.label
    $('co2-factor').textContent = info.factor.toFixed(3)
    $('co2-dist').textContent = `${globalDistanceKm.toLocaleString('tr-TR')} km`
    $('co2-weight').textContent = `${ORDER_WEIGHT_KG.toLocaleString('tr-TR')} kg (${weightTon.toFixed(4)} ton)`
    $('co2-result').textContent = `${displayCO2} kg CO₂`
    $('co2-total').textContent = `${displayCO2} kg CO₂`

    const CARBON_PRICE_EUR_PER_TON = 50
    const co2Ton = totalCO2 / 1000
    const eurRate = exchangeRates['EUR']

    if (Number.isFinite(eurRate) && eurRate > 0 && co2Ton > 0) {
      const costEUR = co2Ton * CARBON_PRICE_EUR_PER_TON
      currentCarbonTRY = costEUR * eurRate
      $('co2-cost-try-value').textContent = formatPrice(currentCarbonTRY, 'TRY')
      $('co2-cost-label').textContent = `${selectedCO2Currency} (${getCurrencySymbol(selectedCO2Currency)})`
      $('co2-cost-value').textContent =
        selectedCO2Currency === 'EUR'
          ? `${getCurrencySymbol('EUR')}${costEUR.toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
          : formatPrice(currentCarbonTRY, selectedCO2Currency)
    } else {
      currentCarbonTRY = 0
    }

    $('co2-cost-block').style.display =
      exchangeRates['EUR'] && exchangeRates['EUR'] > 0 ? 'block' : 'none'
    block.style.display = 'block'
    updatePrices()
  }

  function toggleCO2Method(btn) {
    const panel = $('co2-method')
    const open = panel.style.display === 'block'
    panel.style.display = open ? 'none' : 'block'
    btn.style.color = open ? '' : 'rgba(52,211,153,0.9)'
  }

  function bindCardInputs() {
    $('card-number').addEventListener('input', function () {
      let v = this.value.replace(/\D/g, '').slice(0, 16)
      this.value = v.replace(/(.{4})/g, '$1  ').trim()
    })
    $('expiry').addEventListener('input', function () {
      let v = this.value.replace(/\D/g, '').slice(0, 4)
      this.value = v.length > 2 ? `${v.slice(0, 2)} / ${v.slice(2)}` : v
    })
    $('cvv').addEventListener('input', function () {
      this.value = this.value.replace(/\D/g, '').slice(0, 4)
    })
  }

  function haversineKm(from, to) {
    const R = 6371
    const toRad = (d) => (d * Math.PI) / 180
    const dLat = toRad(to[0] - from[0])
    const dLng = toRad(to[1] - from[1])
    const a =
      Math.sin(dLat / 2) ** 2 +
      Math.cos(toRad(from[0])) * Math.cos(toRad(to[0])) * Math.sin(dLng / 2) ** 2
    return Math.round(R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)))
  }

  async function geocode(text) {
    try {
      const res = await fetch(
        `https://nominatim.openstreetmap.org/search?format=json&limit=1&q=${encodeURIComponent(text)}`,
        { headers: { 'Accept-Language': 'tr' } },
      )
      if (!res.ok) return null
      const data = await res.json()
      if (!data.length) return null
      const lat = Number(data[0].lat)
      const lon = Number(data[0].lon)
      return Number.isFinite(lat) && Number.isFinite(lon) ? [lat, lon] : null
    } catch {
      return null
    }
  }

  function buildUserLabel(user) {
    if (!user) return ''
    const d = String(user.district || '').trim()
    const c = String(user.city || '').trim()
    if (d && c) return `${d}, ${c}`
    return c || d
  }

  async function updateRouteAndDistance() {
    if (!globalCPos || !globalSPos || typeof L === 'undefined') return

    if (routeLayer) {
      try {
        leafletMap.removeLayer(routeLayer)
      } catch (_) {}
      routeLayer = null
    }

    if (currentShipMode === 'hava') {
      globalDistanceKm = haversineKm(globalCPos, globalSPos)
      $('dist-km').textContent = `≈ ${globalDistanceKm} km`
      routeLayer = L.polyline([globalCPos, globalSPos], {
        color: '#4a90d9',
        weight: 4,
        dashArray: '10, 10',
      }).addTo(leafletMap)
      leafletMap.fitBounds(routeLayer.getBounds(), { padding: [30, 30] })
      updateCO2()
      return
    }

    try {
      const url = `https://router.project-osrm.org/route/v1/driving/${globalCPos[1]},${globalCPos[0]};${globalSPos[1]},${globalSPos[0]}?overview=full&geometries=geojson`
      const res = await fetch(url)
      const data = await res.json()
      if (data.routes && data.routes[0]) {
        const route = data.routes[0]
        globalDistanceKm = Math.round(route.distance / 1000)
        $('dist-km').textContent = `≈ ${globalDistanceKm} km`
        const coords = route.geometry.coordinates.map((c) => [c[1], c[0]])
        routeLayer = L.polyline(coords, { color: '#c0392b', weight: 4 }).addTo(leafletMap)
        leafletMap.fitBounds(routeLayer.getBounds(), { padding: [30, 30] })
      } else throw new Error('no route')
      updateCO2()
    } catch {
      globalDistanceKm = haversineKm(globalCPos, globalSPos)
      $('dist-km').textContent = `≈ ${globalDistanceKm} km (kuş uçuşu)`
      updateCO2()
    }
  }

  function parseCustomerSession() {
    try {
      const raw = localStorage.getItem('elizi_customer_session')
      if (!raw) return null
      const u = JSON.parse(raw)
      return {
        city: typeof u.city === 'string' ? u.city : '',
        district: typeof u.district === 'string' ? u.district : '',
      }
    } catch {
      return null
    }
  }

  async function loadDistanceMap() {
    const block = $('dist-block')
    const info = $('dist-info')

    const customer = parseCustomerSession()
    const seller =
      payload && typeof payload === 'object' && 'sellerCity' in payload
        ? {
            city: String(payload.sellerCity || 'Nevşehir'),
            district: String(payload.sellerDistrict || 'Avanos'),
          }
        : { city: 'Nevşehir', district: 'Avanos' }

    let ct = customer ? buildUserLabel(customer) : ''
    if (!ct) {
      info.style.display = 'block'
      info.textContent =
        '📍 Müşteri konumu için girişte şehir/ilçe yoksa demo olarak Kadıköy, İstanbul kullanılıyor.'
      ct = 'Kadıköy, İstanbul'
    }

    const st = buildUserLabel(seller)
    info.style.display = 'block'
    info.textContent = '🗺️ Harita yükleniyor…'

    const [cPos, sPos] = await Promise.all([geocode(ct), geocode(st)])
    if (!cPos || !sPos) {
      info.style.display = 'block'
      info.textContent =
        '📍 Konumlardan biri çözülemedi; harita atlandı. Ödeme ekranı yine kullanılabilir.'
      block.style.display = 'none'
      globalDistanceKm = null
      return
    }

    info.style.display = 'none'
    block.style.display = 'block'

    globalCPos = cPos
    globalSPos = sPos
    $('dist-customer').textContent = ct || '—'
    $('dist-seller').textContent = st || '—'

    if (typeof L === 'undefined') return

    if (!leafletMap) {
      leafletMap = L.map('dist-map').setView(sPos, 6)
      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: '© OpenStreetMap',
      }).addTo(leafletMap)

      L.marker(cPos).addTo(leafletMap).bindPopup('Alıcı')
      L.marker(sPos).addTo(leafletMap).bindPopup('Satıcı')
    }

    await updateRouteAndDistance()
  }

  async function loadLiveRates() {
    let sonGuncellemeRaw = ''
    let lastModifiedHdr = ''

    exchangeRates['TRY'] = 1

    try {
      const url = new URL('/exchange-rates.txt', window.location.origin).href
      const res = await fetch(url, { cache: 'no-store' })
      lastModifiedHdr = res.headers.get('Last-Modified') || ''

      const text = await res.text()
      const obj = {}
      ingestRatesText(text, obj)
      ingestRatesFromKv(obj)
      if (obj.son_guncelleme) sonGuncellemeRaw = String(obj.son_guncelleme).trim()
    } catch (_) {
      /* backend ile dene */
    }

    if (!exchangeRates['EUR'])
      try {
        const res = await fetch(`${BACKEND}/rates/live`)
        if (res.ok) {
          const data = await res.json()
          if (data.usdTry) exchangeRates['USD'] = data.usdTry
          if (data.eurTry) exchangeRates['EUR'] = data.eurTry
          if (data.son_guncelleme) sonGuncellemeRaw = String(data.son_guncelleme).trim()
        }
      } catch (_) {
        //
      }

    const zamanMetni = formatKurSonGuncelleme(sonGuncellemeRaw, lastModifiedHdr)

    const fxStatus = $('fx-status')
    const hasEuro = !!(exchangeRates['EUR'] && Number.isFinite(exchangeRates['EUR']))

    if (!hasEuro) {
      fxStatus.textContent =
        'Döviz: EUR verisi eksik — sadece TRY gösterilir; seçenekler sınırlı olabilir.'
      fxStatus.style.color = '#fbbf24'
    } else if (zamanMetni) {
      fxStatus.textContent = `Kurlar yüklendi — Son güncelleme: ${zamanMetni}`
      fxStatus.style.color = '#34d399'
    } else {
      fxStatus.textContent = 'Kurlar yüklendi'
      fxStatus.style.color = '#34d399'
    }

    populateCurrencyDropdown()
    updatePrices()
    try {
      updateCO2()
    } catch (_) {
      $('co2-block').style.display = 'none'
    }
  }

  window.changeCurrency = changeCurrency
  window.changeCO2Currency = changeCO2Currency
  window.selectShipping = selectShipping
  window.toggleCO2Method = toggleCO2Method
  window.handleSubmit = function handleSubmit() {
    alert('Ödeme işlemi başlatılıyor… (demo)')
  }

  document.addEventListener('DOMContentLoaded', () => {
    const img = document.getElementById('summary-product-img')
    const ph = document.getElementById('summary-product-ph')
    if (payload?.productImage && img) {
      img.src = payload.productImage
      img.alt = payload.productName ? String(payload.productName) : 'Ürün'
      img.style.display = 'block'
      if (ph) ph.style.display = 'none'
    }
    const nameEl = document.getElementById('summary-product-name')
    if (nameEl && payload?.productName) nameEl.textContent = String(payload.productName)

    bindCardInputs()
    void loadDistanceMap()
    void loadLiveRates()
  })
})()
