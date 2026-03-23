'use client';
import { useState, useEffect, useRef, useCallback, Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import { RefreshCw, TrendingUp } from 'lucide-react';
import { sma, ema, bollingerBands } from '@/lib/indicators';

// Timeframe presets
const TIMEFRAMES = [
    { label: '1D',  periodType: 'day',   period: 1,  frequencyType: 'minute', frequency: 5  },
    { label: '5D',  periodType: 'day',   period: 5,  frequencyType: 'minute', frequency: 30 },
    { label: '1M',  periodType: 'month', period: 1,  frequencyType: 'daily',  frequency: 1  },
    { label: '3M',  periodType: 'month', period: 3,  frequencyType: 'daily',  frequency: 1  },
    { label: '1Y',  periodType: 'year',  period: 1,  frequencyType: 'weekly', frequency: 1  },
];

const INDICATOR_OPTIONS = ['SMA20', 'SMA50', 'SMA200', 'EMA9', 'EMA21', 'EMA50', 'BB20'];

function ChartsInner() {
    const searchParams = useSearchParams();
    const chartRef = useRef(null);
    const chartInstance = useRef(null);
    const seriesRefs = useRef({});

    // Schwab uses $SPX for SPX index, $NDX for Nasdaq, /ES for futures
    const [symbol, setSymbol] = useState(searchParams.get('symbol') || '$SPX');
    const [symbolInput, setSymbolInput] = useState(searchParams.get('symbol') || '$SPX');
    const [timeframe, setTimeframe] = useState(() => {
        const ft = searchParams.get('frequencyType') || 'minute';
        const f = Number(searchParams.get('frequency') || 60);
        return TIMEFRAMES.find(t => t.frequencyType === ft && t.frequency === f) || TIMEFRAMES[1]; // default 5D
    });
    const [indicators, setIndicators] = useState(() => {
        const ind = searchParams.get('indicators');
        return ind ? ind.split(',') : ['SMA20', 'BB20'];
    });
    const [candles, setCandles] = useState([]);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState(null);

    // Sync symbol from URL search params when navigated to via router.push
    useEffect(() => {
        const urlSymbol = searchParams.get('symbol');
        if (urlSymbol && urlSymbol !== symbol) {
            setSymbol(urlSymbol);
            setSymbolInput(urlSymbol);
        }
    }, [searchParams]); // eslint-disable-line react-hooks/exhaustive-deps

    const fetchCandles = useCallback(async (sym, tf) => {
        setLoading(true); setError(null);
        try {
            const params = new URLSearchParams({
                symbol: sym,
                periodType: tf.periodType,
                period: tf.period,
                frequencyType: tf.frequencyType,
                frequency: tf.frequency,
            });
            const res = await fetch(`/api/schwab/pricehistory?${params}`);
            const data = await res.json();
            if (!res.ok || data.error) throw new Error(data.error || 'Failed to fetch');
            // Schwab returns { candles: [{open,high,low,close,volume,datetime}], symbol }
            const raw = (data.candles || []).map(c => ({
                time: Math.floor(c.datetime / 1000), // convert ms to seconds
                open: c.open, high: c.high, low: c.low, close: c.close, volume: c.volume,
            }));
            setCandles(raw);
        } catch (e) {
            setError(e.message);
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => { fetchCandles(symbol, timeframe); }, [symbol, timeframe, fetchCandles]);

    // Build and render chart
    useEffect(() => {
        if (!chartRef.current || candles.length === 0) return;

        let aborted = false;
        let obs = null;
        let chart = null;

        import('lightweight-charts').then(({ createChart, CandlestickSeries, LineSeries }) => {
            if (aborted || !chartRef.current) return; // component unmounted before import resolved

            // Remove old chart
            if (chartInstance.current) {
                chartInstance.current.remove();
                chartInstance.current = null;
                seriesRefs.current = {};
            }

            chart = createChart(chartRef.current, {
                width: chartRef.current.clientWidth || 900,
                height: 500,
                layout: {
                    background: { type: 'solid', color: 'transparent' },
                    textColor: 'rgba(255,255,255,0.55)',
                    fontSize: 11,
                },
                grid: {
                    vertLines: { color: 'rgba(255,255,255,0.04)' },
                    horzLines: { color: 'rgba(255,255,255,0.04)' },
                },
                rightPriceScale: { borderColor: 'rgba(255,255,255,0.1)' },
                timeScale: { borderColor: 'rgba(255,255,255,0.1)', timeVisible: true },
                crosshair: {
                    vertLine: { color: 'rgba(99,102,241,0.4)' },
                    horzLine: { color: 'rgba(99,102,241,0.4)' },
                },
            });

            // Candlestick series
            const candleSeries = chart.addSeries(CandlestickSeries, {
                upColor: '#10b981', downColor: '#ef4444',
                borderUpColor: '#10b981', borderDownColor: '#ef4444',
                wickUpColor: '#10b981', wickDownColor: '#ef4444',
            });
            candleSeries.setData(candles);

            // Indicator series
            const COLORS = { SMA20: '#60a5fa', SMA50: '#f59e0b', SMA200: '#a78bfa', EMA9: '#34d399', EMA21: '#fb923c', EMA50: '#f472b6', BB_upper: 'rgba(99,102,241,0.6)', BB_middle: 'rgba(99,102,241,0.4)', BB_lower: 'rgba(99,102,241,0.6)' };

            indicators.forEach(ind => {
                if (ind.startsWith('SMA')) {
                    const period = parseInt(ind.replace('SMA', ''));
                    const data = sma(candles, period);
                    if (data.length) {
                        const s = chart.addSeries(LineSeries, { color: COLORS[ind] || '#94a3b8', lineWidth: 1, priceLineVisible: false, lastValueVisible: true, title: ind });
                        s.setData(data);
                    }
                } else if (ind.startsWith('EMA')) {
                    const period = parseInt(ind.replace('EMA', ''));
                    const data = ema(candles, period);
                    if (data.length) {
                        const s = chart.addSeries(LineSeries, { color: COLORS[ind] || '#94a3b8', lineWidth: 1, priceLineVisible: false, lastValueVisible: true, title: ind });
                        s.setData(data);
                    }
                } else if (ind.startsWith('BB')) {
                    const period = parseInt(ind.replace('BB', '')) || 20;
                    const { upper, middle, lower } = bollingerBands(candles, period);
                    const sU = chart.addSeries(LineSeries, { color: COLORS.BB_upper, lineWidth: 1, lineStyle: 2, priceLineVisible: false, lastValueVisible: false, title: 'BB Upper' });
                    const sM = chart.addSeries(LineSeries, { color: COLORS.BB_middle, lineWidth: 1, lineStyle: 0, priceLineVisible: false, lastValueVisible: false, title: 'BB Mid' });
                    const sL = chart.addSeries(LineSeries, { color: COLORS.BB_lower, lineWidth: 1, lineStyle: 2, priceLineVisible: false, lastValueVisible: false, title: 'BB Lower' });
                    sU.setData(upper); sM.setData(middle); sL.setData(lower);
                }
            });

            chart.timeScale().fitContent();
            chartInstance.current = chart;

            obs = new ResizeObserver(() => {
                if (!aborted && chartRef.current && chart) {
                    try { chart.applyOptions({ width: chartRef.current.clientWidth }); } catch {}
                }
            });
            obs.observe(chartRef.current);
        });

        return () => {
            aborted = true;
            if (obs) { obs.disconnect(); obs = null; }
            if (chart) { try { chart.remove(); } catch {} chart = null; }
            if (chartInstance.current) { chartInstance.current = null; }
        };
    }, [candles, indicators]);

    function toggleIndicator(ind) {
        setIndicators(prev => prev.includes(ind) ? prev.filter(i => i !== ind) : [...prev, ind]);
    }

    return (
        <div>
            <div className="page-header">
                <div>
                    <h1 className="page-title"><TrendingUp size={18} style={{display:'inline',marginRight:6}} />{symbol} Chart</h1>
                    <p className="page-subtitle">Price history with technical indicators</p>
                </div>
            </div>

            {/* Controls */}
            <div className="card" style={{ marginBottom: 'var(--space-md)', padding: '12px 16px' }}>
                <div style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
                    {/* Symbol input */}
                    <div style={{ display: 'flex', gap: 6 }}>
                        <input
                            value={symbolInput}
                            onChange={e => setSymbolInput(e.target.value.toUpperCase())}
                            onKeyDown={e => e.key === 'Enter' && setSymbol(symbolInput)}
                            placeholder="Symbol"
                            style={{ width: 90, padding: '5px 8px', borderRadius: 6, background: 'rgba(255,255,255,0.06)', border: '1px solid rgba(255,255,255,0.1)', color: 'var(--text-primary)', fontSize: 13, fontWeight: 700 }}
                        />
                        <button onClick={() => setSymbol(symbolInput)} className="topbar-btn" style={{ padding: '5px 10px', fontSize: 12 }}>Go</button>
                    </div>

                    {/* Timeframe pills */}
                    <div style={{ display: 'flex', gap: 4 }}>
                        {TIMEFRAMES.map(tf => (
                            <button key={tf.label} onClick={() => setTimeframe(tf)}
                                style={{
                                    padding: '4px 10px', borderRadius: 6, fontSize: 12, fontWeight: 600, cursor: 'pointer', border: 'none',
                                    background: timeframe.label === tf.label ? 'rgba(99,102,241,0.3)' : 'rgba(255,255,255,0.06)',
                                    color: timeframe.label === tf.label ? '#818cf8' : 'var(--text-muted)',
                                }}>
                                {tf.label}
                            </button>
                        ))}
                    </div>

                    {/* Indicator pills */}
                    <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                        {INDICATOR_OPTIONS.map(ind => (
                            <button key={ind} onClick={() => toggleIndicator(ind)}
                                style={{
                                    padding: '3px 8px', borderRadius: 99, fontSize: 11, fontWeight: 600, cursor: 'pointer', border: 'none',
                                    background: indicators.includes(ind) ? 'rgba(99,102,241,0.25)' : 'rgba(255,255,255,0.04)',
                                    color: indicators.includes(ind) ? '#a5b4fc' : 'rgba(255,255,255,0.3)',
                                }}>
                                {ind}
                            </button>
                        ))}
                    </div>

                    <button onClick={() => fetchCandles(symbol, timeframe)} disabled={loading}
                        style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: 4, padding: '5px 10px', borderRadius: 6, background: 'rgba(99,102,241,0.15)', color: '#818cf8', border: '1px solid rgba(99,102,241,0.2)', cursor: 'pointer', fontSize: 12 }}>
                        <RefreshCw size={12} style={{ animation: loading ? 'spin 1s linear infinite' : 'none' }} />
                        {loading ? 'Loading\u2026' : 'Refresh'}
                    </button>
                </div>
            </div>

            {/* Chart */}
            <div className="card">
                {error ? (
                    <div style={{ padding: 32, textAlign: 'center', color: '#ef4444', fontSize: 13 }}>
                        {error}. Make sure you are connected to Schwab.
                    </div>
                ) : candles.length === 0 && !loading ? (
                    <div style={{ padding: 32, textAlign: 'center', color: 'var(--text-muted)', fontSize: 13 }}>
                        No data. Connect to Schwab and try again.
                    </div>
                ) : (
                    <div ref={chartRef} style={{ width: '100%', minHeight: 500 }} />
                )}
            </div>
        </div>
    );
}

export default function ChartsPage() {
    return (
        <Suspense fallback={<div style={{padding:40,textAlign:'center',color:'var(--text-muted)'}}>Loading chart\u2026</div>}>
            <ChartsInner />
        </Suspense>
    );
}
