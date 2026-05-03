import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react'
import {
  defaultExchangeRates,
  formatPrice,
  parseExchangeRates,
  type ExchangeRates,
} from './utils/currency'

type ShopCurrencyContextValue = {
  exchangeRates: ExchangeRates
  displayCurrency: string
  setDisplayCurrency: (code: string) => void
  currencyOptions: string[]
  formatProductPrice: (priceTry: number) => string
  ratesLoading: boolean
}

const ShopCurrencyContext = createContext<ShopCurrencyContextValue | null>(null)

const PREFERRED_ORDER = [
  'TRY',
  'USD',
  'EUR',
  'GBP',
  'AUD',
  'CAD',
  'CHF',
  'JPY',
  'SEK',
  'NOK',
  'DKK',
  'SAR',
  'AED',
  'CNY',
  'RUB',
  'RON',
  'KRW',
  'PKR',
  'QAR',
  'KWD',
  'AZN',
  'KZT',
] as const

function sortCurrencyCodes(rates: ExchangeRates): string[] {
  const keys = new Set(Object.keys(rates))
  const preferred = PREFERRED_ORDER as unknown as readonly string[]
  const head = preferred.filter((c) => keys.has(c))
  const tail = [...keys].filter((k) => !head.includes(k)).sort((a, b) => a.localeCompare(b))
  return [...head, ...tail]
}

export function ShopCurrencyProvider({ children }: { children: ReactNode }) {
  const [exchangeRates, setExchangeRates] = useState<ExchangeRates>(defaultExchangeRates)
  const [ratesLoading, setRatesLoading] = useState(true)
  const [displayCurrency, setDisplayCurrency] = useState('TRY')

  useEffect(() => {
    let alive = true
    void fetch('/exchange-rates.txt')
      .then((res) => (res.ok ? res.text() : ''))
      .then((text) => {
        if (!alive) return
        setExchangeRates(parseExchangeRates(text))
      })
      .catch(() => {
        if (!alive) return
        setExchangeRates(defaultExchangeRates)
      })
      .finally(() => {
        if (alive) setRatesLoading(false)
      })
    return () => {
      alive = false
    }
  }, [])

  const currencyOptions = useMemo(() => sortCurrencyCodes(exchangeRates), [exchangeRates])

  const value = useMemo((): ShopCurrencyContextValue => {
    return {
      exchangeRates,
      displayCurrency,
      setDisplayCurrency,
      currencyOptions,
      ratesLoading,
      formatProductPrice: (priceTry: number) =>
        formatPrice(priceTry, displayCurrency, exchangeRates),
    }
  }, [currencyOptions, displayCurrency, exchangeRates, ratesLoading])

  return <ShopCurrencyContext.Provider value={value}>{children}</ShopCurrencyContext.Provider>
}

// Provider + hook aynı modülde; tek context kaynağı
// eslint-disable-next-line react-refresh/only-export-components
export function useShopCurrency(): ShopCurrencyContextValue {
  const ctx = useContext(ShopCurrencyContext)
  if (!ctx) {
    throw new Error('useShopCurrency yalnızca ShopCurrencyProvider içinde kullanılmalıdır')
  }
  return ctx
}
