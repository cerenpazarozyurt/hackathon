export type CurrencyCode =
  | 'TRY'
  | 'USD'
  | 'AUD'
  | 'DKK'
  | 'EUR'
  | 'GBP'
  | 'CHF'
  | 'SEK'
  | 'CAD'
  | 'KWD'
  | 'NOK'
  | 'SAR'
  | 'JPY'
  | 'RON'
  | 'RUB'
  | 'CNY'
  | 'PKR'
  | 'QAR'
  | 'KRW'
  | 'AZN'
  | 'AED'
  | 'KZT'

export type ExchangeRates = Record<string, number>

export const currencySymbols: Record<string, string> = {
  TRY: '₺',
  USD: '$',
  AUD: 'A$',
  DKK: 'kr',
  EUR: '€',
  GBP: '£',
  CHF: 'CHF',
  SEK: 'kr',
  CAD: 'C$',
  KWD: 'د.ك',
  NOK: 'kr',
  SAR: '﷼',
  JPY: '¥',
  RON: 'lei',
  RUB: '₽',
  CNY: '¥',
  PKR: '₨',
  QAR: '﷼',
  KRW: '₩',
  AZN: '₼',
  AED: 'د.إ',
  KZT: '₸',
}

export const currencyNames: Record<string, string> = {
  TRY: 'Türk Lirası',
  USD: 'ABD Doları',
  AUD: 'Avustralya Doları',
  DKK: 'Danimarka Kronu',
  EUR: 'Euro',
  GBP: 'İngiliz Sterlini',
  CHF: 'İsviçre Frangı',
  SEK: 'İsveç Kronu',
  CAD: 'Kanada Doları',
  KWD: 'Kuveyt Dinarı',
  NOK: 'Norveç Kronu',
  SAR: 'Suudi Arabistan Riyali',
  JPY: 'Japon Yeni',
  RON: 'Rumen Leyi',
  RUB: 'Rus Rublesi',
  CNY: 'Çin Yuanı',
  PKR: 'Pakistan Rupisi',
  QAR: 'Katar Riyali',
  KRW: 'Güney Kore Wonu',
  AZN: 'Azerbaycan Manatı',
  AED: 'BAE Dirhemi',
  KZT: 'Kazakistan Tengesi',
}

export const defaultExchangeRates: ExchangeRates = {
  TRY: 1,
  USD: 45.0502,
  AUD: 32.2357,
  DKK: 7.0592,
  EUR: 52.667,
  GBP: 60.9173,
  CHF: 57.2859,
  SEK: 4.874,
  CAD: 33.0078,
  KWD: 147.6846,
  NOK: 4.8384,
  SAR: 12.0118,
  JPY: 28.4242,
  RON: 10.2808,
  RUB: 0.60375,
  CNY: 6.6312,
  PKR: 0.16255,
  QAR: 12.4274,
  KRW: 0.03062,
  AZN: 26.6484,
  AED: 12.334,
  KZT: 0.09784,
}

export const parseExchangeRates = (text: string): ExchangeRates => {
  const rates: ExchangeRates = {
    ...defaultExchangeRates,
    TRY: 1,
  }

  text.split('\n').forEach((line) => {
    const [key, value] = line.trim().split('=')

    if (!key || !value) return

    const numericValue = Number(value)

    if (!Number.isNaN(numericValue)) {
      rates[key.trim()] = numericValue
    }
  })

  return rates
}

export const getAvailableCurrencies = (exchangeRates: ExchangeRates): string[] => {
  return Object.keys(exchangeRates)
}

export const convertPrice = (
  priceTRY: number,
  currency: string,
  exchangeRates: ExchangeRates
): number => {
  if (currency === 'TRY') return priceTRY

  const rate = exchangeRates[currency]

  if (!rate) return priceTRY

  return Number((priceTRY / rate).toFixed(2))
}

export const getCurrencyLabel = (currency: string): string => {
  return currencySymbols[currency] || currency
}

export const getCurrencyName = (currency: string): string => {
  return currencyNames[currency] || currency
}

export const formatPrice = (
  priceTRY: number,
  currency: string,
  exchangeRates: ExchangeRates
): string => {
  const convertedPrice = convertPrice(priceTRY, currency, exchangeRates)
  const label = getCurrencyLabel(currency)

  if (currency === 'TRY') {
    return `${label}${convertedPrice.toFixed(0)}`
  }

  return `${label}${convertedPrice.toFixed(2)}`
}